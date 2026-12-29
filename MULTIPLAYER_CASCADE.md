# Multiplayer recovery during overlapping cascades

Started 2026-12-29 15:16:24 +01:00 Europe/Stockholm on
`codex/serenity-performance-2026-12-29` at
`04f4e248c2be16e6a21cb58113198ce96184bb41`. This follow-up has no new
overnight deadline. Earlier windows in OVERNIGHT_AUDIT.md have closed.
No staged, unstaged or untracked changes at entry. The last verified game
change was 28e879e7. The published baseline remains 4153bd41.
Keep the checkpoints local. Resume from Git history and this journal.

## Initial coverage and next action

- Exercising the previous slowest eight-player recovery, link 731921,
  seed 11953, case 7, three two-minute rounds. Compare the host wait,
  input fence, transfer and final results with MULTIPLAYER_INPUT.md.
- Inspect why the peer needs recovery, when the controls freeze, and
  when the host can send a safe snapshot. Keep the complete world,
  contiguous input and authority checks in ADR-0014.
- Pending a reproduced cause, test a small fix on matched links including
  251227. Check the tail, total held time, requests, bytes and rematches.
- Pending regression, migration, endurance, source and production checks.
  Real Steam relay timing and gaming GPU measurements remain unavailable.
