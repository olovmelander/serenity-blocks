# Multiplayer responsiveness · 28 December 2026

New session from 09:24 CET (Europe/Stockholm). The earlier overnight
windows are complete. No new deadline specified. Keep this session's
fixes local. See [the previous report](LOBBY_NIGHT_REPORT.md) for prior
evidence and limits.

- Clean start on `codex/serenity-overnight-2026-12-27` at
  `bc0189503bf13ad12042a4823ab095e441b7caa9`. No staged, unstaged or
  untracked work. Read AGENTS.md, architecture index and ADRs. Prior
  tested source `e41901b`, test checkpoint `7a73b2a`.
- At 09:25 verified the requested 102-commit fast-forward of this branch
  alone from 2980240 to bc01895 with git ls-remote. Local and remote main
  remain 07adf67062f663e7f3c50d79a8511f5ea3a1430a.
- Recheck branch, recent commits, both diffs and untracked files on
  resume. Scratch tools and profiles in /workspace/scratch/sb-response-28.
  Chromium software GPU, mock transport and simulated networks here.
  Live Steam, native GPU and controller checks need target hardware.

## Coverage and next action

1. Reproduce late opponent locks with two players and a spectator.
   Separate command receipt, simulation, snapshot, application and draw.
2. Check broadcast cadence and idle traffic. Exercise host loss,
   repeated rounds, stalled rendering, input bursts and teardown.
3. Verify with current multiplayer tests, network simulations and a
   production build. Preserve rules, visual quality and wire compatibility.
