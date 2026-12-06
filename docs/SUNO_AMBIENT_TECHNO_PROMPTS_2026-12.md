# Suno prompts: ambient techno for the last three placeholder songs

> **Superseded for new takes (2026-12-06):** [SUNO_HYPNOTIC_PROMPTS_2026-12.md](SUNO_HYPNOTIC_PROMPTS_2026-12.md)
> carries these three prompts on (Tornado at 96 BPM, Voltage Storm at 98) beside a prompt for every
> other theme.

Date: 2026-12-01. Tornado, Voltage Storm and Void Ember still play Blood Moon's recording as a
placeholder (`placeholder: true` in `public/assets/music/songs.json`). The owner asked for
**ambient techno with deep bass and a deep sound** for these three. These prompts replace their
beatless 2026-11-04 prompts in
[SUNO_PLACEHOLDER_PROMPTS_2026-10.md](SUNO_PLACEHOLDER_PROMPTS_2026-10.md). That file still holds
the beatless prompts, which are the fallback if a theme sounds better without a beat.

## The brief

A steady, hypnotic groove under a deep, warm floor. The kick is soft and round and sits under
the pads, not on top of them. The sub-bass is felt in the whole body. The top end stays dark,
because the songs the game kept have almost nothing above 2 kHz. Each song keeps its theme's own
lead sound and field recording, so the three don't sound alike:

| Song | Groove | Lead sound | Field recording |
| --- | --- | --- | --- |
| Tornado | a rounded kick rolling on, a sub line that turns in slow circles like the funnel | long low lap steel notes | wind through wheat, far-off thunder |
| Voltage Storm | a muffled four-on-the-floor kick under rain (dub techno) | low dub chords that echo out like lightning in far cloud | rain on still water, static, a transformer hum |
| Void Ember | a kick so soft it is a heartbeat; the slowest of the three | one sub-bass drone that breathes, a low pulse like a glowing coal | ember crackle, a far bowed-metal tone |

## What these prompts do better than the October set

- **Genre, tempo and key come first.** Suno gives the most weight to the start of the Style box.
  The October prompts opened with a place and left the tempo for the end.
- **96–104 BPM, below the range that failed.** Techno is usually 115–125 BPM. A 112–120 BPM
  beat-driven set came out too fast and too bright for this game, so these stay under 105.
- **The beat is described exactly.** Each prompt says what the kick sounds like (soft, rounded,
  muffled) and where it sits in the mix (under the pads, under the rain). Words like *heavy*,
  *massive* and *driving* are left out because they pull Suno toward club and trailer music.
- **Nothing in the Style box is a "no".** Writing "no hi-hats" can bring hi-hats in. Everything
  unwanted goes in the Exclude box only.
- **The Exclude box covers how techno usually goes wrong:** hi-hats, claps, snare, breakbeat,
  acid, hard techno, industrial, trance, rave and EDM. The usual blocks stay too: vocals, drops,
  builds, brass, and bright sounds such as sparkle, chimes and high leads. Voltage Storm also
  excludes *reggae* and *dubstep*, which *dub techno* can pull in.
- **Mix words instead of mood words.** *Warm low-pass filtered mix*, *foggy* and *dark rounded
  mix* steer the takes toward the dark top end of the songs that were kept. Adjectives like
  *ominous* don't.
- **A soft start and end on purpose (optional).** The section tags below open each song on a
  drone with no beat and let the kick fade out at the end. When a song ends the game goes
  straight into the next one, and an Odyssey level repeats its own, so soft edges matter.

## How to use

1. Suno → **Create** → **Custom**, and turn **Instrumental** on.
2. **Title:** the heading below (Tornado, Voltage Storm, Void Ember). The game builds a song's
   save key from its title, so keeping the name means nothing has to be migrated.
3. **Style of Music:** paste the song's *Style* block.
4. **Exclude styles** (under More options): paste the song's *Exclude* block.
5. **Sliders, if your Suno version has them:** start at about 70 % *Style Influence*, so it
   follows the prompt closely, and about 35 % *Weirdness*, so it makes safer choices. These come
   from community guides, not from Suno. Adjust them after the first takes.
6. *Optional:* to shape the song, turn Instrumental off and paste these tags as the lyrics
   (vocals stay excluded). If a take comes back with a voice in it anyway, turn Instrumental
   back on and leave the tags out.

```
[Intro: beatless sub-bass drone and pads]
[Groove: the muffled kick fades in]
[Breakdown: the kick drops out, echoes and field sounds]
[Groove]
[Outro: the kick fades out, the drone alone]
```

## Choosing a take

- 3–5 minutes long, with an ending that fades instead of stopping.
- The kick sits under the pads, and there are no hi-hats or claps. If you notice the beat
  before the bass, keep generating.
- Judge the bass on headphones or a subwoofer, not on laptop speakers.
- If takes keep coming back too busy: lower the BPM by 6–8, or replace *ambient techno* with
  *ambient dub*. If they come back too bright: add *muffled* or *underwater* to the mix words and
  raise Style Influence.

---

## Tornado
`tornado`: a wheat field at the end of the day under a supercell; a rope funnel comes down,
the low sun lights the field through rain shafts, and the storm turns through its hours.

**Style**
```
deep ambient techno, instrumental, 100 BPM, D minor, a wheat field at dusk with a storm turning slowly far away, a soft rounded kick rolling steadily under the pads, a warm deep sub-bass line that circles slowly, felt in the whole body, long soft low lap steel notes melting into reverb, a filtered pad that slowly opens and closes like wind, dusty tape warmth, wind through the wheat and thunder so far off it is only a low roll, hypnotic, patient and wide, warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, voice, choir, humming, lyrics, spoken word, hi-hats, claps, snare, breakbeat, drop, build-up, climax, trailer music, brass, hard techno, industrial, trance, rave, EDM, acid, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, country, rock
```

## Voltage Storm
`voltage-storm`: a supercell over a flooded plain at dusk; storm-collector towers stand in
the water and take the lightning, with rain and reflections everywhere.

**Style**
```
deep dub techno, ambient techno, instrumental, 104 BPM, F-sharp minor, rain on a flooded plain at dusk with a storm far out on the horizon, a muffled four-on-the-floor kick far down under the rain, a warm deep sub-bass pulse felt in the whole body, soft low dub chords that dissolve into long echoes like lightning inside distant cloud, a low transformer hum tuned to the key, faint static crackle, rain on still water and distant thunder, hypnotic, deep and hushed, foggy warm low-pass filtered mix
```
**Exclude**
```
vocals, singing, voice, choir, humming, lyrics, spoken word, hi-hats, claps, snare, ticking, drop, build-up, climax, trailer music, brass, hard techno, industrial, trance, rave, EDM, acid, dubstep, reggae, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead
```

## Void Ember
`void-ember`: a dying star like a banked coal in an empty sky, fire in the cracks of its
crust; a belt of cinders, one dead world far off, and a void that turns slowly through its
colours.

**Style**
```
deep minimal ambient techno, instrumental, 96 BPM, C minor, a dying star glowing like a banked coal in an empty sky, a kick so soft and muffled it is a slow heartbeat felt more than heard, one warm deep sub-bass drone that swells and sinks as slowly as breathing, felt in the whole body, one low tape-saturated pad, a slow low synth pulse that glows and fades like embers, faint ember crackle, a soft bowed metal resonance far away in a huge reverb, weightless, melancholy and warm, dark rounded mix
```
**Exclude**
```
vocals, singing, voice, choir, humming, lyrics, spoken word, hi-hats, claps, snare, breakbeat, drop, build-up, climax, trailer music, brass, horror, hard techno, industrial, trance, rave, EDM, acid, fast tempo, upbeat, bright, sparkly, glockenspiel, celesta, chimes, high-pitched lead, heavy metal
```

---

## Placing a finished track

Follow *Placing a finished track* in
[SUNO_PLACEHOLDER_PROMPTS_2026-10.md](SUNO_PLACEHOLDER_PROMPTS_2026-10.md#placing-a-finished-track).
Set only the title tag, and don't re-encode the file. Once all three are recorded, no theme
plays the placeholder. Any later theme without a song falls back to Blood Moon's recording, as
Abyme would if it ships without one. `scripts/validate-theme-music.mjs` checks placeholder
playback by playing Void Ember (`blood-moon.mp3?song=void-ember`). When Void Ember gets its own
song, point that check at a theme that still uses the placeholder. If none is left, change the
check so it tests that Void Ember plays its own file.

**Done (2026-12-06):** all three are recorded (from the hypnotic prompts that replaced this file
for new takes), and the check now tests that Void Ember plays `void-ember.mp3`.
