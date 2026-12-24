# Where we are and what comes next

Status on 24 December 2026. How to install, run and deploy is in [README.md](README.md).

## In short

The game is online: against the computer, with friends by link, and ranked. Everyone signs in first; only
ranked games change the rating. Before many people are invited, a fluent Georgian speaker should check the
words and texts.

| Part | State |
| --- | --- |
| Word list | Built: 24,063 words, compared with outside sources. Not checked by a native speaker |
| Rules | Done |
| Against the computer, and two players on one device | Done and public: [play it](https://claude.ai/artifact/VPpLdo2qF9b8CYCLFq59rE) |
| Online play with friends | Live: [word-game-orpin-mu.vercel.app](https://word-game-orpin-mu.vercel.app) |
| Ranked games with accounts | Live |
| Georgian texts and the name | Drafts by Claude |

## What is built

- **Words.** Nouns in basic form, verbal nouns included, proper names left out.
- **Rules.** 15x15 board, 7 letters each, dealt so that both players can form a word. Bonus squares, blanks, swapping and passing. Each word can be formed only once per game. The game ends
  when a player uses up their letters, or after 6 turns in a row without points.
- **On one device.** Against the computer on three levels, or two players with letters hidden between
  turns. Tap, drag or keyboard; a reload keeps the game.
- **Online.** Join by link, live moves, a choice of time per turn, resigning, player
  names, rematch, a list of your games that shows whose turn it is.
  The server checks each move and never sends anyone the opponent's letters.
- **Ranked.** Google or Apple sign-in, a random opponent of similar rating, Elo ratings, the best 20
  players, deleting one's account.
- **Friends.** Add someone by name or during a game, and challenge them without a link. Ready-made
  phrases to say to each other, statistics, sounds, and tiles that rain on the winner.
- **Profiles.** Picture, rating, statistics and results against each other, open to everyone who plays.
- **Around it.** Players can report missing or wrong words. Old games are deleted by themselves.
  The game can be installed on a phone like an app.
- **Ready, but needs a key from you:** notifications when it is a player's turn.

| Tests | Number | Command |
| --- | --- | --- |
| Rules, words, computer opponent, server | 297 | `npm test` |
| Browser, one device (desktop and phone size) | 70 | `npm run e2e` |
| Browser, two players online (needs Docker) | 52 | `npm run e2e:online` |

GitHub runs them on every push, the ones for one device also in Firefox and Safari's engine.

## Roadmap

### 1. Go online (steps in the README)

- [x] **You:** create the Supabase project, deploy the server and put the site on Vercel
- [x] **You:** set up Google sign-in and deploy the ranked games
- [ ] **You, optional:** make the notification keys
- [ ] **You:** play one full game between a computer and a phone, and try a notification.
      Real push services could not be reached from where the tests ran.

### 2. Before inviting many people

- [ ] **Fluent speaker:** check the texts in `src/ui/text.ts` and `public/sw.js`
- [ ] **You:** go through the 1,054 words marked as doubtful in the spreadsheet
- [ ] **You:** choose the final name (not "Scrabble", which is a trademark)

### 3. Later ideas

- [ ] Before the iPhone app: Apple may refuse an app that asks for an account to play the computer
- [ ] Android app, then iPhone app (needs Apple sign-in, app notifications and a way to report names)
- [ ] Tell cheaters who use word finders apart

## Decisions for you

| Question | Now | Suggestion |
| --- | --- | --- |
| May adjectives, participles and numerals be played? | Yes, where the dictionary has them | Decide with the speaker who checks the list |
| Should a wrong word cost the turn? | No, words can be tried freely | Keep |
| Default time per turn online? | 1 day | Keep, and turn notifications on |
| Where should the code live? | On a branch of the gear shop's repository, not merged | Give the game its own repository |
