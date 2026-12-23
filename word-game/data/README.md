# Word list inputs

`npm run build-words` combines these files with ka_GE into `public/words.txt`.
Edit the files here, never the output, then rebuild.

| File | Purpose |
| --- | --- |
| `short-words.txt` | Every playable word of 2-3 letters |
| `allow.txt` | Words to add; wins over names and rules |
| `block.txt` | Words to remove |
| `names-public.txt` | Names from Faker and Unicode CLDR |
| `names-reviewed.txt` | Names found by reading the list |

All files except `names-public.txt` were drafted by Claude and still need a
native speaker's review.

Sources: `dictionary-ka` 2.0.0 (MIT; its word lists are CC-BY, see that
package's readme), Faker 40.83.0 `ka_GE` (MIT), Unicode CLDR (Unicode License).
