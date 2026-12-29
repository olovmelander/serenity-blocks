# Multiplayer input replay and full snapshots

Started 2026-12-29 22:33:41 +01:00 Europe/Stockholm.
Branch codex/serenity-performance-2026-12-29 at
1a1f410c6f97ffcf4e87a225c5c1fc81a661d1b6 with a clean index,
working tree and untracked list. Continuing MULTIPLAYER_QUEUES.md
after the earlier fixed windows. Keep changes local.

1. Reproduce the 1520 ms duel freeze on 855436 and separate the
   repeated input delay from the wait for a full snapshot.
2. Investigate stale commands near gravity lock at higher levels.
3. Test snapshot delivery changes without breaking deltas, old
   clients, handoffs or rematches. Keep gameplay and visuals intact.
4. Verify with paired links, migration, rematches, endurance, the
   complete suite and production build. Preserve failures and seeds.

Next compare fresh traces with the prior recorded controls.
