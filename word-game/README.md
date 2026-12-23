# სიტყვა სიტყვაზე

A Georgian word board game for two, on one device or online. The name is a working title.

## On this computer

Needs [Node.js](https://nodejs.org) 22.18 or newer. Run everything in the `word-game` folder.

```bash
npm install
npm run dev              # the game on one device only
npm test                 # rules, word list and server logic
npm run e2e              # browser tests of the game on one device
```

With Docker, online play runs here too, with no account:

```bash
npm run supabase:start   # prints the API URL and the publishable key
cp .env.example .env.local   # and fill in those two
npm run dev
npm run e2e:online       # two real players against the local Supabase
```

The first browser test run may need `npx playwright install chromium`.

## Going online

These steps do not need Docker. Run `npm install` first.

1. Create a project at [supabase.com](https://supabase.com/dashboard).
2. In its Authentication settings, allow anonymous sign-ins. Players need no email or password.
3. Send it the database and the server function:

   ```bash
   npx supabase login
   npx supabase link --project-ref <project ref>
   npm run deploy:supabase
   ```

   Do not use `supabase config push`: the settings in `supabase/config.jsonc` are for local tests.
4. Put the project's URL and **publishable** key in `.env.local`, never a secret key.
5. Run `npm run build` and upload `dist/` to any static host.

Run step 3 again after changing the word list, the rules or the server, and step 5 with it,
so that the browser and the server agree.

## How online play works

- `src/game` holds the rules. The browser uses them to preview a move, and the Edge Function
  (`src/server`) to decide it, so a changed browser cannot cheat.
- `game_sessions` holds both racks and the bag. Only the Edge Function can read it. A player is
  sent only what `viewFor` in `src/game/session.ts` lists.
- `games` has a version number that goes up with each move. Realtime tells both players about it,
  and they then ask the function for their view. They also look every 20 seconds, in case that fails.
- Whoever creates a game picks the time for one turn. Running out of it loses the game. The clock
  starts with the third turn, as the players may not know yet that the game has begun. The server
  checks it whenever someone asks for the game, so no scheduled job is needed.
- A player is an anonymous account kept in the browser. Clearing the browser's data, or changing
  device, loses the seat.
- The invitation link gives the free seat to whoever opens it first.
