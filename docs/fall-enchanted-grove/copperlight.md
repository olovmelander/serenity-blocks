# Fall · Copperlight

## Visual audit

I reviewed Fall at `9344c64d3` in the playground, traced its assets and gameplay hooks, then checked the revised grove with a live single-player board. The starting point already had a sculpted forest, a skinned character, changing weather, wind, shadows, volumetric light, fireflies, birds and a substantial event system. The biggest weaknesses were visibility, staging and the similarity of the effects during a busy game.

| Area | Finding | Revision |
| --- | --- | --- |
| Maple, oak and birch | Many small sprays merged into orange sheets. The foreground oak obscured the animal. | Separate red, copper and gold ramps, colour variation across each spray, vein detail that fades as leaves recede and a sightline through the low oak sprays. |
| Forest floor | Airborne leaves and deep litter read differently. Dry grass looked uniformly bright. | Shared leaf shading from canopy to ground, more foreground texture, shaded stems and sunlit seed heads. |
| Stump, old posts, fallen log | Smooth moss and stretched grain disguised the shape of the wood. | Broken moss coverage, bark relief and clearer exposed end grain. Kept the measured stump, leaning branch, log and two upright snapped posts as walkable wood. |
| Fungi | The mushrooms vanished into the middle distance. Brackets were hard to distinguish from bark. | Near red fly agarics and pale clusters, contrasting gills and rims, brighter shelf edges. |
| Light and weather | Long holds made short sessions look alike. The near haze flattened the view. | Six lights change on an 89-second clock. Five weather states change independently every 61 seconds. Moving shafts, drifting mist and motes, deeper foreground contrast and more fill in moonlight. The sun direction stays aligned with the baked shadows. |
| Squirrel | The original 19 clips were often hidden or interrupted. Only one live bough was walkable, so a leap between live branches had no destination. Fast play could keep restarting reactions. | Rebuilt the squirrel and hero oak with Blender MCP from the project's recipes. A matching low fork gives the rising bough a partner. Added an animated scent check, a fuller brush, individual toes, stronger rim light and layered coat detail. |
| Play area | The sun and warm pieces could blend together. The game used the general frame. | A dark plum well, copper walls, warm queue and level accents, greater separation between the seven pieces and a new theme disc from the game. Danger and special-mode styles keep priority. |

The squirrel uses a 30-bone rig with 20 clips. It comes around a trunk and chooses a route. Weighted choices with memory, a new seed on activation, varied timing and reactions to play change the sequence. A meal, a wash, a lookout, a tail flick or a trip to a cache can interrupt a circuit. On uneven bark the root follows a distance table sampled along the actual path. The gait uses that same distance. The fur shells and plume are game materials layered over the packed model. The model remains under 600 KiB.

## Event review

| Cue | Motion and emphasis |
| --- | --- |
| Lock and hard drop | A short gold skip, then a stronger copper kick, falling acorns and a ground ripple on hard landings. |
| One, two, three and four lines | A rising sweep, crossing streams, a curling triple, then a high four-ray fan with seeds, shafts and a leaf shower. Each side starts at the cleared rows. |
| Streak and cascade | A pale leading strand grows with the streak. Cascades send successive row-height gusts and strengthen the wind. |
| Combo, twist, back-to-back | Two-tone climbing spirals and lanterns, a one-sided inward curl with maple keys, then paired ribbons rising into illuminated crowns. |
| Perfect clear | Two maple outlines grow from their stalks, light runs up the veins, the flock lifts, the floor lights up and gold dust settles. The leaves take priority over simultaneous clear trails. |
| New run, level and game over | A breeze folds in from the sides, three arcs lift with the advancing light, then individual strands sink as the grove quiets. |
| Sustained play | The existing heat and wind system turns the grove toward red and increases shedding. Repeated events share a bounded set of strokes. |

One pooled mesh draws the ribbons beside the measured board. The effect skips margins with insufficient room, reduces subdivisions at low settings, respects reduced motion and scales brightness with Reduce flashing. The scene uses the same rendering path on WebGPU and WebGL2.

## Inspection

Run the development server and open `/playground.html?effect=fall&maxFps=30&hud=0`. Append any row below. These are replay controls, so the times describe a specific visit. The game chooses its own seed.

| Frame | Query |
| --- | --- |
| Meal on the stump | `&t=5&squirrelStart=stump&squirrelPlan=meal` |
| Living branches | `&t=7&squirrelStart=visit&squirrelSeed=19` |
| A cache | `&t=5&squirrelStart=ground&squirrelPlan=bury` |
| Log and posts | `&t=6&squirrelStart=windfall&squirrelPlan=lookout,top,watch,across,meal,off` |
| Harvest moon | `&t=276` |
| Four lines into a perfect clear | `&t=20&board=1&event=mixed&eventAge=9.65` |
| Sustained clears | `&t=16&event=fever&eventAge=7.53&board=1` |

The review included the 17 event and sequence presets in the Fall playground, forced WebGL2, a 390 × 844 Minimal frame and a single-player game. Unit coverage includes long seeded walks, projected clearance, contact, transitions, the oak jump, the entry route, cue priority, pooled buffer reuse and card margins. A deterministic replay samples choreography. It cannot certify every possible interaction or the frame rate on other hardware.
