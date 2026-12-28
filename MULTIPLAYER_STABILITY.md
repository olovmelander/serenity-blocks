# Multiplayer stability · 28 December 2026

Started 15:36 CET in Europe/Stockholm. The earlier overnight deadlines
are complete and unchanged. This follow-up has no new deadline.

- On codex/serenity-overnight-2026-12-27 at
  ac4f8ddac61712cb6c7827ea5c153c5d51a16819. No pre-existing staged,
  unstaged or untracked changes. Already 22 local commits past bc01895.
  Keep new commits local and leave main untouched.
- Read AGENTS.md, the architecture index, relevant decisions and prior
  journals. See [the preceding report](MULTIPLAYER_RESPONSE.md).
- Scratch replay fixtures in /workspace/scratch/sb-repair-28. The base
  copy contains the starting sources. Profiles and traces stay outside Git.
  Node 24.22.3, four CPU equivalents and 16 GiB. Mock links and software
  rendering here. Live Steam, native GPUs and controllers remain untested.

## Initial checklist

1. Reproduce resyncs and measure time with controls blocked. Identify
   the cause before changing prediction or recovery.
2. Count host bytes on matched workloads. Preserve the cadence of
   visible changes, acknowledgements, keyframes and late-join recovery.
3. Stress rematches with a watcher. Check retained heaps, listeners,
   timers and board history.
4. Repeat multiplayer, mixed-build and full regression checks and build.
   Check the branch, diff and local recovery bundle before handoff.

Next start the long-session control and trace impaired games at the
same seeds as the preceding audit. No fixes claimed yet.
