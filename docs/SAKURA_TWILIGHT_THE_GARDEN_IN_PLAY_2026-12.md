# Sakura Twilight · the garden in play

December 2026 · Follow-up to [The living night](SAKURA_TWILIGHT_LIVING_NIGHT_2026-11.md)

## Audit

The two shores already frame the well beautifully. The largest problem was how much the garden tried to show at once. A single placement can earn a hard drop, a clear, a twist, a chain, a level and an empty well. Each used to contribute launches. Sustained play could also keep the vortex, stars and lantern festival running through the next award. Even the brightest scene lost its focal point.

| Area | Finding | Change |
| --- | --- | --- |
| Cherries, weeping trees and moon | Several sprays closed over the moon. A random crown could also hide most of the gate. | Retained the sculpted trees and the fine branches across the disc. Tapered the sprays on that sightline, varied their pearl and rose lighting, and kept procedural crowns outside the gate's line of sight. |
| Petals, grass and fox | Petal jets obscured small events. Tall grass hid the animal's feet. Moving a stone lantern put its old route through the pedestal. | Thinned the airborne pool and the near grass. The fox now turns outside the new lantern, with room for its last stride. Petals turn on their own clock and dim near the well. |
| Mountain, shore and sky | The cap read as a pale cone. The far trees competed with the foreground. | Sharper cuts in the snow, cool shaded flanks, quieter distant silhouettes, warm high cloud filaments, more surface detail on the moon and clearer star points. |
| Gate and arched bridge | The gate was small against the peak. The right stone lamp overlapped the bridge. | Enlarged the gate, exposed its span and moved the stone lamp. In Blender, added the rope, folded paper, plaque and collars, and set four roofed lamps on the bridge. |
| Stone, paper and floating lanterns | Similar flat light on different materials, coarse hanging shades and too many launches. | Weathered granite, warm ribs and tassels, more variation across the silk, shorter flights and tightly limited floats. New props share the existing pack and material path. |
| Pond and mist | Wide rings blurred the reflection. The far shore and the front bank were too similar in color. | A narrower crest and a faint following trough, cooler near water, varied facet slope and layered mist. The wind eases while mist gathers. |
| Fireflies, wisps and stars | All three could reach full strength on the same clear. Random shooting stars could miss the open sky. | Three lines lift the existing insects. A cascade owns the blue flames. A streak traces the star chart. Hot play can send a short pair of meteors over the mountain. |
| Board, score and next queue | Two pink pieces were hard to distinguish. Bright branches and flying objects competed with the glass. | Rosewood rim, warm score accents, lower glow and trails, no piece pulse, and distinct jade and sky blues. The foreground uses the measured card and score panel. Post-processing adds a soft shadow under the glass on Medium and higher. |

## Event review

The game and playground call `SakuraReactions.advance(dt)` once per frame. The raw signals remain available for diagnostics. `SakuraChoreography` admits one foreground cue and retains at most one waiting cue. A stronger request can take over after a 200 ms release. A repeated cascade updates the same climb. Lesser accents expire when the main effect still has a long way to go. This prevents a backlog of late rewards. The quiet movement of the water, animals, trees, drifting lanterns and weather continues independently.

These are sixteen visual responses. Several come from the same gameplay event. The middle column records what to look for in isolation. The last column is the nominal duration of the cue, including its release. A lantern can keep drifting after the cue, and the final hush persists until play resumes.

| Playground event | Visual response | Seconds |
| --- | --- | ---: |
| lock | One glint at the landing side | 0.41 |
| drop | A small crown of spray on open water | 0.86 |
| drops | Repeated hard drops within 680 ms become skipping rings | 0.36 each |
| clear | One lantern kindles on the lake | 1.22 |
| double | Two fine waves, 310 ms apart | 1.59 |
| triple | The fireflies rise off the grass and sink back | 2.48 |
| quad | A pair of five-petal flowers opens in sequence, breaks apart and drifts away | 2.48 |
| turn | A short single curl for a twist without a clear | 0.99 |
| spin | A tall double helix for a clearing twist | 2.22 |
| combo | Foxfire marks the waves of one placement, up to six flames | 2.27 |
| streak | Star figures on the second and every fifth consecutive clearing lock | 3.25 |
| b2b | A shaft of light in the torii and its reflection | 2.53 |
| level | A short flight of lanterns as the hour turns | 5.58 |
| perfect | A luminous fox leaves the stars and dives into the gate | 5.02 |
| fever | Two shooting stars, with an eight-second minimum interval between pairs | 2.48 |
| over | The wind falls, lamps dim, the fox sleeps and the mist closes in | 4.30 |

## Petals in flight

December 21, 2026. The audit had taken every thrown petal out of the events, and they were missed. Each cue now sends a small flight of its own beside its main effect, from the reserve that was already there. `SAKURA_FLIGHTS` in `sakura-petal-director.js` lists them: at High, 7 petals for a lock, 16 for a hard drop, 26 to 48 for one to three lines, 84 for four and 120 for a perfect clear. Game over has none.

- They leave past the card's edges, wind up round a twist's helix, or (every third petal of a four-line clear, a perfect clear, a streak or a level) fall from the cherries in view.
- A cue throws only while it holds the stage, so suppressed events add nothing. Flights that follow hard on one another shrink, and other tiers and reduced motion scale the counts.
- No force fields came back: the petals ride their launch and the wind. Each grows in over 0.16 seconds.

## Rhythm and budgets

The sky cycles through five hours, advancing one step every 110 seconds. The weather cycles through six states, advancing one step every 84 seconds. Level changes shift the hour. Two slower overlapping wind variations affect the trees, petal drift, cloud light, mist and reflections between these larger changes. The grove, lamps and fox movements vary with the seed.

At High, the simulation pool falls from 6,000 to 2,200 slots including the idle reserve. The separate wind pool falls from 1,400 to 580. Only a fraction of those slots hold visible airborne petals. The flower uses up to 320 instances of that same wind pool and borrows the rounded petal geometry. In ordinary air the renderer submits just the active prefix, keeping one instance ready. High has four ambient water lanterns and up to five launches afloat. At most eight sky lanterns rise together. Reduced motion cuts launch counts, wind, flower travel and effect strength.

## Rehearsal

Use the [playground](../src/playground/README.md) with one Sakura view at a time. Add `layout=solo` to reserve a representative board and score area, `motion=reduced` to check calmer effects, or `forceWebGL=1` to check the fallback. Actual play measures the live layout. A fixed `eventAge` is measured backward from `t`.

- `playground.html?effect=sakura-twilight&seed=271&maxFps=30&t=6&event=quad&eventAge=0.96`
- `event=sequence` sends nine triggers 240 ms apart. At 3.55 seconds the fox is airborne. At 11 seconds only the changed hour and ordinary garden movement remain. Use `t=12` to fit the full sequence.
- `event=fever&eventAge=8&t=9` repeats doubles every 450 ms. The high-heat event is brief. Stop sending clears and it cannot start another pair.
- `tests/unit/sakura-choreography.test.js` covers the sixteen responses, simultaneous rewards, interrupted effects, motion scaling, the gate sightline and a fast 30-second sequence on every tier.
