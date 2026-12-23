-- What the list of a player's games shows. It is copied from the session, which stays secret.
alter table public.games
  add column names jsonb not null default '[null, null]',
  add column turn smallint not null default 0,
  add column finished boolean not null default false;

create function public.set_game_summary() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.games set
    names = coalesce(new.session -> 'names', '[null, null]'),
    turn = coalesce((new.session -> 'game' ->> 'turn')::smallint, 0),
    finished = coalesce(new.session -> 'game' ->> 'status', '') = 'finished'
  where id = new.game_id;
  return null;
end $$;
create trigger set_game_summary after insert or update on public.game_sessions
  for each row execute function public.set_game_summary();

-- Now also creates rematches, with a given id and both players.
drop function public.create_game(uuid, jsonb);
-- Returns the game's id, or null if the player started 20 in the last hour.
-- A game that already has this id stays as it is.
create function public.create_game(new_id uuid, player uuid, second_player uuid, session jsonb)
returns uuid
language plpgsql set search_path = '' as $$
begin
  if exists (select from public.games g where g.id = new_id) then
    return new_id;
  end if;
  if (select count(*) from public.games g
      where g.player_one = player and g.created_at > now() - interval '1 hour') >= 20 then
    return null;
  end if;
  insert into public.games (id, player_one, player_two)
    values (new_id, player, second_player) on conflict (id) do nothing;
  if found then
    insert into public.game_sessions values (new_id, create_game.session);
  end if;
  return new_id;
end $$;

-- Words that players miss, or that should not be on the list. Read them in the dashboard.
create table public.word_reports (
  word text not null check (char_length(word) between 2 and 15),
  kind text not null check (kind in ('missing', 'wrong')),
  player uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  unique (word, kind, player)
);
create index on public.word_reports (player, created_at);

-- Returns false if the player reported 50 words in the last day.
create function public.report_word(player uuid, word text, kind text) returns boolean
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.word_reports r
      where r.player = report_word.player and r.created_at > now() - interval '1 day') >= 50 then
    return false;
  end if;
  insert into public.word_reports (word, kind, player)
    values (report_word.word, report_word.kind, report_word.player)
    on conflict do nothing;
  return true;
end $$;

-- Browsers that asked for notifications.
create table public.push_targets (
  endpoint text primary key,
  player uuid not null references auth.users on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on public.push_targets (player, created_at);

-- Keeps a player's five newest browsers.
create function public.add_push_target(player uuid, endpoint text, p256dh text, auth text) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.push_targets as t (endpoint, player, p256dh, auth)
    values (add_push_target.endpoint, add_push_target.player, add_push_target.p256dh, add_push_target.auth)
    on conflict on constraint push_targets_pkey do update
      set player = excluded.player, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  delete from public.push_targets t
    where t.player = add_push_target.player and t.endpoint not in (
      select n.endpoint from public.push_targets n where n.player = add_push_target.player
      order by n.created_at desc limit 5);
end $$;

-- Deletes what nobody will miss, once a night.
create function public.clean_up() returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.games g where
    (g.player_two is null and g.updated_at < now() - interval '7 days')
    or (g.finished and g.updated_at < now() - interval '30 days')
    or g.updated_at < now() - interval '90 days';
  -- Accounts without games. A browser whose account is gone simply gets a new one.
  delete from auth.users u where
    u.is_anonymous
    and greatest(u.created_at, u.last_sign_in_at) < now() - interval '30 days'
    and not exists (select from public.games g where u.id in (g.player_one, g.player_two));
end $$;
create extension if not exists pg_cron;
select cron.schedule('clean-up', '17 3 * * *', 'select public.clean_up()');

alter table public.word_reports enable row level security;
alter table public.push_targets enable row level security;
-- No policies on purpose: players go through the Edge Function.
revoke all on public.word_reports, public.push_targets from anon, authenticated;
grant select, insert, update, delete on public.word_reports, public.push_targets to service_role;
revoke execute on function public.create_game, public.report_word, public.add_push_target,
  public.clean_up, public.set_game_summary from public, anon, authenticated;
grant execute on function public.create_game, public.report_word, public.add_push_target to service_role;
