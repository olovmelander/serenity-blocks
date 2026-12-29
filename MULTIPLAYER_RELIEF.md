# Multiplayer recovery during unrelated cascades

Started 2026-12-29 18:46:32 +01:00 Europe/Stockholm on
codex/serenity-performance-2026-12-29 at
b8ee10c75f2db593a8f5c7a2e842dce8d589d041. Index, tracked and
untracked files clean. The overnight deadlines remain unchanged.
This is a new local follow-up to MULTIPLAYER_TRANSFER.md.

- Reproduce the 1,808 ms pause on 2 Mbps link 840341 and 1,680 ms
  on link 437. Compare the host, client and input fence at each step.
- Find a safe way for one player to recover while others cascade.
  Keep exact global transfers idle, preserve gameplay and visuals.
- Verify authority, garbage, input sequence, disconnects, migration,
  mixed versions, rematches, repeated links, build and test suite.
  Live Steam and gaming GPU testing remain unavailable here.

Next trace the two unmodified replays and review the recovery contract.
