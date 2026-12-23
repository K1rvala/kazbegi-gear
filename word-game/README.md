# სიტყვა სიტყვაზე

A Georgian word board game: against the computer, for two on one device, or online. The name is a working title.

## On this computer

Needs [Node.js](https://nodejs.org) 22.18 or newer. Run everything in the `word-game` folder.

```bash
npm install
npm run dev              # without online play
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

The first browser test run may need `npx playwright install chromium`. GitHub runs all tests on every
push, also in Firefox and in WebKit, the engine of Safari (`.github/workflows/word-game.yml`).
To do the same here, install those browsers and set `ALL_BROWSERS=1`.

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

### Notifications (optional)

They tell players that it is their turn when the game is closed. Without them everything else works.

1. Run `npm run make-push-keys` once and do the two things it prints.
2. Repeat steps 3 and 5 above.

The game must be on an `https://` address. On an iPhone, players must first add it to the home screen.

### Keeping bots out (optional)

1. Create a free [Cloudflare Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile) widget for
   your address.
2. Put its **site** key in `.env.local` as `VITE_TURNSTILE_SITE_KEY`, then build and upload the site.
3. Turn on CAPTCHA protection in Supabase's Authentication settings and enter the **secret** key there.
   Do this last: from then on, a site without the key cannot sign anyone in.

### Words that players report

They are in the table `word_reports`. In Supabase's SQL editor:

```sql
select kind, word, count(*) from word_reports group by kind, word order by count(*) desc;
```

Add good ones to `data/allow.txt` and bad ones to `data/block.txt`, then run `npm run build-words`.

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
- The invitation link gives the free seat to whoever accepts it first.
- A rematch is a new game with the seats changed. Its id is saved in the finished game first, so two
  players who ask at the same moment get the same one.
- A job in the database deletes, every night, invitations nobody took after 7 days, finished games
  after 30, other games untouched for 90, and accounts without games after 30.

## How the computer plays

`src/game/bot.ts` lists every legal play and picks one by points: the best on the hard level, weaker
ones on the others. It is given only what a player in its seat may see, so it does not cheat.
