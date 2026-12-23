# Where we are and what comes next

Status on 23 December 2026. How to install, run and deploy is in [README.md](README.md).

## In short

The game is built and works, on one device and online. Online play has so far run only against a
test copy of Supabase, so **the next step is to put it online**. Before many people are invited,
a fluent Georgian speaker should check the words and texts.

| Part | State |
| --- | --- |
| Word list | Built: 24,038 words, compared with outside sources. Not checked by a native speaker |
| Rules | Done |
| Two players on one device | Done and public: [play it](https://claude.ai/artifact/VPpLdo2qF9b8CYCLFq59rE) |
| Online play, turn timer, resigning | Built and tested, **not live** |
| Georgian texts and the name | Drafts by Claude |

## What is built

- **Words.** Nouns in basic form, verbal nouns included, proper names left out.
- **Rules.** 15x15 board, 7 letters each, dealt so that both players can form a word. Bonus squares, blanks, swapping and passing. The game ends
  when a player uses up their letters, or after 6 turns in a row without points.
- **Game on one device.** Tap, drag or keyboard; letters hidden between turns; a reload keeps the game.
- **Online game.** Join by link without an account, live moves, a choice of time per turn, resigning.
  The server checks each move and never sends anyone the opponent's letters.

| Tests | Number | Command |
| --- | --- | --- |
| Rules, words, server | 208 | `npm test` |
| Browser, one device (desktop and phone size) | 42 | `npm run e2e` |
| Browser, two players online (needs Docker) | 14 | `npm run e2e:online` |

All pass. Browser tests run only in Chromium, so Safari and Firefox are untested. Nothing runs the
tests automatically yet.

## Roadmap

### 1. Go online

- [ ] **You:** create the Supabase project and allow anonymous sign-ins
- [ ] **You:** deploy the server, build the site and upload it (steps in the README)
- [ ] **You:** play one full game between a computer and a phone

### 2. Before inviting many people

- [x] **Claude:** credit the word list's sources inside the game, as their licences require
- [ ] **Fluent speaker:** check the texts in `src/ui/text.ts`
- [ ] **Fluent speaker:** check the word list. In a sample of 300 words about 2% were wrong, and real
      words are missing too.
- [ ] **You:** choose the final name (not "Scrabble", which is a trademark)
- [x] **Claude:** make sure that every player can form a word from the starting hand
- [ ] **You:** approve more words of 3 letters (drafted, 28 suggested)
- [ ] **Claude:** test in Safari and Firefox
- [ ] **Claude:** run the tests automatically on every push
- [ ] **Claude:** protect sign-in from bots. Now only the number of games per player is limited.

### 3. Make people come back

Suggestions, most useful first:

- [ ] Tell players when it is their turn. Without this, games with 1 day per turn are easily forgotten.
- [ ] Rematch button
- [ ] Player names instead of "you" and "opponent"
- [ ] Optional accounts. A seat now belongs to one browser: clearing its data loses the game.
- [ ] Button to report a missing or wrong word
- [ ] Delete old games and unused anonymous accounts from the database

### 4. Later ideas

- [ ] Play against the computer
- [ ] Find an opponent without a link
- [ ] Statistics and rankings
- [ ] Install as an app on the phone

## Decisions for you

| Question | Now | Suggestion |
| --- | --- | --- |
| May adjectives, participles and numerals be played? | Yes, where the dictionary has them | Decide with the speaker who checks the list |
| Should a wrong word cost the turn? | No, words can be tried freely | Keep |
| Default time per turn online? | 1 day | Keep until notifications exist |
| Where should the code live? | On a branch of the gear shop's repository, not merged | Give the game its own repository |
