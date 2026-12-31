# Three.js r187 to r188

## Upgrade plan

The local branch `codex/three-r188` starts at `7662f6f3`. The user requested the switch to exactly `three@0.188.0` and improvements enabled by it. Follow ADR-0007, ADR-0016 and ADR-0018 through ADR-0020. Keep the Vite chunk boundary, gameplay, quality tiers and fallbacks intact. No deployment.

1. Inspect the npm tarball, installed source and shipped bundles. Record a focused baseline on r187, repeat on an isolated r188 tree and build the same shader graphs on both backends.
2. Check async render and compute creation, binding restoration, shader warm-up, GPU timing and cleanup. Land shared compatibility fixes on r187 first, retaining coverage for failed, timed-out, hidden and overlapping work.
3. Switch the manifest, lock, version-specific contracts, notices and both copies of the renderer guidance together. Verify the exact installed dependency and keep the switch reversible in one commit.
4. Quantify relevant native improvements with the game's own code. Prefer removal of redundant work where the new library guarantees equivalent behavior. Avoid speculative changes to materials or effects.
5. Check shader builds, visual samples where available, the full suite, static gates and production assets. Recheck the real GPU theme matrix, WebGL fallback, Odyssey and frame pacing on hardware before release.

## Baseline

- Linux, Node 24.22.3, npm 11.19.1. The source and built distribution in the npm pack archive have revision 188. Its SHA-512 matched registry integrity. No physical GPU device is exposed to this environment.
- On the r187 checkout, 24 targeted files passed (423 tests, two existing skips). With the same application code and the r188 package in a disposable tree, 38 tests across nine files failed. The old contracts and fixtures pin private implementation details of the renderer. Shader and game-level validation are separate from these checks.
