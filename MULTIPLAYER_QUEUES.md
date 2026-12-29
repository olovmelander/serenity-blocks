# Multiplayer recovery and late movements

Started 2026-12-29 21:35:40 +01:00 Europe/Stockholm. Continuing
codex/serenity-performance-2026-12-29 from
86efc5d5dfab53fce379705f3698e2f3daa8e46e with a clean index,
working tree and untracked list. Follow-up to MULTIPLAYER_DELIVERY.md.
The previous overnight deadlines remain closed. Keep changes local.

1. Reproduce the 1520 ms hold on capped link 437 and trace both
   directions of the ordered transport. Check real channel semantics.
2. Investigate stale movement on links 22038 and 849398. Compare
   lock time, command delivery and rejection at the same placement.
3. Test fixes with loss, delay, rematches, migration and older peers.
   Preserve input order, host authority, visuals and game timing.
4. Repeat the link comparisons, full regression suite and build.

Next verify the baseline replays and inspect the transport contract.

## 21:43 CET | P1 link 437

Verified c785a15c, 3765a14d and cad0f2dd. Recovered the prior local
test kit. Unmodified timing traces from 437, 22038 and 849398 matched
their archived controls byte for byte. The first runner incorrectly
returned failure even on an explicit exit 0. Corrected its status
check. A diagnostic hook also collided with a fixture variable.
Renamed the hook and repeated all three traces with identical results.

The Steam binding uses one physical channel. Logical channels track
sequence numbers. Moving a large board to another logical number would
leave it behind earlier reliable traffic. Preserve reliable ordering.

- At 369848 ms the host sent a 342-byte notification to P2 for its
  own clear. Two simulated transport retries held it for 861 ms.
  The peer's clear handler unconditionally ignores its own animation.
  This copy delayed the board, a keyframe, a heartbeat and a respawn.
  3765a14d excludes only the owner from that broadcast. The host still
  animates opponents locally. Other peers and spectators receive the
  same reliable cue. The addressed counter notification is unchanged.
- See ffa-p2p-game-state.js and steam-networking.js. The updated
  ffa-opponent-clean-canvas test and two new outbound role cases failed
  before the fix. All 515 checks across 22 related files passed after.
  Scoped lint reported 16 warnings and no errors. Architecture passed.
- A second stall occurred before capture. The first hard-drop copy was
  sent at 369016 ms and reached the host at 369208 ms after PREPARE.
  The host discarded it during setup, waiting until 369848 ms to apply
  command 505. cad0f2dd lets this existing copy follow normal input
  checks while the host prepares a desync repair. It cannot authorize
  capture. Only the first accepted READY can supply a shortcut once
  the fence closes. No new packets, deadlines, trust or gameplay rules.
- See drop-hint.js and ADR 0014. The regression initially saw input
  1 instead of 2. After the fix all 33 drop tests and 528 checks in
  25 related files passed, including incomplete, post-fence and
  unrelated repairs. Scoped lint and architecture passed.

| Same P2 incident | Handshake ms | Host wait ms | Board delivery ms | Active hold ms |
| --- | ---: | ---: | ---: | ---: |
| 86efc5d5 | 208 | 708 | 604 | 1520 |
| Skip owner echo only | 208 | 708 | 252 | 1168 |
| Both fixes | 208 | 68 | 220 | 496 |

The controlled replay enabled both changes at 369192 ms. The same
request, 554 comparison frames, 240 recovery sends, 311 packet choices,
35 earlier holds and 500 related events matched. Inputs 502–505
applied exactly once. P1 and P3 received the same three rows. The
board still queued briefly behind a keyframe. Subsequent packet
choices can change. Across 40 unrestricted capped four-player links
the echo fix alone changed holds over one second from 39 to 34,
total active time by −1.11% within variation, and stale rejections
from 58 to 68. Next measure both fixes together and trace each late
command against the owner's and host's actual gravity phases.

## 21:54 CET | P1 late input investigation

Verified cde64ebb. No production edits since cad0f2dd. Compared all
three changed source files byte for byte with the copy used to test
both fixes. The later unit test additions are in the real checkout.

- Replayed all 18 baseline capped four-player links with stale input.
  Timing matched the saved controls byte for byte. The 58 rejected
  commands covered 21 pieces. Peers sent 53 before the observed host
  lock and five after. The last host observation for each piece showed
  it resting on the stack. For the first missing command on each piece,
  13 fast drop copies would arrive at or near lock or later, four were
  lost and four did not include that command. Six sampled level 9
  links had 807 late commands across 250 pieces, 229 sent after lock.
- On 22038 P2 moved at 251568 ms. Host lock was visible at 251792.
  Two retries delayed the reliable move for 767 ms and the fast drop
  was lost. On 849398 P1 moved at 332104 with 64 ms until local
  gravity. Its 228 ms delay and lost drop copy missed host lock at
  332312. Movement 332 and commands 333–335 reached a new piece.
  Rejecting them protects that piece. The command numbers alone
  cannot establish that an earlier code change caused more rejects.
- A disposable early sideways copy for moving off a ledge reached
  the host at 332216 on 849398. All four commands applied once.
  The same 500 frames, 206 sends, 269 packet decisions and 427 events
  matched before intervention. With normal play on 40 links this
  trial raised capped stale rejections from 59 to 66 and pauses over
  one second from 25 to 27. Duels rose from 5356 to 5442 rejections
  and total active time by 6.83%. Discarded it. A narrower scratch
  version also had an inconsistent packet observation in one new test
  (136/137 passed, isolated rerun passed). Neither version is shipped.
- The two committed fixes together yielded 25 long capped holds
  compared with 39, and 59 late commands compared with 58. Duel
  rejections fell 5744 to 5356, but six long holds replaced four.
  Link 855436 had a separate 1520 ms active pause. Both fast READY
  copies were lost. A reliable replay of 379–380 delayed READY 861 ms
  even though both originals reached the host first. An essential
  keyframe then delayed the repair by 740 ms. The raw phases include
  96 ms eliminated. The largest capped four-player pause on 843360
  waited behind an attack request, then the repair itself retried.

Next measure these queue effects across all three panels. Finish Wi-Fi,
cross-version, migration, board, endurance, build and complete tests.
