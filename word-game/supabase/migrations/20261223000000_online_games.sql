-- What the players of a game may see. Realtime sends its changes, which only
-- say that there is a new version; players then ask the Edge Function for it.
create table public.games (
  id uuid primary key default gen_random_uuid(),
  player_one uuid not null references auth.users on delete cascade,
  player_two uuid references auth.users on delete cascade,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (player_one <> player_two)
);
create index on public.games (player_one, created_at);
create index on public.games (player_two);

-- The whole game, with both racks and the bag. Only the Edge Function may read it.
create table public.game_sessions (
  game_id uuid primary key references public.games on delete cascade,
  session jsonb not null
);

alter table public.games enable row level security;
alter table public.game_sessions enable row level security;

revoke all on public.games, public.game_sessions from anon, authenticated;
grant select on public.games to authenticated;
grant select, insert, update, delete on public.games, public.game_sessions to service_role;

create policy "Players see their own games" on public.games
  for select to authenticated
  using ((select auth.uid()) in (player_one, player_two));
-- game_sessions has no policy on purpose: nobody but the service role gets in.

alter publication supabase_realtime add table public.games;

-- Returns the new game's id, or null if the player started 20 in the last hour.
create function public.create_game(player uuid, session jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  new_id uuid;
begin
  if (select count(*) from public.games g
      where g.player_one = player and g.created_at > now() - interval '1 hour') >= 20 then
    return null;
  end if;
  insert into public.games (player_one) values (player) returning id into new_id;
  insert into public.game_sessions values (new_id, create_game.session);
  return new_id;
end $$;

-- Saves a new version, or returns false if someone else saved one first.
create function public.save_game(
  game uuid, expected_version integer, second_player uuid, new_session jsonb
) returns boolean
language plpgsql set search_path = '' as $$
begin
  update public.games
    set version = version + 1, player_two = second_player, updated_at = now()
    where id = game and version = expected_version;
  if not found then
    return false;
  end if;
  update public.game_sessions set session = new_session where game_id = game;
  return true;
end $$;

revoke execute on function public.create_game, public.save_game from public, anon, authenticated;
grant execute on function public.create_game, public.save_game to service_role;
