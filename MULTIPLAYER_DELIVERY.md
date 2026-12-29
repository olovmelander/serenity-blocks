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
