# Serenity Blocks performance session

Started 29 December 2026 at 11:12:58 CET (UTC+01:00, Europe/Stockholm).
The recommended ten hours are a planning budget. The earlier overnight
windows are complete. This session starts from published main and stays local.

- Base 4153bd41dd366a29ddff1ed5e44b38a60b727ab0, verified against origin/main.
  Empty index, no unstaged changes or untracked files. Prior benchmark
  results in MULTIPLAYER_LATENCY.md describe this baseline.
- Branch codex/serenity-performance-2026-12-29. Use git log -1 --oneline,
  git status --short and git diff --cached to recover the latest checkpoint.
  Inspect staged files and verify each commit. Keep logs and profiles out of Git.
- Preserve gameplay, authority, input fences, every visual setting and effect.
  No physical gaming GPU or live multi-account Steam available on this host.

## Coverage plan

- [ ] Multiplayer. Reproduce the long input hold on link 2704, trace host
  and peer timing, validate ordering, loss, migration and repeated matches.
- [ ] CPU. Profile simulation, garbage collection, movement, UI and bot work.
- [ ] Rendering. Measure repeated board and effect work, lifetime and reuse.
- [ ] Loading. Trace startup, online lobby entry and theme transitions.
- [ ] Stability. Check repeated rooms, restarts, leaks and long sessions.
- [ ] Tooling. Make comparisons reproducible, run the regression suite,
  release checks and production build. Document hardware-only gaps.

Next action is to replay the slow case and establish repeatable baselines.
