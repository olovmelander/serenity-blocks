/**
 * Winter — the world: fox fires.
 *
 * Owns the shared uniforms, every scene part, the camera rig, the fox's mind and the
 * choreography. Shared by the theme (winter-theme.js) and the playground effect
 * (src/playground/effects/winter.effect.js), so what is iterated there ships.
 *
 * A snowfield at the edge of a frozen lake in the polar twilight: snow-loaded spruces to
 * either side, the moon and its ring of ice-light on the right, the last light along the
 * horizon on the left, fells beyond the far shore, snow falling — and an arctic fox going
 * its round. In the north they say the aurora is the fox's doing: its tail strikes sparks
 * from the snow and they burn in the sky. Here the board is what sets it running:
 *
 *   lock     the piece leaves the card's edge as a handful of sparks in its own colour, which
 *            the sky draws up; where they arrive the fires take that colour and hold it. A
 *            ring of lifted powder runs over the snow from under the board, firing the snow's
 *            sparkle as it passes, and when it reaches the fox its tail flicks and strikes
 *            sparks of the same colour.
 *   clear    the cleared rows leave the card as blades of light and jets of sparks; a gust
 *            crosses the snowfield from under the board, driving the snowfall and the snow
 *            snakes before it; the sky is strummed outward from the board; the fox springs.
 *   combo    the chain is how brightly the fires burn. The fox runs, faster the longer the
 *            chain, its coat and its prints alight and a stream of sparks behind it; sheet
 *            after sheet of aurora wakes; the twilight deepens to night under them; the snow
 *            takes their colour and the air fills with diamond dust.
 *   four     the night holds its breath; then the fox pounces, a ring of powder bursts from
 *            under the board, every tree lets its load go — and a fox of light bounds across
 *            the whole sky. A second four while it runs makes it burn brighter; it is never
 *            sent back to the start of its run.
 *   cascade  each wave strums the sky again, wider and faster than the last, so the waves
 *            ripple outward through the fires like plucked strings.
 *   B2B      the moon answers: its ring of ice-light flares with its moon dogs and a pillar
 *            of light stands over it, brighter for every back-to-back in a row.
 *   perfect  (settled after the clear) the crown: the fox of light blazes, the ring and the
 *            pillar burn, every crystal in the snow, the air and the ice fires at once.
 *
 * And the heat of play (src/themes/shared/gameplay-surge.js) is spent on the whole night, not on
 * the fires alone. Warm: the snowfield starts to glitter, the wind rises, the twilight turns.
 * Hot: night falls and the stars come out, the ring round the moon stands, diamond dust hangs in
 * the air, the fox runs with the player. Fever: the dust and the snow glitter in the fires'
 * colours, the fires run in the lake's cracks, a pillar of moonlight stands, the snow ghosts shed
 * their loads into the gale. When the hands rest the night breathes back to its twilight.
 *
 * Every flash, kick, lift and overdrive is a Swell (src/themes/shared/swell.js): a new hit adds
 * to what is still lit and never restarts it, so a single after a four can only lift the light.
 *
 * Everything is a function of the world clock and event timestamps (nothing is created at event
 * time), so seek(t) plus a fixed-step replay reproduces any frame.
 */

import * as THREE from 'three/webgpu';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { GameplaySurge, Swell, softCeiling } from '../shared/gameplay-surge.js';
import { flashScale } from '../../utils/photosensitivity.js';
import {
    DEG,
    EYE,
    FOX_FIRE,
    FOX_SCALE,
    GUST_SPEED,
    HELD,
    HOURS,
    HOUR_KEYS,
    HUSH_HOLD,
    LOOK,
    MOON,
    REST_RIG,
    RING_FADE,
    SKY_HOLD,
    SKY_LET_GO,
    SKY_SLOTS,
    SPARK_RISE,
    SPIRIT_RUN,
    STRUM_FADE,
    STRUM_SPEED,
    STRUM_WIDTH,
    SURGE_COOL,
    WIND,
    approach,
    bakeNoise,
    bearingFor,
    clamp01,
    createMoonTexture,
    createNoiseTexture,
    createShadowTexture,
    createWinterUniforms,
    fovForAspect,
    glowDirection,
    groundHeight,
    halfWidthFor,
    hourAt,
    hourDrift,
    hourName,
    lakeMask,
    lerp,
    moonDirection,
    mulberry32,
    nearestTurn,
    pieceColor,
    plantTrees,
    powerForCombo,
    ringArrival,
    smooth,
} from './winter-tsl.js';
import { loadGhosts, planGhosts } from './winter-ghosts.js';
import { SHADOW_RECT, bakeMoonShadows, buildGroundFan } from './winter-field.js';
import { MOON_FACE_PAD, MOON_SEED, bakeMoonFace } from './winter-moon.js';
import { winterBakes } from './winter-bakes.js';
import { tierFor } from './winter-quality.js';
import { createSky, loadRange } from './winter-sky.js';
import { createGround } from './winter-ground.js';
import { createTrees } from './winter-trees.js';
import { createDust, createSnowfall } from './winter-snowfall.js';
import { createPrints, createRowBeams, createSparks } from './winter-fx.js';
import { createCrystals } from './winter-crystals.js';
import { createMeteors } from './winter-meteors.js';
import { createDevil } from './winter-devil.js';
import { createMist } from './winter-mist.js';
import {
    NowAndThen, SNOW_HEADROOM, auroraSwell, formAt, formDrift, formName, weatherAt, weatherDrift, weatherName,
} from './winter-weather.js';
import { RoamingFoxMind, VisitorMind } from './winter-fox-mind.js';
import { VISITOR_RIG } from './winter-fox-rig.js';
import {
    FOX_COATS, createFox, createSpiritFox, loadFox, spiritPath,
} from './winter-fox.js';
import { BearMind } from './winter-bear-plan.js';
import { BEAR_SCALE } from './winter-bear-rig.js';
import { createBear, loadBear } from './winter-bear.js';
import {
    boardFor, boardPoint, cardUnion, fallbackLayout,
} from './winter-composition.js';
import { moonPlace } from './winter-moon-seat.js';

export { REST_RIG, fovForAspect };

/**
 * The visitor's coat: this share of the fox's shells (it is further off), and the fewest it is
 * worth drawing in (tiers whose share comes to fewer leave the visitor out).
 */
const VISITOR_FUR = 0.4;
const VISITOR_SHELLS_LEAST = 4;
/** Frames the fox of light is drawn dark after it arrives, so its pipeline is built before play calls it. */
const SPIRIT_WARM_FRAMES = 120;
const PARTS = [
    'sky', 'ground', 'trees', 'prints', 'meteors', 'mist', 'snow', 'dust', 'devil', 'sparks', 'crystals', 'beams',
    'fox', 'spirit', 'bear',
];

/** Metres from the eye at which the sparks leave the card's edge. */
export const SPARK_DEPTH = 5.4;
/** The spark pool the handfuls below are sized for; smaller pools throw proportionally fewer. */
const SPARK_POOL = 1000;
/** Seconds a clear's lift of the fires takes to settle back to 1/e. */
export const SWELL_FADE = 2.3;
/** Each sheet of aurora at rest, and what the chain adds to it when it is fully awake. */
const CURTAIN_REST = [0.34, 0.14, 0.16, 0];
/** What a form that spreads over more of the sky (its `wide`) adds to each sheet at rest. */
const CURTAIN_WIDE = [0.02, 0.2, 0.16, 0.1];
const CURTAIN_LIT = [1.15, 1.2, 0.9, 1.2];
/** The charge at which each sheet begins to wake, and is fully awake. */
const CURTAIN_WAKE = [[0, 0.5], [0.08, 0.62], [0.02, 0.8], [0.4, 1]];
/**
 * A sheet's energy rises freely to the knee, then eases toward the ceiling: a chain, a four and a
 * run of clears stacked on one another burn the fires deeper, never into a wash over the sky.
 */
const CURTAIN_KNEE = 1.4;
const CURTAIN_CEILING = 1.8;
/** Below this a held sky colour is spent and its slot is free at once. */
const SKY_SPENT = 0.04;
/** Seconds a gust's push takes to fall to 1/e (the shader's wGust). */
const GUST_FADE = 3.2;
/** Clears that may stand queued for a tree's load, and tail flicks for the rings on their way. */
const MAX_DUMPS = 16;
const MAX_FLICKS = 8;

/** How much coarser than a pixel the moon's map is read (levels). */
const MOON_LOD_BIAS = 0.4;
/** How fast the moon glides to a new seat (per second: most of the way in a second and a half). */
const MOON_GLIDE = 2.0;
/** The world's first frames, in which the moon takes its seat at once: the layout is still arriving. */
const MOON_SEATED_FRAMES = 45;
/** How far the moon must have come to rest from where the trees' shadows were drawn for it (half a degree). */
const MOON_SHADOW_SLACK = 0.0087;

export class WinterWorld {
    /**
     * @param {object} params
     * @param {THREE.Scene} params.scene
     * @param {string} [params.quality='High']
     * @param {THREE.WebGPURenderer} [params.renderer]
     * @param {boolean} [params.capture=false]  deterministic captures: no wall-clock anywhere
     * @param {number} [params.seed]
     * @param {object} [params.ghosts]  tree meshes to use instead of the baked asset (tests)
     * @param {boolean} [params.fox=true]  fetch the fox's body (it joins the scene when it arrives)
     * @param {boolean} [params.bear=true]  fetch the polar bear's body (likewise)
     */
    constructor({
        scene, quality = 'High', renderer = null, capture = false, seed, ghosts = null, fox = true, bear = true,
    } = {}) {
        this.wantsFox = fox !== false;
        this.fox = null;
        /** The second fox, of the other coat, that comes and goes at the back of the snowfield. */
        this.visitor = null;
        this.spirit = null;
        this.foxReady = Promise.resolve(false);
        this.wantsBear = bear !== false;
        this.bear = null;
        this.bearReady = Promise.resolve(false);
        /**
         * Where the polar bear walks on the lake, and what the board has made it do. In the game each
         * start of the theme deals it a fresh seed and an open opening, so it may come first on any
         * of its ways, as the big male, the female or the mother with her cub; a capture (or a
         * world given a seed) keeps it as it always was, so frames can be compared.
         */
        const bearSeed = seed ?? (capture ? undefined : Math.floor(Math.random() * 0x7fffffff));
        this.bearMind = new BearMind(16 / 9, bearSeed === undefined ? {} : { seed: bearSeed, open: seed === undefined });
        /** The parts a capture asked to see alone (null = all). */
        this.shown = null;
        this.scene = scene;
        this.quality = quality;
        this.tier = tierFor(quality);
        this.renderer = renderer;
        this.capture = capture;
        this.seed = seed;
        this.ghosts = ghosts;
        this.root = new THREE.Group();
        this.root.name = 'Winter';
        this.parts = {};
        this.disposables = [];
        this.textures = [];
        this.u = null;
        this.sparks = null;
        this.beams = null;
        this.prints = null;
        this.trees = [];
        this.plantedFor = null;
        this._fan = null;
        this._mask = null;
        this._spiritAt = { bearing: 0, elevation: 0, slope: 0 };
        this.shadowDue = false;
        this.shadowCool = 0;
        this.spiritWarm = 0;
        this.disposed = false;
        this.reducedMotion = false;
        this.aspect = 16 / 9;
        this.layout = fallbackLayout(1600, 900);
        this.layoutLive = false;
        /** The moon on screen (fractions, y down): where the post's glare hangs. */
        this.heart = { x: 0.9, y: 0.14 };
        /**
         * Where the moon is seated in the rest frame for this frame's shape and layout
         * (winter-moon-seat.js), the way to it, and the way the trees' shadows were last drawn for.
         * The moon itself (u.moonDir) glides to its seat when the layout moves it.
         */
        this.moonSeat = {
            x: 0.83, y: 0.16, size: 1, radius: 0.065, clear: true,
        };
        /** How large it is drawn now, against MOON.radius (it eases to its seat's size). */
        this.moonSize = 1;
        this.moonAim = new THREE.Vector3(...moonDirection(this.aspect));
        this.shadowsFor = new THREE.Vector3(0, 1, 0);
        this._seatKey = '';
        /** Frames drawn since the world was built: the moon takes its seat at once in the first of them. */
        this.lived = 0;
        // It roams the snowfield with a mind of its own: hunts, crosses, sits and watches, rests, romps.
        this.mind = new RoamingFoxMind({ aspect: this.aspect, seed });
        this.visitorMind = new VisitorMind(this.aspect, ((seed ?? 0xf0c5) ^ 0xb1ce) >>> 0);
        this._bearSeen = -Infinity;
        this._camera = null;
        this._look = new THREE.Vector3();
        this._ray = new THREE.Vector3();
        this._rest = new THREE.PerspectiveCamera(50, 16 / 9, REST_RIG.near, REST_RIG.far);
        this._point = { x: 0.5, y: 0.5 };
        this._from = [0, 0, 0];
        this._tail = [0, 0, 0];
        this._foxEnv = { power: 0, surge: 0, aurora: 0 };
        this._hour = {};
        HOUR_KEYS.forEach((key) => {
            this._hour[key] = [...HOURS[0].calm[key]];
        });
        this._hourStars = HOURS[0].calm.stars;
        this._curtains = [...CURTAIN_REST];
        /** A held charge (captures and tuning): overrides the chain. */
        this.heldPower = null;
        // ── What accumulates (every hit adds to what is still lit; nothing restarts) ──
        /** The fours' overdrive (`surge`), and the clears' lift of the fires (`swell`). */
        this.surgeEnv = new Swell({ release: SURGE_COOL, ceiling: 1.6, knee: 1.1 });
        this.swellEnv = new Swell({ release: SWELL_FADE, ceiling: 0.85, knee: 0.6 });
        /** The lens's lift after a clear, its kick and its flash. */
        this.liftEnv = new Swell({ release: 0.7, ceiling: 1.0, knee: 0.7 });
        this.kickEnv = new Swell({ release: 0.16, ceiling: 1.2, knee: 0.7 });
        this.flashEnv = new Swell({ release: 0.25, ceiling: 0.45, knee: 0.3 });
        /** A perfect clear's crown, a back-to-back's answer from the moon, the fox of light's fire. */
        this.crownEnv = new Swell({
            attack: 0.15, release: 2.2, ceiling: 1.4, knee: 1,
        });
        this.b2bEnv = new Swell({
            attack: 0.12, release: 2.4, ceiling: 1.6, knee: 1.1,
        });
        this.spiritBoost = new Swell({
            attack: 0.2, release: 2.5, ceiling: 0.9, knee: 0.6,
        });
        /** A perfect clear's corona over the board, and the pillars it stands along the far land. */
        this.coronaEnv = new Swell({
            attack: 0.45, release: 5.5, ceiling: 1.3, knee: 0.9,
        });
        this.pillarEnv = new Swell({
            attack: 0.3, release: 5, ceiling: 1.3, knee: 0.9,
        });
        /** The weather and the aurora's form now (winter-weather.js), and a held one (captures). */
        this._weather = {};
        this._form = {};
        this.heldWeather = null;
        this.heldForm = null;
        /** What happens now and then by itself: a shooting star, a bough's load let go, a gust. */
        const own = (seed ?? 0) >>> 0;
        this.sometimes = {
            star: new NowAndThen(0x57a2 ^ own, 13, 52, 7),
            load: new NowAndThen(0x10ad ^ own, 22, 76, 15),
            gust: new NowAndThen(0x9057 ^ own, 11, 40, 6),
        };
        this._lastRgb = [0.4, 1, 0.7];
        this._lastSide = 1;
        /** How hot play runs: the whole night spends it (see update()). */
        this.play = new GameplaySurge();
        this.heatOfPlay = {
            punch: 0, level: 0, fever: 0, stage: 0, warm: 0, hot: 0, crown: 0, b2b: 0,
        };
        /** Sky colours waiting for their slot's old colour to let go (no allocation per event). */
        this.skyQueue = Array.from({ length: SKY_SLOTS }, () => ({
            due: Infinity, bearing: 0, arrives: 0, strength: 0, rgb: [1, 1, 1],
        }));
        this._post = {
            heart: this.heart,
            flash: 0,
            kick: 0,
            shafts: 0.1,
            bloomBoost: 0,
            thin: 0,
            exposure: 1,
            glare: 0.3,
            glareColor: [0.2, 0.22, 0.28],
        };
        this.resetState(0);
    }

    /** Everything the choreography remembers (`fox: false` leaves the fox where and as it is). */
    resetState(time, { fox = true } = {}) {
        this.time = time;
        this.combo = 0;
        this.power = 0;
        this.surge = 0;
        this.swell = 0;
        this.storm = 0;
        this.level = 1;
        /** The levels' share of the hour's turn (in hours, eased); the clock adds its own. */
        this.hourStep = 0;
        /** The charge as the sky's colours follow it. */
        this.heatEase = 0;
        this.flash = 0;
        this.kick = 0;
        this.dip = 0;
        this.breath = 1;
        this.halo = 0;
        this.hushUntil = -1;
        /** How deep the hush before a four goes (1 from cold; shallow when play already runs hot). */
        this.hushDepth = 1;
        /** Rings, gusts, sky colours and strums sent (each takes its pool's faintest slot). */
        this.ringCursor = 0;
        this.gustCursor = 0;
        this.skyCursor = 0;
        this.strumCursor = 0;
        /** The slot each last went to. */
        this.lastRing = -1;
        this.lastGust = -1;
        this.lastSky = -1;
        this.lastStrum = -1;
        this.spiritAt = -100;
        this.spiritGlow = 0;
        this.tailDebt = 0;
        /** When the last perfect clear's pillars began to rise. */
        this.crownAt = -100;
        /** The run is over (the night closes in), and how far it has closed. */
        this.closed = false;
        this.closing = 0;
        Object.keys(this.sometimes).forEach((key) => this.sometimes[key].seek(time));
        /** Back-to-backs in a row (the moon answers each brighter), and the gale's shedding. */
        this.b2bRun = 0;
        this.shedDebt = 0;
        this.shedCursor = 0;
        [
            this.surgeEnv, this.swellEnv, this.liftEnv, this.kickEnv, this.flashEnv, this.crownEnv, this.b2bEnv,
            this.spiritBoost, this.coronaEnv, this.pillarEnv, this.play,
        ].forEach((swell) => swell.reset());
        Object.keys(this.heatOfPlay).forEach((key) => {
            this.heatOfPlay[key] = 0;
        });
        this.skyQueue.forEach((queued) => {
            queued.due = Infinity;
        });
        this.pendingPounce = Infinity;
        /** When the fox is to rejoice at a perfect clear (after the pounce four lines make). */
        this.pendingRejoice = Infinity;
        /** Tail flicks waiting for their ring to reach the fox, and loads waiting for their gust. */
        this.flicks = [];
        this.dumps = [];
        this.counts = {
            locks: 0, clears: 0, quads: 0, crowns: 0, spins: 0, sparks: 0, flicks: 0, prints: 0, meteors: 0, devils: 0,
        };
        const still = this.reducedMotion ? 0.3 : 1;
        // The wind and the rays are functions of the world clock until gameplay bends them.
        this.windRun = [time * WIND.x * 0.75 * still, time * WIND.z * 0.75 * still];
        /** The trees' sway clock (seconds; slowed under reduced motion). */
        this.swayRun = time * still;
        this.auroraRun = time * 0.55;
        this._curtains = [...CURTAIN_REST];
        if (fox) {
            this.mind.reset(time);
            this.visitorMind.reset(time);
            this.bearMind.reset(time);
            /** When the fox last had sight of the bear. */
            this._bearSeen = -Infinity;
        }
        this.sparks?.reset();
        this.beams?.reset();
        this.crystals?.reset();
        this.prints?.reset();
        this.meteors?.reset();
        this.devil?.reset();
        this._foxBreath = 0;
        this._bearBreath = 0;
        if (this.u) {
            this.u.swirlA.value.set(0, 0.3, -100, 0);
            this.u.pillars.value.set(0, 0, 0, 0);
            for (let i = 0; i < this.u.ringA.length; i++) this.u.ringA[i].value.set(0, 0, -100, 0);
            for (let i = 0; i < this.u.gustA.length; i++) this.u.gustA[i].value.set(0, 0, -100, 0);
            for (let i = 0; i < this.u.skyA.length; i++) this.u.skyA[i].value.set(0, -100, 0, HELD);
            this.u.strums.forEach((slot) => slot.value.set(-100, 0, STRUM_WIDTH, STRUM_SPEED));
            this.u.spirit.value.set(0, 0.3, 0, 0);
            this.u.heat.value.set(0, 0, 0, 0);
        }
    }

    /**
     * Read the baked snow ghosts (or generate their stand-ins). Never rejects. Must have
     * resolved before build().
     * @returns {Promise<{ source: 'asset' | 'plan' }>}
     */
    async load() {
        // (The moon's face is drawn off this thread meanwhile: winter-bakes.js. Never rejects.)
        const baking = winterBakes(this.quality);
        const range = loadRange().then((texture) => {
            if (!texture) return;
            if (this.disposed) texture.dispose();
            else {
                this.range = texture;
                this.textures.push(texture);
            }
        });
        if (!this.ghosts) this.ghosts = await loadGhosts();
        const { source } = this.ghosts;
        // The ground's fan and the moon shadows are arithmetic: done here, a step at a time,
        // so no single frame of the theme's start carries all of it.
        const breath = () => new Promise((resolve) => { setTimeout(resolve, 0); });
        await breath();
        if (this.disposed) return { source };
        this.plant();
        this._fan = buildGroundFan(this.tier.ground);
        await breath();
        if (this.disposed) return { source };
        this.seatMoon();
        this._mask = this.shadowMask();
        await breath();
        await baking;
        await range;
        return { source };
    }

    build() {
        if (!this.ghosts) this.ghosts = planGhosts();
        const { tier } = this;
        const noise = createNoiseTexture(bakeNoise());
        if (!this._mask || this.plantedFor !== this.aspect) {
            this.plant();
            this.seatMoon();
            this._mask = this.shadowMask();
        }
        const shadow = createShadowTexture(this._mask, Math.max(2, tier.shadows));
        this._mask = null;
        // (The moon's face: found in the bake cache when the worker drew it, drawn here if not.)
        const moon = createMoonTexture(bakeMoonFace(MOON_SEED, tier.moon), tier.moon);
        this.textures.push(noise, shadow, moon);
        const u = createWinterUniforms({
            noise, shadow, moon, range: this.range,
        });
        u.shadowRect.value.set(SHADOW_RECT.x0, SHADOW_RECT.z0, 1 / SHADOW_RECT.width, 1 / SHADOW_RECT.depth);
        this.u = u;

        this.addPart('ground', createGround(u, {
            ground: tier.ground, glints: tier.glints, mirror: tier.mirror, fan: this._fan,
        }));
        this._fan = null;
        this.treePart = createTrees(u, this.ghosts, this.trees, { ghostLod: tier.ghostLod, glints: tier.glints });
        this.addPart('trees', this.treePart);
        this.addPart('sky', createSky(u, { curtains: tier.curtains, galaxy: tier.galaxy, lumps: tier.lumps }));
        this.prints = createPrints(u, tier.prints);
        this.addPart('prints', this.prints);
        this.crystals = createCrystals(u, tier.mirror);
        this.addPart('crystals', this.crystals);
        this.meteors = createMeteors(u);
        this.addPart('meteors', this.meteors);
        this.addPart('mist', createMist(u, tier.mist));
        // (The pool holds a flurry's worth: the weather says how much of it is in the air.)
        this.addPart('snow', createSnowfall(u, Math.round(tier.snow * SNOW_HEADROOM)));
        if (tier.dust > 0) this.addPart('dust', createDust(u, tier.dust));
        this.devil = createDevil(u, tier.devil);
        this.addPart('devil', this.devil);
        this.sparks = createSparks(u, tier.sparks);
        this.addPart('sparks', this.sparks);
        this.beams = createRowBeams(u);
        this.addPart('beams', this.beams);

        this.applyHour();
        this.compose();
        this.scene.add(this.root);
        // The fox's body comes when it comes: nothing waits for it (a capture may: `foxReady`).
        this.foxReady = !this.wantsFox ? Promise.resolve(false) : loadFox().then((gltf) => {
            if (!gltf || this.disposed || !this.u) return false;
            this.fox = createFox(this.u, gltf, { shells: this.tier.fur });
            this.parts.fox = this.fox;
            this.root.add(this.fox.mesh);
            // The visitor: the blue fox, further off, in fewer shells; the lower tiers do without it.
            const visitorShells = Math.round(this.tier.fur * VISITOR_FUR);
            if (visitorShells >= VISITOR_SHELLS_LEAST) {
                this.visitor = createFox(this.u, gltf, {
                    shells: visitorShells, coat: FOX_COATS.blue, rig: VISITOR_RIG, second: true,
                });
                this.visitor.mesh.visible = false;
                this.root.add(this.visitor.mesh);
            }
            if (this.tier.spirit) {
                this.spirit = createSpiritFox(this.u, gltf, { shells: this.tier.veils });
                this.parts.spirit = this.spirit;
                this.root.add(this.spirit.mesh);
                // Drawn (dark) for its first frames, so its pipeline is not built on the frame
                // four lines call it up. Enough of them for an in-play switch's build budget to reach
                // it: with 4, the budget's queue still held it and four lines compiled it
                // synchronously mid-play, 72 ms in the GPU process (bench --trace-gpu, 2026-10-29).
                this.spiritWarm = SPIRIT_WARM_FRAMES;
            }
            if (this.shown) {
                this.fox.mesh.visible = this.shown.has('fox');
                if (this.spirit) this.spirit.shownAlone = this.shown.has('spirit');
            }
            this.fox.update(this.mind.pose, 0);
            return true;
        });
        // So does the polar bear's: its plan walks it whether or not it has one.
        this.bearReady = !this.wantsBear ? Promise.resolve(false) : loadBear().then((gltf) => {
            if (!gltf || this.disposed || !this.u) return false;
            // (Its coat in half as many shells as the fox's: it is seen from further off.)
            this.bear = createBear(this.u, gltf, { shells: Math.round(this.tier.fur * 0.5) });
            this.parts.bear = this.bear;
            this.root.add(this.bear.mesh);
            if (this.shown) this.bear.mesh.visible = this.shown.has('bear');
            this.bear.update(this.bearMind.step(this.time));
            return true;
        });
        return this;
    }

    /** Lay the trees out for the frame's shape. */
    plant() {
        const { tier } = this;
        this.trees = plantTrees(this.aspect, { mid: tier.mid, far: tier.far });
        this.plantedFor = this.aspect;
        /** The tops of the framing trees: where a gust shakes a load loose. */
        this.crowns = this.trees.filter((tree) => tree.frame && tree.height > 5).map((tree) => ({
            x: tree.x, y: tree.y + tree.height * 0.78, z: tree.z, height: tree.height,
        }));
    }

    /** What the trees throw on the snow, for the moon where it is seated. */
    shadowMask() {
        const size = this.tier.shadows;
        this.shadowsFor.copy(this.moonAim);
        if (!(size > 0)) return new Uint8Array(4).fill(255);
        return bakeMoonShadows(this.trees, this.ghosts, this.moonAim.toArray(), size);
    }

    addPart(name, part) {
        this.parts[name] = part;
        this.root.add(part.mesh);
        this.disposables.push(part);
    }

    /** Draw only the named parts (captures, bisecting a look). */
    showOnlyParts(names) {
        this.shown = new Set(names);
        Object.keys(this.parts).forEach((name) => {
            if (name === 'spirit') this.parts[name].shownAlone = this.shown.has(name);
            else this.parts[name].mesh.visible = this.shown.has(name);
        });
    }

    setViewport(bufferWidth, bufferHeight, aspect) {
        if (this.u && bufferWidth > 0 && bufferHeight > 0) this.u.viewport.value.set(bufferWidth, bufferHeight);
        if (Number.isFinite(aspect) && aspect > 0 && aspect !== this.aspect) {
            this.aspect = aspect;
            if (!this.layoutLive) this.layout = fallbackLayout(this.aspect * 1000, 1000);
            this.compose();
        } else if (this.u) this.fitGlints();
        if (!this.layoutLive) this.layout = fallbackLayout(this.aspect * 1000, 1000);
        this.showFoxes();
        this.seatMoon();
    }

    /**
     * The live board / card / HUD rects (screen fractions), or null when no board is on screen:
     * events then aim at where the solo board would be.
     */
    setLayout(rects, aspect) {
        const reshaped = Number.isFinite(aspect) && aspect > 0 && aspect !== this.aspect;
        if (reshaped) this.aspect = aspect;
        this.layoutLive = Boolean(rects);
        this.layout = rects || fallbackLayout(this.aspect * 1000, 1000);
        if (reshaped) this.compose();
        this.showFoxes();
        this.seatMoon();
    }

    /**
     * Seat the moon in the clear sky this frame's shape and layout leave it (moonPlace). When the
     * layout moves its seat it glides there (update()); a new shape of frame, a capture and the
     * world's first frames put it there at once.
     */
    seatMoon(atOnce = false) {
        const { cards = null, hud = null, rail = null } = this.layout ?? {};
        const key = `${this.aspect}|${JSON.stringify(cards)}|${JSON.stringify(hud)}|${JSON.stringify(rail)}`;
        if (key !== this._seatKey) {
            this._seatKey = key;
            moonPlace(this.aspect, this.layout, this.moonSeat);
            const aim = moonDirection(this.aspect, this._from, this.moonSeat);
            this.moonAim.set(aim[0], aim[1], aim[2]);
        }
        if (!this.u) return;
        if (atOnce || this.capture || this.reducedMotion || this.lived < MOON_SEATED_FRAMES) {
            this.u.moonDir.value.copy(this.moonAim);
            this.moonSize = this.moonSeat.size;
        }
    }

    /**
     * The moon on its way to its seat, and the trees' shadows drawn again once it has come to
     * rest somewhere new (they are tens of milliseconds: not while it moves, and not for a hair).
     */
    glideMoon(dt) {
        const moon = this.u.moonDir.value;
        const off = moon.distanceToSquared(this.moonAim);
        const grow = this.moonSeat.size - this.moonSize;
        if (off > 1e-9 || Math.abs(grow) > 1e-4) {
            const k = approach(MOON_GLIDE, dt);
            moon.lerp(this.moonAim, k).normalize();
            if (moon.distanceToSquared(this.moonAim) < 1e-9) moon.copy(this.moonAim);
            this.moonSize = Math.abs(grow) > 1e-3 ? this.moonSize + grow * k : this.moonSeat.size;
            return;
        }
        if (this.shadowsFor.distanceToSquared(this.moonAim) > MOON_SHADOW_SLACK * MOON_SHADOW_SLACK && this.treePart) {
            if (this.shadowCool > 0) this.shadowDue = true;
            else this.redrawShadows();
            this.shadowCool = 8;
        }
    }

    /**
     * Tell the foxes where on the snow they are seen as the board sits now: in the frame, and not
     * behind a card or the HUD. They stop only there. (Laid out anew only when the frame or the
     * board moves.)
     */
    showFoxes() {
        const key = `${this.aspect}|${JSON.stringify(this.layout?.cards ?? null)}|${JSON.stringify(this.layout?.hud ?? null)}`;
        if (key === this._sightKey) return;
        this._sightKey = key;
        const cam = this.restCamera();
        const view = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        const card = cardUnion(this.layout);
        const { hud } = this.layout ?? {};
        const at = new THREE.Vector3();
        const beside = new THREE.Vector3();
        const behind = (r, x, y, pad) => Boolean(r)
            && x > r.x0 - pad && x < r.x1 + pad && y > r.y0 - pad * 0.6 && y < r.y1 + pad * 0.6;
        const sight = (x, z) => {
            const y = groundHeight(x, z) + 0.35;
            at.set(x, y, z).applyMatrix4(view);
            const sx = at.x * 0.5 + 0.5;
            const sy = 0.5 - at.y * 0.5;
            // How wide half a fox is there on screen (it is drawn larger than life, and nearer the
            // eye on an upright screen): most of it must be clear (on a phone the card leaves no
            // room for all of it).
            const r = Math.hypot(x, z) || 1;
            beside.set(x - (z / r) * 0.55, y, z + (x / r) * 0.55).applyMatrix4(view);
            const half = Math.abs(beside.x * 0.5 + 0.5 - sx);
            const pad = 0.4 * half + 0.01;
            if (sx < half || sx > 1 - half || sy > 0.97) return false;
            return !behind(card, sx, sy, pad) && !behind(hud, sx, sy, pad);
        };
        this.mind.setSight(sight);
        this.visitorMind.setSight(sight);
    }

    setReducedMotion(reduced) {
        this.reducedMotion = reduced === true;
    }

    /** Jump the clock (captures): drops every event in flight. */
    seek(time) {
        this.resetState(Math.max(0, time));
        this.applyHour();
    }

    /**
     * A new run (or the end of one): the chain, the level and everything in flight are dropped,
     * but nothing jumps — the fires are left to sink on their own, the sky turns back to the
     * first level's hour the short way round, the fox wakes where it lay and the snow keeps
     * its prints.
     */
    resetSession() {
        const {
            time, windRun, auroraRun, power, surge, swell, breath, storm, halo, mind, _curtains, hourStep, heatEase,
            swayRun,
        } = this;
        const { prints, play } = this;
        const closingWas = this.closing;
        // The overdrive and the lift go on falling from where they stand (what was still on its
        // way, a four behind its hush, is dropped with everything else in flight); the heat of
        // play breathes back on its own.
        const overdrive = this.surgeEnv.rawAt(time);
        const lifted = this.swellEnv.rawAt(time);
        const heat = play.exportState();
        this.prints = null;
        this.resetState(time, { fox: false });
        this.prints = prints;
        this.surgeEnv.hit(overdrive, time);
        this.swellEnv.hit(lifted, time);
        play.importState(heat);
        // (The night that had closed in opens again from where it stands.)
        const closing = closingWas;
        Object.assign(this, {
            windRun, auroraRun, power, surge, swell, breath, storm, halo, _curtains, hourStep, heatEase, closing, swayRun,
        });
        mind.flick = 0;
        mind.dash = 0;
        mind.wake(time);
        // The bear gets up off the ice (if the last run's end laid it down) and walks on.
        this.bearMind.rise(time);
    }

    /** Hold the fires at a charge (0..1), or null to give them back to the chain. */
    holdPower(power) {
        this.heldPower = Number.isFinite(power) ? clamp01(power) : null;
    }

    /**
     * Hold the weather / the aurora's form at a place in its round (a number of steps, as
     * weatherAt and formAt take it), or null to give it back to its clock. Captures and tuning.
     */
    holdWeather(phase) {
        this.heldWeather = Number.isFinite(phase) ? phase : null;
    }

    holdForm(phase) {
        this.heldForm = Number.isFinite(phase) ? phase : null;
    }

    /** Called once the camera that will render the world is known. */
    bindCamera(camera) {
        this._camera = camera;
    }

    /** The rest camera for the current aspect (what the composition is measured in). */
    restCamera() {
        const cam = this._rest;
        cam.fov = fovForAspect(this.aspect);
        cam.aspect = this.aspect;
        cam.near = REST_RIG.near;
        cam.far = REST_RIG.far;
        cam.updateProjectionMatrix();
        cam.position.set(EYE.x, EYE.y, EYE.z);
        cam.up.set(0, 1, 0);
        cam.lookAt(EYE.x, EYE.y + Math.tan(REST_RIG.pitch) * 10, EYE.z - 10);
        cam.updateMatrixWorld();
        return cam;
    }

    /** The sparkle's grid is a few pixels to a cell whatever the frame's size. */
    fitGlints() {
        const height = this.u.viewport.value.y;
        const pxScale = height / (2 * Math.tan((fovForAspect(this.aspect) * DEG) / 2));
        this.u.glintGrid.value = Math.max(60, Math.round(pxScale / 6.5));
    }

    /**
     * Fit the world to the aspect: the moon, the glow, the framing trees and the fox's round
     * are laid out in fractions of the frame's half width, so an upright screen keeps them all.
     */
    compose() {
        const glow = glowDirection(this.aspect);
        this.mind.setAspect(this.aspect);
        this.visitorMind.setAspect(this.aspect);
        this.bearMind.setAspect(this.aspect, this.time);
        this.showFoxes();
        // (A new shape of frame is a new picture: the moon is in its seat at once.)
        this.seatMoon(true);
        if (!this.u) return;
        this.u.glowDir.value.set(glow[0], glow[1]);
        // The corona's rays converge just over the top of the frame, above the board.
        const over = REST_RIG.pitch + (fovForAspect(this.aspect) * DEG) / 2 + 5 * DEG;
        this.u.coronaDir.value.set(0, Math.sin(over), -Math.cos(over));
        this.u.coronaRight.value.set(1, 0, 0);
        this.u.coronaUp.value.set(0, Math.cos(over), Math.sin(over));
        this.fitGlints();
        // (Between about 10:9 and 2:1 the frame holds its planned 38°: no tree moves.)
        const moved = this.plantedFor === null
            || Math.abs(bearingFor(1, this.plantedFor) - bearingFor(1, this.aspect)) > 1e-4;
        if (moved && this.treePart) {
            this.plant();
            this.treePart.plant(this.trees);
            // The shadows are redrawn at once, then not again for a few frames: a window being
            // dragged narrower sends a resize every frame, and each redraw of the mask is tens
            // of milliseconds. What was skipped is drawn once the frame's shape has settled.
            if (this.shadowCool > 0) this.shadowDue = true;
            else this.redrawShadows();
            this.shadowCool = 8;
        }
    }

    /** Draw the trees' moon shadows again for where they now stand. */
    redrawShadows() {
        const shadow = this.u?.shadowTex;
        if (!shadow) return;
        const mask = this.shadowMask();
        if (shadow.image.data.length === mask.length) {
            shadow.image.data.set(mask);
            shadow.needsUpdate = true;
        }
    }

    // ── Camera ──────────────────────────────────────────────────────────────────

    updateCamera(camera, sim) {
        const t = sim.time;
        // (The theme flushes the frame's events between this and update(): they are this frame's.)
        this.time = t;
        const calm = this.reducedMotion ? 0 : 1;
        const fov = fovForAspect(this.aspect) - this.kick * 0.6 * calm;
        if (camera.fov !== fov || camera.near !== REST_RIG.near || camera.far !== REST_RIG.far) {
            camera.fov = fov;
            camera.near = REST_RIG.near;
            camera.far = REST_RIG.far;
            camera.updateProjectionMatrix();
        }
        // A slow drift, as of someone standing in the cold, plus the pointer leaning the view.
        const swayX = (Math.sin(t * 0.11) * 0.16 + Math.sin(t * 0.063 + 1.3) * 0.1) * calm;
        const swayY = (Math.sin(t * 0.17 + 0.7) * 0.025 + Math.sin(t * 0.079) * 0.02) * calm;
        const px = (sim.pointerX || 0) * calm;
        const py = (sim.pointerY || 0) * calm;
        camera.position.set(EYE.x + swayX + px * 0.3, EYE.y + swayY - py * 0.1 - this.kick * 0.03 * calm, EYE.z);
        const yaw = (Math.sin(t * 0.083 + 2.1) * 0.005 - px * 0.018) * calm;
        const pitch = REST_RIG.pitch + (Math.sin(t * 0.097) * 0.003 - py * 0.011) * calm;
        this._look.set(
            camera.position.x + Math.sin(yaw) * 10,
            camera.position.y + Math.tan(pitch) * 10,
            camera.position.z - 10,
        );
        camera.up.set(Math.sin(t * 0.07) * 0.002 * calm, 1, 0);
        camera.lookAt(this._look);
        // The shared breath (shared/camera-breath.js) on top of the drift above: an eye-level
        // view out over the snow, so it only turns. Off under reduced motion.
        applyCameraBreath(camera, t, { scale: this.reducedMotion ? 0 : 1 });
        camera.updateMatrixWorld();
        this._camera = camera;
        if (this.u) this.u.pxScale.value = this.u.viewport.value.y / (2 * Math.tan((fov * DEG) / 2));
        this.projectMoon(camera);
    }

    /** Where the moon stands on screen: the lens's glare hangs there. */
    projectMoon(camera) {
        if (!this.u) return;
        const d = this.u.moonDir.value;
        this._ray.set(d.x, d.y, d.z).multiplyScalar(1000).add(camera.position);
        this._ray.project(camera);
        this.heart.x = Math.max(-0.5, Math.min(1.5, this._ray.x * 0.5 + 0.5));
        this.heart.y = Math.max(-0.5, Math.min(1.5, 0.5 - this._ray.y * 0.5));
        // How large its disc is drawn (buffer pixels): the level of its map a pixel covers (a
        // little coarser: a crater's lit rim beside its shadow is a pixel that crawls as the view
        // breathes), and an edge a pixel and a half wide.
        const offAxis = Math.max(0.2, -this._ray.set(d.x, d.y, d.z).transformDirection(camera.matrixWorldInverse).z);
        const tanR = Math.tan(MOON.radius) * this.moonSize;
        const pixels = Math.max(2, (tanR / offAxis) * this.u.pxScale.value);
        const texels = this.tier.moon / (2 * MOON_FACE_PAD);
        const level = Math.max(0, Math.log2(texels / pixels) + MOON_LOD_BIAS);
        // The range covers two radians, with a slight bias toward crisp ridges.
        const rangeLevel = Math.max(0, Math.log2(1100 / Math.max(1, this.u.pxScale.value)));
        this.u.moonFace.value.set(level, Math.min(0.5, 1.5 / pixels), tanR, rangeLevel);
    }

    /** The point `depth` metres along the ray through a screen point (fractions, y down). */
    screenToWorld(sx, sy, depth, out = this._from) {
        const camera = this._camera || this.restCamera();
        this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        out[0] = camera.position.x + this._ray.x * depth;
        out[1] = camera.position.y + this._ray.y * depth;
        out[2] = camera.position.z + this._ray.z * depth;
        return out;
    }

    /** Where the ray through a screen point meets the snow, at most `far` metres ahead. */
    screenToSnow(sx, sy, far = 15) {
        const camera = this._camera || this.restCamera();
        this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        const drop = camera.position.y - 0.05;
        let t = this._ray.y < -1e-3 ? drop / -this._ray.y : far;
        const flat = Math.hypot(this._ray.x, this._ray.z) || 1;
        if (!(t > 0) || t * flat > far) t = far / flat;
        return { x: camera.position.x + this._ray.x * t, z: camera.position.z + this._ray.z * t };
    }

    // ── Gameplay ────────────────────────────────────────────────────────────────

    /** How many sparks a handful of `n` is at this tier. */
    handful(n) {
        return Math.max(1, Math.round((n * this.tier.sparks) / SPARK_POOL));
    }

    /**
     * The slot of a pool whose light has least left of it (`left(i)`; one still to come reads as
     * Infinity and is never taken): a new event never cuts a strong one short while a fading one
     * could make room. Ties go to the lowest slot.
     */
    faintest(count, left) {
        let slot = 0;
        let least = Infinity;
        for (let i = 0; i < count; i++) {
            const l = left(i);
            if (l < least) {
                least = l;
                slot = i;
            }
        }
        return slot;
    }

    /** Send a ring of powder out over the snow from a point. */
    ring(x, z, time, strength, rgb, reach = 1, gain = 2) {
        const { u } = this;
        const slot = this.faintest(u.ringA.length, (i) => {
            const A = u.ringA[i].value;
            const age = this.time - A.z;
            return age < 0 ? Infinity : A.w * Math.exp(-age * RING_FADE);
        });
        this.ringCursor += 1;
        this.lastRing = slot;
        u.ringA[slot].value.set(x, z, time, strength);
        u.ringC[slot].value.set(rgb[0] * gain, rgb[1] * gain, rgb[2] * gain, reach);
    }

    /** Send a gust across the snowfield from a point. */
    gust(x, z, time, strength) {
        const { u } = this;
        const slot = this.faintest(u.gustA.length, (i) => {
            const A = u.gustA[i].value;
            const age = this.time - A.z;
            return age < 0 ? Infinity : A.w * Math.exp(-age / GUST_FADE);
        });
        this.gustCursor += 1;
        this.lastGust = slot;
        u.gustA[slot].value.set(x, z, time, strength);
    }

    /**
     * Strum the sky from the board outward at `at`: `strength`, its half width and its speed (in
     * bearing tan). It takes the strum slot with least left, so a cascade's waves follow one
     * another out across the fires instead of pulling the last one back to the board.
     */
    strum(at, strength, width = STRUM_WIDTH, speed = STRUM_SPEED) {
        const { u } = this;
        const slot = this.faintest(u.strums.length, (i) => {
            const S = u.strums[i].value;
            const age = this.time - S.x;
            if (age < 0) return Infinity;
            // (Run out past the frame's edge, it is spent whatever its strength.)
            return age * S.w > 3 ? 0 : S.y * Math.exp(-age / STRUM_FADE);
        });
        this.strumCursor += 1;
        this.lastStrum = slot;
        u.strums[slot].value.set(at, strength, width, speed);
    }

    /**
     * The fires over a bearing take a colour when the sparks arrive, and hold it. The colour goes
     * to a spent slot if there is one; else the faintest held colour (and, of two alike, the one
     * nearest this bearing, whose hue this one replaces) lets go over SKY_LET_GO and the new one
     * takes its place when the sparks arrive: no bearing's hue ever snaps. Should every slot be
     * letting go already, the colour waiting longest for one is replaced (it has not shown yet).
     */
    colourSky(from, rgb, arrives, strength) {
        const { u } = this;
        const bearing = from[0] / Math.max(0.2, -from[2]);
        const t = this.time;
        let slot = -1;
        let least = Infinity;
        let waiting = -1;
        for (let i = 0; i < u.skyA.length; i++) {
            const A = u.skyA[i].value;
            if (this.skyQueue[i].due < Infinity) {
                if (waiting < 0 || this.skyQueue[i].due > this.skyQueue[waiting].due) waiting = i;
                continue;
            }
            const age = t - A.y;
            const held = age < 0 ? A.z : A.z * Math.exp(-age / SKY_HOLD);
            const near = Math.min(1, Math.abs(A.x - bearing) / 0.6);
            const keep = held < SKY_SPENT ? -1 : held * (0.55 + 0.45 * near);
            if (keep < least) {
                least = keep;
                slot = i;
            }
        }
        // As light in the sky a pale piece would only bleach the fires: its hue is pushed out.
        const grey = rgb[0] * 0.3 + rgb[1] * 0.5 + rgb[2] * 0.2;
        const d0 = Math.max(0.02, grey + (rgb[0] - grey) * 1.7);
        const d1 = Math.max(0.02, grey + (rgb[1] - grey) * 1.7);
        const d2 = Math.max(0.02, grey + (rgb[2] - grey) * 1.7);
        const peak = Math.max(d0, d1, d2);
        this.skyCursor += 1;
        if (slot >= 0 && least < 0) {
            // A spent slot: the colour is written now and shows when the sparks arrive.
            this.lastSky = slot;
            u.skyA[slot].value.set(bearing, arrives, strength, HELD);
            u.skyC[slot].value.set(d0 / peak, d1 / peak, d2 / peak);
            return;
        }
        if (slot >= 0) {
            // The faintest held colour lets go now; this one waits for its slot.
            u.skyA[slot].value.w = t;
            this.skyQueue[slot].due = t + SKY_LET_GO;
        } else slot = waiting;
        const queued = this.skyQueue[slot];
        queued.bearing = bearing;
        queued.arrives = arrives;
        queued.strength = strength;
        queued.rgb[0] = d0 / peak;
        queued.rgb[1] = d1 / peak;
        queued.rgb[2] = d2 / peak;
        this.lastSky = slot;
    }

    /** Colours whose slot has let go of its old one take it (update(), every frame). */
    settleSky(t) {
        const { u } = this;
        for (let i = 0; i < this.skyQueue.length; i++) {
            const queued = this.skyQueue[i];
            if (t < queued.due) continue;
            u.skyA[i].value.set(queued.bearing, Math.max(queued.arrives, queued.due), queued.strength, HELD);
            u.skyC[i].value.set(queued.rgb[0], queued.rgb[1], queued.rgb[2]);
            queued.due = Infinity;
        }
    }

    /**
     * A piece locked. `u` = its column as a fraction of the board width, `rows` = the visible
     * rows it covers, `color` = the piece's colour; `screen` (fractions) replaces the board point.
     */
    onLock({
        u = 0.5, rows = null, hardDrop = false, color = null, player = 0, screen = null,
    } = {}) {
        const { u: uniforms } = this;
        if (!uniforms || !this.sparks) return;
        // (A run that began without its start being announced still wakes the fox.)
        this.mind.wake(this.time);
        const rgb = pieceColor(color);
        let fx = 0.5;
        let fy = 0.97;
        let wx = 0.5;
        let wy = 0.6;
        let side = u < 0.5 ? -1 : 1;
        if (Math.abs(u - 0.5) < 0.03) side = this.counts.locks % 2 ? 1 : -1;
        if (screen) {
            fx = screen.x;
            fy = Math.max(screen.y, 0.9);
            wx = screen.x;
            wy = screen.y;
            side = screen.x < 0.5 ? -1 : 1;
        } else {
            const board = boardFor(this.layout, player);
            const card = cardUnion(this.layout);
            if (board) {
                const row = Array.isArray(rows) && rows.length ? rows[Math.floor(rows.length / 2)] : 19;
                boardPoint(board, u, row, this._point);
                fx = this._point.x;
                fy = Math.max(board.y1 + 0.04, 0.92);
                // The sparks leave the card's edge on the piece's side, at the piece's height.
                const edges = card || board;
                wx = side < 0 ? edges.x0 : edges.x1;
                wy = this._point.y;
            }
        }
        this._lastRgb[0] = rgb[0];
        this._lastRgb[1] = rgb[1];
        this._lastRgb[2] = rgb[2];
        this._lastSide = side;
        // (The hotter play runs, the more of the piece goes up: a flurry of hard drops is a squall.)
        const more = 1 + 0.35 * this.heatOfPlay.level;
        // ── The ring: the piece lands in the snow under the foot of the board ──
        const strike = this.screenToSnow(fx, fy);
        this.ring(strike.x, strike.z, this.time, hardDrop ? 1.5 : 1, rgb, hardDrop ? 1.25 : 1);
        this.counts.sparks += this.sparks.emit({
            from: [strike.x, 0.15, strike.z],
            toward: [side * 0.5, 1, 0.1],
            n: this.handful((hardDrop ? 12 : 6) * more),
            rgb,
            time: this.time,
            speed: hardDrop ? [1.6, 4.4] : [1, 2.8],
            cone: 0.8,
            life: [1.3, 2.4],
            size: hardDrop ? 0.3 : 0.22,
            glow: 0.28,
            powder: true,
            jitter: 0.5,
        });
        if (hardDrop) {
            if (!screen) {
                this.crystals.play('drop', {
                    at: this.time,
                    card: cardUnion(this.layout),
                    aspect: this.aspect,
                    side,
                    color: rgb,
                    row: wy,
                    flash: flashScale(),
                    reduced: this.reducedMotion,
                });
            }
            // A hard drop lands like a dropped stone: a second, tighter ring runs out inside the
            // first, and the snow stands up round it in a crown of powder that opens and settles.
            this.ring(strike.x, strike.z, this.time + 0.16, 1.1, rgb, 0.7);
            const puffs = Math.max(6, this.handful(11));
            for (let k = 0; k < puffs; k++) {
                const a = ((k + 0.5 * (this.counts.locks % 2)) / puffs) * Math.PI * 2;
                const cx = Math.cos(a);
                const cz = Math.sin(a);
                this.counts.sparks += this.sparks.emit({
                    from: [strike.x + cx * 0.9, 0.2, strike.z + cz * 0.9],
                    toward: [cx, 0.5, cz],
                    n: 1,
                    rgb,
                    time: this.time,
                    speed: [4.5, 7],
                    cone: 0.12,
                    life: [1.2, 2],
                    size: 0.36,
                    glow: 0.34,
                    powder: true,
                    jitter: 0.12,
                });
            }
        }

        // ── The handful: the piece's colour struck into sparks, and the sky draws them up ──
        const from = this.screenToWorld(wx, wy, SPARK_DEPTH);
        this.counts.sparks += this.sparks.emit({
            from,
            toward: [side * 0.9, 0.45, -0.3],
            n: this.handful((hardDrop ? 46 : 26) * more),
            rgb,
            time: this.time,
            speed: hardDrop ? [2.2, 7.5] : [1.4, 5],
            cone: hardDrop ? 0.6 : 0.45,
            life: [SPARK_RISE * 0.8, SPARK_RISE * 1.25],
            size: 0.024,
            glow: hardDrop ? 1.5 : 1.1,
            stagger: 0.06,
        });
        // (A flash where it leaves the card, and a dust of finer sparks about the handful.)
        this.counts.sparks += this.sparks.emit({
            from, toward: [0, 1, 0], n: 1, rgb, time: this.time, speed: [0.01, 0.01], cone: 0, life: [0.28, 0.34], size: hardDrop ? 0.5 : 0.34, glow: 0.42, jitter: 0, lift: [0, 0],
        });
        this.counts.sparks += this.sparks.emit({
            from,
            toward: [side * 0.6, 0.7, -0.2],
            n: this.handful(hardDrop ? 30 : 16),
            rgb,
            time: this.time,
            speed: [0.6, hardDrop ? 6 : 3.8],
            cone: 0.9,
            life: [0.7, 1.5],
            size: 0.011,
            glow: 1.5,
            lift: [1, 5],
        });
        this.colourSky(from, rgb, this.time + SPARK_RISE * 0.7, hardDrop ? 1.25 : 0.9);

        // ── The fox: it looks up at where the sparks left, and its tail flicks when the ring reaches it ──
        this.mind.attend(from[0], from[1] + 1.5, from[2], this.time + (hardDrop ? 1.5 : 1.1), hardDrop ? 1 : 0.8);
        const { pose } = this.mind;
        const reach = hardDrop ? 1.25 : 1;
        const arrives = ringArrival(Math.hypot(pose.x - strike.x, pose.z - strike.z), reach);
        if (Number.isFinite(arrives)) {
            const strength = hardDrop ? 1 : 0.7;
            if (this.flicks.length < MAX_FLICKS) this.flicks.push({ time: this.time + arrives, rgb, strength });
            else {
                // Rings in plenty on their way: the latest flick to come takes this one's colour
                // and flicks the harder for it, instead of this one being lost.
                const last = this.flicks.reduce((a, b) => (b.time > a.time ? b : a));
                last.rgb = rgb;
                last.strength = Math.min(1.3, Math.max(last.strength, strength) + 0.15);
            }
        }
        this.strike(hardDrop ? 0.5 : 0.1, hardDrop ? 0.07 : 0.012, this.time);
        this.storm = Math.max(this.storm, hardDrop ? 0.3 : 0.1);
        this.play.lock({ hardDrop }, this.time);
        this.counts.locks += 1;
    }

    /** A kick and a flash for the lens at `at`, added to whatever is still lit. */
    strike(kick, flash, at) {
        this.kickEnv.hit(kick, at);
        this.flashEnv.hit(flash, at);
        // (Felt at once: the camera reads the kick before the next update.)
        if (at <= this.time) {
            this.kick = Math.max(this.kick, this.kickEnv.valueAt(this.time));
            this.flash = Math.max(this.flash, this.flashEnv.valueAt(this.time));
        }
    }

    /**
     * Lines cleared. `lines` 1..4; `twist`, `perfect`, `b2b`; `cascade` = which wave of its lock
     * this is (1 = the first); `crown`: a perfect clear that settled after its clear (onCrown).
     */
    onClear({
        rows = null, lines = 1, twist = false, perfect = false, b2b = false, cascade = 1, combo = 1, crown = false,
        player = 0, screen = null,
    } = {}) {
        const { u } = this;
        if (!u || !this.sparks) return;
        if (crown) {
            this.onCrown({ player, screen });
            return;
        }
        const n = Math.max(1, Math.min(4, Math.round(Number(lines) || 1)));
        // Each wave of a cascade builds on the last: deeper, it strums wider, faster and brighter.
        const depth = Math.max(1, Math.min(12, Math.round(Number(cascade) || 1)));
        const deeper = depth - 1;
        const quad = n >= 4 || perfect;
        const birth = quad ? this.time + HUSH_HOLD : this.time;
        const p = this._hour;
        // The blades go out in the fires' own light.
        const peak = Math.max(p.fire[0], p.fire[1], p.fire[2], 1e-4);
        const rgb = p.fire.map((c) => (c / peak) * 0.9 + 0.1);
        // Everything below adds to what is still lit: a single on the heels of a four can only lift it.
        this.liftEnv.hit((0.3 + 0.12 * n) * (1 + 0.15 * deeper), birth);
        this.swellEnv.hit((0.3 + 0.17 * n) * (1 + 0.15 * deeper), birth);
        this.strike((0.2 + 0.1 * n) * (1 + 0.1 * deeper), (0.2 + 0.1 * n) * 0.4, birth + 0.1);
        this.storm = Math.max(this.storm, Math.min(1.5, 0.45 + 0.2 * n + (quad ? 0.4 : 0) + 0.06 * deeper));
        this.play.clear({
            lines: n, cascade: depth, combo, twist, perfect, b2b,
        }, birth);

        // ── The cleared rows leave the card: blades of light, and jets of sparks ──
        const board = boardFor(this.layout, player);
        const card = cardUnion(this.layout);
        const list = Array.isArray(rows) && rows.length
            ? rows.slice(0, 4)
            : Array.from({ length: n }, (_, i) => 19 - i);
        if (board && card && !screen) {
            const ys = list.map((row) => boardPoint(board, 0.5, row, this._point).y);
            this.crystals.play('clear', {
                at: birth,
                card,
                aspect: this.aspect,
                row: ys[0],
                lines: n,
                depth,
                flash: flashScale(),
                reduced: this.reducedMotion,
            });
            if (this.layoutLive) this.beams.fire(ys, card.x0, card.x1, rgb, this.time, Math.min(1.4, 0.7 + 0.18 * n));
            ys.forEach((y, k) => {
                [-1, 1].forEach((side) => {
                    const from = this.screenToWorld(side < 0 ? card.x0 : card.x1, y, SPARK_DEPTH);
                    this.counts.sparks += this.sparks.emit({
                        from,
                        toward: [side, 0.35, -0.25],
                        n: this.handful((quad ? 30 : 20) * (1 + 0.2 * deeper)),
                        rgb: null,
                        time: birth + k * 0.03,
                        speed: [3, (quad ? 12 : 8.5) * (1 + 0.08 * deeper)],
                        cone: 0.42,
                        life: [SPARK_RISE * 0.8, SPARK_RISE * 1.3],
                        size: 0.024,
                        glow: 1.2,
                        stagger: 0.12,
                    });
                });
            });
        }

        // ── A gust crosses the snowfield from under the board; the sky is strummed ──
        const foot = this.boardFoot(board);
        this.gust(foot.x, foot.z, birth, Math.min(1.9, 0.7 + 0.2 * n + (quad ? 0.3 : 0) + 0.12 * deeper));
        this.strum(
            birth,
            Math.min(1.4, (0.5 + 0.2 * n) * (1 + 0.12 * deeper)),
            STRUM_WIDTH * (1 + 0.22 * deeper),
            STRUM_SPEED * (1 + 0.12 * deeper),
        );
        this.mind.startle(Math.min(1.4, 0.5 + 0.25 * n));
        // The gust shakes the trees it reaches: from three lines up their loads come down.
        if (n >= 3 || quad) this.shakeTrees(foot, birth, quad);

        if (quad) {
            // The night holds its breath (as deep as play is cold: in a fever it only inhales);
            // then the fox pounces and its like crosses the sky.
            this.hushUntil = this.time + HUSH_HOLD;
            this.hushDepth = 1 - 0.8 * smooth(0.15, 0.85, this.heatOfPlay.level);
            this.surgeEnv.hit(perfect ? 1.3 : 1, birth);
            // (A pounce already on its way is the one it makes.)
            this.pendingPounce = Math.min(this.pendingPounce, birth);
            this.callSpirit(birth + 0.35, 0.55);
            const pale = rgb.map((c) => c * 0.7 + 0.3);
            this.ring(foot.x, foot.z, birth, 1.6, pale, 1.8, 2.4);
            this.halo = Math.max(this.halo, 0);
            this.counts.quads += 1;
            if (card && !screen) {
                // The card's shoulders throw a fountain as well.
                [-1, 1].forEach((side) => {
                    const from = this.screenToWorld(side < 0 ? card.x0 : card.x1, card.y0 + 0.02, SPARK_DEPTH);
                    this.counts.sparks += this.sparks.emit({
                        from,
                        toward: [side * 0.35, 1, -0.3],
                        n: this.handful(64),
                        rgb: null,
                        time: birth + 0.05,
                        speed: [4, 13],
                        cone: 0.4,
                        life: [SPARK_RISE, SPARK_RISE * 1.5],
                        size: 0.026,
                        glow: 1.5,
                        stagger: 0.3,
                    });
                });
            }
        }
        // (A perfect clear told in the clear's own frame lights its crown with it.)
        if (perfect) this.crownLights(birth + 0.3);
        if (twist) {
            // The wind turns on itself: a wheel of sparks spins up round the card, a snow devil
            // stands up from the snow beside the board and walks off, and the fires over it are
            // wound into a spiral.
            this.storm = Math.max(this.storm, 1.1);
            if (card && !screen) this.wheel(card, 14, 7, birth);
            this.whirl(card, birth, Math.min(1.3, 0.8 + 0.15 * n));
        }
        if (b2b) {
            // Back to back: the moon answers. Its ring of ice-light flares with its moon dogs and a
            // pillar of light stands over it — brighter for every back-to-back in a row — and the
            // fox looks up at it.
            this.b2bRun += 1;
            this.b2bEnv.hit(Math.min(1.5, 0.65 + 0.25 * (this.b2bRun - 1)), birth);
            const d = u.moonDir.value;
            this.mind.attend(EYE.x + d.x * 400, EYE.y + d.y * 400, EYE.z + d.z * 400, birth + 1.6, 1);
        } else this.b2bRun = 0;
        this.counts.clears += 1;
    }

    /** Where the foot of the board meets the snow (or of the solo board's place, with none). */
    boardFoot(board) {
        return board
            ? this.screenToSnow((board.x0 + board.x1) * 0.5, Math.max(board.y1 + 0.04, 0.92))
            : this.screenToSnow(0.5, 0.95);
    }

    /**
     * The gust reaches the trees and their loads come down, each when it gets there. A tree whose
     * load is already on its way lets go the more heavily for it, rather than twice.
     */
    shakeTrees(foot, at, heavy) {
        this.crowns.forEach((crown) => {
            const queued = this.dumps.find((dump) => dump.crown === crown);
            if (queued) {
                queued.heavy = queued.heavy || heavy;
                return;
            }
            if (this.dumps.length >= MAX_DUMPS) return;
            const far = Math.hypot(crown.x - foot.x, crown.z - foot.z);
            this.dumps.push({ time: at + far / GUST_SPEED, crown, heavy });
        });
    }

    /**
     * Call up the fox of light to start its run at `at`. While it is still crossing the sky (or
     * about to), a new call makes it burn brighter instead of sending it back to the start.
     */
    callSpirit(at, boost) {
        const k = (this.time - this.spiritAt) / SPIRIT_RUN;
        if (this.spiritAt > -50 && k < 0.85) this.spiritBoost.hit(boost, at);
        else this.spiritAt = at;
        // Out on the lake the bear stands up on its hind legs to watch it go over.
        this.bearMind.rear(at + 0.25);
    }

    /** A wheel of `spokes` spokes of sparks round the card, `n` to a spoke. */
    wheel(card, spokes, n, birth) {
        const cx = (card.x0 + card.x1) * 0.5;
        const cy = (card.y0 + card.y1) * 0.5;
        const centre = this.screenToWorld(cx, cy, SPARK_DEPTH, [0, 0, 0]);
        for (let k = 0; k < spokes; k++) {
            const a = (k / spokes) * Math.PI * 2;
            const sx = cx + Math.cos(a) * (card.x1 - card.x0) * 0.62;
            const sy = cy + Math.sin(a) * (card.y1 - card.y0) * 0.56;
            const from = this.screenToWorld(sx, sy, SPARK_DEPTH);
            const out = [from[0] - centre[0], from[1] - centre[1], from[2] - centre[2]];
            this.counts.sparks += this.sparks.emit({
                from,
                toward: [out[1] + out[0] * 0.25, -out[0] + out[1] * 0.25, -0.2],
                n: this.handful(n),
                rgb: null,
                time: birth + k * 0.018,
                speed: [4.5, 8.5],
                cone: 0.16,
                life: [SPARK_RISE * 0.7, SPARK_RISE * 1.1],
                size: 0.024,
                glow: 1.3,
                stagger: 0.08,
                lift: [2, 6],
            });
        }
    }

    /** A twist that cleared nothing: the wind turns on itself, a little. */
    onSpin({ screen = null } = {}) {
        if (!this.u || !this.sparks) return;
        this.storm = Math.max(this.storm, 0.55);
        this.play.spin(this.time);
        const card = cardUnion(this.layout);
        if (card && !screen) this.wheel(card, 7, 4, this.time);
        this.whirl(card, this.time, 0.5);
        this.counts.spins += 1;
    }

    /**
     * The wind turns on itself beside the board: a snow devil stands up from the snow on the side
     * the piece went in and walks off outward, and the fires over that side are wound into a
     * spiral, both in the piece's colour. A second twist while one still stands takes its place.
     */
    whirl(card, at, strength) {
        const { u } = this;
        if (!u || !this.devil) return;
        const side = this._lastSide < 0 ? -1 : 1;
        let edge = 0.5 + side * 0.11;
        if (card) edge = side < 0 ? card.x0 : card.x1;
        const out = Math.min(0.14, Math.max(0.06, (side < 0 ? edge : 1 - edge) * 0.42));
        const sx = edge + side * out;
        const foot = this.screenToSnow(sx, 0.87, 16);
        const rgb = this._lastRgb;
        // The fox leaps and turns once round in the air; out on the lake the bear's head snaps round
        // to the board.
        this.mind.twirl?.(at);
        this.bearMind.glance?.(at + 0.2);
        // (Under reduced motion the sky still winds, slowly; the turning funnel is left out.)
        if (!this.reducedMotion) {
            this.devil.raise({
                x: foot.x,
                z: foot.z,
                y: groundHeight(foot.x, foot.z),
                time: at,
                strength,
                walk: [side * 0.85, -0.4],
                rgb,
                hand: side,
            });
        }
        // Over it, in the open sky on that side: the same point seen at a third of the frame's height.
        const sky = this.screenToWorld(sx + side * 0.04, 0.2, 100, this._from);
        const camera = this._camera || this.restCamera();
        const dx = sky[0] - camera.position.x;
        const dy = sky[1] - camera.position.y;
        const dz = Math.min(-1, sky[2] - camera.position.z);
        u.swirlA.value.set(dx / -dz, dy / -dz, at, strength);
        const peak = Math.max(rgb[0], rgb[1], rgb[2], 1e-4);
        u.swirlC.value.set(rgb[0] / peak, rgb[1] / peak, rgb[2] / peak);
        this.counts.devils += 1;
    }

    /**
     * A perfect clear, settled after the clear it crowns (physics sends it ~360 ms after the last
     * wave): no second hush, no second pounce. The crown is layered on the clear still playing —
     * the fox of light blazes (or is called up, if none is running), the moon's ring and its
     * pillar burn, every crystal in the snow, the air and the ice fires at once, every tree lets
     * its load go and the sky is strummed wide. Then the night breathes out.
     */
    onCrown({ player = 0 } = {}) {
        const { u } = this;
        if (!u || !this.sparks) return;
        const t = this.time;
        this.crownEnv.hit(1, t);
        this.crownLights(t);
        this.play.crown(t);
        this.callSpirit(t + 0.15, 0.9);
        this.strike(0.35, 0.16, t);
        this.surgeEnv.hit(0.35, t);
        const foot = this.boardFoot(boardFor(this.layout, player));
        const moon = u.moonCol.value;
        const peak = Math.max(moon.x, moon.y, moon.z, 1e-4);
        this.ring(foot.x, foot.z, t, 1.4, [moon.x / peak, moon.y / peak, moon.z / peak], 2, 2.2);
        this.strum(t, 1.2, STRUM_WIDTH * 1.8, STRUM_SPEED * 0.8);
        this.shakeTrees(foot, t, true);
        this.counts.crowns += 1;
    }

    /**
     * What a perfect clear alone lights: the fires break up overhead, so a corona stands over the
     * board, and pillars of light stand up one after another along the whole far land. A second
     * one while they stand lifts them; the pillars already up stay up.
     */
    crownLights(at) {
        this.crystals?.play('perfect', {
            at, card: cardUnion(this.layout), aspect: this.aspect, flash: flashScale(), reduced: this.reducedMotion,
        });
        this.coronaEnv.hit(1, at);
        this.pillarEnv.hit(1, at + 0.2);
        if (at + 0.2 - this.crownAt > 6) this.crownAt = at + 0.2;
        // The animals answer the board's greatest moment their own way: the fox bounces three
        // times on stiff legs once its pounce is over, and the bear out on the lake stands up and
        // then sits down where it stood to watch the sky.
        this.pendingRejoice = Math.min(this.pendingRejoice, at);
        this.bearMind.wonder(at + 0.3);
    }

    /** The true combo changed (0 = the chain broke). */
    onCombo(combo) {
        const n = Math.max(0, Math.round(Number(combo) || 0));
        // The chain broke: the night lets its breath go.
        if (n === 0 && this.combo >= 2) this.dip = Math.max(this.dip, 0.25);
        this.combo = n;
    }

    /**
     * A new level: the hour turns, one step on from wherever the clock has brought it. Aloud the
     * sky eases there (update() turns `hourStep`); `silent` (a restored session, a capture) is
     * there at once.
     */
    levelUp(level, { silent = false } = {}) {
        this.level = Math.max(1, Math.round(Number(level) || 1));
        if (silent) {
            this.hourStep = this.level - 1;
            this.heatEase = this.heat();
            this.applyHour();
            return;
        }
        this.storm = Math.max(this.storm, 0.8);
        this.strike(0, 0.1, this.time);
        this.play.levelUp(this.time);
        if (!this.u || !this.sparks) return;
        // A shower of shooting stars falls from one point over the frame.
        this.starShower(this.time + 0.25);
        // The sky is strummed; the fox answers with a shower from its tail, then stops and looks up
        // at the stars falling, and out on the lake the bear lifts its head into the wind.
        this.strum(this.time, 1.1);
        this.mind.startle(0.6);
        if (!this.mind.gaze?.(this.time + 0.4)) this.mind.attend(EYE.x, EYE.y, EYE.z, this.time + 2.2, 0.9);
        this.bearMind.scent?.(this.time + 0.6);
        this.counts.sparks += this.sparks.emit({
            from: this.mind.tail(this._tail),
            toward: [0, 1, 0],
            n: this.handful(46),
            rgb: null,
            time: this.time,
            speed: [1.5, 5.5],
            cone: 0.8,
            life: [SPARK_RISE, SPARK_RISE * 1.4],
            size: 0.026,
            glow: 1.3,
            stagger: 0.4,
        });
    }

    /**
     * One shooting star, thrown at `at` from three numbers in 0..1: where over the frame it
     * starts (clear of the board in the middle), which way it falls, and how long a streak it is.
     */
    shootingStar(at, roll) {
        if (!this.meteors) return;
        const half = halfWidthFor(this.aspect);
        const top = REST_RIG.pitch + (fovForAspect(this.aspect) * DEG) / 2;
        const across = roll[1] * 2 - 1;
        const side = across < 0 ? -1 : 1;
        // (The middle of the frame is the board's: it starts over one of the open sides.)
        const bearing = side * (0.3 + 0.62 * Math.abs(across)) * half;
        const elevation = top * (0.45 + 0.45 * roll[2]);
        const lean = (0.25 + 0.95 * roll[0]) * (roll[2] > 0.5 ? 1 : -1);
        this.meteors.emit({
            bearing,
            elevation,
            heading: -Math.PI / 2 + lean,
            arc: 0.1 + 0.2 * roll[0],
            lasts: 0.55 + 0.6 * roll[2],
            time: at,
            // (In the bright hours only the brightest of them shows.)
            bright: (0.7 + 0.9 * roll[1]) * (0.4 + 0.6 * Math.min(1, this._hourStars * 1.4)),
            width: 0.7 + 0.6 * roll[0],
            warmth: roll[2],
        });
        this.counts.meteors += 1;
        // The fox sees it fall: it looks up at where it went.
        const ce = Math.cos(elevation);
        this.mind.attend(
            EYE.x + Math.sin(bearing) * ce * 400,
            EYE.y + Math.sin(elevation) * 400,
            EYE.z - Math.cos(bearing) * ce * 400,
            at + 1.8,
            0.7,
        );
    }

    /**
     * A shower: nine shooting stars over two and a half seconds, all falling out of one point just
     * over the top of the frame, on the side of the open sky away from the moon one time and on
     * the moon's side the next.
     */
    starShower(at) {
        if (!this.meteors) return;
        const half = halfWidthFor(this.aspect);
        const top = REST_RIG.pitch + (fovForAspect(this.aspect) * DEG) / 2;
        const side = this.level % 2 ? 1 : -1;
        const from = [side * 0.52 * half, top + 3 * DEG];
        const rand = mulberry32(0x5a0e + this.counts.meteors * 7919);
        for (let k = 0; k < 9; k++) {
            // Each falls its own way out of the point, and is first seen a little way from it.
            const heading = -Math.PI / 2 + (rand() - 0.5) * 2.1;
            const off = (2 + 7 * rand()) * DEG;
            const elevation = Math.max(4 * DEG, from[1] + Math.sin(heading) * off);
            this.meteors.emit({
                bearing: from[0] + (Math.cos(heading) * off) / Math.cos(elevation),
                elevation,
                heading,
                arc: 0.2 + 0.3 * rand(),
                lasts: 0.8 + 0.6 * rand(),
                time: at + k * 0.27 + rand() * 0.18,
                bright: 1.5 + 1.1 * rand(),
                width: 1 + 0.9 * rand(),
                warmth: rand(),
            });
            this.counts.meteors += 1;
        }
    }

    /** The run is over: the fires sink, the fox curls up, and the night closes in. */
    onGameOver() {
        this.combo = 0;
        this.closed = true;
        this.crystals?.play('over', {
            at: this.time, card: cardUnion(this.layout), aspect: this.aspect, reduced: this.reducedMotion,
        });
        this.dip = Math.max(this.dip, 0.4);
        this.mind.sleep(this.time);
        this.bearMind.lie(this.time);
    }

    /**
     * How far the twilight has turned to the fires' night (0..1), for the hour's colours: the
     * chain's fires, the fours' overdrive, and, once play runs warm, the heat of play itself.
     */
    heat() {
        return clamp01(Math.max(this.power, smooth(0.15, 0.9, this.heatOfPlay.level)) + this.surge * 0.55);
    }

    /** How many hours into the polar day the sky stands: the levels' steps plus the clock's turn. */
    hourPhase() {
        return this.hourStep + hourDrift(this.time);
    }

    /** Set the live colours to the hour the sky stands at, mixed by the charge it has followed. */
    applyHour() {
        this._hourStars = hourAt(this.hourPhase(), this.heatEase, this._hour);
    }

    // ── Frame ───────────────────────────────────────────────────────────────────

    update(sim, camera = this._camera) {
        const { u } = this;
        if (!u) return;
        const dt = Math.max(0, sim.delta || 0);
        this.time = sim.time;
        const t = this.time;
        const motion = this.reducedMotion ? 0.3 : 1;
        this.lived += 1;
        this.glideMoon(dt);

        // ── The heat of play: what the whole night spends ──
        const play = this.play.sample(t);
        const H = this.heatOfPlay;
        H.punch = play.punch;
        H.level = play.level;
        H.fever = play.fever;
        H.stage = play.stage;
        // Warm: the night takes notice. Hot: it is alive with the player. (Fever: its own swell.)
        H.warm = smooth(0.12, 0.5, play.level);
        H.hot = smooth(0.4, 0.85, play.level);
        H.crown = this.crownEnv.valueAt(t);
        H.b2b = this.b2bEnv.valueAt(t);
        const {
            warm, hot, fever, crown, b2b, punch,
        } = H;

        // ── The charge ──
        const target = this.heldPower ?? powerForCombo(this.combo);
        this.power += (target - this.power) * approach(target > this.power ? 2.2 : 0.6, dt);
        if (dt === 0 && this.heldPower !== null) this.power = target;
        this.surge = this.surgeEnv.valueAt(t);
        this.swell = this.swellEnv.valueAt(t);
        this.storm *= Math.exp(-dt / 2.1);
        this.dip *= Math.exp(-dt / 0.4);
        // The lens: every kick and flash adds to what is still lit, and a quick hand keeps a floor
        // under them instead of letting each one fall to nothing before the next.
        this.kick = this.kickEnv.valueAt(t) + punch * 0.18;
        this.flash = this.flashEnv.valueAt(t) + punch * 0.025 + crown * 0.08;
        if (t >= this.pendingPounce) {
            // (Already in the air, it does not gather itself over again: it lands, and runs on.)
            if (this.mind.mode === 'pounce') this.mind.startle(1.2);
            else this.mind.pounce(this.pendingPounce);
            this.pendingPounce = Infinity;
        }
        // (Its pounce first: rejoicing in the air, it waits until it has landed.)
        if (t >= this.pendingRejoice && this.pendingPounce === Infinity) {
            this.mind.rejoice?.(this.pendingRejoice);
            this.pendingRejoice = Infinity;
        }
        const steady = flashScale();
        const hush = t < this.hushUntil ? this.hushDepth * steady : 0;
        const breathTarget = hush > 0 ? 1 - 0.88 * hush : 1 - this.dip;
        this.breath += (breathTarget - this.breath) * approach(hush > 0 ? 40 : 12, dt);
        if (dt === 0) this.breath = breathTarget;
        // ── The hour: the clock turns it by itself; a level's step and the charge ease in ──
        const heat = this.heat();
        const turned = nearestTurn(this.hourStep, this.level - 1);
        const follow = dt === 0 ? 1 : approach(1.5, dt);
        this.hourStep += (turned - this.hourStep) * follow;
        this.heatEase += (heat - this.heatEase) * follow;
        this.applyHour();
        this.settleSky(t);

        // ── The night's own clocks: the weather, and the form the fires take ──
        const W = weatherAt(this.heldWeather ?? weatherDrift(t), this._weather);
        const F = formAt(this.heldForm ?? formDrift(t), this._form);
        // The run is over: the night closes in. The snow falls thicker in bigger flakes, the wind
        // dies, cloud draws over. A new run opens it again.
        this.closing += ((this.closed ? 1 : 0) - this.closing) * (dt === 0 ? 1 : approach(0.45, dt));
        const shut = this.closing;
        const snowing = lerp(W.snow, Math.max(W.snow, 1.25), shut);
        const flake = lerp(W.flake, Math.max(W.flake, 1.3), shut);
        const wind = lerp(W.wind, Math.min(W.wind, 0.25), shut);
        const veil = lerp(W.veil, Math.max(W.veil, 0.65), shut);
        // (Ice in the air: the cloud's and the diamond dust's. It is what rings the moon.)
        const haze = clamp01(veil * 0.5 + W.dust * 0.8);

        // ── The wind, and the rays' run: the gale rises with the pace ──
        const gale = 0.2 * wind + this.power * 0.3 + this.storm * 0.55 + this.surge * 0.35
            + warm * 0.08 + hot * 0.1 + fever * 0.16 + punch * 0.06;
        const blow = dt * motion * (0.25 + 0.3 * wind * Math.max(1, wind) + gale * 1.7);
        this.windRun[0] += WIND.x * blow;
        this.windRun[1] += WIND.z * blow;
        this.auroraRun += dt * motion * (0.55 + this.power * 1.5 + this.surge * 2.2 + this.swell * 1.5
            + play.level * 0.5 + fever * 0.7);

        // ── The sheets wake one after another (and the far ones burn on in a fever) ──
        const k = dt === 0 ? 1 : approach(2.4, dt);
        // (At rest the display breathes by itself, in the form the night has given it; when the
        // run is over it sinks toward the horizon.)
        // Hold a little ambient light under each fold between swells.
        const resting = F.gain * (0.2 + 0.8 * auroraSwell(t)) * (1 - 0.5 * shut);
        for (let i = 0; i < 4; i++) {
            const awake = smooth(CURTAIN_WAKE[i][0], CURTAIN_WAKE[i][1], this.power);
            const wanted = (CURTAIN_REST[i] + CURTAIN_WIDE[i] * F.wide) * resting + CURTAIN_LIT[i] * awake
                + this.surge * 0.7 + this.swell * (0.5 + 0.2 * i)
                + (hot * 0.12 + fever * 0.3) * (i >= 2 ? 1 : 0.35);
            // (In a fever they burn a shade lower and the night between them deepens: deep, not washed.)
            const held = softCeiling(wanted, CURTAIN_KNEE, CURTAIN_CEILING) * (1 - 0.1 * fever);
            this._curtains[i] += (held - this._curtains[i]) * k;
        }

        // ── The fox ──
        this.stepFox(dt, t);
        this.stepBear(t);

        // ── The fox of light (a second four, or the crown, makes it burn the brighter) ──
        const spiritAge = t - this.spiritAt;
        let spiritGlow = 0;
        if (this.spirit) {
            spiritGlow = this.spirit.update(spiritAge);
            if (this.spiritWarm > 0 && spiritGlow === 0) {
                this.spiritWarm -= 1;
                this.spirit.update(SPIRIT_RUN * 0.5);
            }
            if (this.shown && !this.spirit.shownAlone) this.spirit.mesh.visible = false;
        } else if (spiritAge > 0 && spiritAge < SPIRIT_RUN) {
            const kk = spiritAge / SPIRIT_RUN;
            spiritGlow = smooth(0, 0.07, kk) * (1 - smooth(0.8, 1, kk));
        }
        spiritGlow *= 1 + this.spiritBoost.valueAt(t);
        this.spiritGlow = spiritGlow;
        const spiritBearing = spiritPath(clamp01(spiritAge / SPIRIT_RUN), this._spiritAt).bearing;
        // While its like crosses the sky the fox on the snow watches it go.
        if (spiritGlow > 0.05) {
            const far = 400;
            const c = Math.cos(this._spiritAt.elevation);
            this.mind.attend(
                EYE.x + Math.sin(spiritBearing) * c * far,
                EYE.y + Math.sin(this._spiritAt.elevation) * far,
                EYE.z - Math.cos(spiritBearing) * c * far,
                t + 0.3,
                0.9,
            );
        }
        if (this.shadowCool > 0) {
            this.shadowCool -= 1;
            if (this.shadowCool === 0 && this.shadowDue) {
                this.shadowDue = false;
                this.redrawShadows();
            }
        }

        // ── Now and then, by itself: a shooting star, a bough lets its load go, a gust crosses ──
        for (let roll = this.sometimes.star.due(t); roll; roll = this.sometimes.star.due(t)) {
            this.shootingStar(this.sometimes.star.at, roll);
        }
        for (let roll = this.sometimes.load.due(t); roll; roll = this.sometimes.load.due(t)) {
            const top = this.crowns?.[Math.floor(roll[1] * (this.crowns?.length ?? 0))];
            if (top && this.dumps.length < MAX_DUMPS && !this.dumps.some((dump) => dump.crown === top)) {
                this.dumps.push({ time: this.sometimes.load.at, crown: top, heavy: roll[2] > 0.72 });
            }
        }
        for (let roll = this.sometimes.gust.due(t); roll; roll = this.sometimes.gust.due(t)) {
            // (From upwind, off to the left: it crosses the snowfield as the resting wind blows.)
            if (wind > 0.45) {
                const strength = (0.3 + 0.45 * roll[1]) * Math.min(1.6, wind);
                this.gust(-34, -26 + roll[2] * 30, this.sometimes.gust.at, strength);
            }
        }

        // ── In a fever the gale strips the snow ghosts: one load after another comes down ──
        if (fever > 0.02 && this.crowns?.length) {
            this.shedDebt += dt * fever * 0.5 * motion;
            if (this.shedDebt >= 1) {
                this.shedDebt -= 1;
                const top = this.crowns[(this.shedCursor * 3) % this.crowns.length];
                this.shedCursor += 1;
                if (this.dumps.length < MAX_DUMPS && !this.dumps.some((dump) => dump.crown === top)) {
                    this.dumps.push({ time: t, crown: top, heavy: false });
                }
            }
        } else this.shedDebt = 0;

        // ── Loads the gust has reached come down ──
        if (this.dumps.length) {
            for (let i = this.dumps.length - 1; i >= 0; i--) {
                const dump = this.dumps[i];
                if (t < dump.time) continue;
                this.dumps.splice(i, 1);
                this.counts.sparks += this.sparks.emit({
                    from: [dump.crown.x, dump.crown.y, dump.crown.z],
                    toward: [0.5, -0.6, 0.1],
                    n: this.handful(dump.heavy ? 12 : 7),
                    rgb: [0.5, 0.6, 0.75],
                    time: dump.time,
                    speed: [0.4, 2.2],
                    cone: 0.9,
                    life: [2.2, 4],
                    size: dump.crown.height * 0.07,
                    glow: 0.15,
                    powder: true,
                    jitter: dump.crown.height * 0.16,
                    stagger: 0.5,
                });
            }
        }

        // ── Uniforms ──
        u.time.value = t;
        this.crystals.update(t);
        u.power.value = this.power;
        u.surge.value = this.surge;
        u.breath.value = this.breath;
        u.windRun.value.set(this.windRun[0], this.windRun[1]);
        // The trees sway on their own clock; under reduced motion slower and less.
        this.swayRun += dt * motion;
        u.sway.value.set(this.swayRun, this.reducedMotion ? 0.4 : 1, 0, 0);
        u.gale.value = gale;
        u.auroraRun.value = this.auroraRun;
        u.curtains.value.set(this._curtains[0], this._curtains[1], this._curtains[2], this._curtains[3]);
        // The form: the chain and the fours make it more rayed, deeper folded and taller; a perfect
        // clear breaks it up overhead; patches pulse only while the night is quiet.
        u.form.value.set(
            clamp01(F.rays + this.power * 0.25 + this.surge * 0.15),
            F.folds * (1 + this.surge * 0.25 + this.swell * 0.15),
            F.tall * (1 + this.power * 0.2),
            F.hem,
        );
        u.form2.value.set(
            softCeiling(F.corona * auroraSwell(t + 40) + this.coronaEnv.valueAt(t) * 1.15 + fever * 0.25, 1, 1.5),
            F.pulse * (1 - clamp01(heat * 1.6)),
            LOOK.auroraRedTop,
            b2b,
        );
        // The weather: how much of the snowfall is in the air, the cloud, the mist, the diamond dust.
        u.weather.value.set(clamp01(snowing / SNOW_HEADROOM), veil, W.mist, W.dust);
        // (The high cloud drifts by the clock alone.)
        u.weather2.value.set(flake, t * 0.0016, t * 0.0005, 0);
        u.air.value.set(
            (0.37 + 1.8 * W.mist) / 1500,
            (1 + 2.7 * Math.max(0, snowing - 1) + 0.9 * W.dust + 0.5 * veil) / 6500,
        );
        // Pillars of light along the far land: a perfect clear stands them up one after another.
        u.pillars.value.set(
            this.pillarEnv.valueAt(t) * (0.6 + 0.4 * this.breath),
            Math.max(0, Math.min(1.5, (t - this.crownAt) / 1.7)),
            0,
            0,
        );
        // The ring of ice-light round the moon stands when there is ice in the air (the high cloud,
        // the diamond dust); the chain, the fours, play running hot, and the moon's own answer to
        // a back-to-back and to the crown light it further.
        u.halo.value = 0.03 + haze * 0.5 + this.power * 0.45 + this.surge * 0.6 + hot * 0.2 + fever * 0.4 + b2b * 0.75
            + crown * 0.7;
        const { elevation, slope } = this._spiritAt;
        u.spirit.value.set(Math.tan(spiritBearing), Math.tan(elevation), spiritGlow, slope);
        // The snow, the dust and the ice: how much of them is alight, how far in the fires' colours,
        // the crown's flash through all of it, and the pillar over the moon.
        u.heat.value.set(
            warm * 0.45 + hot * 0.45 + fever * 0.6 + crown * 0.8,
            fever,
            crown,
            // (In the ice haze the moon's own pillar stands by itself.)
            fever * 0.5 + b2b * 0.65 + crown * 0.9 + W.dust * 0.5,
        );
        const p = this._hour;
        HOUR_KEYS.forEach((key) => {
            const node = key === 'moon' ? u.moonCol : u[key];
            node.value.set(p[key][0], p[key][1], p[key][2]);
        });
        // Night falls as play runs hot: the stars come out in their thousands. (How many of them
        // the weather lets through is the sky's own reckoning, from the weather.)
        u.stars.value = this._hourStars * (1 + hot * 0.45 + fever * 0.6 + crown * 0.3);

        const sky = this.parts.sky?.mesh;
        if (sky && camera) {
            sky.position.copy(camera.position);
            sky.updateMatrix();
            sky.updateMatrixWorld(true);
        }
        if (camera) this.projectMoon(camera);

        // ── Post ──
        const lift = this.liftEnv.valueAt(t);
        const post = this._post;
        post.flash = this.flash;
        post.kick = this.kick;
        post.shafts = (0.08 + this.surge * 0.1 + fever * 0.05 + crown * 0.06) * (1 - 0.62 * hush);
        // (What lights the frame for a moment is held back under Reduce flashing.)
        post.bloomBoost = this.surge * 0.14 + lift * 0.1 * steady + spiritGlow * 0.1 + hot * 0.03 + fever * 0.06
            + crown * 0.12 * steady;
        // The bloom's faint veil clears as play heats: the halos stay, the darks between them do too.
        post.thin = 0.01 + this.surge * 0.04 + hot * 0.02 + fever * 0.05;
        post.glare = (0.3 + this.power * 0.15 + b2b * 0.12 + crown * 0.1) * this.breath;
        post.glareColor[0] = u.moonCol.value.x * 0.2;
        post.glareColor[1] = u.moonCol.value.y * 0.2;
        post.glareColor[2] = u.moonCol.value.z * 0.2;
        // The lens opens as the twilight turns to night, and closes a little on a flash; as play
        // runs hot the iris closes a touch more, so the colours stay deep and the night stays dark.
        post.exposure = (1 + heat * 0.32) / (1 + this.surge * 0.22 + lift * 0.2) / (1 + hot * 0.12 + fever * 0.24);
    }

    /** Step the fox's mind, press its prints, strike its sparks and pose its body. */
    stepFox(dt, t) {
        const { mind, u } = this;
        // (It runs with the player too: a quick hand sets it trotting, then running, chain or none.)
        const H = this.heatOfPlay;
        const pace = Math.max(this.power, H.warm * 0.3 + H.hot * 0.3 + H.fever * 0.25);
        // (How strong the aurora is over its rest: under a strong one the foxes sit and watch.)
        const lit = this._curtains;
        this._foxEnv.power = pace;
        this._foxEnv.surge = this.surge;
        this._foxEnv.aurora = clamp01((lit[0] + lit[1] + lit[2] + lit[3] - 0.5) / 1.6);
        mind.step(dt, t, this._foxEnv);
        this.stepVisitor(dt, t);
        const { pose } = mind;
        for (let i = 0; i < mind.events.length; i++) {
            const e = mind.events[i];
            if (e.type === 'print') {
                this.prints?.press(e.x, e.y, e.z, e.heading, e.time, mind.glow, 0.137 * FOX_SCALE);
                this.counts.prints += 1;
                // At a run every footfall kicks up a little snow.
                if (e.speed > 2.6) {
                    this.counts.sparks += this.sparks.emit({
                        from: [e.x, e.y + 0.08, e.z],
                        toward: [-Math.sin(e.heading), 0.9, -Math.cos(e.heading)],
                        n: 1,
                        rgb: [0.5, 0.6, 0.75],
                        time: t,
                        speed: [0.5, 1.6],
                        cone: 0.5,
                        life: [0.6, 1.1],
                        size: 0.1 + Math.min(0.1, e.speed * 0.012),
                        glow: 0.12,
                        powder: true,
                        jitter: 0.06,
                    });
                }
            } else if (e.type === 'roll' || e.type === 'hop' || e.type === 'skid') {
                // It wriggles on its back, lands from a bounce or skids to a stop: powder, low
                // and wide (a skid throws it on ahead).
                const skid = e.type === 'skid';
                const sin = Math.sin(pose.heading);
                const cos = Math.cos(pose.heading);
                this.counts.sparks += this.sparks.emit({
                    from: [pose.x + (skid ? sin * 0.4 : 0), pose.y + 0.1, pose.z + (skid ? cos * 0.4 : 0)],
                    toward: skid ? [sin, 0.5, cos] : [0, 1, 0],
                    n: this.handful(skid ? 9 : 4),
                    rgb: [0.55, 0.65, 0.8],
                    time: t,
                    speed: skid ? [1.2, 3.4] : [0.5, 1.8],
                    cone: skid ? 0.6 : 1.1,
                    life: [0.6, 1.3],
                    size: skid ? 0.22 : 0.16,
                    glow: 0.13,
                    powder: true,
                    jitter: 0.35,
                    stagger: 0.1,
                });
            } else if (e.type === 'shake' || (e.type === 'land' && e.soft)) {
                // It shakes itself, or comes down nose first on what it heard: snow flies.
                const shaking = e.type === 'shake';
                this.counts.sparks += this.sparks.emit({
                    from: [pose.x, pose.y + (shaking ? 0.45 : 0.12) * FOX_SCALE, pose.z],
                    toward: [0, 1, 0],
                    n: this.handful(shaking ? 9 : 7),
                    rgb: [0.55, 0.65, 0.8],
                    time: t,
                    speed: shaking ? [0.8, 2.6] : [0.7, 2.4],
                    cone: shaking ? 1 : 0.8,
                    life: [0.7, 1.5],
                    size: shaking ? 0.12 : 0.2,
                    glow: 0.15,
                    powder: true,
                    jitter: shaking ? 0.3 : 0.25,
                    stagger: shaking ? 0.5 : 0.05,
                });
            } else if (e.type === 'dig') {
                // Its forepaws throw the snow out behind it, between its hind legs.
                const sin = Math.sin(pose.heading);
                const cos = Math.cos(pose.heading);
                this.counts.sparks += this.sparks.emit({
                    from: [pose.x + sin * 0.18 * FOX_SCALE, pose.y + 0.07, pose.z + cos * 0.18 * FOX_SCALE],
                    toward: [-sin * 0.8, 0.7, -cos * 0.8],
                    n: 2,
                    rgb: [0.55, 0.65, 0.8],
                    time: t,
                    speed: [1.0, 2.5],
                    cone: 0.45,
                    life: [0.5, 1.0],
                    size: 0.11,
                    glow: 0.12,
                    powder: true,
                    jitter: 0.1,
                });
            } else if (e.type === 'land') {
                // It lands: a burst of powder, and every spark it had in it.
                this.ring(pose.x, pose.z, t, 1.2, FOX_FIRE[0], 0.8, 1.6);
                this.counts.sparks += this.sparks.emit({
                    from: [pose.x, pose.y + 0.2, pose.z],
                    toward: [0, 1, 0],
                    n: this.handful(10),
                    rgb: [0.6, 0.7, 0.85],
                    time: t,
                    speed: [1, 3.6],
                    cone: 0.9,
                    life: [1.2, 2.2],
                    size: 0.3,
                    glow: 0.3,
                    powder: true,
                    jitter: 0.4,
                });
                this.counts.sparks += this.sparks.emit({
                    from: [pose.x, pose.y + 0.4, pose.z],
                    toward: [0, 1, 0],
                    n: this.handful(70),
                    rgb: null,
                    time: t,
                    speed: [2, 8],
                    cone: 0.85,
                    life: [SPARK_RISE, SPARK_RISE * 1.5],
                    size: 0.028,
                    glow: 1.6,
                    stagger: 0.25,
                });
            }
        }
        // Rings that have reached it: the tail flicks and strikes the piece's colour.
        if (this.flicks.length) {
            for (let i = this.flicks.length - 1; i >= 0; i--) {
                const flick = this.flicks[i];
                if (t < flick.time) continue;
                this.flicks.splice(i, 1);
                if (mind.asleep) continue;
                mind.flickTail(flick.strength);
                this.counts.flicks += 1;
                const tail = mind.tail(this._tail);
                this.counts.sparks += this.sparks.emit({
                    from: tail,
                    toward: [-Math.sin(pose.heading) * 0.5, 1, -Math.cos(pose.heading) * 0.5],
                    n: this.handful(flick.strength > 0.9 ? 16 : 10),
                    rgb: flick.rgb,
                    time: flick.time,
                    speed: [0.8, 3.2],
                    cone: 0.6,
                    life: [SPARK_RISE * 0.8, SPARK_RISE * 1.2],
                    size: 0.026,
                    glow: 1.2,
                    stagger: 0.12,
                });
                this.colourSky(tail, flick.rgb, flick.time + SPARK_RISE * 0.7, 0.5);
            }
        }
        // While the fires burn its tail trails a stream of them.
        if (!mind.asleep) {
            this.tailDebt += dt * (mind.glow * 30 + mind.dash * 8) * (this.tier.sparks / SPARK_POOL);
            const due = Math.floor(this.tailDebt);
            if (due > 0) {
                this.tailDebt -= due;
                this.counts.sparks += this.sparks.emit({
                    from: mind.tail(this._tail),
                    toward: [-Math.sin(pose.heading), 0.7, -Math.cos(pose.heading)],
                    n: Math.min(due, 12),
                    rgb: null,
                    time: t,
                    speed: [0.3, 1.8],
                    cone: 0.5,
                    life: [SPARK_RISE * 0.7, SPARK_RISE * 1.2],
                    size: 0.024,
                    glow: 0.9 + mind.glow * 0.5,
                    jitter: 0.1,
                    lift: [3, 8],
                });
            }
        } else this.tailDebt = 0;
        u.foxPos.value.set(pose.x, pose.y + pose.lift + 0.3, pose.z);
        u.foxGround.value = 1 - smooth(0.03, 0.53, pose.lift);
        u.foxAxis.value.set(Math.sin(pose.heading), Math.cos(pose.heading));
        u.foxGlow.value = mind.glow;
        u.foxEyes.value = pose.eyes;
        this.fox?.update(pose);
        if (this._foxBreath > 0 && pose.breath <= 0 && pose.speed < 0.3 && !pose.lift) {
            this.exhale(this.fox, pose, 0.16);
        }
        this._foxBreath = pose.breath;
    }

    /**
     * Step the visitor's mind and pose its body. It is drawn only while it is where it could be
     * seen; each fox looks over at the other when the visitor comes into sight, and now and then
     * while both stand still.
     */
    stepVisitor(dt, t) {
        const mind = this.visitorMind;
        const fox = this.mind.pose;
        const was = mind.present && !mind.away;
        // (It keeps off the fox: it pulls up short of it and waits, or turns back.)
        const met = was && dt > 0 ? mind.keepOff(fox.x, fox.z, t) : false;
        if (!was) mind.clearWay();
        mind.step(dt, t, this._foxEnv);
        const here = mind.present && !mind.away;
        const { pose } = mind;
        if (here && !this.mind.asleep && dt > 0) {
            const every = Math.floor(t / 3) !== Math.floor((t - dt) / 3);
            // (The fox knows where the other is, and may go over to watch it.)
            if (!was || every) this.mind.notice(pose.x, pose.z, t, 'fox');
            if (!was || (every && (met || (this.mind.mode === 'idle' && mind.mode === 'idle')))) {
                this.mind.attend(pose.x, pose.y + 0.5, pose.z, t + 2.4, 0.85);
                mind.attend(fox.x, fox.y + 0.5, fox.z, t + 2.4, 0.85);
            }
        }
        if (!this.visitor) return;
        this.visitor.mesh.visible = here && (!this.shown || this.shown.has('fox'));
        if (here) {
            this.visitor.update(pose);
            for (const e of mind.events) {
                if (e.type === 'print') {
                    this.prints?.press(e.x, e.y, e.z, e.heading, e.time, mind.glow, 0.133 * VISITOR_RIG.scale);
                }
            }
        }
    }

    /** At the end of a breath, a wisp forms at the posed nose and blows away. */
    exhale(animal, pose, size) {
        if (this.reducedMotion || !animal?.muzzle || !animal.mesh.visible) return;
        const { x, y, z } = animal.muzzle();
        if (y < pose.y + 0.08) return;
        this.counts.sparks += this.sparks.emit({
            from: [x, y, z],
            toward: [Math.sin(pose.heading), 0.56, Math.cos(pose.heading)],
            n: 5,
            speed: [size * 2.4, size * 4.5],
            cone: 0.29,
            life: [0.55, 1.15],
            size,
            glow: 0.13,
            stagger: 0.24,
            jitter: size * 0.2,
            powder: true,
            time: this.time,
            rgb: [0.65, 0.85, 1],
        });
    }

    /** Walk the polar bear on along its course, pose its body and lay its shadow on the ice. */
    stepBear(t) {
        const pose = this.bearMind.step(t);
        this.bear?.update(pose);
        if (this._bearBreath > 0 && pose.breath <= 0) this.exhale(this.bear, pose, 0.42 * pose.size);
        this._bearBreath = pose.breath;
        // The fox has sight of the bear out on the ice while it is in the frame (and may go to the
        // edge of its snow to watch it).
        if (t - this._bearSeen > 8 && pose.z < -5 && Math.abs(this.mind.range.fraction(pose.x, pose.z)) < 0.95) {
            this._bearSeen = t;
            this.mind.notice(pose.x, pose.z, t, 'bear');
        }
        const { u } = this;
        if (!u) return;
        // The moon is 22.5° up: a bear's shadow runs away from it about two and a half times as far
        // as it is tall, as long as its body is turned along that way, as wide as it is across.
        const m = u.moonDir.value;
        const flat = Math.hypot(m.x, m.z) || 1;
        const mx = m.x / flat;
        const mz = m.z / flat;
        const fx = Math.sin(pose.heading);
        const fz = Math.cos(pose.heading);
        const lengthwise = Math.abs(fx * mx + fz * mz);
        const crosswise = Math.abs(fz * mx - fx * mz);
        // (As big as this lap's bear is, and as tall as it stands: lying, sitting, up on its hind legs.)
        const big = BEAR_SCALE * pose.size;
        const tall = pose.tall * big;
        u.bearShadow.value.set(
            pose.x - mx * 1.6 * tall,
            pose.z - mz * 1.6 * tall,
            1.7 * tall + 1.25 * big * lengthwise,
            (0.42 + 1.1 * crosswise) * big,
        );
        // (The ground cuts the shade under it for the big male: a smaller bear's heading is handed
        // over longer by as much as it is smaller, which shrinks the shade to it.)
        u.bearContact.value.set(pose.x, pose.z, fx / pose.size, fz / pose.size);
        u.bearIce.value = lakeMask(pose.x, pose.z);
        if (pose.cub.present && this.bear?.cubTriangles) u.cubContact.value.set(pose.cub.x, pose.cub.z, 0.54);
        else u.cubContact.value.z = 0;
    }

    /** What the post stack reads each frame (a reused object). */
    getPostState() {
        return this._post;
    }

    getState() {
        const { pose } = this.mind;
        return {
            quality: this.quality,
            time: this.time,
            combo: this.combo,
            power: this.power,
            surge: this.surge,
            swell: this.swell,
            storm: this.storm,
            breath: this.breath,
            level: this.level,
            // (The hour the sky is turning to, and how far round the day it stands now.)
            hour: hourName(nearestTurn(this.hourStep, this.level - 1) + hourDrift(this.time)),
            hourPhase: ((this.hourPhase() % HOURS.length) + HOURS.length) % HOURS.length,
            weather: weatherName(this.heldWeather ?? weatherDrift(this.time)),
            form: formName(this.heldForm ?? formDrift(this.time)),
            closing: this.closing,
            counts: { ...this.counts },
            source: this.ghosts?.source ?? null,
            // Where the moon is seated in the frame, and whether that is clear sky.
            moon: {
                x: this.moonSeat.x, y: this.moonSeat.y, size: this.moonSeat.size, clear: this.moonSeat.clear,
            },
            trees: this.trees.length,
            treeTriangles: this.treePart?.triangles ?? 0,
            groundVertices: this.parts.ground?.vertices ?? 0,
            curtains: [...this._curtains],
            // How hot play runs, and what the night makes of it.
            heat: { ...this.heatOfPlay },
            sparks: this.sparks?.count ?? 0,
            snow: this.parts.snow?.count ?? 0,
            fox: {
                body: Boolean(this.fox),
                mode: this.mind.mode,
                clip: pose.clip,
                x: pose.x,
                z: pose.z,
                glow: pose.glow,
                speed: pose.speed,
                act: this.mind.act ? this.mind.act.join('+') : null,
                errand: this.mind.errand,
                restless: this.mind.restless ?? null,
                going: this.mind.going,
                heading: pose.heading,
            },
            visitor: {
                body: Boolean(this.visitor),
                here: this.visitorMind.present && !this.visitorMind.away,
                x: this.visitorMind.pose.x,
                z: this.visitorMind.pose.z,
                act: this.visitorMind.act ? this.visitorMind.act.join('+') : null,
                going: this.visitorMind.going,
                errand: this.visitorMind.errand,
            },
            spirit: this.spiritGlow,
            bear: {
                body: Boolean(this.bear),
                way: this.bearMind.wayAt(this.time),
                cast: this.bearMind.castAt(this.time),
                cub: this.bearMind.pose.cub.present ? this.bearMind.pose.cub.clip : null,
                act: this.bearMind.pose.clip,
                x: this.bearMind.pose.x,
                z: this.bearMind.pose.z,
                speed: this.bearMind.pose.speed,
            },
            layoutLive: this.layoutLive,
            heart: { ...this.heart },
        };
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.scene?.remove(this.root);
        this.disposables.forEach((part) => {
            part.geometry?.dispose?.();
            part.material?.dispose?.();
        });
        this.visitor?.dispose();
        this.fox?.dispose();
        this.spirit?.dispose();
        this.bear?.dispose();
        this.visitor = null;
        this.fox = null;
        this.spirit = null;
        this.bear = null;
        this.textures.forEach((tex) => tex.dispose());
        this.disposables = [];
        this.textures = [];
        this.parts = {};
        this.sparks = null;
        this.beams = null;
        this.prints = null;
        this.meteors = null;
        this.devil = null;
        this.crystals = null;
        this.treePart = null;
        this.ghosts = null;
        this.range = null;
        this.u = null;
        this._camera = null;
    }
}

export { PARTS as WINTER_PARTS };
