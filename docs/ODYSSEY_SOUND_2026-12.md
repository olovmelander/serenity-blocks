# Odyssey: the journey's sound, 2026-12-08

**What changed.** Olov asked whether sound effects on certain Odyssey events would improve the
journey ("some sounds in each chapter or when we warp into the black hole or other things?"),
then: "implement everything that you recommend", and "we can use elevenlabs if we want". The map
now has its own sound under the chapter music:

- **A quiet bed under each chapter's song**, something you notice more when it stops than while
  it plays: Earth Core's deep rumble, the sea heard from below, surf and a little wind on the
  island, mountain wind, the thin air of Sky & Drift, Space's near-silence, the fold's glassy hum,
  and the city's traffic with an electric hum under it.
- **The sea.** Under the water the music is muffled, darker the deeper the eye is, and it opens
  the moment the eye breaks the surface. The surface is the crossing: the sea bed hands over to
  the surf there, not where the chapters' fog seam is.
- **The black hole.** A very deep tone on C-sharp grows as the hole fills the view, its upper
  tones opening last; the music sinks under it. Inside the fold both open again and the fold's
  hum comes in. It follows the player's own scrolling: stop and it holds, scroll back and it
  falls away. Its pitch never moves: no riser, no whoosh.
- **Seams.** A slow swell on a root both chapters' songs share at five seams (1-2, 3-4, 4-5, 5-6,
  7-8), in place of the old synth stingers. The breach (2-3) and the plunge (6-7) have none of
  their own: the music opening at the surface and the hole's tone are those seams' sound.
- **Setting off into an orb.** A soft bloom in the chapter's own key, in place of the game's
  piece sounds (rotate and drop). The level's reveal no longer plays the level-up chime.

Everything plays on the effects bus, so it follows the effects volume and mute; the muffle is the
music's own and follows the eye with the effects muted too.

## What plays where

| Where the eye is | Bed (level) | Music |
|---|---|---|
| Earth Core | `earth-core.mp3` (-17 dB) | open |
| Deep Ocean, under the surface | `deep-ocean.mp3` (-18 dB) | muffled: 0.6 just under, 0.85 at 120 units down |
| Surface World, over it | `surface-world.mp3` (-19 dB) | open |
| Mountains | `mountains.mp3` (-19 dB) | open |
| Sky & Drift | `sky-drift.mp3` (-21 dB) | open |
| Space | rendered `loop:space` (-28 dB; half that until the great hole wakes at 0.44 of the chapter, `DEEP_SPACE_BEATS.hole[0]`) | open |
| From the hole's run-in to the horizon | Space's bed, and the hole's tone: `loop:hole-body` (-13 dB) with its share of the sky the hole covers, `loop:hole-upper` (-22 dB) from 15 % of it, through a low-pass from 220 Hz to 1.1 kHz | sinks: 0.8 muffle once the hole covers 70 % |
| The fold | rendered `loop:fold` (-27 dB), coming in as the fold opens while the hole's tone goes | open |
| Urban Encore | `urban-encore.mp3` (-19 dB) and rendered `loop:city-hum` (-38 dB) | open |

Levels in dB are the layer's gain before the effects volume. The songs sit at -16 LUFS, and the
effects bus's limiter adds about 4.4 dB to anything under its threshold, so a bed reads at its
file's loudness + its dB + 4.4: the recorded beds at -35 to -39 LUFS (about 20 dB under their
songs), Space's near-silence at -37 (-43 before the wake), the fold's hum at -36, the city's hum at
-44 under its traffic. At full, the hole's body is about -22 LUFS and its upper tones -28, some
6 dB under a song that is muffled by then. A seam's swell is about -26 LUFS over its 5.5 s and the
launch bloom about -24 (`ODYSSEY_ONE_SHOT_DB`). These are first settings: the owner listens.

## How it works

| Module | Does |
|---|---|
| `src/rendering/odyssey/composition/odyssey-sound-mix.js` | A pure function of where the eye is: the eye's progress, the live chapter positions, the chapters' blend weights and the eye's height. Returns the beds' levels, the hole's tone and the music's muffle. The beds follow the chapters' own crossfade (`getBlendState().weights`), except the sea's two chapters, which split at the eye's height (`ODYSSEY_SEA_LEVEL`); the hole's size is the black-hole fall's own angle (`resolveBlackHoleFall().alpha`), taken as its share of the sky (solid angle) from its resting size to the horizon's. |
| `src/audio/odyssey-journey-audio.js` | `OdysseyJourneyAudio` plays the mix on the sound manager's effects bus: one gain per layer under a master gain, the hole's two layers through their low-pass. It loads only what lies near the eye's chapter (its beds, the neighbours', the seams on either side, its launch bloom, and the hole's tone from Space to the fold), stops a layer silent for 4 s, and lets go of what has not been wanted for 20 s. Recorded beds are decoded at 24 kHz (they hold nothing above about 4 kHz; it halves their memory) and made seamless (`seamlessLoop`: the head crossfaded into the tail, so the MP3's padding sinks into the fade). The muffle goes through `SoundManager.setMusicMuffle`, which Infinity's ascent also uses. |
| `src/audio/odyssey-sounds.js` (+ `.worker.js`) | The synthesised sounds, rendered off the page's thread at 16 kHz on the launch sounds' swell engine (`launch-sounds.js`: the drone of detuned voice pairs, the room, the soft finish; the launch sounds themselves are unchanged, byte for byte): five seam swells, eight launch blooms, five seamless loops (every tone and breath a whole number of turns in 16 s, rendered after a 10 s pre-roll that fills the room). |
| `OdysseyBoardController` | `_updateJourneySound` every frame (silent through the warm-up scrub and the opening sweep, when the eye teleports or flies past; if it ever throws, the sound goes quiet for the visit and the map runs on), `_playSeamSound` at a seam crossing, `playJourneyTone` for the launch, and the journey audio's pause, resume and dispose with the board's own. |
| `OdysseyMode._playJourneyTransitionCue` | The launch's burst calls `boardController.playJourneyTone()`. |

`SoundManager.playOdysseyStinger` (the old synth stingers) and the board's deferred breach
stinger are gone. The threshold profiles keep their `stinger` names: they still name each seam's
moment (the steam quench's timing reads one).

## Keys

The tones stay inside the songs they play over. Each chapter song's key was measured from the
recordings (a chroma of each MP3 and of its 30-140 Hz band; Krumhansl key profiles):

| Chapter | Song | Bass root | Key (pitch classes the tones may use) |
|---|---|---|---|
| 1 Earth Core | Cinder Drift | F | C major |
| 2 Deep Ocean | Ocean | C | C major |
| 3 Surface World | Spring | C | B-flat major |
| 4 Mountains | Himalayan Peak | F | B-flat major |
| 5 Sky & Drift | Starlight | B-flat | B-flat minor |
| 6 Space | Galaxy | C | B-flat major and C minor (only the notes both share) |
| 7 Black Hole | Black Hole | C-sharp | C-sharp minor |
| 8 Urban Encore | Neon Quarter | G-sharp | G-sharp minor |

Every synthesised sound sounds only a root and its fifth (and their octaves): a launch bloom on its
chapter's root, a seam's swell on a root both of its songs share (1-2 C, 3-4 F, 4-5 B-flat, 5-6 F,
7-8 G-sharp), the hole's tone, the fold and the city on C-sharp and G-sharp, Space on C. The hole's
tone is on the Black Hole song's root, not Galaxy's: by the time it is loud, the seam has brought
that song in. `tests/unit/odyssey-sounds.test.js` measures the rendered sound itself (an FFT folded
into pitch classes) and holds the energy outside the keys under 2 % (all are under 0.7 %).

## The recorded beds

Six beds are ElevenLabs sound generations (`eleven_text_to_sound_v2`, 22 s, looping), chosen by
measurement from several takes each and shaped for the game, then levelled to -22 LUFS and encoded
as 128 kbit/s MP3 (about 330 KB each) in `public/assets/audio/odyssey/`:

| Bed | Prompt | Shaping |
|---|---|---|
| earth-core | "A steady, even, soft rumble deep inside the earth: slow molten rock moving far below in a vast dark cavern, a warm distant murmur of heat, constant and unchanging. Continuous quiet ambience only. No surges, no cracks, no explosions, no hiss, no voices, no music." | high-pass 25 Hz, low-pass 300 Hz (24 dB/oct, which removes an 800 Hz artefact tone), harmonics of its 40-120 Hz band added at 140-420 Hz so small speakers carry it |
| deep-ocean | "Underwater ambience deep in a calm ocean: a soft, muffled, steady hush of water heard from below the surface, the gentle slow movement of the sea, constant and even. Continuous quiet ambience only. No bubbles, no whale calls, no clicks, no voices, no music." | 30 Hz to 1 kHz |
| surface-world | "Gentle waves washing slowly onto a sandy shore, heard from a little distance away, with a soft light breeze over grass on a calm sunny day. Steady and even, continuous quiet ambience. No birds, no insects, no people, no voices, no music." | 90 Hz to 2.4 kHz |
| mountains | "Soft wind over a high mountain ridge, gusting gently and steadily, cold clear air blowing past rocks, even and continuous. Continuous quiet ambience only. No whistling, no howling, no storm, no voices, no music." (third take; its first 1.6 s, where it bumped, trimmed) | 50 Hz to 2.6 kHz |
| sky-drift | "A steady, gentle rush of cold wind in a vast open sky, smooth and even, a constant airflow heard up close. Continuous ambience. No whistling, no howling, no gusts, no voices, no music." | 200 Hz to 2.2 kHz |
| urban-encore | "A big city at night heard from a high rooftop far above the streets: a soft, distant, steady hum of traffic and the city, calm and even. Continuous quiet ambience only. No sirens, no horns, no voices, no music, no insects, no crickets." | 35 Hz to 1.8 kHz |

Each take was measured before it was chosen: loudness and its range (no surges), its spectrum (no
tonal artefacts, nothing bright), left/right correlation, and transients.

## Traps met

- **Prompts that ask for very soft sound come back nearly silent.** Two rounds of Sky & Drift
  ("thin, soft, airy wind high above the clouds") came back at -64 to -70 LUFS with artefact tones
  at 200 Hz multiples. Describing the sound as heard up close ("a constant airflow heard up
  close") gave a usable take at -32 LUFS. Ask for an ordinary level and make it quiet in the mix.
- **The room's two sides come out opposed at some pitches.** The shared room reads its delay
  lines with different signs on each side (its width). For a few steady tones, whether a tone's
  sides come out together or opposed is fixed by its pitch, and the fold's C-sharps fell where they
  are opposed: left/right correlation -0.65, 7 dB lost on one speaker, a hollow sound inside the
  head. Its right side now reads the room inverted (`invertRightRoom`): +0.73, 0.8 dB lost. A test
  keeps every sound's correlation above 0.5.
- **MP3 padding clicks at a loop's join.** `seamlessLoop` crossfades a bed's head into its tail
  (equal power, 2 s), so the padding at either end sinks into the fade.
- **A seam's sound fired before the eye got there.** The old 2-3 stinger was deferred to the
  frame the eye broke the surface. Now nothing plays there; the muffle follows the eye's height,
  so the breach sounds on the frame it happens.
- **The muffle needs the music in Web Audio.** `setMusicMuffle` routes the music through the
  analyser's graph on first use; until it can, the journey audio tries again after a second.

## Checked

- `tests/unit/odyssey-sound-mix.test.js` (11 tests, on the live layout): the beds in each chapter
  and across seams, never adding up to more than one; the sea split at the surface; the muffle
  darker deeper and open the moment the eye is out; the hole's tone growing from the run-in to the
  horizon and giving way to the fold; Space's wake beat tied to `DEEP_SPACE_BEATS.hole[0]`.
- `tests/unit/odyssey-sounds.test.js` (8 tests): every sound in stereo, the same every time, under
  full scale; swells from silence with no strike, into silence; loops seamless at the join and
  steady through the loop; nothing bright; both sides together; in key.
- `tests/unit/odyssey-journey-audio.test.js` (10 tests, a fake Web Audio graph): loading near the
  eye, gains and filter following the mix, silence through the scrub and the sweep, mute (nothing
  loads, the music still muffles), pause and resume (a fresh gain for a restarted loop), one-shots
  straight to the effects bus, letting go, dispose, no audio context at all.
- In the real game (headless Chrome over CDP on the dev server, 2026-12-08): the beds load and
  play at their levels in every chapter, the music muffles to about 2.1 kHz under the sea and opens
  over it, the hole's tone reaches full at the horizon with the music near 1.4 kHz and gives way to
  the fold's hum, mute silences it, an orb puts it away and unmuffles the level's music; no console
  errors.

## Open

- The owner has not listened yet: every level here is a first setting.
- Judgement calls made while building, for the owner: the five remaining seam stingers became
  swells; the level's reveal no longer plays the level-up chime (the launch bloom carries it); the
  in-level Ready and Go cue and the goal's level-up sound are unchanged.
