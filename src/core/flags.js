// @ts-check
/**
 * Central runtime-flag registry + shared reader (remediation plan Phase 0.6).
 *
 * Reader precedence: URL `?name=1`/`?name=0` → localStorage `serenity.<name>`
 * ('1'/'0') → default. The installed Electron app loads from file:// with no
 * query string, so localStorage is the toggle a user has in the DevTools
 * console (`localStorage.setItem('serenity.lockEvents','0')` + reload); the
 * URL param wins in dev. This is the exact semantics of the former
 * `readNetFlag` (ffa-p2p-game-state.js) / `readOnlineNetFlag`
 * (OnlineMultiplayerMode.js) clones, now defined once.
 *
 * Registry policy (enforced by tests/unit/flag-registry.test.js):
 * - kind 'permanent-ops': quality tiers, debug/diagnostics, a11y, capture
 *   harness knobs. Exempt from expiry governance. Theme-local URL knobs
 *   (forceWebGL, no*, seed/fixedDt/playback, …) stay declared in their themes
 *   and are NOT listed here — they are permanent-ops by convention.
 * - kind 'refactor': temporary migration/rollback levers. Every entry MUST
 *   declare either a dated `expiry` (new Movement C flags) or a
 *   `graduationBar` (pre-existing flags whose graduation criteria live in the
 *   remediation plan, e.g. §6A.1). A dated expiry in the past fails CI — the
 *   "time bomb" that stops release flags outliving their purpose.
 * - CAP: at most 2 refactor flags with dated expiries may be active at once
 *   (Movement C ground rule — code paths double per flag).
 *
 * Call sites remain authoritative for defaults today (they pass defaultOn);
 * registry defaults are documentary until call sites migrate to
 * `readFlag(name)`. Where both exist they must agree.
 *
 * @typedef {Object} FlagDecl
 * @property {string} name            URL param / localStorage suffix
 * @property {boolean|string|null} default
 * @property {string} purpose
 * @property {'permanent-ops'|'refactor'} kind
 * @property {string} [expiry]        ISO date — required for NEW refactor flags
 * @property {string} [graduationBar] plan §ref defining when the flag graduates
 * @property {string} [reader]        'flags' (this module) | 'local' (own idiom, not yet migrated)
 */

/**
 * Resolve a runtime feature flag.
 * @param {string} name
 * @param {boolean} [defaultOn] - falls back to the registry default, else false.
 * @returns {boolean}
 */
export function readFlag(name, defaultOn = registryDefault(name)) {
    if (typeof window === 'undefined') return defaultOn;
    const search = (window.location && window.location.search) || '';
    if (new RegExp(`[?&]${name}=1\\b`).test(search)) return true;
    if (new RegExp(`[?&]${name}=0\\b`).test(search)) return false;
    try {
        const ls = window.localStorage && window.localStorage.getItem(`serenity.${name}`);
        if (ls === '1') return true;
        if (ls === '0') return false;
    } catch (e) { /* localStorage unavailable — fall through to default */ }
    return defaultOn;
}

/** @type {FlagDecl[]} */
export const FLAG_REGISTRY = [
    {
        name: 'unlockAll',
        default: false,
        purpose: 'URL-only theme, song and breathing-world development access without saved collection grants; '
            + 'a shipped desktop build without diagnostics ignores it (src/ui/developer-surfaces.js)',
        kind: 'permanent-ops',
        reader: 'local',
    },
    {
        name: 'photosensitivityWarning',
        default: true,
        purpose: 'the photosensitivity warning that opens every launch; 0 skips it (harnesses, captures, a diagnostics '
            + 'run). skipIntro=1 skips it too; a shipped build without diagnostics honours neither. Read by '
            + 'src/ui/photosensitivity-warning.js before the bundle loads (ADR-0021)',
        kind: 'permanent-ops',
        reader: 'local',
    },
    // ── Netcode (read via readFlag in ffa-p2p-game-state.js / OnlineMultiplayerMode.js) ──
    {
        name: 'simTickNetcode', default: false, purpose: '60Hz fixed sim-tick netcode (host accumulator + jitter-buffer rate)', kind: 'refactor', graduationBar: 'plan §5.3 subsumes it — fold into the unified fixed tick, then delete', reader: 'flags',
    },
    {
        name: 'adaptiveInputJitter', default: false, purpose: 'adaptive host InputJitterBuffer mode', kind: 'refactor', graduationBar: 'plan §6A.1 flag matrix soak + pinning test', reader: 'flags',
    },
    {
        name: 'lockEvents', default: false, purpose: 'reliable authoritative board snap on every piece lock', kind: 'refactor', graduationBar: 'plan §6A.1 (conflicts with snapshot interpolator while off)', reader: 'flags',
    },
    {
        name: 'authoritativeAttacks', default: false, purpose: 'host-authoritative attack resolution', kind: 'refactor', graduationBar: 'plan §6B.1 — requires Phase 5 determinism', reader: 'flags',
    },
    {
        name: 'deterministicGarbage', default: false, purpose: 'deterministic garbage seeding', kind: 'refactor', graduationBar: 'plan §6A.1 flag matrix soak', reader: 'flags',
    },
    {
        name: 'localBoardHold', default: true, purpose: 'anti-flicker: keep locally-predicted board until host acks latest input', kind: 'refactor', graduationBar: 'rollback lever — delete with plan §6B.3 input-stream remote boards', reader: 'flags',
    },
    {
        name: 'holdStats', default: true, purpose: 'extend local-board hold to score/lines/level + garbage queue', kind: 'refactor', graduationBar: 'rollback lever — delete with plan §6B.3', reader: 'flags',
    },
    {
        name: 'peerLocalSim', default: true, purpose: 'PEER-OWNS-BOARD full local sim on peer (the peer owns its board)', kind: 'refactor', graduationBar: 'rollback lever — becomes the only path in plan §6B.3, then delete', reader: 'flags',
    },
    {
        name: 'opponentClearEvents', default: true, purpose: 'grid-free GAME_LINES_CLEAR flash on opponent mini-boards', kind: 'refactor', graduationBar: 'rollback lever — plan §6A.1', reader: 'flags',
    },
    {
        name: 'garbageIdempotent', default: true, purpose: 'dedupe garbage adopt by attackId:lineIndex', kind: 'refactor', graduationBar: 'rollback lever — plan §6A.1', reader: 'flags',
    },
    {
        name: 'garbageDrainAll', default: true, purpose: 'drain entire garbage queue per spawn (local-MP parity)', kind: 'refactor', graduationBar: 'rollback lever — plan §6A.1', reader: 'flags',
    },
    {
        name: 'downloadJoin', default: false, purpose: 'drop-in mid-match join via state download', kind: 'refactor', graduationBar: 'plan §6A.6 join/resync state machine graduates it', reader: 'flags',
    },
    {
        name: 'migrationEpoch', default: false, purpose: 'host-migration epoch fencing', kind: 'refactor', graduationBar: 'plan §6A.1 flag matrix soak', reader: 'flags',
    },
    {
        name: 'readyBarrier', default: false, purpose: 'all-players-ready round-restart syncpoint', kind: 'refactor', graduationBar: 'plan §6A.6 (reseed barrier)', reader: 'flags',
    },
    {
        name: 'adaptiveInterp', default: false, purpose: 'adaptive snapshot-interpolation delay', kind: 'refactor', graduationBar: 'plan §6A.1 flag matrix soak', reader: 'flags',
    },
    {
        name: 'netDiag', default: true, purpose: '1/sec 📡 [NET] peer network-health console summary', kind: 'permanent-ops', reader: 'flags',
    },
    {
        name: 'netEventLog', default: true, purpose: 'in-memory net event ring log (512 entries)', kind: 'permanent-ops', reader: 'flags',
    },
    {
        name: 'desyncCheck', default: true, purpose: 'peer-local-sim divergence backstop (digest compare → forceLocal resync); plan §1.2', kind: 'permanent-ops', reader: 'flags',
    },
    {
        name: 'wireV2',
        default: false,
        purpose: 'opt-in protocol-v2 raw snapshot frames for the plan §6A.4 two-peer bandwidth soak',
        kind: 'refactor',
        // Re-dated from 2026-10-31, from 2026-11-30, then from 2026-12-31: the two-machine soak
        // that graduates it (test T4 of the Steam release plan) needs real Steam on two machines
        // and has not run yet. The game launches on protocol 1 (ADR-0013, third amendment).
        expiry: '2027-03-31',
        reader: 'flags',
    },

    // ── Boot / intro (local readers in main.js / boot-warp-transition.js / intro-animation.js;
    //    themeWarmAsync goes through readFlag, ADR-0020) ──
    {
        name: 'noThemeWarm', default: false, purpose: 'kill-switch: skip pre-intro theme WebGPU warm', kind: 'refactor', graduationBar: 'plan §4.7 boot state machine replaces the warm choreography', reader: 'local',
    },
    {
        name: 'noBootWarp', default: false, purpose: 'disable WebGPU hyperspace boot reveal', kind: 'refactor', graduationBar: 'plan §4.7 — graduate to permanent-ops a11y toggle or delete', reader: 'local',
    },
    {
        name: 'introV2', default: true, purpose: 'intro v2 vs legacy intro', kind: 'refactor', graduationBar: 'delete legacy intro after one stable release on v2', reader: 'local',
    },
    {
        name: 'themeWarmAsync',
        default: true,
        purpose: 'boot/loading surfaces create render pipelines async (intro, theme prewarm, mode-entry '
            + 'overlay + its content wait, boot-warp prime) and the ident runs its moving hold; '
            + 'rollback =0 (ADR-0020)',
        kind: 'refactor',
        graduationBar: 'delete after scripts/boot-smoothness-probe.mjs cold boot + --scenario=mode-entry stay clean '
            + 'for one release',
        reader: 'flags',
    },
    {
        name: 'themeSwitchBehind',
        default: true,
        purpose: 'an in-play theme switch (Level-mode level-up, Random timer) builds the incoming theme hidden '
            + 'behind the playing one, async pipelines and a per-frame node-build budget, then crossfades; '
            + 'rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after the level-switch probe stays under 0.5 s per switch for one release',
        reader: 'flags',
    },
    {
        name: 'mipmapPipelineWarm',
        default: true,
        purpose: 'a theme renderer compiles the three.js mipmap pipelines (rgba8unorm, -srgb, rgba16float, r8unorm) '
            + 'with createRenderPipelineAsync right after init, into the three.js cache, instead of the synchronous '
            + 'create on the GPU process when its first texture needs mips; rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after the theme fleet bench shows no synchronous mipmap pipeline in a switch for one release',
        reader: 'flags',
    },
    {
        name: 'lookSkySharedDevice',
        default: true,
        purpose: 'the look-around sky of a tall well (Odyssey\'s tall orbs, Infinity) borrows the session\'s warmed GPU '
            + 'device when one is ready instead of making its own, which held the GPU process for 32-38 ms under the '
            + 'gate of an Odyssey session\'s first tall orb (src/ui/infinity/ascent/ascent-sky-stage.js); rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after a device log of a first tall orb entry shows no device made under the gate for one release',
        reader: 'flags',
    },
    {
        name: 'clearedOrbThemeLetGo',
        default: true,
        purpose: 'back on the Odyssey map from a cleared orb, its theme is let go once the map rests instead of '
            + 'staying paused until the next orb\'s theme starts, where its GPU device going away held the GPU process '
            + 'and the entry gate\'s passage for 25-49 ms (src/ui/odyssey/odyssey-resting-device.js); rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after a trace of three orb entries shows no device destroyed under the gate for one release',
        reader: 'flags',
    },
    {
        name: 'pickedOrbThemeBuild',
        default: true,
        purpose: 'the picked Odyssey orb\'s theme is built hidden behind the resting map while its card is open, and '
            + 'Play resumes it, instead of the build standing 0.2-1.6 s under the entry\'s shut gate with its stalls in '
            + 'the gate\'s passage (src/ui/odyssey/odyssey-picked-theme-build.js); rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after one release with no report of the map hitching while an orb\'s card is open',
        reader: 'flags',
    },
    {
        name: 'journeyThemeBuild',
        default: true,
        purpose: 'the next Odyssey orb\'s theme is built hidden behind the cleared orb\'s theme while its completion '
            + 'sheet is read, and the journey\'s entry resumes it, instead of the build standing 0.3-1.4 s under that '
            + 'entry\'s shut gate with its stalls in the gate\'s passage '
            + '(src/ui/odyssey/odyssey-journey-theme-build.js); rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after one release with no report of a completion sheet hitching or of a wrong '
            + 'theme behind an orb entered from Continue',
        reader: 'flags',
    },
    {
        name: 'themeDeviceAtRest',
        default: true,
        purpose: 'Odyssey hands an orb\'s theme a GPU device made while the map rested, or at the click, instead of '
            + 'each theme making its own under the entry gate, where it held the GPU process and the gate\'s passage '
            + 'for 35-39 ms in every entry (src/ui/odyssey/odyssey-resting-device.js); rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after a trace of three orb entries shows no device made under the gate for one release',
        reader: 'flags',
    },
    {
        name: 'coveredEntryAsyncComposite',
        default: true,
        purpose: 'a theme built behind a cover that waits for its pipelines (the Odyssey entry gate) compiles its '
            + 'final composite async too, and a composite still compiling when the cover lifts is created '
            + 'synchronously then (src/rendering/async-render-pipelines.js): it was the one pipeline every entry '
            + 'created on the GPU process, 54-104 ms in which the gate stood still; rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after the Odyssey feel probe shows no synchronous pipeline in an orb entry for one release',
        reader: 'flags',
    },
    {
        name: 'charmIconsWholeWarm',
        default: true,
        purpose: 'the Odyssey charm icons compile all four icons, three\'s output pass and the studio\'s mipmap '
            + 'pipeline before their first frame (src/ui/odyssey/odyssey-charm-icon-stage.js): compileAsync left '
            + 'out the three icons its camera does not frame, and they were compiled synchronously under the gate '
            + 'of a session\'s first orb, a stall of 0.2-0.34 s for a save that holds charms; rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after the Odyssey feel probe shows no synchronous charm-icon pipeline in a first orb entry for one release',
        reader: 'flags',
    },
    {
        name: 'uniformRangeCounters',
        default: true,
        purpose: 'three r187 uniform groups tell an already queued uniform from a cycle counter instead of a Set '
            + 'filled and cleared at every upload (src/rendering/three-uniform-update-ranges.js): the Set left dead '
            + 'tables in the old heap, and a major collection with a burst of late frames 6-13 times a minute on the '
            + 'Odyssey map; rollback =0',
        kind: 'refactor',
        graduationBar: 'delete the flag after one release with no report of a stale uniform; delete the module when '
            + 'three no longer keeps the Set (tests/unit/three-uniform-update-ranges.test.js fails then)',
        reader: 'flags',
    },
    {
        name: 'switchSlicedBuilds',
        default: true,
        purpose: 'three r187: the hidden incoming theme of an in-play switch builds every new material between '
            + 'frames, a shader stage at a time (NodeBuilder.buildAsync), instead of whole inside a frame; rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after the theme fleet bench switch freezes stay at or below the r187 baseline '
            + 'for one release',
        reader: 'flags',
    },
    {
        name: 'themeDeviceSpare',
        default: true,
        purpose: 'a theme start takes a GPUDevice requested ahead of time (src/rendering/theme-device-spare.js) '
            + 'instead of waiting 150-500 ms for requestAdapter + requestDevice; the renderer still owns and '
            + 'destroys it; rollback =0',
        kind: 'refactor',
        graduationBar: 'delete after one release with no device-loss or leak reports (VRAM census flat over theme visits)',
        reader: 'flags',
    },

    // ── Odyssey (local readers in OdysseyMode.js / odyssey-url-flags.js / OdysseyBoardController.js /
    //    LevelNodeManager.js) ──
    {
        name: 'odysseyKeepBoard', default: true, purpose: 'keep WebGPU board resident across level entry/return', kind: 'refactor', graduationBar: 'Odyssey masterplan — delete the non-resident path after a stable release', reader: 'local',
    },
    {
        name: 'odysseyChapterEvict', default: false, purpose: 'chapter LRU eviction (built, default-off; masterplan #1 flip)', kind: 'refactor', graduationBar: 'Odyssey masterplan §assets — flip default-on after eviction soak', reader: 'local',
    },
    {
        name: 'odysseyCoreInstanced', default: true, purpose: 'instanced level-node cores vs legacy per-node meshes', kind: 'refactor', graduationBar: 'delete legacy per-node path after a stable release', reader: 'local',
    },
    {
        name: 'odysseySerialInit', default: false, purpose: 'fully-serial create→compile chain (driver insurance)', kind: 'refactor', graduationBar: 'delete if unused after Odyssey loading work (plan memo) completes', reader: 'local',
    },
    {
        name: 'odysseyFastStartOff', default: false, purpose: 'disable fast-start warm scope (warm all chapters pre-reveal)', kind: 'refactor', graduationBar: 'Odyssey masterplan — delete with the warm-scope decision', reader: 'local',
    },
    {
        name: 'odysseyBgWarm', default: true, purpose: 'background render-warm of chapters (kill-switch when 0)', kind: 'refactor', graduationBar: 'Odyssey masterplan background-load jank item', reader: 'local',
    },
    {
        name: 'odysseyDomeCullOff', default: false, purpose: 'rollback: disable global atmosphere-dome culling', kind: 'refactor', graduationBar: 'delete after dome culling survives a stable release', reader: 'local',
    },
    {
        name: 'odysseyLightsFirst', default: false, purpose: 'lights-before-compile ordering experiment (cold-start suspect)', kind: 'refactor', graduationBar: 'Odyssey masterplan cold-start item — decide and delete', reader: 'local',
    },
    {
        name: 'odysseyEagerWindowOff', default: false, purpose: 'disable startup chapter-window restriction', kind: 'refactor', graduationBar: 'Odyssey masterplan loading item', reader: 'local',
    },
    {
        name: 'odysseyWarpPreinit', default: 'off', purpose: 'warp transition pre-init timing A/B (immediate|defer|off); off since nothing plays it', kind: 'refactor', graduationBar: 'A/B lever — pick a winner and delete', reader: 'local',
    },
    {
        name: 'odysseySharpen',
        default: true,
        purpose: 'RCAS sharpen (r185 SharpenNode) on DRS-upscaled Odyssey output (rollback when 0)',
        kind: 'refactor',
        graduationBar: 'three r185 upgrade plan §11 item 4 — delete the opt-out after the sharpen survives '
            + 'a stable release at the 0.65 DRS floor',
        reader: 'local',
    },
    {
        name: 'owmDirtyCheck', default: true, purpose: 'opponent mini-board dirty-check repaint skip (rollback when 0)', kind: 'refactor', graduationBar: 'delete after a stable release with dirty-check on', reader: 'local',
    },

    // ── Movement C / Phase 5 (declared BEFORE the phase starts — plan §Movement C
    // ground rule (a): every transform ships dark on main behind a registry flag) ──
    {
        name: 'rngV2', default: false, purpose: 'sfc32 per-subsystem PRNG (src/core/rng.js) replaces the LCG as the sim randomness source — plan §5.6', kind: 'refactor', graduationBar: 'plan §5.10 differential gate clean over the 50-session soak, then the §5.0 cutover ladder; delete legacy LCG + flag together', reader: 'local',
    },
    {
        name: 'fixedTick', default: false, purpose: '60Hz fixed-tick simulation (integer accumulators, unified clamp) — plan §5.3', kind: 'refactor', graduationBar: 'plan §5.0 cutover ladder: differential gate → online-MP default-on → solo → one release with legacy rollback → delete legacy + flag together', reader: 'flags',
    },
    {
        name: 'cascadeShadow', default: false, purpose: 'production differential: run the pure §5.2 resolveCascade in shadow against legacy processPhysics on every lock, diff end-state + hole masks, log divergence — plan §5.10', kind: 'refactor', graduationBar: 'plan §5.10 legacy-deletion gate (≥50 clean sessions, ≥5 human) → resolver cutover replaces legacy processPhysics; flag dies with the legacy path', reader: 'flags',
    },
    {
        name: 'cascadeV2', default: false, purpose: '§5.2 cutover: processPhysics dispatches to the resolver-driven wave replay (resolveCascade first, animation replays precomputed waves; commit-per-wave per ADR-0011) instead of the legacy discover-as-you-animate loop', kind: 'refactor', graduationBar: 'plan §5.0 cutover ladder: §5.10 soak clean (shadow + cascadeV2 together = runtime self-check) → online-MP default-on → solo → one release with legacy rollback → delete processPhysicsLegacy + flag together', reader: 'flags',
    },
];

/** @param {string} name @returns {boolean} */
function registryDefault(name) {
    const decl = FLAG_REGISTRY.find((f) => f.name === name);
    return typeof decl?.default === 'boolean' ? decl.default : false;
}
