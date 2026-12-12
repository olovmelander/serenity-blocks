# Serenity Mode · Watch, breathe, try effects

Updated 12 December 2026. This is the current record of the October drift pass and the
December navigation pass. The [ranked walkthrough and captures](serenity-mode-review/README.md)
show what changed. The theme renderers and breathing world art are outside this pass.

## A visit

The menu introduces three choices. The loading veil says **Watch · Breathe · Try effects**. The first theme is Forest.
There is nothing to start to watch it. While the controls are visible, a single line above
the dock tells you how to bring them back with your current input. A notice temporarily
takes that line's place. The caption, line and dock fade together. When the cursor and rail
settle as well, the theme owns the whole screen.

- **Watch.** Move the mouse, tap the world, press Tab or move the left stick to reach the
  controls again. The top caption names the theme and song. The arrows step through the
  collected themes. The first caption explains how to collect more. Drift and Rest sit beside
  Breathe and Effects. The upper right holds the Hub and Settings.
- **Breathe.** Choose Breathe, press Space or press X. The guide names the world and reports
  **Guide on · Own world** or **Guide on · Over the theme**. The adjacent action names the
  destination, **Use theme** or **Use world**. The arrows now change the breathing world.
  End, Esc or B brings the dock back with **Guide off**. Ending a standalone practice from the
  Hub is labelled **End practice**. A guided Sukha session keeps its own controls and end
  confirmation.
- **Try effects.** Choose Effects or press E. On a controller, move the left stick once to
  highlight Effects, then press A. Tab or the stick walks the tray. Play all folds it away and
  leaves Previous, the position, Next and a labelled Stop. Stop stays available after the
  caption fades. An open guide asks you to end it first if you try E.
- **Controls.** The top-left button, / or Y opens a card above the active surface. The Hub
  and standalone guide have their own route to the same card. The card stays until dismissed.
  Its Close button stays in reach when the list scrolls. A key, controller press or pointer
  change updates the prompts, even with a controller already connected. Settings › Controls
  › Serenity changes the keycaps wherever those actions are shown. Keyboard and gamepad have
  separate Serenity sections. The phone card also describes tapping and swiping.

The first three visits allow nine seconds to read the arrival after loading. Later visits
allow 5.2 seconds. Movement wakes the controls for 3.2 seconds. New themes and songs briefly
identify themselves. A Tab press from idle starts on Breathe. Tab and Shift+Tab stay on the
current surface. Dialogs take precedence over the underlying shortcuts.

## Keys

These are the defaults. The game reads the player's current settings. The same buttons work
by click or tap. The left stick enters the dock without displacing an existing shortcut.

| Action | Keyboard | Controller |
|---|---|---|
| Reach the dock | Tab, then Enter to choose | Left stick, then A |
| Show or dismiss Controls | / or ? | Y |
| Start or end a practice | Space | X |
| Previous or next theme, or breathing world during practice | ← / → | D-pad ← / → |
| Choose a breathing world before starting, or cycle during practice | T for next | D-pad ↑ / ↓ |
| Switch where you breathe | Tab to Use theme or Use world, Enter | A in the standalone guide |
| Random theme, saved as a choice | B | L3 |
| Drift at the last pace or switch it off | D | Choose Drift in dock or Hub |
| Rest timer | Tab to Rest, Enter | Choose Rest in dock or Hub |
| Open Effects | E | Left stick then A |
| Move in a tray or dock | Tab / Shift+Tab | Left stick or D-pad |
| Choose a button | Enter or Space on a focused button | A |
| Close the top surface or stop a folded tour | Esc | B |
| Open or close Serenity Hub | H | View |
| Change Hub tabs | Q / E or arrows on tabs | LB / RB or D-pad on tabs |
| Scroll the Hub or Controls | Page Up / Page Down | Right stick |
| Change song outside the Hub | , / . | LB / RB |
| Lower / raise music volume | ↓ / ↑ | LT / RT |
| Mute | M | Hub › Music |
| Full screen | F | R3 |
| Pause and Settings | Tab to the Settings tile, Enter | Menu / Start |
| Leave from the uncovered theme | Esc | Menu › Main menu |

The Controls card consumes input first. Esc closes it and restores the underlying state.
In the Hub, Esc first dismisses an open detail or clears search, then closes the Hub. Q and E
belong to its tabs. X from the open Hub uses the Breathing tab’s Begin and End practice actions.
In Effects, Esc closes the tray first. With the tray folded, Esc stops the
tour. In the guide, Esc ends a practice. During Rest it only wakes the theme. Only the bare
theme uses Esc to leave. Volume repeats while held. Browser modifiers and typed search text
stay with their owners. Media Session supplies play, pause and song stepping where available.

## Presentation

A small square and eyebrow, an Unbounded title, a Manrope detail line and quiet tiles sit
over shaded edges. The accent comes from each theme's artwork, with the category colour as
a fallback. The collection strip lights the current theme and shows progress toward the next
drift. Browsing previews the title immediately and waits 420 ms to build the last theme picked.
A manual choice is saved as the background. A single collected theme has disabled arrows.

The phone keeps four choices in two rows, even as the Drift or Rest wording changes. Controls
stays separate so that it survives an open tray. The caption sits below the rail. On desktop
an open tray moves the caption, notices and dock into the remaining width and leaves room for
the rail above its contents. A new notice replaces the old one and gets its full time.

## Drift

`src/ui/serenity-mode/serenity-drift.js`. Off, **with the music**, or every 10, 20 or 30 minutes;
the world bar's chip cycles them, **D** turns drift on and off, and the Hub's Themes tab has the
same choices as pills a controller can reach (shown only in Serenity Mode). Saved as
`serenityDrift` and `serenityDriftPace`.

- **With the music**: the world follows the song. When a song ends the next starts
  (`SoundManager.onAudioEnded` → `nextTrack`) and its theme comes with it; choosing a song (`,`
  `.`, the Music tab) brings its world too. If no song changes for eight minutes (music muted or
  paused) the world moves on anyway. With theme-linked music on (the default), stepping the theme
  brings its song, so world and song travel as pairs.
- **A timer**: the next theme from the shuffle deck, counted from the last change, so a theme you
  just chose gets its full time.
- Drift holds while the theme is covered or you are choosing (the Hub, Settings, a tray or effect, breathing in its
  own world, a Sukha session, the rest veil) and keeps the time it had left. Breathing over the
  theme does not hold it. Drift's own changes are not saved as your background.

## Rest

`src/ui/serenity-mode/serenity-rest.js`, `serenity-rest-veil.js`. Choose 15, 30, 45 or 60 minutes
(the bar's chip, or the Hub). When the time is up the music fades and the screen dims to night over
45 seconds; then the music pauses, the theme stops drawing (`window.isThemeCovered`, as under the
breathing guide) and the screen wake lock is released, so the machine can rest too. Any key,
pointer or button brings everything back at the volume you had. A Sukha session running when the
time is up finishes first. The rest timer lasts for one visit; it is not saved.

**The screen stays awake** while Serenity Mode is watched (Screen Wake Lock, asked for again when
the page comes back from hidden; Electron grants it). Before this, only Sukha sessions held it.

## Breathing over the theme

The breathing guide (`src/ui/effects/breathing/breathing-guide.js`) has two places to breathe in a
practice of your own:

- **Its own world** (the default, unchanged): the twelve breathing worlds, opaque, the theme
  stopped behind them.
- **Over the theme** (Serenity Mode only): no world of its own and no second renderer. The theme
  keeps drawing beneath a light veil that opens on the in-breath and closes on the out-breath, a
  glow in the world's accent, and the guide's words with enough shade behind them to read on any
  theme. The guide publishes the lungs' fill (`src/core/breath-signal.js`) and **every theme's
  camera breathes with you**: the shared camera breath (`src/themes/shared/camera-breath.js`,
  which every theme but Wolfhour uses) follows the guide's breath instead of its own 4 s / 6 s
  clock, with the lift and lean ×1.75 so it can be followed and the wander ×0.35 so a hold is
  still, eased over two seconds of the theme's clock in and out. Reduced motion leaves the camera
  still, as before.

The guide's placement button and the Breathing tab's **Over the theme** switch share
`breathingOverTheme`. A Sukha session always uses its worlds. A world parked behind the veil
gives its GPU device back after 45 seconds. Drift can continue over the theme. The guide owns
the arrows in either place.

## Touching the world

`src/ui/serenity-mode/serenity-touch.js`. A press where nothing else is (mouse, pen, finger, or A
on a controller) sends one soft ring of light and the theme's gentlest line-clear reaction
(`lineCount: 1`, no combo). There are no counts, combos or cooldown messages; past eight touches
in twelve seconds the ring still answers and the theme rests. On a touch screen a horizontal swipe
changes the theme. Presses on any control (the bar, the play rail, the Hub, dialogs, the guide)
are theirs alone.

## Theme effects

`src/ui/serenity-mode/serenity-effects.js` (the effects), `serenity-effects-tray.js` (the tray).
Everything a theme does when you play, on demand, so you can watch each world's reactions without
playing a game. **E**, or the dock's **Effects** tile, opens the tray. It holds the right edge over
its own night shade, deepening toward the edge, in the guide's words and tiles (a short strip
along the bottom on a phone); while it is open the caption, the dock and the notices centre on
the rest of the screen:

```
■ EFFECTS                      [ REPEAT ] [ PLAY ALL ]  [ × ]
Forest
What it does when you play
Pieces       [Lock] [Hard drop]
Line clears  [Single] [Double] [Triple] [Quad]
Cascades     [3 waves] [6 waves] [10 waves]
Chains       [Combo ×5] [Chain]
Moments      [Twist] [Clean canvas] [Level up]
Build-up     [Rush] [Fever]
← → theme · E Esc close
```

- **Press an effect** and the theme on screen plays it; the button stays lit while it runs and
  fills a thin line in the world's light for exactly as long (the player reports each effect's
  length, its events and a 500 ms linger), so you can see how long it lasts and when it is done.
  The line under the theme's name says what the effect under the pointer, the keyboard's focus
  or the one playing is ("Mega cascade · ten waves"). The arrows still change the theme, so one
  effect can be compared across worlds: press, →, press.
- **With a mouse, the tray steps back while you watch.** While an effect you pressed plays and
  the pointer is elsewhere, the panel fades to a ghost (opacity 0.14, after 0.6 s) so the effect
  can be seen whole; reaching for it brings it straight back, and it returns by itself when the
  effect is done. The keyboard's focus keeps it. Not on touch screens, where the strip is small.
- **Play all** walks through every effect with a quiet pause after each and names each one in a
  notice ("Quad · four lines"). It **folds the tray away** as it starts, so the theme has the
  whole screen, and the dock becomes the tour's (Drift and Rest step aside until it ends):

  ```
          [ ⏮ ]  [ ✦ EFFECTS · 6 OF 16 ]  [ ⏭ ]  [ ■ STOP ]
  ```

  **Next** skips ahead immediately. At the end of a single pass, Next dims and any focus
  on it moves to Stop. With **Repeat** on, a loop icon appears beside **Effects · 16/16** and
  Next goes back to the first effect. **Previous** steps back during the first two seconds
  and restarts the current effect after that. At the start of a repeating tour it wraps
  to the last effect. Skipping cancels the events left over from the previous effect.

  Keyboard and controller focus start on **Stop**. The caption fades while Stop keeps focus
  and comes back when you reach for the theme arrows. Ending the tour returns focus from
  its controls to **Effects**. Stop in the dock or tray, choosing an effect, or pressing
  **Esc** with the tray folded ends the tour. A completed tour says “Every effect played”.
- **Closing the tray only puts it away** (E, Esc, its ×, the chip): what is playing plays on,
  so an effect can be pressed and then watched with the whole screen.
- **What the themes receive is what play sends.** Each effect is a short script of the gameplay
  events in the pinned physics order (ADR-0011, `physics-callback-schedule.test.js`): HARD_DROP
  and PIECE_LOCK in one tick; then per wave COMBO (the cascade depth, from the second wave),
  LEVEL_UP when the clear crosses a level, LINE_CLEAR, TSPIN, B2B; PERFECT_CLEAR once the last
  wave has settled. Waves are 360 ms apart (the rows' 160 ms hold and the fall), combo locks
  720 ms. Payloads go through the canonical emitters (`src/events/gameplay-events.js`) with real
  pieces (shape, position on the 10 × 24 matrix, the theme's own tetromino colour) and real
  cleared rows; the one addition is `source: 'serenity-effects'`, which no theme reads. Only
  themes listen to these events, so nothing is scored, saved or unlocked.
- **Each effect stands on its own.** Themes count combos from the lock sequence
  (`src/core/combo-tracker.js`), so a Double right after a Single would be the second step of a
  combo. When the last lock cleared lines, a clearing effect first sets down one plain piece
  (900 ms before), as play would. Back-to-back puts a plain piece between its two quads for the
  same reason. Repeated presses vary: Lock walks through the seven shapes and the columns, Level
  up climbs one level each time.
- One effect at a time: a new one ends the one before it (play never overlaps two locks).
- **Where it stands** depends on the screen's shape:

  | Screen | Tray | Of the screen |
  |---|---|---|
  | Wider than 900 px and taller than 520 px | The right edge, over its own shade (a window too short for it scrolls the panel; its head is never cut off) | 480 px wide at most |
  | A phone held upright (to 640 px wide) | A strip along the bottom: one line with the theme's name, Repeat, Play all and ×, then two rows of effects that scroll sideways together, three groups to a row, fading at the edge where more wait | 172 of 844 px |
  | A tablet held upright (641–900 px wide) | The strip, its groups wrapping onto the lines they need, centred; nothing scrolls | 220 of 1180 px |
  | A phone on its side (520 px tall or less) | The strip with one row of effects | 118 of 390 px |

  Notices stand on the strip (the tray publishes its height as `--serenity-effects-h`), and the
  dock steps out while it is open; beside the panel, the caption, the dock and the notices
  centre on the rest of the screen. It steps aside with the
  world bar whenever something else has the screen (the Hub, the breathing guide, a Sukha
  session, the rest veil), and that ends what was playing. Drift holds while it is open or an
  effect plays, so the world you are trying stays. While it is in view, or Play all runs with it
  folded away, it owns Esc, as the Hub does (it listens on the way down, before Settings'
  handler in `controls.js`).
- If **Background reacts to combos** is off (Settings › Visual), the tray says so: themes ignore
  these events then.
- For captures and scripts: `serenityBlocks.gameModeManager.getCurrentMode().playEffect('quad')`
  plays one effect (ids in `EFFECTS`), with or without the tray.

**Repeat** goes round again until stopped and is saved as `serenityEffectsRepeat`. Up from
Lock reaches Play all. The D-pad and stick navigate groups and buttons while the tray is
open. Back closes it and returns focus to Effects. Another Back releases dock navigation.
A short fade finishes after the tray stops accepting input. Opening a standalone practice
closes an open tray. The game sends the same visual events as before.

## Modules

| File | Role |
|---|---|
| `src/core/game-modes/SerenityMode.js` | Lifecycle and the key map; calls into the UI below. Lost its DOM work (notices, ripples, the old shortcuts overlay, button polling) and the combo state. |
| `src/ui/serenity-mode/serenity-mode-ui.js` | Everything on screen and beside the theme, in one place: wires the modules below to the theme manager, the sound manager, the Hub and the guide. |
| `serenity-controls.js` | Input prompts, binding labels and the modal Controls card. |
| `serenity-world-bar.js`, `serenity-world-stepper.js` | The bar; stepping through your themes with the delay and the save. |
| `serenity-drift.js`, `serenity-options.js` | Drift (timers injected); the choices and their words, shared with the Hub. |
| `serenity-rest.js`, `serenity-rest-veil.js` | The rest clock; the dimming layer. |
| `serenity-touch.js`, `serenity-notice.js` | Touching the world, notices and arrival timing. |
| `serenity-effects.js`, `serenity-effects-tray.js` | The theme effects as event scripts and their player (timers injected); the tray. |
| `serenity-wake-lock.js`, `serenity-media-session.js` | Screen wake lock; media keys and system media controls. |
| `src/ui/serenity-hub/serenity-drift-panel.js` | The Themes tab's Serenity Mode panel. |
| `src/core/breath-signal.js` | The breath being followed: no DOM, no clock, no imports (boot-safe). |

Styles: `public/styles/keystone-overlays.css` (bar, notices, rest veil, ripple, effects tray),
`breathing-guide.css` (over the theme), `keystone-hub.css` (the drift panel and Controls). Motion is opacity
and transform only, every piece has a reduced-motion path, no backdrop blur.

Architecture fitness: `core-dom-globals` and `core-nondeterminism` went down (the DOM and the
clocks moved out of `src/core`).

## Tests

`tests/unit/serenity-mode-keys.test.js` (the key map, live binding labels, focus, card input, the Hub's keys, resting, the
D-pad, waking from rest on a controller), `serenity-mode-drift.test.js` (drift paces and holds,
the arrows' order, delay and save, the rest timer, touch rhythm), `camera-breath-signal.test.js`
(the signal, the camera following and returning without a jump, holds, reduced motion),
`breathing-guide.test.js` (over the theme: no stage, the theme drawing, the signal, moving
between the two places, GPU release, never in a session or outside Serenity),
`serenity-effects.test.js` (every effect's events against the physics order, through the real
emitters and the consumer-audit payload rules, effects standing on their own against
`ComboTracker`, the player's timing and each effect's reported length, Play all, stopping,
the completion notice, Previous and Next, the repeat indicator and end-of-tour focus), and the updated
`serenity-random-theme.test.js` / `serenity-breathing-session-input.test.js`.

## December verification

The December run passed 627 tests in 42 suites covering the mode keys, drift, effects,
standalone guide, Sukha input, Hub, menu, loading, rail, pause, Settings, bindings, voice and controller input.
Type checking, dependency boundaries, the production build and boot closure check passed.

The [review](serenity-mode-review/README.md) pairs the original in-game captures with the
revised surfaces and shows the alternative layouts tried in Forest. The baseline predates
the concurrent breathing and voice-controls update. Its **End practice** wording and voice
switches came from that update.

- Ran the game from the main menu in Chrome at 1600 × 900, 2560 × 1600 at 150% and a 390 × 844
  mobile viewport. Used clean storage, repeat visits and a saved visit count above three.
  Some runs used `unlockAll=1` for collection navigation, long names and contrast checks.
  Used browser key, mouse and touch events and an injected standard gamepad through the
  running game's normal input poller.
- Checked the menu, loading, first and returning arrival, idle and wake, guide and both
  placements, Hub tabs, Controls, Effects, individual reactions, Play all, Stop, Drift, Rest,
  Settings and the return to the menu. Tried rebindings on both keyboard and controller.
  Compared Forest, Grainfields, Himalayan Peak, Halcyon Apex and Cosmic Noir.
- Triggered the end of the Rest countdown in the driver and let the actual 45-second fade run.
  Checked touch after the fade and mouse, keyboard and controller during it. Long countdowns,
  drift deadlines and the effect event sequences are covered in unit tests.
- Let all 16 effects play at normal speed. Changed the song during effect four. Drift kept
  Forest until the tour ended, then switched to Galaxy. Checked the completion notice,
  focus returning to Effects and the screen clearing again. With Repeat on, stepped from
  the first effect to the last and back with keyboard, mouse, emulated touch and a simulated
  controller. The phone row fit all four controls at both ends of the tour.
- No physical phone or controller was used. Browser sound was muted. Chrome reported a blocked
  autoplay attempt before interaction. Playback time advanced in Serenity after entry.
  Listening quality, real screen sleep and platform media keys were outside this check.
