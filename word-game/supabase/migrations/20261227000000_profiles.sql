-- A picture that the player has chosen from those in src/online/pictures.ts.
alter table public.profiles add column picture text check (char_length(picture) <= 20);

-- ---- Pictures next to a game's players. A copy, so that lists of games need no other table.
alter table public.games add column pictures jsonb not null default '[null, null]';

create function public.fill_pictures() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.pictures := jsonb_build_array(
    (select p.picture from public.profiles p where p.player = new.player_one),
    (select p.picture from public.profiles p where p.player = new.player_two));
  return new;
end $$;
create trigger fill_pictures before insert or update of player_one, player_two on public.games
  for each row execute function public.fill_pictures();

-- Changes the picture everywhere, also in games that are open on an opponent's screen.
create function public.set_picture(me uuid, new_picture text) returns void
language plpgsql set search_path = '' as $$
begin
  update public.profiles p set picture = new_picture where p.player = me;
  update public.games g set pictures = jsonb_set(g.pictures,
      array[(case when g.player_one = me then 0 else 1 end)::text], coalesce(to_jsonb(new_picture), 'null'))
    where me in (g.player_one, g.player_two);
end $$;

-- ---- How two players have done against each other, seen from each of them.
create table public.rivals (
  player uuid not null references auth.users on delete cascade,
  opponent uuid not null references auth.users on delete cascade,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  primary key (player, opponent)
);
create index on public.rivals (opponent);

-- `winner` as in a session: '0' or '1' for a seat, or null for a draw.
create function public.count_rivals(one uuid, two uuid, winner text) returns void
language sql set search_path = '' as $$
  insert into public.rivals as r (player, opponent, wins, losses, draws) values
    (one, two, (winner is not distinct from '0')::integer, (winner is not distinct from '1')::integer, (winner is null)::integer),
    (two, one, (winner is not distinct from '1')::integer, (winner is not distinct from '0')::integer, (winner is null)::integer)
  on conflict (player, opponent) do update set
    wins = r.wins + excluded.wins, losses = r.losses + excluded.losses, draws = r.draws + excluded.draws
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
    perform public.count_rivals(old.player_one, second_player, state ->> 'winner');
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

-- ---- What anyone who plays may know about a player. Null if there is no such player.
create function public.player_profile(viewer uuid, who text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'name', p.name,
    'picture', p.picture,
    'rating', p.rating,
    'place', case when p.wins + p.losses + p.draws > 0 then (
      select count(*) + 1 from public.profiles b
      where b.rating > p.rating and b.wins + b.losses + b.draws > 0) end,
    'wins', p.wins, 'losses', p.losses, 'draws', p.draws,
    'since', p.created_at,
    'statistics', (select jsonb_build_object(
        'games', s.games, 'wins', s.wins, 'streak', s.streak, 'bestStreak', s.best_streak,
        'bestScore', s.best_score, 'bestMove', s.best_move, 'bestMovePoints', s.best_move_points)
      from public.statistics s where s.player = p.player),
    'friendship', case when p.player = viewer then 'me' else coalesce((
      select case when f.accepted then 'friend' when f.asker = viewer then 'asked' else 'asks' end
      from public.friends f where (f.asker, f.other) in ((viewer, p.player), (p.player, viewer))), 'none') end,
    'versus', (select jsonb_build_object('wins', r.wins, 'losses', r.losses, 'draws', r.draws)
      from public.rivals r where r.player = viewer and r.opponent = p.player))
  from public.profiles p where lower(p.name) = lower(who)
$$;

-- ---- The lists, now with pictures.
drop function public.leaderboard(uuid);
create function public.leaderboard(viewer uuid)
returns table (place bigint, name text, picture text, rating integer, me boolean)
language sql stable set search_path = '' as $$
  select * from (
    select rank() over (order by p.rating desc) as place, p.name, p.picture, p.rating, p.player = viewer as me
    from public.profiles p where p.wins + p.losses + p.draws > 0
  ) ranking
  where ranking.place <= 20 or ranking.me
  order by ranking.place, ranking.name limit 21
$$;

drop function public.friend_list(uuid);
create function public.friend_list(me uuid)
returns table (name text, picture text, rating integer, state text)
language sql stable set search_path = '' as $$
  select p.name, p.picture, p.rating,
    case when f.accepted then 'friend' when f.asker = me then 'asked' else 'asks' end
  from public.friends f
  join public.profiles p on p.player = case when f.asker = me then f.other else f.asker end
  where me in (f.asker, f.other)
  order by p.name
$$;

-- ---- What has been played so far.
do $$
declare
  played record;
begin
  for played in
    select g.player_one, g.player_two, s.session #>> '{game,winner}' as winner
    from public.games g join public.game_sessions s on s.game_id = g.id
    where g.finished and g.player_two is not null
  loop
    perform public.count_rivals(played.player_one, played.player_two, played.winner);
  end loop;
end $$;

alter table public.rivals enable row level security;
-- No policy on purpose: players go through the Edge Function.
revoke all on public.rivals from anon, authenticated;
grant select, insert, update, delete on public.rivals to service_role;
revoke execute on function public.fill_pictures, public.set_picture, public.count_rivals,
  public.player_profile, public.leaderboard, public.friend_list from public, anon, authenticated;
grant execute on function public.fill_pictures, public.set_picture, public.count_rivals,
  public.player_profile, public.leaderboard, public.friend_list to service_role;
