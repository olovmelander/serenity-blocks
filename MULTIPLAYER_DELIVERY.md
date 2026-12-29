# Multiplayer command delivery during recovery

Started 2026-12-29 20:15:04 +01:00 Europe/Stockholm.
Branch codex/serenity-performance-2026-12-29, starting commit
cb72780fd07af0b960531da71837786d92bc82c9. Index, tracked and
untracked files clean. The previous overnight windows are closed.
This local follow-up continues MULTIPLAYER_RELIEF.md.

1. Reproduce the 1472 ms hold on link 870531 at 179776 ms. Trace
   command 209, the 624 ms wait for inputs and the 608 ms delivery.
2. Check exact input order, game authority and recovery retry cost.
   Preserve delivery guarantees, gameplay rules and visual settings.
3. Compare impaired links, partitions, migration and rematches. Run
   regression tests, release checks and an isolated production build.

Next verify the original replay and inspect the transport timeline.

## 20:27 CET | P1 delayed hard drops

Verified a20694d1 and 200f3784. Recovered the previous simulation
kit and used a clean copy of the checked out files for the baseline.
Git archive could not read one missing object in the partial clone.
The copy matched the starting revision. All 40 unchanged four-seat
timing traces matched the saved 2 Mbps runs byte for byte.

- P2's move 208 arrived after 216 ms. Drop 209 needed two transport
  retries. Its 867 ms delay also held up the reliable history replay
  and reliable READY for 851 ms. The faster reply arrived after 240 ms
  while placement 52 was live and the host had processed only 208.
- The fast READY now includes up to six same-piece inputs ending in
  a hard drop no more than 80 ms old. Only the first accepted reply
  for a predicting FFA board mismatch can use it. It goes through
  drop-hint.js and ffa-input-batching.js with the active host barrier.
  The original reliable messages and authority checks stay in place.
  See ADR 0014 and resync-input-barrier-adapter.js.
- The session test initially stopped at command 1 instead of 2. The
  drop suite passed 21/21 after the fix, including 12 added cases.
  Related checks passed 513/513 in 25 files. Scoped lint passed after
  fixing line breaks. Run `npx vitest run tests/unit/online-session-drop-hint.test.js`.
- Holding the change back until the exact incident preserved 311
  comparison frames, 124 sends, 160 packet decisions, 18 pauses,
  251 related events and 111 detail records. Compared fresh join
  nonces by seat, uniqueness and length. Identical request, inputs
  and delivery delays through the original 209. The hold fell from
  1472 to 384 ms (−73.9%). Host wait fell from 624 to 0 ms. Delivery
  changed from 608 to 144 ms due to later traffic and packet choices.
  The faster reply grew from 368 to 546 bytes. The retry still fired.
- Two unrestricted pilots carrying every final drop or its whole
  same-piece suffix increased total holds by 2.43% or 3.33% over 12
  links. The 80 ms limit reduced offers from 389 to 61 and host wait
  from 23375 to 17504 ms against the original. Total holds changed
  by −0.33%, within variation. Early trial copies with helpers linked
  back to the control were discarded and rerun with independent sources.

Next verify the remaining retransmission cost. Of 383 resends in
the original capped runs, 341 went out at or after client completion.
Test a longer initial wait with unchanged failure and retry limits,
then compare both changes together and verify compatibility.

## 20:35 CET | P2 acknowledgement timing and outstanding checks

Verified a43fd510 and 312eea78. In resync-coordinator.js the slow
handshake path for a single compressed chunk gives the first ACK
900 ms instead of 600 ms. It takes the extra 300 ms from the fourth
wait. The five sends and 3600 ms abort time remain intact. Faster
connections and multi-chunk transfers retain their previous timing.

- On the old source two new tests observed a duplicate at 600 ms.
  All 144 related checks in six files then passed. Reproduce with
  `npx vitest run tests/unit/ffa-resync-transfer.test.js`. The same
  command 209 replay now sent one 7748-byte chunk message instead
  of two 8069-byte messages. The 384 ms recovery time persisted.
- At 312eea78 the 120 capped four-player matches sent 60 repeats
  instead of 383. Pauses over one second fell 42 → 36. Total active
  ms rose 838256 → 840544 (+0.27%, within variation). Stale placement
  rejections rose 25 → 45. Duels sent 28 repeats instead of 140,
  with 9 → 12 pauses over a second. Treat this as a bandwidth and
  specific input-path improvement. Broad latency results are mixed.
- On 861474 the largest new four-player pause was 1568 ms. A second
  PREPARE sent 28 ms before READY retried three times, holding the
  actual recovery behind it. A disposable trial waited until 750 ms
  for the first retry. On that exact trace the impairment model moved
  all three losses to the next packet. The hold grew to 1616 ms.
  Compare more links before deciding whether to keep that experiment.
- Typecheck, boundaries, theme lifecycle and lint ratchet passed.
  Architecture fitness failed at 139 core clock or random calls,
  baseline 138. Two tests in an isolated copy reproduced a recent
  drop becoming ineligible when the wall clock moved a minute either
  way. Both passed using the local session clock. Next integrate the
  clock fix, repeat the gates and run the complete verification.
