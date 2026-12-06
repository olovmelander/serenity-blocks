# Old songs

This folder holds recordings the game no longer plays: theme songs replaced by a newer take,
and older recordings no theme was ever given. Nothing here ships. Vite copies only `public/`
into `dist/`, and the Electron build and Cloudflare Pages ship only `dist/`.

The game's songs live in `public/assets/music/`. Each one is named after its theme id
(`crystal-cave.mp3`, `forest.mp3`, `voltage-storm.mp3`). The mapping is in
`src/core/progression/theme-music-catalog.js`.

Each batch gets a folder named for the day it was retired. Files keep the name they had in the
game, so a commit that mentions a file can still be traced here.

## 2026-12-06

The 2026-12-06 takes were recorded from `docs/SUNO_HYPNOTIC_PROMPTS_2026-12.md`. The same day,
Tornado, Voltage Storm and Void Ember got recordings of their own; until then they had played
Blood Moon's song.

| File | Theme | Title | Why it left |
|---|---|---|---|
| `astral-weave.mp3` | Astral Weave | Astral Weave | Replaced by the 2026-12-06 take |
| `chromatic-impasto.mp3` | Chromatic Impasto | Chromatic Impasto | Replaced by the 2026-12-06 take |
| `crystal-cave.mp3` | Crystal Cave | Crystal Cave | Replaced by the 2026-12-06 take |
| `echoes-of-the-soul.mp3` | Forest | Echoes of the Soul | Replaced by the 2026-12-06 take (now `forest.mp3`) |
| `ethereal-echoes.mp3` | Parhelion | Ethereal Echoes | Replaced by the 2026-12-06 take (now `parhelion.mp3`) |
| `fluid-dreams.mp3` | Fluid Dreams | Fluid Dreams | Replaced by the 2026-12-06 take |
| `geode-crystalline.mp3` | Geode | Geode Crystalline | Replaced by the 2026-12-06 take (now `geode.mp3`) |
| `halcyon-apex.mp3` | Halcyon Apex | Halcyon Apex | Replaced by the 2026-12-06 take |
| `lunara.mp3` | Lunara | Lunara | Replaced by the 2026-12-06 take |
| `murmuration.mp3` | Murmuration | Murmuration | Replaced by the 2026-12-06 take |
| `neon-dusk.mp3` | Neon Dusk | Neon Dusk | Replaced by the 2026-12-06 take |
| `rainbark.mp3` | Rainbark | Rainbark | Replaced by the 2026-12-06 take |
| `starlight.mp3` | Starlight | Starlight | Replaced by the 2026-12-06 take |
| `sunbraid.mp3` | Sunbraid | Sunbraid | Replaced by the 2026-12-06 take |
| `vesper-chrysalis.mp3` | Vesper Chrysalis | Vesper Chrysalis | Replaced by the 2026-12-06 take |
| `candlelit-monastery.mp3` | none | Candlelit Monastery | Never given a theme; kept on disk until now |
| `cherry-blossom-garden.mp3` | none | Cherry Blossom Garden | Never given a theme; kept on disk until now |
| `falling-pieces.mp3` | none | Falling Pieces | Never given a theme; kept on disk until now |
| `floating-islands.mp3` | none | Floating Islands | Never given a theme; kept on disk until now |
| `meditation-temple.mp3` | none | Meditation Temple | Never given a theme; kept on disk until now |

Ocean's song was not replaced, only renamed: `ocean-deep.mp3` became `ocean.mp3`.

The titles above are the ones these files had in the game. The same day every song took its
theme's name: Echoes of the Soul is now Forest, Ocean Deep is Ocean, Geode Crystalline is Geode
and Ethereal Echoes is Parhelion.

## Bringing a song back

1. Move the old file over the theme's current one, under the current name:
   `git mv -f old-songs/2026-12-06/crystal-cave.mp3 public/assets/music/crystal-cave.mp3`.
   First move the current take into a new dated folder here if it should be kept.
2. Keep the song's title in the catalog as it is: every song is titled with its theme's name.
   Saved settings remember a song by its title (`Crystal Cave` is stored as `CrystalCave`), so a
   new title needs an entry in `RETIRED_TRACK_KEYS` in `theme-music-catalog.js`.
3. Run `node generate-songs.js` to rebuild `public/assets/music/songs.json`.
4. Run `npx vitest run tests/unit/theme-music-catalog.test.js`. It checks that every file in the
   music folder is named after its theme and that nothing else is there.

To give an unassigned recording a theme, rename it to `<theme-id>.mp3` and do the same steps.
