# Odyssey: the journey's sound, 2026-12-08

**What changed.** Olov asked whether sound effects on certain Odyssey events would improve the
journey ("some sounds in each chapter or when we warp into the black hole or other things?"),
then: "implement everything that you recommend", and "we can use elevenlabs if we want". The map
now has its own sound under the chapter music:

- **A bed under each chapter's song**: Earth Core's lava lake (molten rock bubbling and the roar
  of its heat, over a deep rumble), the sea heard from below, waves breaking on the island's shore,
  mountain wind, the thin air of Sky & Drift, Space's near-silence, the fold's glassy hum, and
  rain over the neon city with its traffic far below and an electric hum.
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

**Round two, the same day.** The owner listened: "I can barely hear the sound in the first
chapter, we need better wave sound, and better sound for the last chapter", and with music and
effects at full the sounds were hard to hear. Measured, the beds sat 22-25 dB under their songs,
and through a laptop's speakers (nothing under ~200 Hz) Earth Core's was 32 dB under and Space's
49: both were almost all bass. So:

- every level went up, the beds by about 11 dB, to 10-11 dB under their songs and at least 5 dB
  under them on a laptop; the hole's tone to about 2 dB under its muffled song; the swells and the
  bloom to 4-10 dB under;
- new takes for Earth Core (a lava lake, its sound where a laptop plays it, with the first take
  kept under it as a deep rumble), the surf (the first take had been low-passed at 2.4 kHz, which
  took the foam's fizz out of it) and the city (rain over the neon city, as the chapter is drawn);
- the swells and the bloom carry a presence, the same swell an octave or two up, and Space's loop
  a faint C and G three octaves up, so small speakers play them too.

## What plays where

| Where the eye is | Bed (level) | Music |
|---|---|---|
| Earth Core | `earth-core.mp3` (-11 dB) over `earth-core-rumble.mp3` (-12 dB) | open |
| Deep Ocean, under the surface | `deep-ocean.mp3` (-5 dB) | muffled: 0.6 just under, 0.85 at 120 units down |
| Surface World, over it | `surface-world.mp3` (-8 dB) | open |
| Mountains | `mountains.mp3` (-6 dB) | open |
| Sky & Drift | `sky-drift.mp3` (-9 dB) | open |
| Space | rendered `loop:space` (-19 dB; half that until the great hole wakes at 0.44 of the chapter, `DEEP_SPACE_BEATS.hole[0]`) | open |
| From the hole's run-in to the horizon | Space's bed, and the hole's tone: `loop:hole-body` (-9 dB) with its share of the sky the hole covers, `loop:hole-upper` (-14 dB) from 15 % of it, through a low-pass from 220 Hz to 1.1 kHz | sinks: 0.8 muffle once the hole covers 70 % |
| The fold | rendered `loop:fold` (-17 dB), coming in as the fold opens while the hole's tone goes | open |
| Urban Encore | `urban-encore.mp3` (-8 dB) and rendered `loop:city-hum` (-28 dB) | open |

Levels in dB are the layer's gain before the effects volume. The effects bus's limiter adds about
4.4 dB to anything under its threshold, so a layer reads at its file's loudness + its dB + 4.4.
The chapter songs measure -11.8 to -16.3 LUFS. With music and effects at full (round two), each
bed is 10-11 dB under its song, and through a laptop model (a 24 dB/oct high-pass at 200 Hz) at
least 5 dB under it: a bass-heavy song loses more there than a bed does, so Earth Core's lava sits
14 dB under Cinder Drift on headphones to be 5 under it on a laptop. Space's near-silence is 17 dB
under Galaxy (23 before the wake), the fold's hum 12 under its song, the city's hum 20. At full,
the hole's two layers are together about 2 dB under the muffled Black Hole song, on headphones and
on a laptop. A seam's swell is 4-10 dB under the song it leads into and the launch bloom 4-10 under
its chapter's (`ODYSSEY_ONE_SHOT_DB`). `measure-mix.mjs` (the session's scratchpad recipe: each
song and layer through ffmpeg's `ebur128`, full and through the laptop model) made these numbers.
They are second settings: the owner listens again.

## How it works

| Module | Does |
|---|---|
| `src/rendering/odyssey/composition/odyssey-sound-mix.js` | A pure function of where the eye is: the eye's progress, the live chapter positions, the chapters' blend weights and the eye's height. Returns the beds' levels, the hole's tone and the music's muffle. The beds follow the chapters' own crossfade (`getBlendState().weights`), except the sea's two chapters, which split at the eye's height (`ODYSSEY_SEA_LEVEL`); the hole's size is the black-hole fall's own angle (`resolveBlackHoleFall().alpha`), taken as its share of the sky (solid angle) from its resting size to the horizon's. |
| `src/audio/odyssey-journey-audio.js` | `OdysseyJourneyAudio` plays the mix on the sound manager's effects bus: one gain per layer under a master gain, the hole's two layers through their low-pass. It loads only what lies near the eye's chapter (its beds, the neighbours', the seams on either side, its launch bloom, and the hole's tone from Space to the fold), stops a layer silent for 4 s, and lets go of what has not been wanted for 20 s. Recorded beds are decoded at 24 kHz (they hold nothing above about 4 kHz; it halves their memory) and made seamless (`seamlessLoop`: the head crossfaded into the tail, so the MP3's padding sinks into the fade). The muffle goes through `SoundManager.setMusicMuffle`, which Infinity's ascent also uses. |
| `src/audio/odyssey-sounds.js` (+ `.worker.js`) | The synthesised sounds, rendered off the page's thread at 16 kHz on the launch sounds' swell engine (`launch-sounds.js`: the drone of detuned voice pairs, the room, the soft finish; the launch sounds themselves are unchanged, byte for byte): five seam swells, eight launch blooms, five seamless loops (every tone and breath a whole number of turns in 16 s, rendered after a 10 s pre-roll that fills the room). Each swell and bloom carries a presence: the same swell on the first octave of its root at or above 200 Hz, centred, at 0.7 of its level, which takes what a laptop loses of it from 10-24 dB to 6-12. |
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

Seven beds are ElevenLabs sound generations (`eleven_text_to_sound_v2`, looping: 22 s in the first
round, 30 s in the second), chosen by measurement from several takes each and shaped for the game,
then levelled to -22 LUFS and encoded as 128 kbit/s MP3 (330-480 KB each) in
`public/assets/audio/odyssey/`. Round two's takes also pass a gentle limiter (peaks at most -8
dBFS), so a lava pop or a passing car stays clear of the effects bus's own limiter at the louder
levels:

| Bed | Prompt | Shaping |
|---|---|---|
| earth-core (round two) | "A vast lava lake deep inside the earth: thick molten rock slowly bubbling and gurgling, soft crackles of cooling crust, the warm roar of intense heat filling a huge cavern, constant and steady. Continuous ambience. No explosions, no voices, no music." (third take: half its sound at 400 Hz-1 kHz, steady within 3 dB) | 40 Hz to 6 kHz |
| earth-core-rumble (round one's earth-core) | "A steady, even, soft rumble deep inside the earth: slow molten rock moving far below in a vast dark cavern, a warm distant murmur of heat, constant and unchanging. Continuous quiet ambience only. No surges, no cracks, no explosions, no hiss, no voices, no music." | high-pass 25 Hz, low-pass 300 Hz (24 dB/oct, which removes an 800 Hz artefact tone), harmonics of its 40-120 Hz band added at 140-420 Hz |
| deep-ocean | "Underwater ambience deep in a calm ocean: a soft, muffled, steady hush of water heard from below the surface, the gentle slow movement of the sea, constant and even. Continuous quiet ambience only. No bubbles, no whale calls, no clicks, no voices, no music." | 30 Hz to 1 kHz |
| surface-world (round two) | "Calm sea surf on a quiet island shore: slow waves washing in and drawing back over sand and small pebbles, a soft steady rhythm of the ocean, clear and close. Continuous ambience. No birds, no seagulls, no people, no voices, no music." (third take: a wave about every 5 s, the most even of six) | 60 Hz to 10 kHz |
| mountains | "Soft wind over a high mountain ridge, gusting gently and steadily, cold clear air blowing past rocks, even and continuous. Continuous quiet ambience only. No whistling, no howling, no storm, no voices, no music." (third take; its first 1.6 s, where it bumped, trimmed) | 50 Hz to 2.6 kHz |
| sky-drift | "A steady, gentle rush of cold wind in a vast open sky, smooth and even, a constant airflow heard up close. Continuous ambience. No whistling, no howling, no gusts, no voices, no music." | 200 Hz to 2.2 kHz |
| urban-encore (round two) | A city at night in light rain, seen from high above: steady soft rainfall, the distant hum of traffic, far-off cars passing slowly on wet streets, calm and atmospheric; continuous; no thunder, sirens, horns, voices, footsteps or music. (Paraphrased: the prompt as sent opened with a two-word name for a city at night that the IP gate blocks, as another game's setting; the batch's jobs file holds it. Second take: the only one of six both even across the spectrum and free of artefact tones) | 50 Hz to 10 kHz |

Each take was measured before it was chosen: loudness and its range (no surges), its spectrum (no
tonal artefacts, nothing bright), left/right correlation, and transients.

## Traps met

- **Laptops play nothing under about 200 Hz.** A bed or a swell that reads well on headphones can
  be silent on the speakers most players have: round one's Earth Core bed and Space's loop lost 22
  and 29 dB through a small-speaker model, and the deep swells 10-24. Measure every layer full band
  and through a 200 Hz high-pass, against its song measured the same way: a bass-heavy song loses
  more than a mid-heavy bed, so the bed can end up louder than the song on a laptop.
- **"Quiet" in a prompt, and a hard low-pass, make a dull bed.** Ask for an ordinary ambience and
  set its level in the mix; filter lightly. The surf's 2.4 kHz low-pass (24 dB/oct) took out the
  fizz of the foam drawing back, which is most of what makes surf sound like surf.
- **Rain prompts tend to come back as hiss.** Two of the three "rain on metal and glass" takes put
  77-87 % of their energy above 8 kHz; asking for a city at night in light rain gave a take with
  the traffic and the rain in balance.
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

- The owner's second listen: the levels are second settings, Earth Core, the surf and the city are
  new takes, and the swells carry their presence.
- Judgement calls made while building, for the owner: the five remaining seam stingers became
  swells; the level's reveal no longer plays the level-up chime (the launch bloom carries it); the
  in-level Ready and Go cue and the goal's level-up sound are unchanged.
