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
