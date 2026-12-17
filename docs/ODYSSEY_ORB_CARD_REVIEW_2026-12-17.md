# Odyssey orb selection · design review, 17 December 2026

**Let the world show the place. Let the card explain the next move.** Give the orb a short illustrated card the moment the camera settles. Keep the chapter prose in the Atlas, where the player chose to browse. Preserve the fast route from selecting an orb to playing it.

[Try Nimbus Veil](http://localhost:5173/artifacts/odyssey-ui-2026-12-17/orb/index.html#30-proposed) · [See the current card](http://localhost:5173/artifacts/odyssey-ui-2026-12-17/orb/index.html#30-current) · [Open Details](http://localhost:5173/artifacts/odyssey-ui-2026-12-17/orb/index.html#30-details) · [Replay Ashen Dawn](http://localhost:5173/artifacts/odyssey-ui-2026-12-17/orb/index.html#1-proposed) · [Preview a locked orb](http://localhost:5173/artifacts/odyssey-ui-2026-12-17/orb/index.html#31-proposed)

The local study has four examples. Switch between **Current** and **Proposed**, change the orb in the list, expand **Details**, or close the card and select the glass orb to bring it back. The study keeps the production header and card for comparison, with staged progress over stills of the game. The header is for context. Play does not launch a level. The study never writes to the player's save. It lives under `artifacts/odyssey-ui-2026-12-17/orb/` and needs the local development server. The recommendations below apply to the map. The live game has not changed in this pass.

## What gets in the way

- **The interesting rule is too low.** On Nimbus Veil the card names the goal, gives three rows of star requirements, describes the clouds and lists useful charms before explaining what a cascade is. The two-star and three-star rows both repeat the ten cascades. The goal matters before a player can decide whether to take on a bonus.
- **The current compact view goes too far.** It hides the goal and the lock explanation along with the prose. An orb has to be worth selecting even if the player never opens the long view.
- **The picture repeats.** The 3D orb already displays its world. Its card adds another round portrait, another number, the full chapter subtitle and a background crop. The travel bar can show the same portrait again. In the example from Earth Core, the chapter and the current orb both lose letters while a long chapter title occupies two lines on the card.
- **One layout serves four different decisions.** A first attempt needs the objective. Someone returning with two stars needs the third-star conditions. Someone exploring ahead needs a way back to an orb they can play. Someone travelling needs a clear view.
- **Controls compete with content.** The same automatic travel preference is available between orbs. It and the full navigation legend take permanent space beneath Play. Keep a route to both from the map.

### What the measurements say

I rendered each of the 60 registry entries as an open selection in an isolated browser layout at 1366 × 768 with a 16 px root font. I used the game's styles, its own previous-orb comparison, and a bag containing all four charms with three uses each. Only relevant charms appeared. I compared the visible bottom of the scrolling body with the end of each line or list and measured how much body content extended past it. I repeated the test with the paragraph hidden and with an empty bag. These are layout measurements. They cannot establish who reads a paragraph.

| At the top of the card | Current, full bag | Paragraph hidden, full bag | Current, empty bag |
|---|---:|---:|---:|
| Cards requiring any scrolling | 60 / 60 | 60 / 60 | 60 / 60 |
| First rule completely visible | 0 / 60 | 50 / 60 | 42 / 60 |
| All listed rule changes visible | 0 / 60 | 23 / 60 | 19 / 60 |
| Extra height on Nimbus Veil | 212 px | 135 px | 150 px |

All 60 descriptions fit before scrolling, using three lines each in this layout. All 60 orbs also have a separate practical tip. The map and the Atlas read the same authored descriptions. The existing text is still useful for accessibility, for people who enjoy the fiction, and where an orb describes something the player can trigger or a rival's play style. Avoid inferring disinterest from the layout.

## Plan, in order of impact

### 1 · Make the first view answer one question

Use a compact card on first selection. Always show the name, orb number, state in words, stars, the most useful action, and a single **Details** button. Keep the action under the player's pointer as Details opens upward. Choose the most useful content from progress and the actual rules.

| Situation | What the player sees first | Action |
|---|---|---|
| Open, Nimbus Veil | **Trigger 10 cascades** and “A cascade counts when falling blocks clear again.” | Play |
| Two stars, Ashen Dawn | **For three stars** · Clear 20 lines by 1:05. No single-line clears. | Play again |
| Two stars, Aurora Passage | **For three stars** · Clear 5 Quads by 1:35. Use 105 pieces or fewer. | Play again |
| All three stars | **All stars earned** with the goal and a verified personal best when available. Skip empty record fields. | Play again |
| Locked, The Turning Suns | **Clear 4 Quads in 2:30** and “Finish Nimbus Veil to unlock this orb.” | Go to orb 30 |
| Locked several steps ahead | Name the immediate prerequisite. Label the travel button with the actual current playable orb. | Go to current orb |
| Exploring | Keep the travel header. Close the card without leaving the selected orb. | Select an orb to reopen |

For a replay, name all conditions for the next star **in the same attempt**. A previous time does not carry over. If a target is long, use the space for the conditions and omit the extra hint. Never paraphrase a choice as a requirement to do both. At exactly 1:05 the Ashen Dawn star time qualifies, so “by 1:05” matches the evaluator more closely than “under 1:05”.

**Always show a condition that changes the first move.** Prioritize the real time limit, reversed controls, rising rubble and a duel's opponent and win condition. Keep boss and showcase markings. Make it clear when play continues after reaching the goal. The 11 orbs with a time limit need that limit beside the main goal. Keep optional star deadlines by their tiers. For example, The Turning Suns has a 2:30 level limit and 1:10 and 0:50 star targets. Use the actual active rules on a revisit even when the previous orb had the same modifier.

### 2 · Adapt the Atlas to the map

- Dock the card near the lower right on desktop. Use the current chapter glass, a fine light edge and a short wide crop of the orb's own artwork. Frame the sunset or the lava fall to the right of the title. Darken under the letters. Keep the hand-drawn chapter horizon and the game's own star shapes. Let the large orb in the world be the portrait.
- Set the name in Unbounded and the task in bold Manrope. Use small chapter-coloured labels, ivory copy, gold for earned stars and peach for the main action. Keep one quiet action beside it. Remove the nested goal box. Retain the full orb name with a second line when needed.
- Keep chapter travel and the return button in the header. Shorten “Chapter” to “Ch” before cutting off the place. Let the return button surrender its key hint before clipping the orb name. Keep the chapter in view and current playable orb distinct. Use the singular for one charm.
- On phones, dock a short card above the safe area. Let the world remain visible between it and the travel bar. On very short and large-text screens, prioritize readable text, essential rules and reachable actions. Only the expanded information should scroll under normal sizing.

### 3 · Keep optional reading in the right place

| Content | Destination |
|---|---|
| Scenery and the orb's mood | Keep the authored text in the Atlas. On the map use the picture. Retain the textual equivalent for nonvisual exploration. |
| A useful exception in the prose | Bring the specific fact forward when relevant. A rival's style or a reversed control can affect a decision. A general encouragement can stay in the Atlas. |
| Star requirements | **Details** opens a three-row list. Light achieved tiers and spell out alternatives. On Nimbus Veil, two stars require ten cascades and a three-wave chain. For three, add either a four-wave chain or a finish within 70 pieces. |
| Board shape, setup, changed rules | Show under the stars. Keep urgent changes in the first view too. |
| Technique, helpful charms and records | Give these a labelled disclosure. Keep existing unassisted timing notes, friend comparisons and Steam controls when available. |
| Automatic travel and navigation hints | Keep the between-orb toggle. Add the same preference to the map pause menu before removing the repeated card switch. Keep shortcuts discoverable there and use input-specific prompts next to the relevant action. |

### 4 · Make the card behave like part of the journey

- Select first, then play. Never start a level by expanding, dismissing or returning from a locked preview. Preserve the existing chapter buttons, camera, selected-orb framing, keyboard and controller travel, progress and level rules.
- As travel starts, retire the former Play action immediately. Bring the card back once the camera settles on the final destination. Avoid reanimating it for every crossed orb. Preserve a deliberate Details choice while comparing adjacent orbs. Reset the reading position for a new selection.
- Keep Play stationary and reveal Details over about 200 ms. Use a short fade for the text. Honor reduced motion immediately. Let the map return to rest over the card and keep panel scrolling separate from camera travel.
- Make the close control reachable by touch and keyboard. Return focus to the appropriate control on collapse. Give controller players an explicit way to reach Details without taking over Play, current-orb travel, charms or Pause. Keep focus inside open sheets until they close.

## Prototype checks and release criteria

The study compares the same selection and background at each size. Area is the outer card rectangle divided by the viewport, excluding the common header and review controls. These figures are for Nimbus Veil with a full bag.

| Browser viewport | Current card | Proposed card | Map area covered |
|---|---:|---:|---|
| 1366 × 768 | 364 × 672 | 352 × 329 | 23.3% → 11.0% |
| 1600 × 900 | 364 × 804 | 413 × 308 | 20.3% → 8.8% |
| 390 × 844 | 378 × 523 | 374 × 245 | 60.1% → 27.8% |

The study uses isolated Earth Core and Sky captures at High, capped at 30 fps. It shows four examples with staged saves. I checked the panels at desktop and simulated phone sizes, including enlarged text. At 1366 × 768 all four examples fit at rest and with the initial Details list open. On very short screens the guide can scroll. The comparison toolbar is specific to the study. On the shortest portrait previews it takes the place of the travel header. The stills cannot verify camera motion or touch ergonomics.

Before shipping, test the real map on all 60 selections as data, then inspect one chapter at a time. Include one-star and perfect replays, long names, distant locks, bosses, duels, survival and showcase levels, an empty and full charm bag, rapid reversals, assistive labels, settings return, controller focus and reduced motion. Check the real orbit and the ribbon at each aspect ratio. Keep live rendering and saves intact.

A short player check would answer the remaining question about reading. Show both versions in alternating order and ask people to explain the goal, find the missing star on a replay, return from a locked orb and find a world description. Observe successful answers, wrong starts, scrolling and voluntary visits to the Atlas. No tracking is required.

### Implementation references

The map shell and card come from [BoardInfoOverlay](../src/ui/odyssey/BoardInfoOverlay.js), [the level panel](../src/ui/odyssey/odyssey-level-panel.js) and [the map stylesheet](../public/styles/odyssey-map.css). Preserve [map input and the travel guard](../src/ui/odyssey/odyssey-map-input.js). Use [the existing briefing](../src/ui/odyssey/odyssey-level-briefing.js), [the objective formatters](../src/ui/odyssey/objective-copy.js) and [the victory evaluator](../src/core/odyssey/VictoryConditionEvaluator.js) for requirements. The [orb copy](../src/core/odyssey/data/orb-copy.js) remains available to [the Atlas](../src/ui/odyssey/odyssey-navigator-model.js). See the [interface review](ODYSSEY_INTERFACE_AUDIT_2026-12-17.md) for what is already in the game.
