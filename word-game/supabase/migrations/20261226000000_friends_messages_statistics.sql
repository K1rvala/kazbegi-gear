-- ---- Messages. Each player's latest one, for example [{"message": "nice", "at": 1766}, null].
-- It is part of `games`, so that both players are told of it like of a move.
alter table public.games
  add column said jsonb not null default '[null, null]',
  -- When the time for this turn is up, copied from the session for the job below.
  add column deadline timestamptz;
create index on public.games (deadline) where not finished;

-- Returns false for a player who has said something in the last 2 seconds.
create function public.say(game uuid, seat integer, message text) returns boolean
language plpgsql set search_path = '' as $$
declare
  now_ms bigint := extract(epoch from clock_timestamp()) * 1000;
begin
  update public.games g
    set said = jsonb_set(g.said, array[seat::text], jsonb_build_object('message', message, 'at', now_ms))
    where g.id = say.game and coalesce((g.said -> seat ->> 'at')::bigint, 0) < now_ms - 2000;
  return found;
end $$;

-- ---- Statistics of every game against a person, friendly ones too. Kept apart from the
-- games, which are deleted after a while.
create table public.statistics (
  player uuid primary key references auth.users on delete cascade,
  games integer not null default 0,
  wins integer not null default 0,
  streak integer not null default 0,
  best_streak integer not null default 0,
  best_score integer not null default 0,
  best_move text,
  best_move_points integer not null default 0
);

create function public.count_game(player uuid, seat integer, session jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  won integer := (coalesce(session -> 'game' ->> 'winner', '') = seat::text)::integer;
  points integer := (session #>> array['game', 'players', seat::text, 'score'])::integer;
  move_words text;
  move_points integer;
begin
  select (select string_agg(w.word, ', ' order by w.n)
          from jsonb_array_elements_text(e.entry -> 'words') with ordinality w(word, n)),
         (e.entry ->> 'score')::integer
    into move_words, move_points
    from jsonb_array_elements(session -> 'log') e(entry)
    where e.entry ->> 'type' = 'play' and (e.entry ->> 'player')::integer = seat
    order by (e.entry ->> 'score')::integer desc limit 1;
  insert into public.statistics as s
      (player, games, wins, streak, best_streak, best_score, best_move, best_move_points)
    values (count_game.player, 1, won, won, won, greatest(points, 0), move_words, coalesce(move_points, 0))
    on conflict on constraint statistics_pkey do update set
      games = s.games + 1,
      wins = s.wins + won,
      streak = case when won = 1 then s.streak + 1 else 0 end,
      best_streak = greatest(s.best_streak, case when won = 1 then s.streak + 1 else 0 end),
      best_score = greatest(s.best_score, points),
      best_move = case when move_points > s.best_move_points then move_words else s.best_move end,
      best_move_points = greatest(s.best_move_points, coalesce(move_points, 0));
end $$;

create function public.deadline_of(session jsonb) returns timestamptz
language sql immutable set search_path = '' as $$
  select to_timestamp((session #>> '{clock,deadline}')::numeric / 1000)
$$;

create or replace function public.save_game(
  game uuid, expected_version integer, second_player uuid, new_session jsonb
) returns boolean
language plpgsql set search_path = '' as $$
declare
  old public.games;
  state jsonb := new_session -> 'game';
  over boolean := coalesce(state ->> 'status', '') = 'finished';
  next_turn smallint := coalesce((state ->> 'turn')::smallint, 0);
  changes integer[];
begin
  select * into old from public.games g
    where g.id = save_game.game and g.version = expected_version for update;
  if not found then
    return false;
  end if;
  if over and not old.finished and second_player is not null then
    if old.ranked then
      changes := public.rate_players(old.player_one, old.player_two,
        case state ->> 'winner' when '0' then 1 when '1' then 0 else 0.5 end);
    end if;
    perform public.count_game(old.player_one, 0, new_session);
    perform public.count_game(second_player, 1, new_session);
  end if;
  update public.games g set
    version = g.version + 1,
    player_two = second_player,
    updated_at = now(),
    names = coalesce(new_session -> 'names', '[null, null]'),
    turn = next_turn,
    finished = over,
    deadline = case when not over then public.deadline_of(new_session) end,
    rating_changes = coalesce(changes, g.rating_changes),
    -- Whoever has just moved has seen what the other player said.
    said = case when not over and next_turn <> old.turn
      then jsonb_set(g.said, array[next_turn::text], 'null') else g.said end
  where g.id = save_game.game;
  update public.game_sessions s set session = new_session where s.game_id = save_game.game;
  return true;
end $$;

-- Games created with a running clock, which are the ranked ones, get their deadline here.
create function public.set_deadline() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.games g set deadline = public.deadline_of(new.session)
    where g.id = new.game_id and public.deadline_of(new.session) is not null;
  return null;
end $$;
create trigger set_deadline after insert on public.game_sessions
  for each row execute function public.set_deadline();

-- ---- Ends the games whose time is up, also if nobody looks at them. The Edge Function does
-- the same, a little earlier, when a player does look.
create function public.end_overdue_games() returns integer
language plpgsql set search_path = '' as $$
declare
  late record;
  loser integer;
  ended integer := 0;
begin
  for late in
    select g.id, g.version, g.player_two, s.session
    from public.games g join public.game_sessions s on s.game_id = g.id
    where not g.finished and g.deadline < now() - interval '10 seconds'
    order by g.deadline limit 500
  loop
    loser := (late.session #>> '{game,turn}')::integer;
    if public.save_game(late.id, late.version, late.player_two, late.session || jsonb_build_object(
      'game', (late.session -> 'game') || jsonb_build_object('status', 'finished', 'winner', 1 - loser),
      'clock', (late.session -> 'clock') || '{"deadline": null}',
      'log', (late.session -> 'log') || jsonb_build_object('player', loser, 'type', 'timeout',
        'words', '[]'::jsonb, 'score', 0, 'count', 0, 'squares', '[]'::jsonb)
    )) then
      ended := ended + 1;
    end if;
  end loop;
  return ended;
end $$;
select cron.schedule('end-overdue-games', '* * * * *', 'select public.end_overdue_games()');

-- ---- Friends. A request is a row that has not been accepted yet.
create table public.friends (
  asker uuid not null references auth.users on delete cascade,
  other uuid not null references auth.users on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (asker, other),
  check (asker <> other)
);
-- At most one row for two players, whoever asked.
create unique index on public.friends (least(asker, other), greatest(asker, other));
create index on public.friends (other);

-- Asks a player to be friends, or accepts if they asked first. Returns their id, and whether
-- that is news to them; null if there is no such player, or if either has 200 already.
create function public.add_friend(me uuid, friend_name text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  friend uuid;
  news boolean;
begin
  select p.player into friend from public.profiles p where lower(p.name) = lower(friend_name);
  if friend is null or friend = me then
    return null;
  end if;
  update public.friends f set accepted = true
    where f.asker = friend and f.other = me and not f.accepted;
  news := found;
  if not news and not exists (select from public.friends f
      where (f.asker, f.other) in ((me, friend), (friend, me))) then
    if (select count(*) from public.friends f where me in (f.asker, f.other)) >= 200
      or (select count(*) from public.friends f where friend in (f.asker, f.other)) >= 200 then
      return null;
    end if;
    insert into public.friends (asker, other) values (me, friend) on conflict do nothing;
    news := found;
  end if;
  return jsonb_build_object('player', friend, 'news', news);
end $$;

create function public.friend_list(me uuid)
returns table (name text, rating integer, state text)
language sql stable set search_path = '' as $$
  select p.name, p.rating,
    case when f.accepted then 'friend' when f.asker = me then 'asked' else 'asks' end
  from public.friends f
  join public.profiles p on p.player = case when f.asker = me then f.other else f.asker end
  where me in (f.asker, f.other)
  order by p.name
$$;

-- ---- What has been played so far.
update public.games g set deadline = public.deadline_of(s.session)
  from public.game_sessions s where s.game_id = g.id and not g.finished;
do $$
declare
  played record;
begin
  for played in
    select g.player_one, g.player_two, s.session
    from public.games g join public.game_sessions s on s.game_id = g.id
    where g.finished and g.player_two is not null order by g.updated_at
  loop
    perform public.count_game(played.player_one, 0, played.session);
    perform public.count_game(played.player_two, 1, played.session);
  end loop;
end $$;

alter table public.statistics enable row level security;
alter table public.friends enable row level security;
-- No policies on purpose: players go through the Edge Function.
revoke all on public.statistics, public.friends from anon, authenticated;
grant select, insert, update, delete on public.statistics, public.friends to service_role;
revoke execute on function public.say, public.count_game, public.deadline_of, public.set_deadline,
  public.end_overdue_games, public.add_friend, public.friend_list from public, anon, authenticated;
grant execute on function public.say, public.count_game, public.deadline_of, public.set_deadline,
  public.add_friend, public.friend_list to service_role;
