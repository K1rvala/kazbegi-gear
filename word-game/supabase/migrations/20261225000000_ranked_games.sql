-- Ranked games: only for players with an account, against someone the server picks.
create table public.profiles (
  player uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  rating integer not null default 1200,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index profiles_name_key on public.profiles (lower(name));
create index on public.profiles (rating desc);

-- Players waiting for an opponent.
create table public.match_queue (
  player uuid primary key references auth.users on delete cascade,
  turn_seconds integer not null,
  since timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

alter table public.games
  add column ranked boolean not null default false,
  -- Points each player won or lost, once a ranked game is over.
  add column rating_changes integer[];
create index on public.games (created_at) where ranked;

-- Changes both ratings by the Elo formula. `score` is the first player's: 1, 0.5 or 0.
-- New players' ratings move faster, so that they soon meet their equals.
create function public.rate_players(one uuid, two uuid, score numeric) returns integer[]
language plpgsql set search_path = '' as $$
declare
  a public.profiles;
  b public.profiles;
  expected numeric;
  new_a integer;
  new_b integer;
begin
  -- Always locked in the same order, so two games ending together cannot block each other.
  perform from public.profiles p where p.player in (one, two) order by p.player for update;
  select * into a from public.profiles p where p.player = one;
  select * into b from public.profiles p where p.player = two;
  if a.player is null or b.player is null then
    return null;
  end if;
  expected := 1 / (1 + power(10::numeric, (b.rating - a.rating) / 400.0));
  new_a := greatest(100, a.rating
    + round((case when a.wins + a.losses + a.draws < 20 then 40 else 20 end) * (score - expected)));
  new_b := greatest(100, b.rating
    + round((case when b.wins + b.losses + b.draws < 20 then 40 else 20 end) * (expected - score)));
  update public.profiles p set
    rating = case when p.player = one then new_a else new_b end,
    wins = p.wins + (case when p.player = one then score = 1 else score = 0 end)::integer,
    losses = p.losses + (case when p.player = one then score = 0 else score = 1 end)::integer,
    draws = p.draws + (score = 0.5)::integer
  where p.player in (one, two);
  return array[new_a - a.rating, new_b - b.rating];
end $$;

-- The summary of a game is now saved together with its version, so that players are told
-- about each move once, not twice.
drop trigger set_game_summary on public.game_sessions;
drop function public.set_game_summary();

create or replace function public.save_game(
  game uuid, expected_version integer, second_player uuid, new_session jsonb
) returns boolean
language plpgsql set search_path = '' as $$
declare
  old public.games;
  state jsonb := new_session -> 'game';
  over boolean := coalesce(state ->> 'status', '') = 'finished';
  changes integer[];
begin
  select * into old from public.games g
    where g.id = save_game.game and g.version = expected_version for update;
  if not found then
    return false;
  end if;
  if over and old.ranked and not old.finished then
    changes := public.rate_players(old.player_one, old.player_two,
      case state ->> 'winner' when '0' then 1 when '1' then 0 else 0.5 end);
  end if;
  update public.games g set
    version = g.version + 1,
    player_two = second_player,
    updated_at = now(),
    names = coalesce(new_session -> 'names', '[null, null]'),
    turn = coalesce((state ->> 'turn')::smallint, 0),
    finished = over,
    rating_changes = coalesce(changes, g.rating_changes)
  where g.id = save_game.game;
  update public.game_sessions s set session = new_session where s.game_id = save_game.game;
  return true;
end $$;

create or replace function public.create_game(new_id uuid, player uuid, second_player uuid, session jsonb)
returns uuid
language plpgsql set search_path = '' as $$
begin
  if exists (select from public.games g where g.id = new_id) then
    return new_id;
  end if;
  if (select count(*) from public.games g
      where g.player_one = player and not g.ranked and g.created_at > now() - interval '1 hour') >= 20 then
    return null;
  end if;
  insert into public.games (id, player_one, player_two, names)
    values (new_id, player, second_player, coalesce(create_game.session -> 'names', '[null, null]'))
    on conflict (id) do nothing;
  if found then
    insert into public.game_sessions values (new_id, create_game.session);
  end if;
  return new_id;
end $$;

-- Looks for an opponent with a similar rating, or keeps the player waiting. Whoever waits
-- calls this every few seconds. Returns {"game": id, "opponent": id} for a new game,
-- {"game": id} if someone else has just started one with this player, {} while waiting,
-- or null if the player already has too many ranked games going.
create function public.find_match(seeker uuid, seconds integer, new_id uuid, session jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  -- With a day per turn nobody needs to wait on the page.
  patient boolean := seconds >= 86400;
  me public.profiles;
  mate public.profiles;
  my_since timestamptz;
  recent uuid;
  one public.profiles;
  two public.profiles;
begin
  -- One search at a time, or two players could each be given away twice.
  perform pg_advisory_xact_lock(7201, 1);
  -- Nobody can play two quick games at once, so a quick game going on is the answer too.
  select g.id into recent from public.games g join public.game_sessions s on s.game_id = g.id
    where g.ranked and not g.finished and seeker in (g.player_one, g.player_two)
      and (g.created_at > now() - interval '20 seconds'
        or (not patient and (s.session #>> '{clock,turnSeconds}')::integer < 86400))
    order by g.created_at desc limit 1;
  if found then
    return jsonb_build_object('game', recent);
  end if;
  if (select count(*) from public.games g
      where g.ranked and not g.finished and seeker in (g.player_one, g.player_two)) >= 10 then
    return null;
  end if;
  select * into strict me from public.profiles p where p.player = seeker;

  insert into public.match_queue as q (player, turn_seconds) values (seeker, seconds)
    on conflict (player) do update set
      since = case when q.turn_seconds = seconds and (patient or q.seen_at > now() - interval '30 seconds')
        then q.since else now() end,
      turn_seconds = seconds,
      seen_at = now()
    returning q.since into my_since;

  -- Anyone within 100 points at first; 20 points more for each second that either has waited.
  select p.* into mate from public.match_queue q join public.profiles p on p.player = q.player
    where q.player <> seeker and q.turn_seconds = seconds
      and (patient or q.seen_at > now() - interval '15 seconds')
      and abs(p.rating - me.rating) <= 100 + 20 * extract(epoch from now() - least(q.since, my_since))
      and not exists (select from public.games g where g.ranked and not g.finished
        and seeker in (g.player_one, g.player_two) and q.player in (g.player_one, g.player_two))
    order by random() limit 1;
  if not found then
    return '{}';
  end if;

  if random() < 0.5 then
    one := me; two := mate;
  else
    one := mate; two := me;
  end if;
  session := session || jsonb_build_object(
    'names', jsonb_build_array(one.name, two.name),
    'ratings', jsonb_build_array(one.rating, two.rating));
  delete from public.match_queue q where q.player in (one.player, two.player);
  insert into public.games (id, player_one, player_two, ranked, names)
    values (new_id, one.player, two.player, true, session -> 'names');
  insert into public.game_sessions values (new_id, session);
  return jsonb_build_object('game', new_id, 'opponent', mate.player);
end $$;

-- The best 20 players and the one who asks, among those who have finished a game.
create function public.leaderboard(viewer uuid)
returns table (place bigint, name text, rating integer, me boolean)
language sql stable set search_path = '' as $$
  select * from (
    select rank() over (order by p.rating desc) as place, p.name, p.rating, p.player = viewer as me
    from public.profiles p where p.wins + p.losses + p.draws > 0
  ) ranking
  where ranking.place <= 20 or ranking.me
  order by ranking.place, ranking.name limit 21
$$;

create or replace function public.clean_up() returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.games g where
    (g.player_two is null and g.updated_at < now() - interval '7 days')
    or (g.finished and g.updated_at < now() - interval '30 days')
    or g.updated_at < now() - interval '90 days';
  delete from public.match_queue q where
    q.seen_at < now() - case when q.turn_seconds >= 86400 then interval '7 days' else interval '1 hour' end;
  -- Guests without games. A browser whose guest is gone simply gets a new one.
  delete from auth.users u where
    u.is_anonymous
    and greatest(u.created_at, u.last_sign_in_at) < now() - interval '30 days'
    and not exists (select from public.games g where u.id in (g.player_one, g.player_two));
end $$;

alter table public.profiles enable row level security;
alter table public.match_queue enable row level security;
-- No policies on purpose: players go through the Edge Function.
revoke all on public.profiles, public.match_queue from anon, authenticated;
grant select, insert, update, delete on public.profiles, public.match_queue to service_role;
revoke execute on function public.rate_players, public.find_match, public.leaderboard
  from public, anon, authenticated;
grant execute on function public.rate_players, public.find_match, public.leaderboard to service_role;
