/** URL reference data audited against Odyssey's active readers, not historical flags. */
const BOARD = 'src/rendering/odyssey/OdysseyBoardController.js';
const MODE_FLAGS = 'src/core/odyssey/odyssey-url-flags.js';
const EARTH = 'src/rendering/odyssey/chapter-environments/earth-core.js';
const COSMOS = 'src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
const PILOT = 'src/rendering/odyssey/pilot/odyssey-webgpu-pilot.js';
const WORLD_SCOPE = 'Odyssey world, chapters 2–5 (One World enabled)';
const ON = '1 or true enables; other values disable';
const OFF = '0, false or off disables; other values enable';

function parameter(name, description, values, defaultValue, exampleValue, extra = {}) {
    return {
        name,
        category: 'Odyssey',
        scope: 'Odyssey world map',
        description,
        values,
        defaultValue,
        example: `${name}=${exampleValue}`,
        sources: [BOARD],
        ...extra,
    };
}

function toggle(name, description, extra = {}) {
    return parameter(name, description, ON, 'Off', '1', extra);
}

export const ODYSSEY_URL_PARAMETERS = Object.freeze([
    parameter(
        'odysseyEditor',
        'Opens the Odyssey layout editor for arranging the journey.',
        '1 enables; other values disable',
        'Off',
        '1',
        {
            scope: 'Odyssey; development builds only',
            sources: [MODE_FLAGS],
            notes: 'Ignored in production builds. The editor can change and export layout data.',
        },
    ),
    parameter(
        'odysseyDebug',
        'Exposes Odyssey console handles for development and capture tools.',
        '1 enables; other values do not opt in',
        'On in development builds; off in production',
        '1',
        {
            sources: [MODE_FLAGS],
            notes: 'Does not automatically start or unlock an orb. '
                + 'Calling testOdysseyLevel in the console can change real saved progression.',
        },
    ),
    parameter(
        'odysseyAAA',
        'Shows the Odyssey diagnostics overlay and exposes console debug handles.',
        '1 enables; other values disable the overlay',
        'Overlay off; console handles already on in development',
        '1',
        {
            sources: [MODE_FLAGS, 'src/rendering/odyssey/composition/odyssey-debug-overlay.js', BOARD],
            notes: 'The cinematic rendering already runs by default. '
                + 'odysseyOverlay=0 or odysseyNoOverlay=1 hides this overlay.',
        },
    ),
    parameter(
        'odysseyOverlay',
        'Suppresses the diagnostics overlay requested by odysseyAAA=1.',
        '0 or false hides; other values leave odysseyAAA in control',
        'Follows odysseyAAA',
        '0',
        {
            sources: ['src/rendering/odyssey/composition/odyssey-debug-overlay.js'],
        },
    ),
    parameter(
        'odysseyNoOverlay',
        'Hides the Odyssey diagnostics overlay.',
        '1 hides; other values leave odysseyAAA in control',
        'Off',
        '1',
        {
            sources: ['src/rendering/odyssey/composition/odyssey-debug-overlay.js'],
        },
    ),
    parameter(
        'odysseyCaptureChapters',
        'Restricts chapter loading to a chosen set for bounded captures.',
        'Comma-separated chapter numbers 1–8',
        'No capture restriction',
        '1,6',
        {
            sources: [BOARD, MODE_FLAGS],
            notes: 'Disables normal background loading, chapter eviction and chapter detail switching. '
                + 'Its presence also exposes debug handles; it does not grant orb completion.',
        },
    ),
    parameter(
        'odysseyKeepBoard',
        'Keeps the world map in memory while an orb is played, reducing return loading.',
        OFF,
        'On',
        '0',
        { sources: [MODE_FLAGS] },
    ),
    parameter(
        'odysseyCoreInstanced',
        'Uses shared rendering for orb cores; disabling restores separate orb meshes.',
        OFF,
        'On in the browser',
        '0',
        { sources: ['src/rendering/odyssey/LevelNodeManager.js'] },
    ),
    parameter(
        'odysseySerialInit',
        'Creates and compiles chapters serially to investigate driver startup problems.',
        '1 enables; other values disable',
        'Off',
        '1',
    ),
    parameter(
        'odysseyWarmupMode',
        'Chooses how much of the journey is prepared before the map appears.',
        'current (focus, focused, minimal); full (journey, all); off (none, skip)',
        'current',
        'full',
        {
            sources: [BOARD, 'src/rendering/odyssey/odyssey-performance-utils.js'],
            notes: 'Case-insensitive. An explicit recognized mode takes precedence over odysseyFastStartOff.',
        },
    ),
    toggle(
        'odysseyFastStartOff',
        'Warms the full available journey before reveal instead of only the current chapter.',
        {
            notes: 'Applies when odysseyWarmupMode is absent or unrecognized.',
        },
    ),
    toggle(
        'odysseyMotionWarm',
        'Warms a short moving path behind the loading overlay to investigate first-motion hitches.',
        {
            notes: 'Only applies with the current-chapter warmup mode.',
        },
    ),
    toggle('odysseyEagerWindowOff', 'Disables the initial chapter neighborhood limit so startup loads all chapters.'),
    parameter(
        'odysseyWarpPreinit',
        'Chooses when the portal transition renderer is prepared (nothing plays it, so off by default).',
        'immediate, defer or off (case-insensitive)',
        'off',
        'immediate',
        {
            sources: ['src/core/game-modes/OdysseyMode.js'],
        },
    ),
    parameter(
        'odysseyEffectWarm',
        'Prepares hidden theme effects during orb loading before they first appear in play.',
        '1 enables; other values disable',
        'Off',
        '1',
        {
            scope: 'Odyssey orb loading', sources: ['src/rendering/odyssey/effect-prewarm.js'],
        },
    ),
    parameter(
        'odysseyDeferSeamCompiles',
        'Defers world and chapter-transition shader compilation until after the map reveal.',
        '0 disables; other values enable',
        'On',
        '0',
        {
            notes: 'odysseyDeferSeamCompilesOff=1 also disables this behavior.',
        },
    ),
    toggle('odysseyDeferSeamCompilesOff', 'Disables deferred transition compilation, '
        + 'restoring the pre-reveal barrier.'),
    parameter(
        'odysseyHoldRevealCompiles',
        'Holds the shader compilation left for after the map reveal until the loading cover has faded.',
        '0 starts it as the map goes live; other values hold it',
        'On',
        '0',
        {
            scope: 'Odyssey map loading', sources: ['src/rendering/odyssey/OdysseyBoardController.js'],
        },
    ),
    parameter(
        'odysseyWarmPipelinesAsync',
        'Compiles the post chain off the frame while the map warms up under the loading cover.',
        '0 creates its pipelines in the warm-up frames; other values compile them beside it',
        'On',
        '0',
        {
            scope: 'Odyssey map loading', sources: ['src/rendering/odyssey/OdysseyBoardController.js'],
        },
    ),
    parameter(
        'odysseyOpeningSweep',
        'Opens the map at orb 1 and glides to the next orb to play when the mode starts.',
        '0 opens framed on that orb at once',
        'On',
        '0',
        {
            sources: ['src/ui/odyssey/odyssey-opening-sweep.js'],
        },
    ),
    parameter(
        'odysseyLiveCompile',
        'Compiles background chapters through the running renderer before warming them.',
        '0 disables; other values enable',
        'On',
        '0',
        {
            notes: 'odysseyLiveCompileOff=1 also disables this behavior.',
        },
    ),
    toggle('odysseyLiveCompileOff', 'Disables live background compilation for comparison with render-only warming.'),
    toggle(
        'odysseyOneGoBuilds',
        'Builds each chapter in one go on the live map instead of a few milliseconds a frame, to compare the two.',
        { scope: 'Odyssey map' },
    ),
    parameter(
        'odysseyCompileWidth',
        'Sets how many startup shader compilation requests may run concurrently.',
        'Positive integer, capped at 32',
        '6',
        '3',
        {
            sources: [BOARD, 'src/rendering/odyssey/warmup/post-target-compile.js'],
        },
    ),
    parameter(
        'odysseyBgWarm',
        'Warms unseen chapter rendering in the background after the map appears.',
        OFF,
        'On, except when chapter eviction owns residency',
        '0',
        {
            notes: 'odysseyPerfDisableBackgroundWarm=1 also disables the warm sweep.',
        },
    ),
    toggle('odysseyPerfDisableBackgroundWarm', 'Disables the post-reveal background '
        + 'render warm sweep for measurement.'),
    toggle('odysseyDisableBackgroundLoading', 'Stops the normal deferred creation of distant chapters.'),
    parameter(
        'odysseyBackgroundLoadDelayMs',
        'Sets the initial wait before deferred background chapter loading.',
        'Number in milliseconds; 0 or an invalid value uses the default',
        '1800 ms',
        '3000',
        {
            notes: 'Has an effect only while background chapter loading is enabled.',
        },
    ),
    toggle(
        'odysseyChapterEvict',
        'Disposes distant chapters and recreates them as the camera approaches.',
        {
            notes: 'Disabled during capture-restricted runs; '
                + 'replaces the normal background loading and full warm sweep.',
        },
    ),
    parameter(
        'odysseyChapterEvictWindow',
        'Keeps the current chapter plus this many neighboring chapters on each side.',
        'Integer; minimum 1, with 0 or invalid input falling back to 2',
        '2',
        '1',
        {
            notes: 'Requires odysseyChapterEvict=1.',
            sources: [BOARD, 'src/rendering/odyssey/ChapterEnvironmentManager.js'],
        },
    ),
    toggle('odysseyChapterLOD', 'Reduces detail in off-center chapters while traveling.', {
        notes: 'Disabled during capture-restricted runs.',
    }),
    parameter(
        'odysseyLodFastSpeed',
        'Sets the camera speed at which chapter detail switching treats movement as fast.',
        'Finite number; 0 or invalid input uses the default',
        '0.0015',
        '0.002',
        {
            notes: 'Requires odysseyChapterLOD=1.',
            sources: [BOARD, 'src/rendering/odyssey/ChapterEnvironmentManager.js'],
        },
    ),
    toggle('odysseyTravelGate', 'Temporarily holds camera travel before a chapter that is still being prepared.'),
    parameter(
        'odysseyPrewarmConcurrency',
        'Compatibility parameter; currently no effect.',
        'Integer; parsed with a minimum of 1 and a default of 3',
        '3 (unused)',
        '3',
        {
            notes: 'The former concurrent background compilation path was retired. '
                + 'Changing this parameter does not change chapter warming.',
        },
    ),
    parameter(
        'odysseyTravelGateReleaseMs',
        'Limits how long the camera waits at an unready chapter frontier.',
        'Number in milliseconds; 0 or invalid input uses the default',
        '2500 ms',
        '1500',
        {
            notes: 'Requires odysseyTravelGate=1.',
        },
    ),
    parameter(
        'odysseyScrollSpeed',
        'Adjusts mouse wheel and trackpad travel sensitivity on the world map.',
        'Finite number; 0 or invalid input uses the default',
        '0.09',
        '0.05',
        {
            sources: [BOARD, 'src/rendering/odyssey/OdysseyCameraController.js'],
        },
    ),
    parameter(
        'odysseyMaxScroll',
        'Caps manual map travel velocity in journey progress per second.',
        'Finite number; 0 or invalid input uses the default',
        '0.10',
        '0.15',
        {
            sources: [BOARD, 'src/rendering/odyssey/OdysseyCameraController.js'],
        },
    ),
    parameter(
        'odysseyArrivalPreview',
        'Starts the map arrival camera at a later point for repeatable screenshots.',
        'Positive number: values up to 1 settle the shot; values above 1 specify elapsed seconds',
        'Normal arrival animation',
        '1',
        { sources: ['src/rendering/odyssey/OdysseyCameraController.js'] },
    ),
    toggle(
        'odysseyDisableAdaptiveQuality',
        'Disables automatic quality adjustments so a performance comparison stays fixed.',
    ),
    parameter(
        'odysseyAsyncPipelines',
        'After the map appears, creates pipelines it meets for the first time in the background, so a chapter reached before its warm-up skips a draw instead of freezing the frame.',
        OFF,
        'On with WebGPU',
        '0',
    ),
    parameter(
        'portalGateWorker',
        'Draws the orb portal in a worker, so its passage keeps moving while the theme of the orb builds; disabling draws it on the page.',
        OFF,
        'On where the browser supports it',
        '0',
        { sources: ['src/rendering/transitions/portal-gate-remote.js'] },
    ),
    parameter(
        'odysseyAdaptiveGpuTiming',
        'Lets automatic quality read GPU time, so it lowers quality only when the GPU is what is slow.',
        OFF,
        'On with WebGPU',
        '0',
    ),
    parameter(
        'odysseyPixelRatio',
        'Overrides the map rendering pixel ratio.',
        'Positive number, clamped to 0.5–2',
        'Based on device, quality and dynamic scaling; capped at 1.5',
        '1',
    ),
    parameter(
        'odysseyPerfRefreshTarget',
        'Overrides the target frame rate used by Odyssey performance controls.',
        'Positive number, rounded and clamped to 30–1000 FPS',
        'Game setting, then detected refresh rate, then 60 FPS',
        '60',
        {
            sources: [BOARD, 'src/rendering/odyssey/odyssey-performance-utils.js'],
            notes: 'The adaptive target is also capped by the detected display refresh rate.',
        },
    ),
    toggle('odysseyLowPowerGpu', 'Requests a low-power graphics adapter instead of a high-performance adapter.', {
        notes: 'A browser or driver may choose a different adapter; reload to apply.',
    }),
    toggle('odysseyGpuProfile', 'Enables GPU timestamp profiling without requiring the diagnostics overlay.', {
        notes: 'Requires a backend and device that support timestamp queries.',
    }),
    toggle('odysseyPerfGpuSync', 'Waits for GPU completion during journey warmup to separate rendering and wait time.'),
    toggle('odysseyWarmProbe', 'Logs diagnostics for chapter render-warm failures without enabling the overlay.'),
    toggle('odysseyHideLevelNodes', 'Hides orb nodes on the map for scene rendering comparisons.'),
    parameter(
        'odysseyFoldStretch',
        'Keeps the longer rail inside the black hole (chapter 7); disabling lays the shorter rail '
            + 'there too, for before-and-after comparisons.',
        OFF,
        'On',
        '0',
        {
            sources: ['src/rendering/odyssey/path-utils.js'],
            notes: 'The orbs keep their places, so with it disabled they bunch up inside the hole. '
                + 'Rails and orbs outside chapter 7 are the same either way.',
        },
    ),
    parameter(
        'odysseyCityStretch',
        'Keeps the longer rail through the city (chapter 8 after its seam); disabling lays the shorter '
            + 'rail there too, for before-and-after comparisons.',
        OFF,
        'On',
        '0',
        {
            sources: ['src/rendering/odyssey/path-utils.js'],
            notes: 'The city, its sun and the orbs keep their places, so with it disabled the journey '
                + 'ends nearer the city centre and orbs 58-60 bunch up. Rails and orbs before chapter 8 '
                + 'are the same either way.',
        },
    ),
    parameter(
        'odysseySpaceStretch',
        'Sets how much longer the rail through space is (chapter 6, orbs 35 to 48): each gap between '
            + 'orbs is this many times the shorter rail\'s mean gap there.',
        'A number of 1 or more; 0, 1, off or false lays the shorter rail',
        '1.75',
        '0',
        {
            sources: [
                'src/rendering/odyssey/path-utils.js',
                'src/rendering/odyssey/transitions/odyssey-space-stretch.js',
            ],
            notes: 'The orbs keep their progress and the far scene keeps pace with the eye, so the giant, '
                + 'the galaxy and the black hole hold the same frame at any rate. The run-in into the '
                + 'black hole is the same either way.',
        },
    ),
    toggle('odysseyDomeCullOff', 'Keeps the global atmosphere dome visible even when a chapter sky covers it.'),
    toggle('odysseyLightsFirst', 'Builds the initial chapter light set before starting chapter shader compilation.'),
    toggle('odysseyLightsLate', 'Restores late atmosphere-light creation for startup ordering comparisons.'),
    parameter(
        'odysseySharpen',
        'Sharpens the image when dynamic resolution lowers map rendering resolution.',
        OFF,
        'On',
        '0',
    ),
    parameter(
        'odysseySharpenMax',
        'Sets the maximum sharpening amount at the dynamic-resolution floor.',
        'Finite number, clamped to 0–1',
        '0.35',
        '0.2',
        {
            sources: [BOARD, 'src/rendering/odyssey/odyssey-post/odyssey-tsl-pipeline.js'],
        },
    ),
    toggle('odysseyPerfDisableBloom', 'Disables the map bloom glow for rendering comparisons.', {
        notes: 'Bloom is already off at Minimal quality.',
    }),
    parameter(
        'odysseyPerfBloomScale',
        'Sets the resolution fraction used for map bloom.',
        'Finite number, clamped to 0.1–1',
        '0.25',
        '0.5',
    ),
    parameter(
        'odysseyPerfPostQuality',
        'Scales post-processing grain and color-fringe effects.',
        'Finite number, clamped to 0–1',
        '1',
        '0',
        {
            sources: [BOARD, 'src/rendering/odyssey/odyssey-post/odyssey-tsl-pipeline.js'],
            notes: 'Adaptive quality can subsequently change this value.',
        },
    ),
    toggle('odysseyWorldBakeSync', 'Runs world scenery preparation on the main thread instead of workers.', {
        scope: WORLD_SCOPE,
    }),
    parameter(
        'odysseyGlideCompileMs',
        'How long a map glide waits for its destination chapter to compile before it sets out.',
        'Milliseconds, 0 to 2000; 0 sets out at once (the compile still runs under the glide)',
        '250',
        '0',
        { scope: 'Odyssey map' },
    ),
    toggle(
        'odysseyNoBakeCache',
        'Prepares world scenery afresh and keeps nothing: no reuse in the session, no copy saved for the next launch.',
        { scope: WORLD_SCOPE, sources: [BOARD, 'src/rendering/odyssey/world/odyssey-world-bake-loader.js'] },
    ),
    toggle(
        'odysseyBakeViaPage',
        'Passes world ground preparation through the page between its worker steps, as it was before they handed over to each other.',
        { scope: WORLD_SCOPE, sources: [BOARD, 'src/rendering/odyssey/world/odyssey-world-bake-loader.js'] },
    ),
    parameter(
        'odysseyBakeCores',
        'Lays world ground preparation out as on a machine reporting this many logical cores (how many worker bands, whether the summit plate has a worker of its own).',
        'Integer, 1 or more; 0 or invalid input uses the machine\'s own count',
        'The machine\'s own count',
        '4',
        {
            scope: WORLD_SCOPE, sources: [BOARD, 'src/rendering/odyssey/world/odyssey-world-bake-loader.js'],
        },
    ),
    parameter(
        'odysseyBakeBands',
        'Splits world ground preparation across this many worker bands.',
        'Integer, clamped to 1–8; 0 or invalid input uses the default',
        '6 on machines reporting at least 12 logical cores, 3 from 8; otherwise 2',
        '2',
        {
            scope: WORLD_SCOPE, sources: [BOARD, 'src/rendering/odyssey/world/odyssey-world-bake-loader.js'],
        },
    ),
    toggle(
        'odysseyWorldNoWater',
        'Removes the continuous world water surface for performance comparisons.',
        { scope: WORLD_SCOPE },
    ),
    toggle(
        'odysseySeaTwoShaders',
        'Builds the sea surface shader once for each of its two passes, as before, for comparisons.',
        { scope: WORLD_SCOPE },
    ),
    toggle(
        'odysseyFootfallsOnMain',
        'Plans the horses\', deer\'s and ibex\'s hoof steps on the page\'s own thread, as before, for comparisons.',
        { scope: WORLD_SCOPE, sources: ['src/rendering/odyssey/composition/odyssey-footfall-plans.js'] },
    ),
    toggle(
        'odysseyCloudShadowsCold',
        'Works the cloud shadows\' outlines out in the frame that first draws them, as before, for comparisons.',
        { scope: WORLD_SCOPE },
    ),
    toggle(
        'odysseyWorldNoForest',
        'Removes the continuous world forest for performance comparisons.',
        { scope: WORLD_SCOPE },
    ),
    toggle(
        'odysseyWorldFlatGround',
        'Removes detailed ground shading while preserving terrain geometry.',
        { scope: WORLD_SCOPE },
    ),
    toggle(
        'odysseyWorldNoVisCull',
        'Restores forest trees normally removed because the journey camera cannot see them.',
        {
            scope: WORLD_SCOPE,
        },
    ),
    parameter(
        'odysseyForestLod',
        'Forces the current forest to one tree detail tier.',
        'hero, mid or far',
        'Automatic detail tiers',
        'far',
        {
            scope: WORLD_SCOPE, notes: 'The hero tier can be expensive on integrated graphics.',
        },
    ),
    toggle(
        'odysseyWorldNoClouds',
        'Removes the sky\'s clouds for scene comparisons.',
        { scope: WORLD_SCOPE },
    ),
    toggle(
        'odysseyNoCloudSea',
        'Removes the sea of clouds that gathers below the climb in chapter 5.',
        { scope: WORLD_SCOPE },
    ),
    parameter(
        'odysseyNoWhales',
        'Removes the mother-and-calf whale pass above the ocean ascent.',
        '1 enables removal; other values retain the whales',
        'Off',
        '1',
        { scope: 'Odyssey ocean, One World enabled' },
    ),
    parameter(
        'odysseyNoVisitors',
        'Removes the whale shark and manta that visit the deep half of the ocean ascent.',
        '1 enables removal; other values retain the visitors',
        'Off',
        '1',
        { scope: 'Odyssey ocean, One World enabled' },
    ),
    toggle('odysseyNoBirds', 'Removes the summit birds for scene comparisons.', {
        scope: 'Odyssey summit, One World enabled',
    }),
    toggle('odysseyNoFlights', 'Removes the gulls, swallows and geese of chapters 3 and 4 for scene comparisons.', {
        scope: 'Odyssey shore and meadows, One World enabled',
    }),
    toggle('odysseyNoSwallowFlyby', 'Removes the swallow that now and then sweeps past the meadow orbs (L16-L24).', {
        scope: 'Odyssey meadows, One World enabled',
    }),
    toggle('odysseyNoEagle', 'Removes the eagle thermalling off the massif in chapters 4 and 5.', {
        scope: 'Odyssey mountains, One World enabled',
    }),
    toggle('odysseyNoDeer', 'Removes the red deer grazing the slope above the chapter 3 shore.', {
        scope: 'Odyssey shore and meadows, One World enabled',
    }),
    toggle('odysseyNoPondLife', 'Removes the swans, the heron and the drinking deer at the chapter 3 tarn.', {
        scope: 'Odyssey shore and meadows, One World enabled',
    }),
    toggle('odysseyNoAirMotes', 'Removes the pollen, down and diamond dust in the air of chapters 3 to 5.', {
        scope: 'Odyssey Act II air, One World enabled',
    }),
    toggle('odysseyNoMeadowLife', 'Removes the petals and butterflies near the eye over the chapter 3-4 meadows.', {
        scope: 'Odyssey shore and meadows, One World enabled',
    }),
    toggle('odysseyNoSpindrift', 'Removes the snow plume streaming off the summit in chapters 3 to 5.', {
        scope: 'Odyssey summit plume, One World enabled',
    }),
    toggle('odysseyNoEarth', 'Removes the round Earth below the climb from the summit into space.', {
        scope: 'Odyssey, chapter 5–6 transition',
    }),
    parameter(
        'odysseySimplex',
        'Selects calibrated simplex noise; disabling restores MaterialX Perlin noise.',
        '0 disables simplex; other values enable it',
        'On',
        '0',
        {
            scope: 'Odyssey chapter shaders using shared noise',
            sources: ['src/rendering/odyssey/chapter-environments/shared/odyssey-tsl-noise.js'],
        },
    ),
    parameter(
        'earthCoreBakeNoise',
        'Uses baked rock noise in Earth Core instead of calculating the full noise shader.',
        '1 enables; 0 disables; other values use the stored override or default',
        'On',
        '0',
        {
            scope: 'Odyssey chapter 1: Earth Core',
            sources: ['src/rendering/odyssey/chapter-environments/earth-core.tsl.js'],
            notes: 'Without an explicit URL value, localStorage serenity.earthCoreBakeNoise can override the default.',
        },
    ),
    ...[
        ['earthCoreNoBackdrop', 'Removes the volcanic background shell, including its canopy shading.'],
        ['earthCoreNoLake', 'Removes the lava lake and its glow sprites.'],
        ['earthCoreNoLakeGlows', 'Removes only the lava lake glow sprites, retaining the lake surface.'],
        ['earthCoreNoHaze', 'Removes the molten haze billboards.'],
    ].map(([name, description]) => parameter(
        name,
        description,
        '1 enables removal; other values retain the layer',
        'Off',
        '1',
        {
            scope: 'Odyssey chapter 1: Earth Core', sources: [EARTH],
        },
    )),
    parameter(
        'earthCoreLakeBake',
        'Uses baked lava-lake noise instead of the analytic noise shader.',
        '1 enables; 0 disables; other values use the stored override or default',
        'On',
        '0',
        {
            scope: 'Odyssey chapter 1: Earth Core',
            sources: [EARTH],
            notes: 'Without an explicit URL value, localStorage serenity.earthCoreLakeBake=0 selects analytic noise.',
        },
    ),
    parameter(
        'earthCoreLakeDebug',
        'Shows lava-lake shading tiers for capture measurements.',
        '2 enables; other values use normal shading',
        'Normal shading',
        '2',
        {
            scope: 'Odyssey chapter 1: Earth Core', sources: [EARTH],
        },
    ),
    parameter(
        'earthCoreLakeFlowDir',
        'Makes lava flow away from the waterfall toward the viewer.',
        '0 disables; other values enable',
        'On',
        '0',
        {
            scope: 'Odyssey chapter 1: Earth Core', sources: [EARTH],
        },
    ),
    parameter(
        'earthCoreLakeRimCrust',
        'Adds experimental stronger crust near the lake rim.',
        '1 enables; other values disable',
        'Off',
        '1',
        {
            scope: 'Odyssey chapter 1: Earth Core', sources: [EARTH],
        },
    ),
    ...[
        ['odysseyCh6NoDome', 'Removes the space chapter’s background dome.'],
        ['odysseyCh6NoHeroes', 'Removes the space chapter’s black hole, gas giant and galaxy.'],
        ['odysseyCh6NoNebula', 'Removes the space chapter’s nebula field or legacy nebula sprites.'],
        ['odysseyCh6NoDust', 'Removes the space chapter’s dust, suction debris and streak motes.'],
        ['odysseyCh6NoStars', 'Removes both starfield tiers from the space chapter.'],
        ['odysseyCh6NoAurora', 'Removes the space hero’s auroral crown.'],
        ['odysseyCh6GiantAurora', 'Builds the retired auroral crown on the ringed giant, for comparison.'],
        ['odysseyCh6ProceduralDome', 'Restores the old procedural space dome instead of the baked dome.'],
        ['odysseyCh6NebulaSprites', 'Restores the old nebula sprites instead of the sculpted nebula field.'],
        ['odysseyCh6Clutter', 'Builds the space chapter’s retired gas field, rock garland, near dust and glitter.'],
        ['odysseyCh6PaintedGalaxy', 'Restores the old painted galaxy quad instead of the theme’s disc and suns.'],
    ].map(([name, description]) => toggle(name, description, {
        scope: 'Odyssey chapter 6: Space', sources: [COSMOS],
    })),
    parameter(
        'odysseyCh7Throttle',
        'Holds the black-hole warp drive at a fixed throttle instead of following the travel speed.',
        'A number from 0 (cruise off) to 1.6 (a glide’s full punch)',
        'Follows travel',
        '1',
        {
            scope: 'Odyssey chapter 7: Black Hole',
            sources: ['src/rendering/odyssey/chapter-environments/black-hole-transcendence.js'],
            notes: 'For captures and comparisons: a still frame cannot show travel speed.',
        },
    ),
    parameter(
        'odysseyCh7Fold',
        'Holds the black hole’s interior on the closing sky (0) or the other dimension (1) once the fall opens it.',
        '0 or 1',
        'Follows the fall',
        '0',
        {
            scope: 'Odyssey chapter 7: Black Hole',
            sources: ['src/rendering/odyssey/chapter-environments/black-hole-transcendence.js'],
            notes: 'For captures and timing: the tunnel and the fold at the same place.',
        },
    ),
    toggle('odysseyPaintedHole', 'Restores the painted black hole (ring, fold arcs, band) over the traced one.', {
        scope: 'Odyssey chapters 6 and 7: Space and Black Hole',
        sources: [COSMOS, 'src/rendering/odyssey/chapter-environments/black-hole-transcendence.js'],
    }),
    toggle('odysseyCh6CorridorSheets', 'Restores the retired additive haze sheets along the space corridor.', {
        scope: 'Odyssey chapter 6: Space',
        sources: ['src/rendering/odyssey/composition/odyssey-corridor-field.js'],
    }),
    parameter(
        'chapter',
        'Chooses the first isolated scene shown in the Odyssey renderer pilot.',
        'earth-core, cosmic-expanse, black-hole-transcendence, urban-dreams, path, level-nodes or '
            + 'threshold-breach',
        'earth-core',
        'cosmic-expanse',
        {
            scope: 'odyssey-webgpu-pilot.html only',
            sources: [PILOT],
            notes: 'This parameter does not choose or unlock a chapter in the game.',
        },
    ),
    parameter(
        'dist',
        'Overrides the camera distance in the isolated Odyssey renderer pilot.',
        'Number; 0 or invalid input uses the selected scene’s distance',
        'Selected scene’s authored camera distance',
        '150',
        {
            scope: 'odyssey-webgpu-pilot.html only', sources: [PILOT],
        },
    ),
    parameter(
        'nopost',
        'Disables post-processing in the isolated Odyssey renderer pilot.',
        '1 disables post-processing; other values retain it',
        'Post-processing on',
        '1',
        {
            scope: 'odyssey-webgpu-pilot.html only', sources: [PILOT],
        },
    ),
]);
