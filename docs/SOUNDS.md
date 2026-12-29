# Sound list

Every sound in Gizani has an id. Right now each one is a placeholder made in code
(`src/audio/synth.ts`), so the game is playable today. To replace one with an
ElevenLabs sound:

1. Generate it in ElevenLabs (Sound Effects, Voice Design / Text to Speech, or Music).
2. Save it as `public/audio/<id>.mp3` (or `.wav` / `.ogg`).
3. Add the file name to `public/audio/manifest.json`, for example `{ "files": ["hum.mp3", "crowd.mp3"] }`.
4. Log it in `docs/TOOL_LOG.md` with a screenshot. That is the proof for the ElevenLabs Awards.

Loops should start and end cleanly. Mono is best for everything placed in the world;
only `crowd` should be stereo. Positional sounds sound best dry (no reverb baked in),
because the game adds the market's reverb itself.

| id | What it is | Loop | Suggested length | ElevenLabs tool | Prompt idea |
|---|---|---|---|---|---|
| `hum` | Your sister humming the family lullaby. The heart of the game. | yes | 8–12 s | Music, or Voice Design + TTS | A young Kenyan girl, about 8, softly humming a gentle lullaby, close and intimate, no words, no instruments |
| `crowd` | Night market crowd bed (stereo) | yes | 10–20 s | Sound Effects | Busy open-air night market in Nairobi, distant chatter in Swahili and English, footsteps, no music, no single voice up front |
| `radio` | Small radio at the repair stall | yes | 6–10 s | Music + Sound Effects | Old transistor radio playing upbeat benga guitar music, tinny small speaker, light static |
| `sizzle` | Mandazi frying in oil | yes | 4–6 s | Sound Effects | Dough frying in a pan of hot oil, steady sizzle and pops, close |
| `generator` | Small petrol generator | yes | 3–5 s | Sound Effects | Small petrol generator idling, steady hum, outdoors |
| `bell` | Hawker ringing a hand bell | yes | 3–4 s | Sound Effects | Single brass hand bell rung twice by a street hawker, outdoors |
| `callout` | Mama mboga calling you over | yes | 4–6 s with silence after | Voice Design + TTS | Warm Kenyan woman in her 50s calling out "Huku, mtoto! This way!" from a few metres away (needs an English subtitle) |
| `cart` | Handcart (mkokoteni) rolling, the danger | yes | 2–3 s | Sound Effects | Heavy wooden handcart with metal wheels rolling on rough ground, rattling, squeaking axle |
| `matatu` | Matatu passing on the road with music | yes | 4–6 s | Sound Effects | Matatu minibus engine idling and pulling away, loud music thumping inside, one horn blast |
| `clap` | Your clap (also used for the echoes) | no | under 0.3 s | Sound Effects | Single sharp hand clap, dry, no room sound |
| `bump` | Walking into a stall | no | under 0.6 s | Sound Effects | Body bumping into a wooden market stall, thud, things on the table rattle |
| `crash` | Knocked down by the cart | no | 1–1.5 s | Sound Effects | Person knocked over by a wooden cart, crash, crates falling |
| `chime` | Checkpoint reached | no | 1–2 s | Sound Effects or Music | Soft warm three-note marimba chime |
| `drum` | Headphone check drum | yes | exactly 1 s | Sound Effects | Single djembe hit, then silence to 1 second |
| `powercut` | The power goes out | no | 2–3 s | Sound Effects | Electric hum winding down as the power cuts, a crowd groans "eeeh" |
| `step-tarmac-0..2` | Footsteps on tarmac (3 variations) | no | under 0.3 s | Sound Effects | Single footstep, rubber sandal on tarmac |
| `step-mud-0..2` | Footsteps in mud (3 variations) | no | under 0.3 s | Sound Effects | Single footstep in wet mud, squelch |
| `step-cardboard-0..2` | Footsteps on wet cardboard (3 variations) | no | under 0.3 s | Sound Effects | Single footstep on flattened wet cardboard |

Still to add (story voice lines, with English subtitles): the opening line from your
sister, a few hawker calls, and her line when you find her.
