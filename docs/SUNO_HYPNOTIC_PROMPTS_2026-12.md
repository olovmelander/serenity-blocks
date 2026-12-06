# Suno prompts: a hypnotic song for every theme

Date: 2026-12-06. One instrumental Suno prompt for each of the 63 themes, plus Abyme (still in
test), written from what each world shows today (its theme module, its living pass) and from
measurements of the songs the game ships. **This file comes first for every new take.**
[SUNO_PLACEHOLDER_PROMPTS_2026-10.md](SUNO_PLACEHOLDER_PROMPTS_2026-10.md) and
[SUNO_AMBIENT_TECHNO_PROMPTS_2026-12.md](SUNO_AMBIENT_TECHNO_PROMPTS_2026-12.md) stay as the record
of what the songs in the game were made from.

**Status (2026-12-06):** 18 songs from this file are in the game, among them the three themes that
had no song of their own. See *Recorded 2026-12-06*.

## The brief

The owner, 2026-12-06: the songs should be instrumental and deep, and get you into a state of flow:
"almost hypnotizing", with "deep bass, not too fast, good flow", music that gets you "mesmerized and
hypnotized and into kind of trance", and the right feeling for each theme.

This builds on what earlier takes taught. From the calm brief (2026-11-04), the floor carries over: a
warm sub-bass felt in the whole body, a dark top end, no build and no drop. From the ambient techno
set (2026-12-01), the soft kick under the pads carries over where a world wants a groove. What is
new is a **motor** in every song: one repeating figure that starts early and never stops.

## What makes these songs hypnotic

1. **A motor.** Flow comes from a figure that repeats and keeps on repeating: a slow arpeggio, a
   plucked pattern, a drum loop, a throbbing bass. Each world gets its motor from something that
   moves in it. In Koi Pond a koto pattern circles like the koi. In Lunara two arpeggios orbit each
   other three against two, like the twin moons. Sunbraid has three arpeggios of different lengths
   that braid like its three suns. Cosmic Noir has a synth sweep once a bar, like the lighthouse
   beam. In Abyme one falling figure plays at once at several speeds, as the scales replay the
   board "later and slower".
2. **The same floor everywhere:** *a warm deep sub-bass felt in the whole body*, and a dark top
   (*warm low-pass filtered mix* or *dark rounded mix*). The takes the owner kept have little above
   2 kHz (see *The audit*).
3. **No arc.** *Slowly evolving, steady from start to finish*: change comes only as a filter
   opening or a layer fading in and out. Build-up, drop, climax and trailer music are in every
   Exclude box. In the game a song runs straight into the next one, and an Odyssey level repeats
   its own song, so a surge in the middle pulls the eye off the board.
4. **Under 100 BPM, in three lanes** (below). In a beatless song the motor keeps time, so the song
   still flows.
5. **One identity per world:** its place in a few words, one lead instrument played low, its field
   recording, its own key. That is how 64 songs on one floor stay different from each other.
6. **The words.** *Hypnotic*, *mesmerizing*, *slowly evolving* and *steady* go in. The word *trance*
   goes in the Exclude box even though a trance state is the goal, because as a genre it pulls
   Suno toward 138 BPM supersaw dance music. *Epic, cinematic, massive, huge, heavy, ominous,
   tension* and *drop* stay out, because they ask for trailer drums and brass. Nothing in a Style
   box is a "no": anything unwanted goes in Exclude only.

## The three lanes

| Lane | Tempo | What keeps time | Themes |
| --- | --- | --- | --- |
| **Drift** | 52–72 BPM | no drums: the motor alone (an arpeggio, a plucked or piano pattern, a throbbing bass, struck bowls) | Abyme, Aurora, Black Hole, Chromatic Impasto, Crystal Cave, Galaxy, Geode, Golden Forest, High Coast, Ice Temple, Kaleidosonic, Koi Pond, Lunara, Nimbus Veil, Parhelion, Rainbow Terraces, Sakura Twilight, Serenity Warp, Solar Eclipse, Spring, Star Cradle, Starlight, Stellar Drift, Stillwater, Summer, Sunbraid, Vesper Chrysalis, Winter |
| **Heartbeat** | 60–78 BPM | a soft muffled kick, a frame or hand drum, or a steady pulse, like a slow heart, under the motor | Aether Tides, Astral Weave, Bioluminescence, Blood Moon, Cosmic Noir, Fall, Fluid Dreams, Forest, Gold Helix, Grainfields, Halcyon Apex, Himalayan Peak, Luminous Tides, Moonlit Greenhouse, Neon Quarter, Ocean, Painted Ages, Pyrestorm, Rainbark, Shifting Sands, Sunfall, Sunset, Supernova, Thermal Bloom, Verdant Hills, Waves, Wolfhour |
| **Deep groove** | 76–98 BPM | ambient or dub techno: a soft rounded kick far under the pads, no hats or claps | Chromadelic Highway, Cinder Drift, Murmuration, Neon Dusk, Stellar Velocity, Synthwave Sunset, Tornado, Void Ember, Voltage Storm |

Nothing is above 98 BPM: a 112–120 BPM set failed before, as too fast and too bright. Tornado and
Voltage Storm keep their 2026-12-01 ambient techno prompts, brought down to 96 and 98 BPM (from 100
and 104).

## How to use

1. Suno → **Create** → **Custom**, newest model in the picker, **Instrumental** on.
2. **Title:** the song title under the theme's heading (`Song:`). The game builds a song's save
   key from its title, so keeping the title means nothing has to be migrated.
3. **Style of Music:** paste the *Style* block. **Exclude styles** (under More options / Advanced):
   paste the *Exclude* block.
4. **Sliders, if your version has them:** about 70 % *Style Influence* and 30 % *Weirdness* to
   start. If you see a *Variety* control, keep it low. These numbers come from community guides,
   not from Suno.
5. *Optional, to hold the shape:* turn Instrumental off and paste these tags as the lyrics (vocals
   stay excluded). If a take comes back with a voice anyway, turn Instrumental back on and leave
   the tags out.

```
[Intro: deep sub-bass drone, the pattern fades in]
[Flow]
[Flow: one layer changes]
[Flow]
[Outro: the pattern fades, the drone alone]
```

**Choosing a take:**
- 3–5 minutes, ending in a fade, not a stop.
- The motor is there within the first 20 seconds and never stops. Nothing gets suddenly louder,
  and the pulse never drops out and comes back.
- You notice the bass before anything bright. Judge on headphones or a subwoofer, not laptop
  speakers.
- If takes come back too busy, lower the BPM by 6–8. If they come back too bright, add *muffled*
  to the mix words and raise Style Influence.
- To check a take against the songs that were kept, measure it
  (`python scripts/measure-songs.py <ffmpeg> <file or folder>`, see *The audit*). The kept takes sit at
  -29 dB or darker above 2 kHz, with a deep sub-bass and no swell.

## Recorded 2026-12-06

18 songs were recorded from this file and are in the game:
- **The three that had no song:** Tornado, Voltage Storm and Void Ember. No theme plays Blood Moon's song now.
- **Forest:** the first song a new player hears.
- **14 replaced takes:** Astral Weave, Chromatic Impasto, Crystal Cave, Fluid Dreams, Geode, Halcyon
  Apex, Lunara, Murmuration, Neon Dusk, Parhelion, Rainbark, Starlight, Sunbraid and Vesper Chrysalis.

The takes they replaced, and five older recordings no theme used, are in `old-songs/2026-12-06/`
(see `old-songs/README.md`). Since that day every song file is named after its theme id
(`forest.mp3`, `geode.mp3`, `parhelion.mp3`), and every song has its theme's name as the game
shows it: Echoes of the Soul became Forest, Ocean Deep became Ocean, Geode Crystalline became
Geode and Ethereal Echoes became Parhelion. Saved song choices carry over.
The audit below describes the songs as they were before.

| Theme | Song | Length | Top (dB > 2 kHz) | Bass (dB) | Shape | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| Astral Weave | Astral Weave | 4:03 | -29 | -3.1 | steady | fits |
| Chromatic Impasto | Chromatic Impasto | 3:40 | -43 | -5.8 | steady, fades out | fits |
| Crystal Cave | Crystal Cave | 3:53 | -46 | -4.1 | steady, fades out | fits |
| Fluid Dreams | Fluid Dreams | 4:39 | -27 | -4.3 | steady | fits |
| Forest | Forest | 3:50 | -38 | -5.6 | steady | fits (no longer loops every 1:48) |
| Geode | Geode | 3:40 | -44 | **-9.2** | steady | close (thin bass) |
| Halcyon Apex | Halcyon Apex | 3:30 | -41 | -5.0 | steady | fits |
| Lunara | Lunara | 3:38 | -37 | -4.4 | steady | fits |
| Murmuration | Murmuration | 3:49 | -35 | -2.6 | steady | fits |
| Neon Dusk | Neon Dusk | 3:33 | **-21** | -3.9 | steady | **still bright** |
| Parhelion | Parhelion | 3:49 | -29 | -1.8 | steady | fits |
| Rainbark | Rainbark | 4:37 | -29 | -4.1 | quiet first minute, then steady | fits |
| Starlight | Starlight | 3:45 | -36 | -4.1 | steady | fits |
| Sunbraid | Sunbraid | 3:32 | -35 | -2.9 | steady | fits |
| Tornado | Tornado | 4:18 | -35 | -2.8 | one 6 dB dip near 2:45 | close |
| Vesper Chrysalis | Vesper Chrysalis | 3:34 | -42 | -3.1 | steady | fits |
| Void Ember | Void Ember | 3:48 | -38 | -2.5 | steady | fits |
| Voltage Storm | Voltage Storm | 4:24 | -34 | -1.5 | one 4 dB dip near 2:45 | fits |

**Left to re-record after 2026-12-06:** Abyme, when it lands; Neon Quarter (thin bass, a swell);
Wolfhour, Black Hole and Supernova (the brightest); Blood Moon (quiet for two minutes); Neon Dusk
(the new take is still bright); then the other bright ones from the list below: Spring, Himalayan
Peak, Solar Eclipse, Serenity Warp, Galaxy, Waves, High Coast, Pyrestorm, Star Cradle and Painted Ages.

## The audit: the songs in the game before 2026-12-06

**Method.** Every file in `public/assets/music/` was decoded to mono and measured with
`scripts/measure-songs.py`. The measures are: share of energy above 2 kHz (*top*), share below 60 Hz
(*bass*), loudness range, and loudness over the song in 15-second steps (*shape*). The owner's
approved takes give the yardstick: Astral Weave and Gold Helix's song at -31 and -29 dB above 2 kHz,
Winter, Verdant Hills, Vesper Chrysalis and Chromatic Impasto at -31 to -44 dB, all with a deep
sub-bass and a steady shape. Numbers can't hear melody or mood, so the ear decides. What they show
is which songs sit far from the sound the owner has chosen so far.

**Where to start re-recording:**
1. **No song yet:** Tornado, Voltage Storm, Void Ember (they play Blood Moon's recording), and Abyme
   when it lands.
2. **Forest (*Echoes of the Soul*).** It is 1:48 long and it is the only song a new player owns,
   so it repeats every 1:48 until a second song is collected. This is the first impression of the
   game's sound.
3. **Neon Quarter.** It has the thinnest bass in the game, about 11 dB below any other song under
   60 Hz, and it swells about 5 dB in the middle.
4. **The brightest five:** Wolfhour, Geode, Black Hole, Murmuration, Supernova, at -15 to -17 dB
   above 2 kHz. Black Hole also has three quiet stretches: its intro and two drop-outs.
5. **Thin bass:** Starlight, Sunbraid (which is also only 2:28).
6. **Blood Moon.** It is quiet for its first two minutes, then about 8 dB louder.
7. **The other bright ones** (-18 to -22 dB): Spring, Rainbark, Neon Dusk, Himalayan Peak, Crystal
   Cave, Solar Eclipse, Serenity Warp, Galaxy, Waves, High Coast, Lunara, Pyrestorm, Star Cradle,
   Fluid Dreams, Painted Ages.

The 23 songs marked *fits* already sound like the takes the owner kept. Their prompts below are
for a new take only, if wanted.

| Theme | Song | Length | Top (dB > 2 kHz) | Bass | Shape | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| Abyme | (none yet) | | | | | **record** |
| Aether Tides | Aether Tides | 4:49 | -43 | deep | steady | fits |
| Astral Weave | Astral Weave | 3:34 | -31 | deep | steady | fits (approved) |
| Aurora | Aurora | 5:40 | -22 | deep | steady | close |
| Bioluminescence | Bioluminescence | 4:39 | -23 | deep | steady | close |
| Black Hole | Black Hole | 6:49 | **-16** | deep | quiet intro, two drop-outs | **far** |
| Blood Moon | Blood Moon | 6:23 | -24 | deep | quiet 2 min, then +8 dB | **far** |
| Chromadelic Highway | Chromadelic Highway | 3:48 | -26 | deep | steady | close |
| Chromatic Impasto | Chromatic Impasto | 3:28 | -44 | deep | steady | fits (approved) |
| Cinder Drift | Cinder Drift | 6:00 | -36 | deep | steady | fits |
| Cosmic Noir | Cosmic Noir | 5:55 | -30 | deep | dips up to 4 dB | close |
| Crystal Cave | Crystal Cave | 2:56 | **-19** | deep | steady | **far** |
| Fall | Fall | 2:25 | -38 | deep | steady | fits (short) |
| Fluid Dreams | Fluid Dreams | 5:05 | **-22** | deep | steady | **far** |
| Forest | Echoes of the Soul | **1:48** | -27 | deep | steady | **close, but loops** |
| Galaxy | Galaxy | 7:40 | **-20** | deep | steady | **far** |
| Geode | Geode Crystalline | 5:40 | **-16** | some | steady | **far** |
| Gold Helix | (the theme's own name) | 3:29 | -29 | deep | steady | fits (approved) |
| Golden Forest | Golden Forest | 3:29 | -34 | some | steady | fits |
| Grainfields | Grainfields | 5:34 | -24 | deep | steady | close |
| Halcyon Apex | Halcyon Apex | 3:28 | -46 | some | steady | fits |
| High Coast | High Coast | 3:34 | **-21** | deep | steady | **far** |
| Himalayan Peak | Himalayan Peak | 8:00 | **-19** | deep | steady | **far** |
| Ice Temple | Ice Temple | 4:18 | -30 | deep | steady | fits |
| Kaleidosonic | Kaleidosonic | 3:54 | -42 | deep | steady | fits |
| Koi Pond | Koi Pond | 3:24 | -40 | deep | steady | fits |
| Lunara | Lunara | 4:13 | **-21** | deep | steady | **far** |
| Luminous Tides | Luminous Tides | 3:44 | -35 | deep | steady | fits |
| Moonlit Greenhouse | Moonlit Greenhouse | 3:52 | -28 | deep | steady | fits |
| Murmuration | Murmuration | 5:43 | **-16** | some | steady | **far** |
| Neon Dusk | Neon Dusk | 5:56 | **-18** | deep | steady | **far** |
| Neon Quarter | Neon Quarter | 4:40 | -63 | **thin** | swells +5 dB mid-song | **far** |
| Nimbus Veil | Nimbus Veil | 3:39 | -30 | deep | steady | fits |
| Ocean | Ocean Deep | 4:47 | -28 | some | steady | close |
| Painted Ages | Painted Ages | 3:35 | **-22** | deep | steady | **far** |
| Parhelion | Ethereal Echoes | 4:00 | -47 | deep | drops out near the end | close |
| Pyrestorm | Pyrestorm | 3:24 | **-21** | deep | steady | **far** |
| Rainbark | Rainbark | 8:00 | **-18** | deep | steady | **far** |
| Rainbow Terraces | Rainbow Terraces | 3:30 | -28 | deep | steady | close |
| Sakura Twilight | Sakura Twilight | 3:40 | -29 | deep | steady | fits |
| Serenity Warp | Serenity Warp | 3:34 | **-20** | deep | steady | **far** |
| Shifting Sands | Shifting Sands | 8:40 | -33 | deep | dips up to 6 dB | close |
| Solar Eclipse | Solar Eclipse | 3:35 | **-20** | deep | steady | **far** |
| Spring | Spring | 6:19 | **-18** | some | steady | **far** |
| Star Cradle | Star Cradle | 4:20 | **-22** | deep | steady | **far** |
| Starlight | Starlight | 3:31 | -32 | **thin** | steady | **far** |
| Stellar Drift | Stellar Drift | 6:58 | -55 | deep | steady | fits |
| Stellar Velocity | Stellar Velocity | 3:29 | -27 | deep | steady | close |
| Stillwater | Stillwater | 5:37 | -37 | some | slow 7 dB build | close |
| Summer | Summer | 3:18 | -29 | deep | steady | fits |
| Sunbraid | Sunbraid | 2:28 | -31 | **thin** | steady | **far** |
| Sunfall | Sunfall | 3:38 | -24 | deep | steady | close |
| Sunset | Sunset | 3:24 | -44 | deep | steady | fits |
| Supernova | Supernova | 3:45 | **-17** | deep | steady | **far** |
| Synthwave Sunset | Synthwave Sunset | 3:54 | -29 | deep | steady | fits |
| Thermal Bloom | Thermal Bloom | 3:48 | -39 | deep | steady | fits |
| Tornado | (placeholder) | | | | | **record** |
| Verdant Hills | Verdant Hills | 4:03 | -35 | deep | steady | fits (approved) |
| Vesper Chrysalis | Vesper Chrysalis | 3:24 | -42 | deep | steady | fits (approved) |
| Void Ember | (placeholder) | | | | | **record** |
| Voltage Storm | (placeholder) | | | | | **record** |
| Waves | Waves | 4:50 | **-20** | deep | steady | **far** |
| Winter | Winter | 3:39 | -32 | deep | steady | fits (approved) |
| Wolfhour | Wolfhour | 4:34 | **-15** | deep | steady | **far** |

*Top* and *bass* are the energy above 2 kHz and below 60 Hz as a share of the whole song's energy.
*Deep* bass is -6 dB or more, *some* is -6 to -9 dB, *thin* is below -9 dB. A *steady* shape stays within about 3 dB from one 15-second step to the
next.

---

## Abyme
`abyme` · the board carved in black stone at every scale; the view sinks for ever into one cell,
and each larger scale replays the play later and slower. Song: **Abyme**.
**Lane:** drift, 52 BPM · **Motor:** one falling figure played at once at several speeds, each
voice lower and slower (the scales replaying the board) · **Now:** not in the game yet.

**Style**
```
holy minimalism, deep minimal ambient, instrumental, 52 BPM, G-sharp minor, hypnotic and still, sinking for ever through carved black stone, a warm deep sub-bass drone felt in the whole body, one slow descending figure played at once at several speeds, each voice lower and slower than the one before, soft felted low piano and a distant pipe organ, a low tone that keeps falling and never arrives, polished cavernous reverb, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror, brass
```

## Aether Tides
`aether-tides` · a river of glowing gas between the Tide Star and its companion, a real fluid
the board pours light into; tides, a maelstrom, a palette every hundred seconds. Song: **Aether Tides**.
**Lane:** heartbeat, 72 BPM · **Motor:** a liquid sub-bass line that ebbs and flows on an
eight-bar tide · **Now:** fits.

**Style**
```
cosmic ambient dub, deep psybient, instrumental, 72 BPM, F minor, hypnotic and flowing, a river of glowing gas crossing deep space between two stars, a warm deep sub-bass line that ebbs and flows on an eight-bar tide, felt in the whole body, a soft muffled kick far under the pads, slow dub echoes that pour out and drain away, warm low synth swells rising like gas into the light, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, psytrance, dubstep, reggae
```

## Astral Weave
`astral-weave` · a great string-art loom hangs in a river of nebula; each clear weaves a petal and
warms the weave from pearl to gold. Song: **Astral Weave**.
**Lane:** heartbeat, 72 BPM · **Motor:** interlocking harp and plucked-string patterns, one thread
at a time · **Now:** fits, approved. The prompt keeps what made it right; use it only for a new take.

**Style**
```
celestial minimalist ambient, instrumental, 72 BPM, D major, hypnotic and serene, a great string-art loom hanging in a river of nebula, interlocking low harp and plucked-string patterns weaving like threads on a loom, repeating and shifting one thread at a time, a warm deep sub-bass felt in the whole body, slow pearl synth pads warming into golden swells, soft low kalimba glints, wide stereo, spacious uncluttered mix, slowly evolving, steady from start to finish
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, heavy drums, distorted guitar, build-up, drop, climax, trailer music, trance, EDM, fast tempo, upbeat
```

## Aurora
`aurora` · auroral curtains over snow peaks and a lake that mirrors them; six hours, a form of
its own for every event, a streak of clears winds it into a storm. Song: **Aurora**.
**Lane:** drift, 62 BPM · **Motor:** two low arpeggios drifting in and out of phase, like curtains
folding over each other · **Now:** close (-22 dB top).

**Style**
```
arctic sky ambient, slow-phasing minimalism, instrumental, 62 BPM, B minor, hypnotic and mesmerizing, northern lights folding over snow peaks and a mirror lake, a warm deep sub-bass drone felt in the whole body, two slow low synth arpeggios drifting in and out of phase like curtains folding over each other, a low glassy synth that bends slowly between two notes, soft bowed strings far away, still cold air and a faint crackle over the lake, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror
```

## Bioluminescence
`bioluminescence` · a grotto that makes its own light: glowing mushrooms round a still pool,
glow-worms on the vault, plankton waves, the elder mushroom's Great Bloom. Song: **Bioluminescence**.
**Lane:** heartbeat, 68 BPM · **Motor:** a slow throbbing sub-bass pulse, like something alive
glowing · **Now:** close (-23 dB top).

**Style**
```
glowing grotto ambient, deep dub, instrumental, 68 BPM, G-sharp minor, hypnotic and calm, a cavern that makes its own light round a still pool, a slow throbbing sub-bass pulse like a living glow, felt in the whole body, a soft muffled kick far under the water, soft low synth plucks that echo away into long dub delays, warm pads that light and fade like mushroom caps, water dripping into a still pool, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, dubstep, reggae
```

## Black Hole
`black-hole` · a ray-traced black hole behind the board: every piece is drawn off it as a stream
and swallowed, clears send pressure waves through the disk, a streak fires its jets. Song: **Black Hole**.
**Lane:** drift, 56 BPM · **Motor:** a low arpeggio that stretches and slows like tape winding
down, then starts again · **Now:** far (-16 dB top; a quiet intro and two drop-outs).

**Style**
```
deep space drone, slow gravitational ambient, instrumental, 56 BPM, C minor, hypnotic and mesmerizing, a black hole drawing a disk of light around itself, a slow deep sub-bass pulse felt in the chest that pulls every sound inward, a looping low synth arpeggio that slowly stretches and slows like tape winding down and then starts again, a soft low organ drone at the horizon, vast reverb, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror, dubstep, wobble bass
```

## Blood Moon
`blood-moon` · a blood-red eclipsed moon, wine-dark nebulae, crimson stars, floating lunar embers
and cirrus in the wind. Song: **Blood Moon** (also what a theme without a song plays).
**Lane:** heartbeat, 66 BPM · **Motor:** a deep sub-bass heartbeat with low tremolo strings
pulsing in time · **Now:** far (quiet for two minutes, then about 8 dB louder).

**Style**
```
deep lunar ambient, slow dub, instrumental, 66 BPM, C-sharp minor, hypnotic and smouldering, a blood-red eclipsed moon in a wine-dark sky, a deep slow sub-bass heartbeat felt in the whole body, soft low tremolo strings pulsing in time, a low bowed cello melody that returns in a slow loop, warm crimson pads, faint ember crackle and night wind, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror, gothic metal
```

## Chromadelic Highway
`chromadelic-highway` · a prism-glass rainbow highway through a neon cosmos, past a banded gas
giant, a ringed ice giant and a blazing binary; five sectors on their own clock. Song: **Chromadelic Highway**.
**Lane:** deep groove, 90 BPM · **Motor:** a motorik pulse slowed right down, the bass in steady
eighths · **Now:** close (-26 dB top).

**Style**
```
cosmic ambient techno, slow motorik, instrumental, 90 BPM, E minor, hypnotic, unhurried forward motion, a prism-glass highway through a neon cosmos past ringed planets, a soft rounded kick on every beat, a sequenced analog bass in steady eighth notes, felt in the whole body, slow detuned analog drones that change colour every few bars, low filtered swells passing like distant lights, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, claps, snare, breakbeat, acid, hard techno, industrial, rave, trance, EDM, build-up, drop, climax, trailer music, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, synthwave, outrun, psytrance
```

## Chromatic Impasto
`chromatic-impasto` · one thick oil canvas under a low studio lamp; the board paints it stroke by
stroke, and the periods turn by the clock. Song: **Chromatic Impasto**.
**Lane:** drift, 58 BPM · **Motor:** felted low piano chords that come back in a slow cycle ·
**Now:** fits, approved. This is the 11-04 prompt with the chords made the motor; use it only for
a new take.

**Style**
```
deep studio ambient, instrumental, 58 BPM, F minor, hypnotic and intimate, a quiet painter's studio at night under one warm lamp, a warm deep sub-bass drone felt in the whole body, soft felted low piano chords returning in a slow cycle and left to ring and blur, slow bowed cello held long and low, tape-saturated pads smearing into each other like wet oil paint, faint brush on canvas and room tone, unhurried and warm, steady from start to finish
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, glitch, jazz
```

## Cinder Drift
`cinder-drift` · a magma chamber of basalt columns, more hanging from the roof like organ pipes; a
lava lake under a crust of drifting plates, a fall of lava, one cold shaft of night. Song: **Cinder Drift**.
**Lane:** deep groove, 88 BPM · **Motor:** a soft kick like magma pulsing, under a rolling sub-bass ·
**Now:** fits.

**Style**
```
volcanic ambient techno, deep minimal, instrumental, 88 BPM, G minor, hypnotic and smouldering, a lava lake under a drifting crust in a hall of basalt columns, a soft muffled kick like magma pulsing, a slow rolling sub-bass line felt in the whole body, deep organ-pipe drones as if the columns were sounding, slow molten pads, lava bubbling and the crust cracking softly, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, claps, snare, breakbeat, acid, hard techno, industrial, rave, trance, EDM, build-up, drop, climax, trailer music, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, metal, dubstep
```

## Cosmic Noir
`cosmic-noir` · a black-and-white film: a lighthouse on a wet skerry, a pulsar turning in the
lantern room, beams through the slats, rollers breaking on the rock, five acts of weather.
Song: **Cosmic Noir**.
**Lane:** heartbeat, 70 BPM · **Motor:** a four-note walking upright-bass loop, and a synth sweep
once a bar like the beam turning · **Now:** close (swells about ±4 dB).

**Style**
```
noir ambient, slow dub, instrumental, 70 BPM, C minor, hypnotic and smoky, a black-and-white night at a lighthouse in the night sea, a slow walking upright bass loop of four notes, a warm deep sub-bass under it felt in the whole body, a soft muffled kick, a low synth sweep once a bar like the lighthouse beam turning, a sparse low breathy tenor saxophone far off in the fog, long waves breaking on rock, a distant foghorn, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, smooth jazz, swing, big band
```

## Crystal Cave
`crystal-cave` · a hall of light-bearing crystals over a still pool; glow-worms on the vault, a
hum whose standing bands climb as play heats, the hall singing at fever. Song: **Crystal Cave**.
**Lane:** drift, 62 BPM · **Motor:** water drips falling in a steady repeating pattern, and a hum
that swells like breathing · **Now:** far (-19 dB top).

**Style**
```
resonant cave ambient, minimal, instrumental, 62 BPM, B minor, hypnotic and still, a hall of glowing crystals over a still pool, a deep resonant hum that swells and settles like breathing, a warm deep sub-bass felt in the whole body, slow water drips falling in a steady repeating pattern and echoing off stone, low bowed crystal tones ringing out of step with each other, soft deep pads, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror
```

## Fall
`fall` · an enchanted autumn grove; a low sun through an old maple and oak, leaves drifting down,
a harvest-moon night, a squirrel at its rounds. Song: **Fall**.
**Lane:** heartbeat, 66 BPM · **Motor:** a fingerpicked low nylon-guitar pattern that shifts one
note at a time · **Now:** fits, but only 2:25 long.

**Style**
```
autumn folk ambient, organic downtempo, instrumental, 66 BPM, A minor, hypnotic and warm, an old grove at dusk with leaves drifting down through low sun, a slow fingerpicked low nylon guitar pattern that loops and shifts one note at a time, a warm deep sub-bass felt in the whole body, a soft muffled kick like a slow heartbeat, slow cello drones, rustling leaves and creaking boughs, melancholic and cosy, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, folk song, country
```

## Fluid Dreams
`fluid-dreams` · a sea of liquid light at violet dusk; the Great Drop hangs on a thread of liquid,
ink drifts through the sky, drops merge and pinch off. Song: **Fluid Dreams**.
**Lane:** heartbeat, 74 BPM · **Motor:** a liquid low synth pulse bouncing slowly like heavy drops ·
**Now:** far (-22 dB top).

**Style**
```
liquid dream ambient, slow psybient, instrumental, 74 BPM, E-flat minor, hypnotic and dreamy, a sea of liquid light at violet dusk, a liquid low synth pulse bouncing like big slow drops, a warm deep sub-bass that bends and merges, felt in the whole body, a soft muffled kick, slowly bending low pads like ink spreading in water, deep water drops and slow bubbles, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, psytrance, dubstep, wobble bass, glitch
```

## Forest
`forest` · the old wood on a firefly night: spruce, pine and birch along a moonlit ride, an owl,
foxfire on the stumps, five airs. The starter theme. Song: **Forest**.
**Lane:** heartbeat, 64 BPM · **Motor:** a five-note felted piano figure that loops and shifts one
note at a time · **Now:** close, but 1:48 long and the only song a new player owns, so it repeats.
Aim for 4–5 minutes.

**Style**
```
deep forest night ambient, organic downtempo, instrumental, 64 BPM, D minor, hypnotic and welcoming, an old wood on a moonlit night with fireflies, a warm deep sub-bass felt in the whole body, a soft muffled kick like a slow heartbeat, a felted low piano figure of five notes that loops and shifts one note at a time, a breathy low wooden flute calling far away like an owl, night wind in spruce and pine, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, folk song, horror
```

## Galaxy
`galaxy` · a grand spiral leaning back behind the board, its nucleus left of the card, a companion
spiral far off; nurseries ignite, arms pulse, five airs. Song: **Galaxy**.
**Lane:** drift, 72 BPM · **Motor:** an analog sequencer pattern circling like the spiral arms ·
**Now:** far (-20 dB top).

**Style**
```
Berlin school space ambient, kosmische, instrumental, 72 BPM, A minor, hypnotic and vast, a spiral galaxy turning slowly in the deep sky, a slow analog sequencer pattern circling like the spiral arms, its warm filter opening and closing over minutes, a deep pulsing sub-bass on every beat felt in the whole body, long low analog lead tones, soft glowing pads, vast reverb, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, synthwave, arcade
```

## Geode
`geode` · inside a great hollow geode: a warm agate heart at the far end, druzy in every jewel
colour, crystal clusters that ring and keep light; the minerals turn by the clock.
Song: **Geode**.
**Lane:** drift, 70 BPM · **Motor:** low marimba and vibraphone interlocking, one note changing at a
time · **Now:** far (-16 dB top, one of the five brightest).

**Style**
```
crystalline minimalism, mallet ambient, instrumental, 70 BPM, E minor, hypnotic and glowing, inside a great hollow geode with a warm agate heart, low marimba and low vibraphone with soft felted mallets interlocking in a steady pulse, the pattern shifting one note at a time, a warm deep sub-bass felt in the whole body, warm amber pads behind the stone, a faint cave hum, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, jazz
```

## Gold Helix
A dark hall over still black water; two mirror-image towers of braided gold turn in opposite
directions under a half-sunk golden ring. **Gold Helix** is what this file calls the theme: its
id, and the title of its song, are a name the IP-string gate holds at a count that only goes
down (`ip-token-ratchet.json`), so new text does not spell it. Song: title a new take
exactly as the game lists this theme's song, so its save key holds.
**Lane:** heartbeat, 68 BPM · **Motor:** mirrored arpeggios, left and right, turning opposite ways ·
**Now:** fits, approved. This is the approved prompt with its bells moved low, *cinematic* and the
crystal plucks taken out, and the floor and the steady shape added; use it only for a new take.

**Style**
```
dark elegant ambient, instrumental, 68 BPM, C minor, hypnotic, regal and mysterious, a vast hall over still black water, mirrored arpeggios panned left and right turning in opposite directions, slow cello and bowed double bass drones, a warm deep sub-bass felt in the whole body, low struck gold bells and soft metallic shimmer, a steady pulse, polished, spacious reverb, slowly evolving, steady from start to finish
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, distorted guitar, build-up, drop, climax, trailer music, trance, EDM, fast tempo, upbeat pop
```

## Golden Forest
`golden-forest` · a Nordic lake at the golden hour: spruce and pine, a path of light on
mirror-still water, cranes over the sun, airs on their own clock. Song: **Golden Forest**.
**Lane:** drift, 56 BPM · **Motor:** a simple low piano figure repeating every two bars · **Now:** fits.

**Style**
```
Nordic golden-hour drone, minimal, instrumental, 56 BPM, E-flat minor, hypnotic, glowing and reflective, a still lake as the last golden light lies on the spruces, a warm deep sub-bass drone felt in the whole body, a simple low piano figure repeating every two bars and slowly gathering, swelling cello and contrabass, lapping water and a far forest, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, folk song
```

## Grainfields
`grainfields` · ripe barley under a breaking storm, Lapporten's glacial gate on the horizon;
sunbeams walk across the fields and the wind runs through the grain. Song: **Grainfields**.
**Lane:** heartbeat, 62 BPM · **Motor:** a swaying low string figure like wind running through the
grain · **Now:** close (-24 dB top).

**Style**
```
Nordic field ambient, folk drone, instrumental, 62 BPM, C minor, hypnotic and open, ripe barley under a breaking storm with sunbeams walking over the fields, a warm deep sub-bass felt in the whole body, a slow swaying low string figure like wind running through the grain, a soft frame drum heartbeat, a low bowed tagelharpa drone, wind through the barley and thunder far off, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, chanting, joik, war drums
```

## Halcyon Apex
`halcyon-apex` · a windless dawn over a clear lagoon: a terraced pyramid, the floating Apex crystal
and the great diamond before the rising sun, all upside down in the water. Song: **Halcyon Apex**.
**Lane:** heartbeat, 60 BPM · **Motor:** a low handpan pattern looping like rings spreading on
still water · **Now:** fits.

**Style**
```
sacred ritual ambient, meditative drone, instrumental, 60 BPM, G minor, hypnotic and still, a windless dawn over a clear lagoon with a pyramid and a floating crystal mirrored in the water, a warm deep sub-bass felt in the whole body, a deep handpan pattern in the low register that loops like rings spreading on still water, a slow muffled frame drum heartbeat, a low tanpura-like drone, soft distant pipe organ swells, still water lapping, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, chanting, sitar
```

## High Coast
`high-coast` · a granite summit over a Baltic bay of pine islands: red cottages, sailboats and a
lighthouse under a turning day; clears lift the land out of the sea. Song: **High Coast**.
**Lane:** drift, 60 BPM · **Motor:** a low cello figure that rises and falls like a slow swell ·
**Now:** far (-21 dB top).

**Style**
```
Nordic coastal ambient, minimal drone, instrumental, 60 BPM, D minor, hypnotic, vast and cold, a granite summit over a bay of pine islands, a warm deep sub-bass felt in the whole body, a soft repeating low cello figure that rises and falls like a slow swell, a distant foghorn tone tuned to the key, a low harmonium drone, Baltic waves on granite and wind in the pines, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, sea shanty, folk dance
```

## Himalayan Peak
`himalayan-peak` · dawn on a high pass above a sea of cloud: the hero peak to the left, prayer-flag
lines overhead, the sun still under the headwall; hours from first light to moonrise.
Song: **Himalayan Peak**.
**Lane:** heartbeat, 60 BPM · **Motor:** a muffled frame-drum heartbeat under long horn drones ·
**Now:** far (-19 dB top).

**Style**
```
high mountain ambient, Himalayan drone, instrumental, 60 BPM, C minor, hypnotic and spacious, dawn on a high pass above a sea of cloud, a warm deep sub-bass felt in the whole body, deep low horn drones like far mountain horns, a slow muffled frame drum heartbeat, a breathy low bansuri flute in long phrases that return, high wind over the pass and prayer flags fluttering, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, chanting, throat singing, singing bowls
```

## Ice Temple
`ice-temple` · a nave of colossal ice columns open to the polar night, on a frozen lake with the
cracks hanging under its surface; the Great Crystal burns at the far end. Song: **Ice Temple**.
**Lane:** drift, 56 BPM · **Motor:** a four-note bass figure on a soft organ, and two low tones
beating slowly against each other · **Now:** fits.

**Style**
```
glacial cathedral ambient, minimal, instrumental, 56 BPM, F-sharp minor, hypnotic and vast, a nave of ice columns on a frozen lake in the polar night, a warm deep sub-bass felt in the whole body, a slow four-note bass figure on a soft organ, repeating, two low bowed tones beating slowly against each other, low ringing ice resonances, lake ice creaking and cold wind between the columns, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, church choir, sleigh bells, Christmas
```

## Kaleidosonic
`kaleidosonic` · a temple of folded light, the shape of a sound: jewel-toned stone veined with
standing waves; a chain "deepens the trance", a perfect clear aligns every fold into a mandala.
Song: **Kaleidosonic**.
**Lane:** drift, 58 BPM · **Motor:** deep singing bowls struck in a steady cycle, their overtones
beating · **Now:** fits.

**Style**
```
meditative overtone drone, singing bowl ambient, instrumental, 58 BPM, C-sharp minor, hypnotic and deep, a temple of folded light shaped like a sound, deep singing bowls struck in a slow steady cycle with their overtones beating against each other, a soft sub-bass pulse on every second beat felt in the whole body, low gong swells, slow folding harmonic textures, cavernous temple reverb, slowly evolving, steady from start to finish
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, chanting
```

## Koi Pond
`koi-pond` · a moonlit garden pond seen from above: the moon in the water, a stone lantern, an old
maple, lily pads, and koi rising from the dark basin and circling the board. Song: **Koi Pond**.
**Lane:** drift, 60 BPM · **Motor:** a low koto pattern circling like koi · **Now:** fits.

**Style**
```
deep zen ambient, instrumental, 60 BPM, A minor pentatonic, hypnotic and calm, a moonlit garden pond with koi rising from the deep, a warm deep sub-bass drone felt in the whole body, a slow low koto pattern circling like koi, repeating with small changes, deep water-drop plucks, muffled wooden clicks keeping a slow pulse, water ripples and a quiet night garden, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, taiko, J-pop
```

## Lunara
`lunara` · twin moons over a valley of crystal spires in mirror flats: the rose companion circling
the great moon, a ringed world, aurora over the range, lantern flowers on the banks. Song: **Lunara**.
**Lane:** drift, 64 BPM · **Motor:** two arpeggios orbiting each other, three notes against two,
like the twin moons · **Now:** far (-21 dB top).

**Style**
```
lunar dream ambient, instrumental, 64 BPM, F minor, hypnotic and silvery, a valley of crystal spires under twin moons, a warm deep sub-bass drone felt in the whole body, two slow low arpeggios circling each other like twin moons, three notes against two, soft low electric piano tines, slow aurora-like swells, still mirror water and faint night air, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, lullaby, music box
```

## Luminous Tides
`luminous-tides` · a night beach where the surf flashes blue with plankton; palms on a dark
headland, a far coast glowing on the horizon, six nights on a wheel. Song: **Luminous Tides**.
**Lane:** heartbeat, 66 BPM · **Motor:** a low piano motif repeating in time with the surf ·
**Now:** fits.

**Style**
```
nocturnal beach ambient, slow downtempo, instrumental, 66 BPM, F-sharp minor, hypnotic and deep blue, a night beach where the surf glows as it breaks, a warm deep sub-bass rolling in like waves, felt in the whole body, a slow repeating low piano motif in time with the surf, a soft half-time heartbeat, low reverb-washed guitar swells, surf and swash on sand, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, tropical house, steel drums
```

## Moonlit Greenhouse
`moonlit-greenhouse` · a Victorian palm house at night: moonlight through the iron and glass, palms
and tree ferns, a lily canal, fireflies and luna moths; the Queen of the Night opens on four lines.
Song: **Moonlit Greenhouse**.
**Lane:** heartbeat, 66 BPM · **Motor:** a slow repeating low harp pattern · **Now:** fits.

**Style**
```
nocturnal greenhouse ambient, soft downtempo, instrumental, 66 BPM, C minor, hypnotic and lush, a Victorian palm house at night with moonlight through the glass, a warm deep sub-bass felt in the whole body, a slow repeating low harp pattern, a soft muffled heartbeat kick, a warm reed organ drone, a low clarinet melody that comes and goes, condensation dripping and warm night air, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, jazz, swing, waltz
```

## Murmuration
`murmuration` · a flock of light turning as one round the board's place in a night sky; five moods
change the flock's form, a falcon, a roost at game over. Song: **Murmuration**.
**Lane:** deep groove, 92 BPM · **Motor:** many small low pulses interlocking and moving together
like a flock · **Now:** far (-16 dB top, one of the five brightest).

**Style**
```
hypnotic ambient techno, minimal, instrumental, 92 BPM, A minor, mesmerizing and fluid, a flock of light turning as one in a night sky, a soft rounded kick under the pads, a warm deep sub-bass felt in the whole body, many small low synth pulses interlocking and moving together like a flock, slow swelling pads that change shape, a far rush of air like thousands of wings, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, claps, snare, breakbeat, acid, hard techno, industrial, rave, trance, EDM, build-up, drop, climax, trailer music, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, big room, progressive house
```

## Neon Dusk
`neon-dusk` · the great sun sinking into a pass between neon mountain ranges; laser lines trace the
ridges, a glass floor mirrors it all under a scrolling grid, VHS tape, a galaxy and a ringed planet.
Song: **Neon Dusk**.
**Lane:** deep groove, 84 BPM · **Motor:** an arpeggiated analog bass in eighths rolling toward the
horizon · **Now:** far (-18 dB top).

**Style**
```
downtempo retrowave, chillwave ambient, instrumental, 84 BPM, B-flat minor, hypnotic and wistful, a great sun sinking into a pass between neon mountains over a glass floor, a soft rounded kick, a slow arpeggiated analog bass in eighth notes rolling toward the horizon, felt in the whole body, warm detuned analog pads, a soft VHS tape warble, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, claps, snare, breakbeat, acid, hard techno, industrial, rave, trance, EDM, build-up, drop, climax, trailer music, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, synth-pop, outrun, eighties pop
```

## Neon Quarter
`neon-district` · a street canyon in the rain flowing past the board for ever: shopfronts, blades of
tube neon, a room behind every window, the city upside down in the wet road, a drone-show dragon.
Song: **Neon Quarter**.
**Lane:** heartbeat, 78 BPM · **Motor:** a rolling sub-bass line over a soft half-time kick under
the rain · **Now:** far (the thinnest bass in the game; swells about 5 dB mid-song).

**Style**
```
neo-noir synth ambient, rainy downtempo, instrumental, 78 BPM, G minor, hypnotic and deep, a neon street canyon in the rain with the city upside down in the wet road, a warm deep sub-bass line rolling slowly, felt in the whole body, a soft half-time kick under the rain, low vintage film-score synth pads with a slow brassy swell, soft echoing chords drifting up the street, rain on wet streets and distant traffic hiss, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, industrial, dubstep, synth-pop
```

## Nimbus Veil
`nimbus-veil` · a flight over a sea of clouds: cumulus towers, a sun riding its arc from sunrise to
the blue hour, high cloud streaming over, veils of mist, albatrosses, a starry night.
Song: **Nimbus Veil**.
**Lane:** drift, 62 BPM · **Motor:** a gliding low arpeggio rising and falling like an albatross on
the air · **Now:** fits.

**Style**
```
weightless cloud ambient, instrumental, 62 BPM, D-flat major, hypnotic and floating, gliding over a sea of clouds from sunrise to the blue hour, a warm deep sub-bass felt in the whole body, a slow gliding low synth arpeggio rising and falling like an albatross riding the air, warm low strings, weightless low pads, soft wind rushing past, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, pop
```

## Ocean
`ocean` · a reef canyon at the edge of the blue: sun shafts wandering over coral and sand, a silver
school, kelp, and whales, mantas and turtles passing; six hours down to a moonlit sea.
Song: **Ocean**.
**Lane:** heartbeat, 62 BPM · **Motor:** a sub-bass tide swelling on a slow eight-beat cycle, and a
heartbeat heard through water · **Now:** close (-28 dB top).

**Style**
```
deep underwater ambient, ambient dub, instrumental, 62 BPM, E-flat minor, hypnotic and weightless, a reef canyon where sun shafts wander and whales pass in the blue, a warm deep sub-bass swelling on a slow eight-beat tide, felt in the whole body, a muffled heartbeat heard through water, slow whale-like bowed bass glides, a low vibraphone figure blurred by the water, muffled underwater ambience and slow bubbles, slowly evolving, steady from start to finish, everything heard through water
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, tropical house, steel drums
```

## Painted Ages
`painted-ages` · rainbow-striped badlands from an overlook: a boardwalk to a pavilion, golden
poplars by the river, snow peaks far off, bearded vultures, under a turning day.
Song: **Painted Ages**.
**Lane:** heartbeat, 64 BPM · **Motor:** a plucked low guzheng pattern repeating with small
changes · **Now:** far (-22 dB top).

**Style**
```
Silk Road ambient, landscape drone, instrumental, 64 BPM, D minor pentatonic, hypnotic and ancient, rainbow-striped badlands under a turning day, a warm deep earthy sub-bass felt in the whole body, a slow plucked low guzheng pattern repeating with small changes, a soft frame drum heartbeat, a breathy low dizi flute in long phrases, wind across the ridges, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, Chinese pop, gong crash
```

## Parhelion
`parhelion` · the hidden sun and its hounds: the 22° halo and the sundogs round a Vigil Stone that
hides the sun behind the board, an avenue of menhirs, a moonlit night on the Lower Sun's walk.
Song: **Parhelion**.
**Lane:** drift, 58 BPM · **Motor:** a repeating low lithophone pattern, like struck stone ·
**Now:** close (dark and deep, but drops out for about 45 seconds near the end).

**Style**
```
ancient stone ambient, solemn drone, instrumental, 58 BPM, A minor, hypnotic and luminous, a hidden sun ringed by a halo over an avenue of standing stones, a warm deep sub-bass drone felt in the whole body, a slow repeating low lithophone pattern like struck stone, a long drone like wind across standing stones, slow low bowed strings, cold clear air over a moor, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, chanting, Celtic
```

## Pyrestorm
`pyrestorm` · night, from a tephra ridge: a volcano fountains fire, lava runs out in braided rivers,
the ash cloud crackles with lightning, a crescent moon climbs the clear side. Song: **Pyrestorm**.
**Lane:** heartbeat, 66 BPM · **Motor:** a deep drum loop like the ground breathing, under a
didgeridoo-like drone · **Now:** far (-21 dB top).

**Style**
```
volcanic tribal ambient, instrumental, 66 BPM, D minor, hypnotic and primal, a volcano at night with lava rivers glowing across a black plain, a slow deep drum loop felt like the ground breathing, a warm deep sub-bass felt in the whole body, a deep didgeridoo-like drone, smouldering low cello, lava hissing, embers crackling and thunder rolling far off, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, metal, war drums, horror
```

## Rainbark
`rainbark` · a cathedral of colossal painted giants (rainbow-barked trees) rising out of luminous
mist in blue air; beams through the canopy, lorikeets, sunshowers, a firefly dusk. Song: **Rainbark**.
**Lane:** heartbeat, 72 BPM · **Motor:** a low bamboo slit-drum pattern with a gentle swing ·
**Now:** far (-18 dB top).

**Style**
```
organic rainforest ambient, deep psybient, instrumental, 72 BPM, F-sharp minor, hypnotic and lush, a cathedral of giant painted trees in blue mist and sunbeams, a warm deep sub-bass felt in the whole body, a soft low bamboo slit-drum pattern with a gentle swing, a slow rain-stick, warm low pads that peel open slowly, soft rain high in the canopy, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, psytrance, tropical house, steel drums, birdsong
```

## Rainbow Terraces
`rainbow-terraces` · floating sky islands of white travertine terraces; the Mother Fall pours into
the deep, rainbows and a glory stand in the spray, paper gliders circle, a bell tolls on the Spring
Isle. Song: **Rainbow Terraces**.
**Lane:** drift, 64 BPM · **Motor:** a cascading low harp pattern stepping down like water over
terraces, then starting again · **Now:** close (-28 dB top).

**Style**
```
ethereal sky ambient, cascading minimalism, instrumental, 64 BPM, E major, hypnotic, calm and vast, floating islands of white terraces with waterfalls pouring into the deep, a warm deep sub-bass felt in the whole body, a slow cascading low harp pattern stepping down like water over terraces and starting again, deep warm pads, a deep bell tolling far off now and then, distant waterfall roar, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, pop
```

## Sakura Twilight
`sakura-twilight` · a moonlit cherry garden: a torii in a still lake, lanterns afloat, foxes in
the grass, petals falling, cranes, weather beside the hours. Song: **Sakura Twilight**.
**Lane:** drift, 56 BPM · **Motor:** a low string pad breathing in and out on a fixed cycle, a
deep temple bell every few bars · **Now:** fits.

**Style**
```
deep zen ambient, Japanese night garden, instrumental, 56 BPM, E minor pentatonic, hypnotic and tender, a moonlit cherry garden with a gate standing in a still lake, a warm deep sub-bass drone felt in the whole body, a slow low string pad that breathes in and out on a fixed cycle, a breathy low shakuhachi in long phrases, a deep temple bell far off every few bars, still lake and petals in a soft wind, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, taiko, J-pop, anime
```

## Serenity Warp
`serenity-warp` · a wormhole in blue-violet space; gas winds into it in two arms, glass pieces in
the shapes of the game spiral in, another sky shows through its throat. Song: **Serenity Warp**.
**Lane:** drift, 64 BPM · **Motor:** a glassy low arpeggio spiralling inward and starting over ·
**Now:** far (-20 dB top).

**Style**
```
space ambient, slow vortex drone, instrumental, 64 BPM, A minor, hypnotic and pulling, a wormhole in blue-violet space with gas winding into it, a warm deep sub-bass felt in the whole body, a glassy low arpeggio spiralling inward and starting over, round and round, a deep pipe organ drone, swirling slow detuned pads, vast reverb, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror, synthwave
```

## Shifting Sands
`shifting-sands` · twin suns sinking over a dune sea; the worm breaches on the burning crests, the
Sentinel butte under two pale moons, hours into a moonlit night. Song: **Shifting Sands**.
**Lane:** heartbeat, 70 BPM · **Motor:** a rolling frame-drum loop · **Now:** close (dark and deep,
but dips up to 6 dB).

**Style**
```
desert tribal ambient, instrumental, 70 BPM, D Phrygian, hypnotic and warm, twin suns setting over a sea of dunes, a slow rolling frame drum loop, a warm deep sub-bass felt in the whole body, a low duduk-like reed melody in long mournful phrases, low oud plucks that repeat, wind over the dunes and soft sand hiss, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, belly dance, darbuka, Bollywood
```

## Solar Eclipse
`solar-eclipse` · the moment of totality over mountain ranges: a black sun with a streaming corona,
the planets out, light all round the horizon; a volcano, a comet, flamingos. Song: **Solar Eclipse**.
**Lane:** drift, 54 BPM · **Motor:** a deep organ chord pulsing once a bar, like a held breath ·
**Now:** far (-20 dB top).

**Style**
```
eclipse drone, sacred minimalism, instrumental, 54 BPM, F minor, hypnotic and hushed, the moment of totality with a black sun and its corona over mountain ranges, a warm deep sub-bass felt in the whole body, a deep organ chord pulsing slowly once a bar like a held breath, suspended low drones, slow bowed metal resonances, the hush when the wind drops at totality, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror
```

## Spring
`spring` · a Norrland river in its spring flood: a broad fall over a granite step, rapids round a
flowering knoll, spruce and birch in first leaf, swans and cranes; morning to the light night.
Song: **Spring**.
**Lane:** drift, 70 BPM · **Motor:** a rolling low piano arpeggio that flows like the river and
never stops · **Now:** far (-18 dB top).

**Style**
```
Nordic spring ambient, flowing minimalism, instrumental, 70 BPM, A major, hypnotic and fresh, a northern river in its spring flood through birch in first leaf, a warm deep sub-bass felt in the whole body, a rolling low piano arpeggio that flows like the river and never stops, low kantele plucks, slow low strings, river rapids and a far waterfall's roar, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, folk dance, country, birdsong
```

## Star Cradle
`nebula-flow` · a stellar nursery face on: dust pillars lit by a hidden cluster of young stars,
gas flowing out between them; a great star born on four lines. Song: **Star Cradle**.
**Lane:** drift, 54 BPM · **Motor:** a throbbing sub-bass pulse like a newborn star's heartbeat ·
**Now:** far (-22 dB top).

**Style**
```
cosmic drone, stellar ambient, instrumental, 54 BPM, B-flat minor, hypnotic and awed, a stellar nursery of dust pillars lit by hidden young stars, a soft throbbing sub-bass pulse like a newborn star's heartbeat, felt in the whole body, slow granular pads flowing like gas, a soft deep pipe organ underneath, infinite reverb, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror, brass
```

## Starlight
`starlight` · a dark-sky night over a lake as flat as a mirror; the Milky Way wheels round a pole
star, the board draws constellations, shooting stars, the great comet. Song: **Starlight**.
**Lane:** drift, 60 BPM · **Motor:** an eight-note low arpeggio turning round and round like the
sky round the pole star · **Now:** far (thin bass).

**Style**
```
nocturnal ambient, slow arpeggio minimalism, instrumental, 60 BPM, B-flat minor, hypnotic and vast, the Milky Way wheeling over a lake as flat as a mirror, a warm deep sub-bass drone felt in the whole body, a slow eight-note low synth arpeggio turning round and round like the sky round the pole star, long low synth tones, still lake at night and a fish rising now and then, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, music box, lullaby
```

## Stellar Drift
`stellar-drift` · a ringed giant fills the left of the frame, its weather shearing in bands; two
moons far off, the camera drifting among slow ice shards beyond the rings. Song: **Stellar Drift**.
**Lane:** drift, 60 BPM · **Motor:** a three-note low bass figure under a hum that swells like the
rings turning · **Now:** fits.

**Style**
```
planetary ambient, slow orbit drift, instrumental, 60 BPM, D minor, hypnotic and weightless, drifting in the haze beyond a ringed giant, a warm deep sub-bass felt in the whole body, a slow repeating three-note low bass figure, a hum that swells and fades like the rings turning, deep soft ringing tones far away, slow low pads, vast reverb, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror
```

## Stellar Velocity
`stellar-velocity` · riding down a canyon of luminous cloud toward one far sun; the board lays hoops
of plasma and a clear fires the drive through them; a six-region voyage. Song: **Stellar Velocity**.
**Lane:** deep groove, 84 BPM · **Motor:** a sixteenth-note analog sequencer, filtered warm and low ·
**Now:** close (-27 dB top).

**Style**
```
Berlin school space ambient, forward motion, instrumental, 84 BPM, B minor, hypnotic, unhurried gliding, riding down a canyon of luminous cloud toward one far sun, a steady sixteenth-note analog sequencer pulse filtered warm and low, a soft rounded kick, a warm deep sub-bass felt in the whole body, long low pads streaming past, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, claps, snare, breakbeat, acid, hard techno, industrial, rave, trance, EDM, build-up, drop, climax, trailer music, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, synthwave, psytrance
```

## Stillwater
`stillwater` · a forest tarn at night, after John Bauer: the moon in the mist, spruce going rank
behind rank into it, a pale spirit on the left bank and a troll with a lantern on the right,
will-o'-the-wisps over black water. Song: **Stillwater**.
**Lane:** drift, 56 BPM · **Motor:** a rocking low harp figure like an old lullaby · **Now:** close
(dark, but grows about 7 dB over the song).

**Style**
```
Nordic fairy-tale ambient, deep forest night, instrumental, 56 BPM, G minor, hypnotic and hushed, a forest tarn at night with the moon in the mist and black water holding the spruces upside down, a warm deep sub-bass drone felt in the whole body, a slow rocking low harp figure like an old lullaby, a lonely low alto flute far across the water, faint lantern warmth, still water and mist, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror, music box
```

## Summer
`summer` · a midsummer eve by a Swedish lake: a flowering meadow, the maypole, a red cottage, a
jetty, swans and swallows in the endless evening light. Song: **Summer**.
**Lane:** drift, 58 BPM in a slow 6/8 · **Motor:** a nyckelharpa figure rocking between two notes,
like the ring dance round the pole slowed to a lullaby · **Now:** fits.

**Style**
```
Nordic folk drone, midsummer ambient, instrumental, 58 BPM, G minor, slow 6/8 lilt, hypnotic, warm and nostalgic, a lake in the pale light of a midsummer night by a red cottage and a maypole, a warm deep sub-bass felt in the whole body, a slow low nyckelharpa figure rocking between two notes like a lullaby, low bowed fiddle, lake lapping and a meadow breeze, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, polka, folk dance
```

## Sunbraid
`sunbraid` · a pale valley of sandstone towers and white gypsum under three coloured suns turning
round one another; every tower throws three shadows and a fan of coloured light. Song: **Sunbraid**.
**Lane:** drift, 70 BPM · **Motor:** three arpeggios of different lengths braiding round each other
and meeting again, like the three suns · **Now:** far (thin bass, only 2:28).

**Style**
```
polymetric minimal ambient, desert light, instrumental, 70 BPM, D Dorian, hypnotic and luminous, a pale valley of sandstone towers under three coloured suns, a warm deep sub-bass felt in the whole body, three slow low synth arpeggios of different lengths braiding round each other and meeting again, warm low pads, dry wind across the stone, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, tribal drums
```

## Sunfall
`sunfall` · sunlight pours like a waterfall into the world's largest cave; a lost jungle grows in
it, a cataract falls beside the column, swiftlets cross, the cave breathes out its own clouds.
Song: **Sunfall**.
**Lane:** heartbeat, 64 BPM · **Motor:** a deep log-drum loop echoing in the cave · **Now:** close
(-24 dB top).

**Style**
```
cave jungle ambient, organic downtempo, instrumental, 64 BPM, G minor, hypnotic and ancient, a column of sunlight falling into a vast cave with a lost jungle inside, a warm deep sub-bass felt in the whole body, a slow deep log drum loop echoing in the cave, low wooden marimba notes that return, slow cave pads, dripping water and a far waterfall, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, tribal war drums, birdsong
```

## Sunset
`sunset` · the lantern sea: an open sea at the end of the day, the sun on its road of light, paper
lanterns afloat that rise on the evening wind, gulls, karst islands, a moon at night.
Song: **Sunset**.
**Lane:** heartbeat, 64 BPM · **Motor:** a bass line swaying like the swell · **Now:** fits.

**Style**
```
warm ambient dub, sunset downtempo, instrumental, 64 BPM, C minor, hypnotic and romantic, an open sea at the end of the day with paper lanterns rising on the evening wind, a warm deep sub-bass felt in the whole body, a slow swaying bass line rocking like the swell, a soft muffled kick, warm low electric piano chords echoing out over the water, soft rising pad swells, slow waves, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, tropical house, country
```

## Supernova
`supernova` · a massive restless star burning inside the shells of nebula it has thrown off; the
board feeds it until it collapses, detonates and leaves a spinning pulsar. Song: **Supernova**.
**Lane:** heartbeat, 64 BPM · **Motor:** a throbbing sub-bass heartbeat with a soft low pulsar tick
on every beat · **Now:** far (-17 dB top, one of the five brightest).

**Style**
```
cosmic ambient, slow stellar pulse, instrumental, 64 BPM, E minor, hypnotic and glowing, a giant star burning inside shells of its own nebula, a slow throbbing sub-bass heartbeat felt in the chest, a soft low pulsar tick on every beat, glowing low synth drones that slowly swell and fade, warm nebula pads, vast reverb, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror, explosions, brass
```

## Synthwave Sunset
`synthwave-sunset` · a retro seaside at dusk: the sun sinking behind a lit ferris wheel on a
pleasure pier, a wooden coaster, palms and deco hotels round the bay, strollers and boats.
Song: **Synthwave Sunset**.
**Lane:** deep groove, 76 BPM · **Motor:** an analog bass in slow eighth notes · **Now:** fits.

**Style**
```
slow dreamwave, retro downtempo, instrumental, 76 BPM, F minor, hypnotic and wistful, a seaside pier at dusk with a lit ferris wheel against the sunset, a warm deep analog sub-bass in slow eighth notes, felt in the whole body, a soft deep kick, lazy chorus-washed low guitar, warm low polysynth chords, distant surf, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, claps, snare, breakbeat, acid, hard techno, industrial, rave, trance, EDM, build-up, drop, climax, trailer music, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, synth-pop, outrun, eighties pop
```

## Thermal Bloom
`thermal-bloom` · a vast hydrothermal basin: the Iris, a cobalt hot spring ringed with coloured
mats, the Chalice geyser cone and its travertine stair, steam columns, hours into the night.
Song: **Thermal Bloom**.
**Lane:** heartbeat, 64 BPM · **Motor:** a bubbling sub-bass pulse like a spring breathing ·
**Now:** fits.

**Style**
```
geothermal ambient, deep pulse, instrumental, 64 BPM, A minor, hypnotic and earthy, a steaming hot-spring basin with a cobalt pool and a white geyser cone, a slow bubbling sub-bass pulse like a spring breathing, felt in the whole body, a soft muffled hand drum heartbeat, low vibraphone notes with the motor off, warm mineral pads, steam hiss and boiling water, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, dubstep
```

## Tornado
`tornado` · a wheat field at the end of the day under a supercell; a rope funnel comes down left of
the card, the low sun lights the field through rain shafts, the hours turn to a storm night.
Song: **Tornado**.
**Lane:** deep groove, 96 BPM · **Motor:** a sub-bass line that circles slowly, like the funnel ·
**Now:** no song yet. This is the 2026-12-01 ambient techno prompt at 96 BPM instead of 100, with the
bass circling like the funnel and the steady shape added.

**Style**
```
deep ambient techno, instrumental, 96 BPM, D minor, hypnotic, patient and wide, a wheat field at dusk with a storm turning slowly far away, a soft rounded kick rolling steadily under the pads, a warm deep sub-bass line that circles slowly like the funnel, felt in the whole body, long soft low lap steel notes melting into reverb, a filtered pad that slowly opens and closes like wind, dusty tape warmth, wind through the wheat and thunder so far off it is only a low roll, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, claps, snare, breakbeat, acid, hard techno, industrial, rave, trance, EDM, build-up, drop, climax, trailer music, brass, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, country, rock
```

## Verdant Hills
`verdant-hills` · a bright, windy day on the downs: a sea of grass, an old oak, a white windmill,
kites, sheep, cloud shadows; seven weathers from kite day to morning mist. Song: **Verdant Hills**.
**Lane:** heartbeat, 60 BPM · **Motor:** a circular pattern of low guitar harmonics turning like the
windmill's sails · **Now:** fits, approved. Use it only for a new take.

**Style**
```
pastoral ambient, instrumental, 60 BPM, G minor, hypnotic, calm and open, wind over rolling green hills under a big drifting sky with an old windmill turning, a warm deep sub-bass drone felt in the whole body, a slow circular pattern of low acoustic guitar harmonics turning like the windmill's sails, a soft slow kick heartbeat, distant low bowed strings, wind through tall grass, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, folk dance, country
```

## Vesper Chrysalis
`vesper-chrysalis` · a still lake at dusk under a ringed world and the evening star; a crystal
chrysalis on silk threads hatches wings of light, moths carry colour to lantern lilies.
Song: **Vesper Chrysalis**.
**Lane:** drift, 54 BPM · **Motor:** a low string tremolo fluttering like moth wings · **Now:** fits,
approved. Use it only for a new take.

**Style**
```
deep dusk ambient, instrumental, 54 BPM, B minor, hypnotic hushed wonder, a still dark lake under a ringed planet and the evening star, a slow deep sub-bass drone felt in the whole body, soft fluttering low string tremolo like moth wings keeping a slow pulse, bowed low glass tones, faint low synth swells, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead
```

## Void Ember
`void-ember` · a dying star like a banked coal in an empty sky, fire in the cracks of its crust; a
belt of cinders, one dead world far off, a void turning slowly through its colours.
Song: **Void Ember**.
**Lane:** deep groove, 96 BPM · **Motor:** a kick so soft it is a heartbeat, under one drone that
breathes · **Now:** no song yet. This is the 2026-12-01 prompt, unchanged except for the steady
shape.

**Style**
```
deep minimal ambient techno, instrumental, 96 BPM, C minor, a dying star glowing like a banked coal in an empty sky, a kick so soft and muffled it is a slow heartbeat felt more than heard, one warm deep sub-bass drone that swells and sinks as slowly as breathing, felt in the whole body, one low tape-saturated pad, a slow low synth pulse that glows and fades like embers, faint ember crackle, a soft bowed metal resonance far away in a huge reverb, weightless, melancholy and warm, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, claps, snare, breakbeat, drop, build-up, climax, trailer music, brass, horror, hard techno, industrial, trance, rave, EDM, acid, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, heavy metal
```

## Voltage Storm
`voltage-storm` · a supercell over a flooded plain at dusk; storm-collector towers stand in the
water and take the lightning, with rain and reflections everywhere. Song: **Voltage Storm**.
**Lane:** deep groove, 98 BPM · **Motor:** a muffled four-on-the-floor kick far under the rain, dub
chords echoing out · **Now:** no song yet. This is the 2026-12-01 dub techno prompt at 98 BPM
instead of 104, with the steady shape added.

**Style**
```
deep dub techno, ambient techno, instrumental, 98 BPM, F-sharp minor, hypnotic, deep and hushed, rain on a flooded plain at dusk with a storm far out on the horizon, a muffled four-on-the-floor kick far down under the rain, a warm deep sub-bass pulse felt in the whole body, soft low dub chords that dissolve into long echoes like lightning inside distant cloud, a low transformer hum tuned to the key, faint static crackle, rain on still water and distant thunder, steady from start to finish, foggy warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, claps, snare, ticking, drop, build-up, climax, trailer music, brass, hard techno, industrial, trance, rave, EDM, acid, dubstep, reggae, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead
```

## Waves
`waves` · the green room: inside the barrel of a breaking wave at the end of the day, the low sun
in its eye; dolphins in the wall, a humpback on a perfect clear, the sea's own states and hours.
Song: **Waves**.
**Lane:** heartbeat, 70 BPM · **Motor:** a rolling sub-bass swell that curls over every eight bars ·
**Now:** far (-20 dB top).

**Style**
```
oceanic ambient dub, instrumental, 70 BPM, F minor, hypnotic and suspended, inside the barrel of a breaking wave at the end of the day, a long rolling sub-bass swell that curls over every eight bars, felt in the whole body, a soft muffled kick, slow delay-drenched low guitar chords, warm glassy pads, the roar of a breaking wave heard from inside, muffled, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, surf rock, tropical house
```

## Winter
`winter` · fox fires: a snowfield by a frozen lake in the polar twilight, snow-loaded spruces, a
ringed moon, two arctic foxes whose tails light the aurora, a bear family. Song: **Winter**.
**Lane:** drift, 56 BPM · **Motor:** a soft crunching-snow pulse like footsteps · **Now:** fits,
approved. The approved prompt without the brass and *cinematic*; use it only for a new take.

**Style**
```
arctic drone ambient, instrumental, 56 BPM, E minor, hypnotic, hushed and vast, a frozen lake in the polar twilight with fox fires in the sky, a deep cold sub-bass drone felt in the whole body, a slow soft crunching-snow pulse like footsteps, slow low strings swelling and fading, faint low aurora-like swells, creaking ice and wind, slowly evolving, steady from start to finish, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, drums, hi-hats, snare, claps, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, sleigh bells, Christmas
```

## Wolfhour
`wolfhour` · a mountain valley at night in black and silver: a great moon, wolves scouting,
prowling and running the ridges, a white wolf on the summit, howls, aurora, a hut, mist.
Song: **Wolfhour**.
**Lane:** heartbeat, 68 BPM · **Motor:** a frame-drum loop like a slow lope · **Now:** far (-15 dB
top, the brightest song in the game).

**Style**
```
nocturnal mountain ambient, tribal drone, instrumental, 68 BPM, D minor, hypnotic and wild, a moonlit mountain valley in black and silver where wolves travel the ridges, a warm deep sub-bass felt in the whole body, a deep frame drum loop like a slow lope, long low cello glides rising and falling like distant howls, a soft low drone like northern lights, cold mountain wind and snow, slowly evolving, steady from start to finish, dark rounded mix
```
**Exclude**
```
vocals, singing, choir, humming, spoken word, hi-hats, snare, claps, breakbeat, fast drums, build-up, drop, climax, trailer music, epic orchestral, trance, EDM, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, horror, metal, howling
```

---

## Placing a finished track

Follow *Placing a finished track* in
[SUNO_PLACEHOLDER_PROMPTS_2026-10.md](SUNO_PLACEHOLDER_PROMPTS_2026-10.md#placing-a-finished-track).
A new take of a song already in the game replaces `public/assets/music/<theme-id>.mp3` under the
same title, so its save key holds and nothing else changes. First move the old take into
`old-songs/<date>/` and list it in `old-songs/README.md`. Set only the title tag, and never
re-encode: the files arrive at 48 kHz, about 180 kbps, -16 LUFS, with cover art and the Suno id.
Then run `node generate-songs.js` and `npx vitest run tests/unit/theme-music-catalog.test.js`.

- **Murmuration** has phrase data in `theme-music-catalog.js` that nothing reads today. Its `bpm`
  is set to 92 for the 2026-12-06 take; set it again for a later take.
- **Tornado, Voltage Storm, Void Ember** were recorded on 2026-12-06. `scripts/validate-theme-music.mjs`
  now checks that Void Ember plays its own file.
