# Multiplayer latency and publication

Started on 28 December 2026 at 23:28:59 CET (UTC+01:00, Europe/Stockholm).
This follow-up keeps the historical overnight and preflight reports intact.
The 08:00 CET upper bound from the preceding session is 29 December 2026,
07:00 UTC. No need to wait until then once verification finishes.

## Publication boundary

- Clean checkout at 70563da5d070e56aaa69071b38a088bf66749ef3 on
  codex/serenity-preflight-2026-12-28. No staged, unstaged or untracked work.
- Pushed that tip. The GitHub branch matched locally, exactly 86 commits
  beyond 6cf8def240cc2ccb824608b3122109063509dbfd.
- [Pull request #579](https://github.com/olovmelander/serenity-blocks/pull/579)
  merged as 06a1d343a060efa267a73326f80055907c9bf269. Verified the two parents in order and an unchanged
  tree relative to 70563da. Fast-forwarded local main.
- [PR checks](https://github.com/olovmelander/serenity-blocks/actions/runs/52399396685)
  passed. 33,630 tests passed, three skipped across 1,743 files in 1,088.17 s.
  Both npm audits reported zero vulnerabilities. Production build and
  Pages artifact checks passed. Before publishing, the public page served
  assets/app-BD7EKYQx.js (28 December 17:05:13 UTC).
- New fixes stay local on codex/serenity-latency-2026-12-28 from 06a1d343a060efa267a73326f80055907c9bf269.
  Use git log -1 --oneline, git status --short and git diff --cached
  to confirm the newest checkpoint. Before committing, inspect the staged
  patch. Check the log and status again afterwards.

## Work in progress

- [x] Reproduce high latency during exact recovery. At 70563da, ten simulated
  link seeds, 120 matches, 420 agreeing views. 60 active input holds over
  one second. A reliable READY can wait behind input retransmissions.
- [x] Trace online entry on High with two independent Chromium processes.
  Both prewarmed guests spent the full nine-second pipeline wait on a
  session with no pipeline creation, deferral or pending work.
- [ ] Validate an optional early READY copy, reordered input, lost copies,
  rematches, mixed builds, partitions and long sessions. Preserve host
  authority, all reliable messages and all input and physics checks.
- [ ] Verify a shorter wait only for a settled online lobby. Keep streamed
  content, complete pipelines, real frames and the existing post-reveal
  protection. Repeat comparisons and check input through active play.
- [ ] Verify the main workflows, public site, production build, source
  checks and full local suite. Live Steam and gaming GPU testing remain open.

Next action is to integrate the network fix after controlled comparisons.
The initial pre-merge experiments used disposable trees and test profiles
outside Git. No source was changed on the publishing branch.
