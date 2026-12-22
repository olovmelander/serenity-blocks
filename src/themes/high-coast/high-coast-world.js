/**
 * High Coast — one shared world (the theme and the playground mount the same one).
 *
 * The coast seen from a granite summit: the baked land and sea floor (three nested fields) under
 * the hour's light, the sea, the sky with its cumulus, the pine forests, the old pine and the
 * trail sign, the fishing hamlet, the sailing fleet, and everything gameplay does to them:
 *
 *   lock        a ring opens on the water beside the card in the piece's colour, a gust (a cat's
 *               paw) runs out from it across the bay, and a boat on that side sets a spinnaker in
 *               that colour; a sail already flying fills again and turns toward the new colour
 *   hard drop   a column of spray and its crown, a pair of rings with white water on the lead
 *               crest, a wider and faster gust, and the old pine leans and shivers in it
 *   clear       the land rises: the sea draws back from every shore, wet rock and skerries come up
 *               out of it, seawater runs off the risen rock, and the bare band dries in the sun;
 *               a ripple of light runs out from the middle of the bay, wider with every line
 *   cascade     each wave lifts further than the last, the wet rock gleams brighter, the sea bursts
 *               off more shores
 *   chain       the rise compounds (each link lifts more, up toward the coast's ceiling); when the
 *               chain breaks, a swell runs in from the open sea and the sea returns
 *   four lines  the great rebound: a big lift at once, the risen rock flaring gold, spray off every
 *               shore in the colours of the rows it cleared, and the great wave: a swell front with
 *               a line of white water that runs from the bay out over the horizon, everything it
 *               crosses standing for a moment in more of the hour's light, the sky catching it last
 *   twist      a whirl: spiral arms of ruffled water turning on the lock's side, a ribbon of
 *               droplets wound up off its eye (a water devil) in the piece's colour, and the fleet
 *               comes about, every sail swinging through the light together (a twist that clears
 *               nothing: a smaller whirl)
 *   b2b         the lighthouse lights and sweeps while the run lasts; each back-to-back clear its
 *               long flash, the rock flaring in it
 *   b2b         …and its light lies on the water toward the eye, a warm column under the tower
 *   perfect     the crown: a wave of light runs out and behind it the wind dies; the sea lies as
 *               glass and holds the sky (the risen coast mirrored, a sheen of mother-of-pearl, rings
 *               where fish rise), the lighthouse burning, until the breeze line returns
 *   level up    the day steps an hour forward in time-lapse, the cloud deck racing over (it also
 *               turns with the clock alone)
 *   game over   dusk falls and the sea returns; morning comes back with the next run
 *
 * Every answer ACCUMULATES (shared/swell.js): a second event adds to what is still lit and never
 * restarts it. And the coast builds with the pace of play (shared/gameplay-surge.js): warm, the
 * wind freshens and the air begins to clear; hot, the gusts run long in the pieces' colours, the
 * whole fleet sets its sails and the gulls come in over the bay; in a fever the sky catches fire
 * (the deck gathers and burns rose and copper over a deepening blue), the air stands crystal clear
 * to the horizon and the wet risen rock gleams gold in its pools. When the hands rest the coast
 * breathes back to its hour within seconds. Reduced motion calms the spray, the gusts, the gulls,
 * the fleet's swing and the surge's wind as well as the camera.
 *
 * Lifecycle: `await HighCoastWorld.prepare(quality, { signal })` reads the baked fields and builds
 * the land's mesh in slices; `new HighCoastWorld({ ..., prepared }).build()` makes the scene
 * objects; each frame `updateCamera` → `update` → `prerender(renderer)` → the post renders.
 */
import * as THREE from 'three/webgpu';
import { applyCameraBreath } from '../shared/camera-breath.js';
import {
    DEG, EYE, FIELDS, FIELD_ORDER, PIECE_COLORS, RIG, TAU, TIMING, UPLIFT, approach, clamp, hexToLinear, liftAfter,
    frameYaw, mulberry32, relaxLift, rigFor, smooth, upliftStep, weatherAt,
} from './high-coast-core.js';
import {
    HOURS, HourWheel, blendLight, copyLight, createLight, lightAt,
} from './high-coast-hours.js';
import { tierFor } from './high-coast-quality.js';
import { breathe, loadCoast, planCoast } from './high-coast-assets.js';
import { disposeHighCoastTrees, loadHighCoastTrees } from './high-coast-tree-assets.js';
import {
    GUSTS, RINGS, RING_KIND, bakeLattice, bakeNoise, createCoverTexture, createFieldTexture, createLatticeTexture,
    createNoiseTexture, createUniforms,
} from './high-coast-tsl.js';
import { fillFieldTextureRows } from './high-coast-field-data.js';
import { groundHeight } from './high-coast-field.js';
import {
    createFanGeometry, createLandMaterial, fanIndicesWithin, fanPositionSteps,
} from './high-coast-land.js';
import { createSea } from './high-coast-sea.js';
import { createShadowPass } from './high-coast-shadow.js';
import { createSky } from './high-coast-sky.js';
import { createCumulus } from './high-coast-cumulus.js';
import { createForestSteps } from './high-coast-forest.js';
import { createPropsSteps } from './high-coast-props.js';
import { createHamlet } from './high-coast-hamlet.js';
import { createFleet } from './high-coast-fleet.js';
import { MOTE_KIND, Motes } from './high-coast-motes.js';
import { createLife } from './high-coast-life.js';
import { cardUnion, fallbackLayout } from './high-coast-composition.js';
import { drainSteps } from '../shared/build-steps.js';
import { GameplaySurge, Swell } from '../shared/gameplay-surge.js';
import { flashScale } from '../../utils/photosensitivity.js';

export const HIGH_COAST_PARTS = Object.freeze(['land', 'sea', 'sky', 'cumulus', 'forest', 'props', 'hamlet', 'fleet', 'life', 'motes']);
export const REST_RIG = Object.freeze({ near: RIG.near, far: RIG.far });
export const fovForAspect = (aspect) => rigFor(aspect).fov;

const COUNTERS = [
    'locks', 'hardDrops', 'clears', 'lines', 'quads', 'twists', 'spins', 'perfects', 'chainSteps', 'releases',
    'b2bSteps', 'waves', 'levelUps', 'gameOvers', 'mornings',
];
const emptyCounts = () => Object.fromEntries(COUNTERS.map((k) => [k, 0]));
/** Session scalars a rebuild in place carries over. */
const SNAPSHOT = Object.freeze([
    'time', 'level', 'combo', 'peak', 'b2b', 'liftAsk', 'liftShown', 'wetLine', 'releaseAt',
    'swellAt', 'perfectAt', 'calmFrontFrom', 'calmFrontAt', 'duskFrom', 'duskTarget', 'duskAt', 'beaconLevel',
    'beaconShown', 'lastLockAt', 'levelUpAt', 'gustCursor', 'breezeShown', 'windDrift',
    'ringCursor', 'waveAt', 'waveX', 'waveZ', 'wavePower', 'lastLockU', 'lastLockRow', 'calmSpreadAt',
    'lapseAt', 'lapseFrom',
]);
/** Accumulating envelopes a rebuild in place carries over (each a Swell: exportState/importState). */
const SWELLS = Object.freeze([
    'drainSwell', 'reboundSwell', 'flashSwell', 'seaSwell', 'signal', 'galeSwell', 'rays', 'curtain',
]);

/**
 * Event reactions under reduced motion: spray, gusts, the gulls' startle, the fleet's swing and
 * the wind the surge raises move this much (the camera's drift and breath stop altogether).
 */
const CALM_MOTION = 0.4;
/** The calm of a perfect clear rises over this long (seconds). */
const CALM_RISE = 1.4;
/**
 * The great rebound's wave: it sets out `from` metres wide and its radius grows by `rate` a second
 * (e-folds), so it crosses the near bay, the summit and the far islands at about the same pace on
 * the screen and is over the horizon when its `life` ends.
 */
export const WAVE = Object.freeze({ from: 70, rate: 1.38, life: 5.2 });
/** The wave's radius `age` seconds after it set out (metres). */
export const waveRadius = (age) => WAVE.from * Math.exp(WAVE.rate * clamp(age, 0, WAVE.life));
/** How strong the wave stands at `age`: up at once, fading as it runs out to sea. */
export const waveStrength = (age) => (!(age >= 0) || age > WAVE.life ? 0
    : smooth(0, 0.18, age) * (1 - smooth(3.4, WAVE.life, age)) * (1 - 0.5 * smooth(1.4, 4.2, age)));
/** A level-up turns the day in time-lapse: the cloud deck races for this long (seconds)… */
const LAPSE = 5;
/** …this many metres further than the wind alone would carry it. */
const LAPSE_RUN = 5200;
/** The inverse of smooth(0, 1, x) on [0, 1]: where a smoothstep reads `v`. */
const unsmooth = (v) => 0.5 - Math.sin(Math.asin(1 - 2 * clamp(v, 0, 1)) / 3);

/** Rows of a field's texture data prepared per build step (a 1024-post field: four steps). */
const FIELD_ROWS_PER_STEP = 256;

/** The noise and lattice texture data (seeded, no inputs), baked once a session; each world gets its own textures. */
const keptBakes = { noise: null, lattice: null };

/** Everything heavy a world needs once the fields are read: the mesh and the field textures. */
function* prepareSteps(quality, fields) {
    const tier = tierFor(quality);
    const positions = yield* fanPositionSteps(fields, tier.fanCols, tier.fanRows);
    const textures = {};
    for (const name of FIELD_ORDER) {
        // A band of rows a step, so no step holds a frame (a whole field was one 61-70 ms task).
        const field = FIELDS[name];
        const { heights, sky } = fields[name];
        const data = new Uint16Array(field.size * field.size * 4);
        for (let j = 0; j < field.size; j += FIELD_ROWS_PER_STEP) {
            fillFieldTextureRows(data, heights, sky, field, j, Math.min(field.size, j + FIELD_ROWS_PER_STEP));
            yield name;
        }
        textures[name] = data;
    }
    return {
        quality, fields, positions, textures, source: fields.source,
    };
}

/**
 * The prepared coast read from the baked assets, kept for the session per quality: its fields,
 * mesh positions and texture data are only read once built, and reading, decoding and preparing
 * them again cost every revisit. (A coast drawn from the plan, when an asset could not be read, is
 * not kept: the next visit tries the assets again.)
 */
const keptPrepared = new Map();

/**
 * The authored trees (high-coast-tree-assets.js), or null where they cannot be read (no page to
 * fetch from, a failed request): the trees are then the ones built here. Never kept: the world
 * that builds from them disposes them.
 */
async function loadTrees(signal) {
    if (typeof document === 'undefined' || typeof fetch !== 'function') return null;
    try {
        return await loadHighCoastTrees({ signal });
    } catch (error) {
        if (signal?.aborted) throw error;
        console.warn('[High Coast] authored trees unavailable, drawing the built ones:', error?.message || error);
        return null;
    }
}

/** The prepared coast and, read beside it, the authored trees (`trees`, when they could be read). */
async function prepareData(quality, { signal } = {}) {
    const reading = loadTrees(signal);
    // An abort while the coast is prepared leaves this one unawaited: it must not go unhandled.
    reading.catch(() => {});
    const coast = await prepareCoast(quality, signal);
    const trees = await reading;
    return trees ? { ...coast, trees } : coast;
}

/** Read the baked coast and prepare it, yielding to the page between slices (abortable). */
async function prepareCoast(quality, signal) {
    if (keptPrepared.has(quality)) return keptPrepared.get(quality);
    const fields = await loadCoast({ signal });
    const steps = prepareSteps(quality, fields);
    for (;;) {
        const next = steps.next();
        if (next.done) {
            if (next.value.source === 'asset') keptPrepared.set(quality, next.value);
            return next.value;
        }
        // eslint-disable-next-line no-await-in-loop
        await breathe();
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    }
}

/** The same from the plan, synchronously (unit tests; no network). */
function prepareDataSync(quality, fields = planCoast()) {
    const steps = prepareSteps(quality, fields);
    for (;;) {
        const next = steps.next();
        if (next.done) return next.value;
    }
}

const PIECE_LINEAR = PIECE_COLORS.map((c) => hexToLinear(c));

/**
 * An event's water sites (waterSite: up to 28 marches over the land each) run a few per frame:
 * a big clear asked for up to 72 at once and held its frame 30–60 ms (play-feel probe at 120 fps,
 * 2026-10-15). A frame serves queued sites until its marches have read the land SITE_WORK times
 * (under a millisecond; at least one site a frame). The work is counted, not timed, so a seek
 * replays the same spray and mist. A site still queued SITE_STALE seconds after its event is
 * dropped: its mist would rise too late.
 */
const SITE_WORK = 4000;
const SITE_STALE = 1;

export class HighCoastWorld {
    /** Read the baked coast and build the mesh data, yielding to the page between slices. */
    static prepare(quality = 'High', { signal } = {}) {
        return prepareData(quality, { signal });
    }

    /** The same, synchronously, from the plan or given fields (unit tests; no network). */
    static prepareSync(quality = 'High', fields = undefined) {
        return prepareDataSync(quality, fields);
    }

    constructor({
        scene, quality = 'High', capture = false, seed = 0x40ea, prepared = null, samples = 0,
    } = {}) {
        this.scene = scene;
        this.quality = quality;
        this.tier = tierFor(quality);
        this.capture = capture;
        this.seed = seed;
        this.prepared = prepared;
        /** The scene pass's MSAA samples (shared/scene-antialias.js): above 1, the pine's needles use coverage. */
        this.samples = samples;
        this.root = new THREE.Group();
        this.root.name = 'High Coast';
        this.parts = {};
        this.partList = [];
        this.u = createUniforms();
        this.wheel = new HourWheel();
        this.weather = weatherAt(0);
        this.light = createLight();
        this._hourLight = createLight();
        this._duskLight = lightAt(2);
        this.aspect = 16 / 9;
        this.layout = fallbackLayout(1920, 1080);
        this.layoutLive = false;
        this.reducedMotion = false;
        this.disposed = false;
        this._camera = null;
        this._sunScreen = new THREE.Vector3();
        this._sunWorld = new THREE.Vector3();
        this._ray = new THREE.Vector3();
        this._hit = {
            x: 0, y: 0, z: 0, distance: 0, water: false,
        };
        this._rgb = [0, 0, 0];
        this._post = {
            exposure: 1,
            bloomBoost: 0,
            thin: 0,
            sun: {
                x: 0.8, y: 0.2, onScreen: 0, strength: 0,
            },
            shaftColour: [1, 0.8, 0.6],
            flash: 0,
            flashColour: [1, 0.9, 0.75],
            saturation: 1.08,
        };
        this.overrides = { hour: null };
        this.random = mulberry32(seed ^ 0x51ab);
        // Every reaction that used to restart a single slot ACCUMULATES (shared/swell.js): a second
        // event adds to what is still lit and never cuts it.
        /** The sea running off newly risen rock: each clear feeds the run-off still streaming. */
        this.drainSwell = new Swell({
            attack: 0.12, release: 1.8, ceiling: 1, knee: 0.75,
        });
        /** The great rebound's gold flare on the wet rock: a second quad feeds the flare still burning. */
        this.reboundSwell = new Swell({
            attack: 0.15, release: 1.6, ceiling: 1.6, knee: 1,
        });
        /** The post's flash (a quad, the crown): small, in the hour's glow. */
        this.flashSwell = new Swell({ release: 0.45, ceiling: 0.3, knee: 0.2 });
        /** A released chain's swell from the open sea: a second release feeds the one running in. */
        this.seaSwell = new Swell({
            attack: 0.9, release: 5, ceiling: 1.2, knee: 0.9,
        });
        /** The lighthouse's long flash: a level-up, a back-to-back clear, the crown. */
        this.signal = new Swell({
            attack: 0.25, release: 0.5, ceiling: 1.3, knee: 1,
        });
        /** The wind an event throws at the summit (the old pine leans and shivers in it). */
        this.galeSwell = new Swell({
            attack: 0.3, release: 1.5, ceiling: 1.5, knee: 1,
        });
        this.rays = new Swell({
            attack: 0.65, release: 2, ceiling: 1.15, knee: 1,
        });
        this.curtain = new Swell({
            attack: 0.85, release: 3.2, ceiling: 1, knee: 0.7,
        });
        this._lockRgb = [1, 1, 1]; // copied at lock for delayed effects
        /**
         * How hot play runs (shared/gameplay-surge.js): the air clears, the wind freshens, the risen
         * rock gleams gold, the fleet flies every colour and the gulls come in over the bay.
         */
        this.surge = new GameplaySurge();
        /** The surge as of the last frame (events and the parts read it). */
        this.heat = {
            punch: 0, level: 0, fever: 0, stage: 0,
        };
        /** Site jobs that waited past SITE_STALE: their share rises with the next ones served. */
        this.siteCarry = { mist: 0, spray: 0 };
        /** The middle of the bay as the frame shows it (the wave's centre), and whether to look again. */
        this.bay = { x: 60, z: -650, stale: true };
        this.resetState(0);
    }

    resetState(time) {
        this.time = time;
        this.level = 1;
        this.combo = 0;
        this.peak = 0;
        this.b2b = 0;
        this.counts = emptyCounts();
        this.wheel.reset();
        this.liftAsk = 0;
        this.liftShown = 0;
        this.wetLine = 0;
        this.releaseAt = -1e6;
        this.swellAt = -1e6;
        this.perfectAt = -1e6;
        this.calmFrontFrom = 0;
        this.calmFrontAt = -1e6;
        this.breezeShown = 1;
        this.windDrift = 0;
        for (const key of SWELLS) this[key].reset();
        this.surge.reset();
        this.heat.punch = 0;
        this.heat.level = 0;
        this.heat.fever = 0;
        this.heat.stage = 0;
        this._lockRgb.fill(1);
        this.signalShown = 0;
        this.siteCarry.mist = 0;
        this.siteCarry.spray = 0;
        this.duskFrom = 0;
        this.duskTarget = 0;
        this.duskAt = -1e6;
        this.dusk = 0;
        this.beaconLevel = 0;
        this.beaconShown = 0;
        this.lastLockAt = -1e6;
        this.levelUpAt = -1e6;
        this.gustCursor = 0;
        for (const row of this.u.tables.gusts) row.set(0, 0, -1e6, 0);
        this.ringCursor = 0;
        for (const row of this.u.tables.rings) row.set(0, 0, -1e6, 0);
        this.calmSpreadAt = -1e6;
        // The time-lapse's run so far: none (each level-up carries the deck LAPSE_RUN further).
        this.lapseAt = -1e6;
        this.lapseFrom = -LAPSE_RUN;
        this.waveAt = -1e6;
        this.waveX = 60;
        this.waveZ = -650;
        this.wavePower = 0;
        this.lastLockU = 0.5;
        this.lastLockRow = 14;
        this.siteQueue = [];
        this.marchWork = 0;
        // A seek replays from scratch: the same draws, the same spray, the gulls back on their rounds.
        this.random = mulberry32(this.seed ^ 0x51ab);
        this.parts?.fleet?.reset?.();
        this.parts?.motes?.reset?.();
        this.parts?.life?.reset?.();
    }

    build() {
        drainSteps(this.buildSteps());
        return this;
    }

    /**
     * The build as steps, a part to a step: run at once by build(), or with a breath between steps
     * while the theme comes in (shared/build-steps.js), so no single task holds the page for the
     * whole build (the pine and the props alone were 0.18 s). The same parts in the same order.
     */
    * buildSteps() {
        if (this.root.parent) return;
        const prepared = this.prepared || HighCoastWorld.prepareSync(this.quality);
        this.prepared = null;
        this.source = prepared.source;
        /** The authored trees this world draws and disposes (null: it builds its own). */
        this.trees = prepared.trees || null;
        const { tier } = this;
        const fieldTex = {};
        const coverTex = {};
        for (const name of FIELD_ORDER) {
            fieldTex[name] = createFieldTexture(prepared.textures[name], FIELDS[name]);
            coverTex[name] = createCoverTexture(prepared.fields[name].flow, FIELDS[name]);
        }
        this.fields = prepared.fields;
        // The noise and the lattice take no inputs: baked once a session, the noise in a step of its
        // own. A revisit baked them again in the build's first step, with the shadow pass and the
        // mesh: one 53 ms task of a warm second visit (2026-10-31).
        keptBakes.noise ??= bakeNoise();
        yield 'noise';
        keptBakes.lattice ??= bakeLattice();
        this.textures = {
            fields: fieldTex,
            cover: coverTex,
            noise: createNoiseTexture(keptBakes.noise),
            lattice: createLatticeTexture(keptBakes.lattice),
        };
        yield 'textures';
        this.shadowPass = createShadowPass(this.u, fieldTex, tier);
        this.textures.shadow = this.shadowPass.textures;

        const geometry = createFanGeometry(prepared.positions, tier.fanCols, tier.fanRows);
        const material = createLandMaterial(this.u, this.textures, tier);
        const land = new THREE.Mesh(geometry, material);
        land.name = 'HighCoastLand';
        land.frustumCulled = false;
        land.renderOrder = 0;
        // The summit round the eye: the fan's nearest rows, drawn by a material of their own (the
        // same posts and the same index, so the two meet without a seam).
        const nearest = fanIndicesWithin(tier.fanCols, tier.fanRows);
        geometry.setDrawRange(nearest, Infinity);
        const summitGeometry = new THREE.BufferGeometry();
        summitGeometry.setAttribute('position', geometry.attributes.position);
        summitGeometry.setIndex(geometry.index);
        summitGeometry.setDrawRange(0, nearest);
        summitGeometry.boundingSphere = geometry.boundingSphere.clone();
        const summitMaterial = createLandMaterial(this.u, this.textures, tier, { summit: true });
        const summit = new THREE.Mesh(summitGeometry, summitMaterial);
        summit.name = 'HighCoastSummit';
        summit.frustumCulled = false;
        summit.renderOrder = 0;
        this.addPart('land', {
            mesh: land,
            meshes: [land, summit],
            dispose() {
                geometry.dispose();
                material.dispose();
                summitGeometry.dispose();
                summitMaterial.dispose();
            },
        });
        yield 'land';
        this.addPart('sea', createSea(this.u, this.textures, tier));
        yield 'sea';
        const coverage = this.samples > 1;
        this.addPart('forest', yield* createForestSteps(this.u, this.textures, tier, this.fields, undefined, {
            sprites: this.trees?.sprites, coverage,
        }));
        yield 'forest';
        const props = yield* createPropsSteps(this.u, this.textures, tier, this.fields, { coverage, trees: this.trees });
        this.addPart('props', props);
        yield 'props';
        this.addPart('hamlet', createHamlet(this.u, this.textures, tier, this.fields));
        if (this.parts.hamlet.lantern) this.u.lantern.value.copy(this.parts.hamlet.lantern);
        yield 'hamlet';
        this.addPart('fleet', createFleet(this.u, this.textures, tier));
        yield 'fleet';
        this.addPart('life', createLife(this.u, this.textures, tier, this.parts.hamlet.lantern));
        yield 'life';
        this.motes = new Motes(this.u, tier.motes);
        // A splash or a whirl takes a share of the pool, so the lean tiers keep the gesture
        // without one event wiping out another's spray.
        this.moteShare = clamp(Math.sqrt(tier.motes / 2048), 0.4, 1);
        this.addPart('motes', {
            mesh: this.motes.mesh,
            reset: () => this.motes.clear(),
            dispose: () => this.motes.dispose(),
        });
        this.addPart('sky', createSky(this.u, this.textures, tier));
        yield 'sky';
        this.addPart('cumulus', createCumulus(this.u, this.textures, tier, tier.banks));
        this.scene.add(this.root);
    }

    addPart(name, part) {
        this.parts[name] = part;
        this.partList.push(part);
        const meshes = part.meshes || [part.mesh];
        for (const mesh of meshes) if (mesh) this.root.add(mesh);
    }

    showOnlyParts(names) {
        const keep = new Set(names);
        for (const name of Object.keys(this.parts)) {
            const part = this.parts[name];
            for (const mesh of part.meshes || [part.mesh]) if (mesh) mesh.visible = keep.has(name);
        }
    }

    bindCamera(camera) { this._camera = camera; }

    setReducedMotion(value) { this.reducedMotion = value === true; }

    setCaptureOverrides(overrides) { Object.assign(this.overrides, overrides); }

    setViewport(width, height, aspect) {
        if (aspect > 0) this.aspect = aspect;
        this.u.aspect.value = this.aspect;
        this.viewportHeight = Math.max(1, height);
        if (!this.layoutLive) this.layout = fallbackLayout(width, height);
        this.bay.stale = true;
    }

    setLayout(rects, aspect) {
        if (aspect > 0) this.aspect = aspect;
        this.layoutLive = Boolean(rects);
        this.layout = rects || fallbackLayout(1920, 1920 / Math.max(0.2, this.aspect));
        this.bay.stale = true;
    }

    /** The rest pose plus a slow breath of the lens and the pointer's parallax. */
    pose(camera, time, pointerX = 0, pointerY = 0) {
        const rig = rigFor(this.aspect);
        camera.aspect = this.aspect;
        camera.fov = rig.fov;
        camera.near = RIG.near;
        camera.far = RIG.far;
        camera.position.set(EYE.x, EYE.y, EYE.z);
        const move = this.reducedMotion ? 0 : 1;
        const yaw = frameYaw(rig, this.aspect) + move * (Math.sin((TAU * time) / 83) * 0.3 + clamp(pointerX, -1, 1) * 0.7);
        const pitch = rig.pitch + move * (Math.sin((TAU * time) / 61) * 0.1 - clamp(pointerY, -1, 1) * 0.22);
        camera.rotation.set(pitch * DEG, -yaw * DEG, 0, 'YXZ');
        camera.updateProjectionMatrix();
        if (rig.shift) {
            // A vertical lens shift: the image moves up by `shift` in NDC (the horizon with it).
            camera.projectionMatrix.elements[9] = -rig.shift;
            camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        }
        camera.updateMatrixWorld();
    }

    restCamera(camera) {
        this.pose(camera, 0, 0, 0);
    }

    updateCamera(camera, sim) {
        this.time = Number.isFinite(sim.time) ? sim.time : this.time;
        this.pose(camera, this.time, sim.pointerX || 0, sim.pointerY || 0);
        // The shared breath (shared/camera-breath.js) on top of pose()'s drift (not in pose(),
        // which is also the rest framing): a view out to sea, so it only turns. Off under
        // reduced motion.
        if (applyCameraBreath(camera, this.time, { scale: this.reducedMotion ? 0 : 1 })) camera.updateMatrixWorld();
        // The summit heaves with the land: every event nods the view down a touch (the surge's
        // punch, so rapid locks ride on a floor instead of jittering). Off under reduced motion.
        const heave = this.reducedMotion ? 0 : this.heat.punch * 0.3;
        if (heave > 1e-4) {
            camera.rotateX(-heave * DEG);
            camera.updateMatrixWorld();
        }
        this._camera = camera;
    }

    // ── Where on the water an event happens ───────────────────────────────────────

    /**
     * The first surface under a screen point (fractions, y down): land or water, by marching the
     * camera's ray against the land and the sea's level. Ground nearer than `near` metres (the
     * summit the eye stands on) is passed through.
     */
    surfaceAt(sx, sy, out = this._hit, near = 0.5) {
        const camera = this._camera;
        if (!camera || !this.fields) return null;
        camera.updateMatrixWorld();
        this._ray.set(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        const o = camera.position;
        const d = this._ray;
        if (d.y > -0.002) return null;
        const sea = -this.liftShown;
        let prev = near;
        for (let t = near; t < 12000; t += Math.max(1.5, t * 0.012)) {
            const x = o.x + d.x * t;
            const z = o.z + d.z * t;
            const y = o.y + d.y * t;
            const ground = groundHeight(this.fields, x, z);
            this.marchWork++;
            if (y < Math.max(ground, sea)) {
                this.marchWork += 13;
                let a = prev;
                let b = t;
                for (let k = 0; k < 12; k++) {
                    const m = (a + b) / 2;
                    const gm = groundHeight(this.fields, o.x + d.x * m, o.z + d.z * m);
                    if (o.y + d.y * m < Math.max(gm, sea)) b = m;
                    else a = m;
                }
                out.x = o.x + d.x * b;
                out.z = o.z + d.z * b;
                const g = groundHeight(this.fields, out.x, out.z);
                out.water = g < sea - 0.3;
                out.y = Math.max(g, sea);
                out.distance = b;
                return out;
            }
            prev = t;
        }
        return null;
    }

    /**
     * The screen point an event at board column `u` and row `row` starts from: the visible water
     * on that side of the card (column 0 far left … column 1 far right), the floor rows nearest.
     */
    sitePoint(u = 0.5, row = 14) {
        const card = cardUnion(this.layout) || {
            x0: 0.41, x1: 0.59, y0: 0.08, y1: 0.93,
        };
        const f = clamp(row, 0, 19) / 19;
        if (this.aspect < 0.75) {
            // A tall screen: the card covers the bay, and under it lies the summit's rock. The
            // water shows in the two margins beside the card's upper half, so events happen there.
            const left = u < 0.5;
            const k = clamp(left ? u / 0.5 : (u - 0.5) / 0.5, 0, 1);
            const x = left ? card.x0 * (0.25 + 0.5 * k) : card.x1 + (1 - card.x1) * (0.25 + 0.5 * k);
            return { x, y: card.y0 + 0.1 + 0.14 * f };
        }
        const { hud } = this.layout;
        let lo;
        let hi;
        let k;
        if (u < 0.5) {
            lo = 0.2;
            hi = card.x0 - 0.03;
            k = u / 0.5;
        } else {
            lo = card.x1 + 0.03;
            hi = 0.95;
            if (hud && hud.x0 > card.x1 && hud.x1 < hi) {
                if (0.95 - hud.x1 > hud.x0 - lo) lo = hud.x1 + 0.02;
                else hi = hud.x0 - 0.02;
            }
            k = (u - 0.5) / 0.5;
        }
        // (The open water of the mid-frame: lower down the summit's rim hides half of a ring.)
        return { x: lo + (hi - lo) * clamp(k, 0, 1), y: 0.42 + 0.2 * f };
    }

    /**
     * A water point for an event: the visible water nearest the site on the screen, searching up
     * toward the horizon and down toward the foot of the frame in turn (near rock hides water).
     */
    waterSite(u, row) {
        const p = this.sitePoint(u, row);
        for (let k = 0; k < 28; k++) {
            const step = Math.ceil(k / 2) * 0.022 * (k % 2 ? -1 : 1);
            const sy = Math.min(0.97, Math.max(0.32, p.y + step));
            const hit = this.surfaceAt(p.x, sy);
            if (hit?.water) return hit;
        }
        return null;
    }

    /**
     * Serve the queued water sites (drainMist, reboundSpray) until this frame's marches have read
     * the land SITE_WORK times: the rebound's spray first, then the mist, oldest first.
     */
    serveSites() {
        const queue = this.siteQueue;
        if (!queue.length) return;
        const until = this.marchWork + SITE_WORK;
        const carry = this.siteCarry;
        let served = 0;
        while (served < queue.length) {
            const job = queue[served++];
            if (this.time - job.at > SITE_STALE) {
                // Too late to rise where it was asked: its share joins the next breath or burst served
                // (rapid clears thicken the mist instead of losing it).
                if (job.k >= 0 && !job.lines) carry.spray = Math.min(80, carry.spray + job.n);
                else carry.mist = Math.min(24, carry.mist + 1);
                continue;
            }
            if (job.lines) {
                this.skipFrom(job);
            } else if (job.k >= 0) {
                const extra = Math.min(carry.spray, job.n);
                carry.spray -= extra;
                this.sprayFrom(job.at, job.k, job.n + extra, job.palette);
            } else {
                const extra = Math.min(carry.mist, 3);
                carry.mist -= extra;
                this.mistFrom(job.at, 1 + extra);
            }
            if (this.marchWork >= until) break;
        }
        queue.splice(0, served);
    }

    pigment(color, out = this._rgb) {
        hexToLinear(typeof color === 'string' ? color : PIECE_COLORS[0], out);
        return out;
    }

    /**
     * Send a gust (cat's paw) across the water from a point, along a heading. `hold` (0..1) is how
     * much of the piece's colour its glitter keeps as it runs (hot play: the bay sparkles in the
     * colours played instead of turning sun-white).
     */
    gust(p, heading, {
        power = 1, speed = 22, width = 40, rgb = [1, 1, 1], hold = 0,
    } = {}) {
        const slot = this.gustCursor % GUSTS;
        this.gustCursor = (this.gustCursor + 1) % (GUSTS * 1000);
        const len = Math.hypot(heading[0], heading[1]) || 1;
        const scale = clamp(p.distance / 700, 0.6, 4);
        this.u.tables.gusts[slot * 3].set(p.x, p.z, this.time, power);
        this.u.tables.gusts[slot * 3 + 1].set(heading[0] / len, heading[1] / len, speed * scale, width * scale);
        this.u.tables.gusts[slot * 3 + 2].set(rgb[0], rgb[1], rgb[2], clamp(hold, 0, 1));
    }

    /**
     * A ring on the water round a point: a lock's ring of three crests, a hard drop's pair with
     * white water on the lead crest (`kind` splash), or a twist's whirl of spiral arms (`kind`
     * whirl: `speed` is its turn in rad/s). Sizes follow the point's distance, so a ring far out
     * reads as wide on the screen as one in the near bay. `rgb` is the light its crests carry.
     */
    ring(p, {
        kind = RING_KIND.ring, power = 1, speed = 55, width = 9, life = 2.4, rgb = [1, 1, 1],
    } = {}) {
        const slot = this.ringCursor % RINGS;
        this.ringCursor = (this.ringCursor + 1) % (RINGS * 1000);
        const scale = clamp(p.distance / 700, 0.6, 4);
        const turning = kind === RING_KIND.whirl;
        this.u.tables.rings[slot * 3].set(p.x, p.z, this.time, power);
        this.u.tables.rings[slot * 3 + 1].set(turning ? speed : speed * scale, width * scale, kind, life);
        // The crest's light: the piece's colour a little toward white (water catching a coloured
        // light, not paint on it), lifted so a dark one still shows on dark water.
        const pale = (rgb[0] + rgb[1] + rgb[2]) * (0.28 / 3);
        this.u.tables.rings[slot * 3 + 2].set(
            (rgb[0] * 0.72 + pale) * 2 + 0.15,
            (rgb[1] * 0.72 + pale) * 2 + 0.15,
            (rgb[2] * 0.72 + pale) * 2 + 0.15,
            0,
        );
    }

    /** The middle of the bay as the frame shows it: the water behind the card (the wave's centre). */
    bayCentre() {
        const card = cardUnion(this.layout);
        const x = card ? (card.x0 + card.x1) / 2 : 0.5;
        // (On a tall screen the bay lies behind the card's upper half.)
        for (const y of (this.aspect < 0.75 ? [0.3, 0.26, 0.34, 0.22, 0.38] : [0.6, 0.52, 0.68, 0.46, 0.74])) {
            const hit = this.surfaceAt(x, y);
            if (hit?.water) return hit;
        }
        return null;
    }

    /**
     * The great rebound's wave sets out from the middle of the bay: a swell front on the water
     * and a band of light over everything it crosses. One still young takes the new one's power.
     */
    startWave(power = 1) {
        const age = this.time - this.waveAt;
        const standing = this.wavePower * waveStrength(age);
        if (age >= 0 && age < 1.2) {
            this.wavePower = Math.min(1.6, this.wavePower + power * 0.5);
            return;
        }
        // A small clear's ripple never cuts off a great wave still crossing the bay.
        if (standing > power) return;
        // (Found by update() when the frame is laid out: an event reads no land.)
        this.waveX = this.bay.x;
        this.waveZ = this.bay.z;
        this.waveAt = this.time;
        this.wavePower = power;
    }

    /**
     * A twist's whirl: spiral arms of ruffled water turning on the lock's side of the card, and a
     * column of droplets wound up off its eye into the light (the piece's colour in both).
     */
    whirl(amount = 1) {
        const p = this.waterSite(this.lastLockU, this.lastLockRow);
        if (!p) return;
        const rgb = this._lockRgb;
        const { motion } = this;
        const side = this.lastLockU < 0.5 ? -1 : 1;
        this.ring(p, {
            kind: RING_KIND.whirl, power: 0.9 * amount, speed: 3.4 * side * (0.5 + 0.5 * motion), width: 130, life: 4.6, rgb,
        });
        this.galeSwell.hit(0.45 * amount * motion, this.time);
        if (!this.motes) return;
        const r = this.random;
        const scale = clamp(p.distance / 700, 0.6, 4);
        // Three strands of droplets leave the eye one after another as it turns, each droplet
        // climbing and winding at the strand's own pace: together they stand as a spiral ribbon
        // of spray that turns and opens as it climbs (a water devil), and fine spray round it.
        const share = this.moteShare ?? 1;
        const per = Math.round(64 * amount * (0.5 + 0.5 * motion) * share);
        const turn = side * 4.6 * (0.5 + 0.5 * motion);
        const carry = side * 1.7;
        for (let strand = 0; strand < 3; strand++) {
            const climb = (amount < 1 ? 6 + strand * 1.5 : 42 + strand * 4) * scale * (0.6 + 0.4 * motion);
            for (let i = 0; i < per; i++) {
                const born = 0.04 + (i / per) * (amount < 1 ? 1.6 : 2.45);
                const tint = 0.45 + r() * 0.5;
                this.motes.spawn({
                    x: p.x,
                    y: p.y + 0.4,
                    z: p.z,
                    // (radius, climb, turn)
                    vx: ((amount < 1 ? 19 : 6) + r() * 1.9) * scale,
                    vy: climb * (0.94 + r() * 0.12),
                    vz: turn,
                    born: this.time + born,
                    life: 1.9 + r() * 0.5,
                    size: (2.5 + r() * 2.4) * scale,
                    rgb: [0.44 + rgb[0] * tint * 3, 0.38 + rgb[1] * tint * 3, 0.42 + rgb[2] * tint * 3],
                    kind: MOTE_KIND.whirl,
                    // Its bearing as it leaves: the strand's place round the eye, carried on as the eye turns.
                    seed: (((strand / 3 + (carry * born) / TAU) % 1) + 1) % 1,
                    gravity: amount < 1 ? 0.22 : 1.7,
                });
            }
        }
        const fine = Math.round(70 * amount * (0.5 + 0.5 * motion) * share);
        for (let i = 0; i < fine; i++) {
            this.motes.spawn({
                x: p.x,
                y: p.y + 0.4,
                z: p.z,
                vx: (7 + r() * 16) * scale,
                vy: (7 + r() * 18) * scale * (0.6 + 0.4 * motion),
                vz: turn * (0.5 + r() * 0.4),
                born: this.time + 0.3 + r() * 2.8,
                life: 1.2 + r() * 1.0,
                size: (0.9 + r() * 1.1) * scale,
                rgb: [0.9 + rgb[0] * 0.5, 0.92 + rgb[1] * 0.5, 0.95 + rgb[2] * 0.5],
                kind: MOTE_KIND.whirl,
                seed: r(),
                gravity: 0.4 + r() * 0.5,
            });
        }
    }

    // ── Gameplay ──────────────────────────────────────────────────────────────────

    /** Reactions that move (spray, gusts, the gulls, the fleet's swing) scale by this. */
    get motion() { return this.reducedMotion ? CALM_MOTION : 1; }

    onLock(context = {}) {
        if (this.disposed) return;
        this.counts.locks++;
        const hard = Boolean(context.hardDrop);
        if (hard) this.counts.hardDrops++;
        this.lastLockAt = this.time;
        if (this.duskTarget > 0) this.onSessionStart();
        this.surge.lock(context, this.time);
        const { level, stage } = this.heat;
        const { motion } = this;
        const rows = Array.isArray(context.rows) && context.rows.length ? context.rows : [14];
        const row = rows.reduce((a, b) => a + b, 0) / rows.length;
        const u = context.u ?? 0.5;
        const p = this.waterSite(u, row);
        const rgb = this.pigment(context.color);
        this.lastLockU = u;
        this.lastLockRow = row;
        this._lockRgb[0] = rgb[0];
        this._lockRgb[1] = rgb[1];
        this._lockRgb[2] = rgb[2];
        // A boat on that side sets a spinnaker in the piece's colour (or one already flying fills
        // again and turns toward it, never doused to be set again)…
        const { fleet } = this.parts;
        const target = fleet?.setSpinnaker?.(u < 0.5 ? -1 : 1, rgb, this.time, hard) || null;
        // …and once play runs hot, a boat whose sail is down anywhere in the bay sets one too: a long
        // chain fills the whole fleet with the colours played.
        if (stage >= 2) fleet?.setSpare?.(rgb, this.time);
        if (!p) return;
        // A gust runs out to it across the water: stronger, wider and longer in the piece's colour
        // the hotter play runs (a hard-drop flurry turns the bay to coloured spray).
        let heading;
        if (target) heading = [target.x - p.x, target.z - p.z];
        else heading = [(u < 0.5 ? -0.6 : 0.6), -0.8];
        const drop = clamp((context.distance || 0) / 18, 0, 1);
        this.gust(p, heading, {
            power: (hard ? 1.3 + drop * 0.4 : 0.9) * (1 + 0.6 * level),
            speed: (hard ? 36 : 24) * (0.6 + 0.4 * motion) * (1 + 0.25 * level),
            width: (hard ? 70 : 46) * (1 + 0.4 * level),
            rgb,
            hold: clamp(level * 1.4 - 0.15, 0, 0.85),
        });
        // Where it touches the water a ring opens in the piece's colour; a hard drop throws up a
        // column of spray, and a pair of rings with white water on the lead crest runs out from it.
        this.ring(p, hard ? {
            kind: RING_KIND.splash, power: (1.15 + drop * 0.45) * (1 + 0.3 * level), speed: 78 * (0.6 + 0.4 * motion), width: 12, life: 3.3, rgb,
        } : {
            power: 0.95 * (1 + 0.4 * level), speed: 52 * (0.6 + 0.4 * motion), width: 8, life: 2.3, rgb,
        });
        if (!hard && this.motes) {
            // A glimmer at the windward lip of the lock ring.
            const count = Math.round(22 * this.moteShare * motion);
            for (let i = 0; i < count; i++) {
                const a = (i / count) * TAU;
                const s = 52 * (0.6 + 0.4 * motion);
                this.motes.spawn({
                    x: p.x,
                    y: p.y + 0.4,
                    z: p.z,
                    vx: s * Math.cos(a),
                    vz: s * Math.sin(a),
                    vy: 4 + this.random() * 5,
                    born: this.time,
                    life: 0.68 + this.random() * 0.4,
                    size: clamp(p.distance * 0.005, 1.8, 7),
                    rgb,
                    kind: MOTE_KIND.glint,
                });
            }
        }
        if (hard) {
            const count = Math.round(130 * (1 + level) * (0.5 + 0.5 * motion) * (this.moteShare ?? 1));
            this.splash(p, rgb, (1 + drop) * (0.55 + 0.45 * motion), count);
            // Its gust reaches the summit: the old pine leans and shivers.
            this.galeSwell.hit((0.3 + 0.3 * drop) * motion, this.time);
        }
    }

    onClear(context = {}) {
        if (this.disposed) return;
        if (context.perfect && !(Array.isArray(context.rows) && context.rows.length > 0)) {
            // Physics settles a perfect clear ~360 ms after the clear's last wave, on its own (the
            // director hands it on as a clear with no rows): the crown on what is still playing,
            // never a new clear.
            this.onPerfect();
            return;
        }
        const lines = clamp(Math.round(context.lines || 1), 1, 4);
        this.counts.clears++;
        this.counts.lines += lines;
        const chain = Math.max(1, Math.round(context.combo || 1));
        // A cascade's waves (360 ms apart) each go deeper than the last.
        const deeper = clamp(Math.round(context.cascade || 1), 1, 12) - 1;
        // The land rises: the sea draws back (each wave of a cascade a little further).
        const step = upliftStep(lines, chain) * (1 + 0.15 * Math.min(deeper, 6));
        this.liftAsk = liftAfter(this.liftAsk, step);
        // How hard the clear pulled, in single lines' worth (the run-off and the mist go by this,
        // not by the metres, so they keep their strength whatever a line is worth).
        const pull = step / UPLIFT.perLine;
        // The run-off streams thicken with every clear still draining instead of starting over.
        this.drainSwell.hit(clamp(0.45 + pull * 0.24, 0.45, 1) * (1 + 0.2 * Math.min(deeper, 4)), this.time);
        this.drainMist(pull);
        this.surge.clear(context, this.time);
        const palette = this.paletteOf(context.rowCodes);
        if (deeper > 0) this.onWave(deeper, palette);
        if (this.motes && lines < 4 && !context.twist && !context.perfect) {
            const side = this.lastLockU < 0.5 ? 0 : 1;
            const sites = deeper ? Math.min(4, 1 + deeper) : Math.min(lines, 2);
            for (let k = 0; k < sites; k++) {
                this.siteQueue.unshift({
                    at: this.time, k, n: 0, lines, side: (k + side) % 2, palette, deeper,
                });
            }
        }
        if (lines === 4) this.onQuad(context.b2b === true, palette);
        // Every clear's lift sends a ripple of light out from the bay, wider with each line and
        // each link of the chain (four lines send the great wave instead).
        else this.startWave(clamp(0.16 + 0.13 * lines + 0.03 * Math.min(chain - 1, 6) + 0.05 * Math.min(deeper, 4), 0, 0.7));
        if (context.b2b) this.onBackToBack();
        if (context.twist) this.onTwist(context);
        // A perfect clear that landed with its rows: the clear above, and its crown.
        if (context.perfect) this.onPerfect({ onClear: true });
        if (context.combo > this.combo) this.onCombo(context.combo);
    }

    /**
     * A cascade's wave past the first: the wet rock gleams brighter each wave and the sea bursts off
     * more shores, harder, with every wave.
     */
    onWave(deeper, palette = null) {
        this.counts.waves++;
        this.reboundSwell.hit(0.16 * Math.min(deeper, 5), this.time);
        if (!this.motes) return;
        const n = Math.round((12 + 5 * Math.min(deeper, 5)) * (0.5 + 0.5 * this.motion));
        const sites = Math.min(4, 1 + deeper);
        for (let k = 0; k < sites; k++) {
            this.siteQueue.unshift({
                at: this.time, k: k + deeper, n, palette,
            });
        }
    }

    /**
     * The linear colours of the pieces in a clear's rows (garbage and unknown cells left out), or
     * null: the spray a big clear throws up carries them.
     */
    paletteOf(rowCodes) {
        if (!Array.isArray(rowCodes) || !rowCodes.length) return null;
        const seen = new Set();
        for (const code of rowCodes) if (code >= 0 && code < 7) seen.add(code);
        return seen.size ? [...seen].map((code) => PIECE_LINEAR[code]) : null;
    }

    /**
     * Four lines: the great rebound, the risen rock flaring gold, spray off every shore. A second
     * quad feeds the flare still burning; a back-to-back one flares higher.
     */
    onQuad(b2b = false, palette = null) {
        this.counts.quads++;
        this.rays.hit(b2b ? 1.3 : 1, this.time);
        this.reboundSwell.hit(b2b ? 1.35 : 1, this.time);
        // The frame-wide flash is for a quad out of the blue: in hot play the payoff's light is
        // the rock's flare, the spray and the burning sky, and the frame keeps its darks.
        this.flashSwell.hit(0.26 * Math.max(0, 1 - 1.1 * this.heat.level), this.time);
        // The wave sets out from the middle of the bay: a swell front on the water, a band of the
        // hour's light over every shore it crosses, the spray rising where it passes.
        this.startWave(b2b ? 1.3 : 1);
        this.galeSwell.hit(0.9 * this.motion, this.time + 0.9);
        this.reboundSpray(palette);
        this.parts.life?.startle?.(this.time, this.motion);
    }

    /**
     * A back-to-back clear: the lighthouse answers with its long flash (onB2B lights it and sets it
     * sweeping while the run lasts) and the wet rock flares in its light.
     */
    onBackToBack() {
        this.signal.hit(1, this.time);
        this.reboundSwell.hit(0.35, this.time);
    }

    onTwist() {
        this.counts.twists++;
        this.parts.fleet?.tack?.(this.time, this.motion);
        this.whirl(1);
    }

    /** A twist that cleared nothing: the fleet still comes about. */
    onSpin() {
        if (this.disposed) return;
        this.counts.spins++;
        this.surge.spin(this.time);
        this.parts.fleet?.tack?.(this.time, this.motion);
        this.whirl(0.6);
    }

    /**
     * The perfect clear: the wind dies and the sea lies glass-calm with the whole risen coast in it,
     * the lighthouse burns and sweeps while it holds, the rock flares gold once and the gulls lift.
     * A second one while the glass still holds keeps it: the calm carries on from where it stands.
     */
    onPerfect({ onClear = false } = {}) {
        this.counts.perfects++;
        const t = this.time;
        const calm = this.calmAt(t);
        if (calm >= 0.999) {
            // Holding, or the breeze line already coming back: the glass spreads out again from
            // where the line stands, and holds anew.
            this.calmFrontFrom = this.calmFrontLine(t);
            this.calmFrontAt = t;
            this.perfectAt = t - CALM_RISE;
        } else if (calm > 0 && t - this.perfectAt < CALM_RISE) {
            this.perfectAt = t - CALM_RISE * unsmooth(calm);
        } else {
            this.perfectAt = t;
        }
        if (!onClear) this.surge.crown(t);
        // A wave of light runs out from the middle of the bay, and behind it the water lies still.
        if (!(calm > 0)) this.calmSpreadAt = t;
        this.startWave(0.75);
        this.signal.hit(1, t);
        this.reboundSwell.hit(0.9, t);
        this.flashSwell.hit(0.12 * Math.max(0, 1 - 1.1 * this.heat.level), t);
        this.parts.life?.startle?.(t, 0.7 * this.motion);
    }

    /** The perfect clear's calm at `t` (0 wind … 1 glass). */
    calmAt(t) {
        const pAge = t - this.perfectAt;
        return smooth(0, CALM_RISE, pAge) * (pAge < TIMING.calmHold + TIMING.calmReturn ? 1 : 0);
    }

    /** Where the returning breeze line stands at `t` (metres from the eye; the glass lies inside it). */
    calmFrontLine(t) {
        const back = smooth(TIMING.calmHold, TIMING.calmHold + TIMING.calmReturn, t - this.perfectAt);
        const line = 60000 * (1 - back) ** 3;
        // After a second perfect clear the glass spreads back out from where the line stood.
        return this.calmFrontFrom + (line - this.calmFrontFrom) * smooth(0, 1.6, t - this.calmFrontAt);
    }

    onCombo(value) {
        const n = clamp(Math.round(value) || 0, 0, 1000);
        if (n === this.combo) return;
        if (n > this.combo && n >= 2) {
            this.counts.chainSteps++;
            this.curtain.hit(Math.min(0.46, 0.075 * n), this.time);
        }
        if (n === 0 && this.peak >= 3) {
            this.counts.releases++;
            // The chain breaks: a swell runs in from the open sea and the sea returns. One already
            // running in takes the new one's power, and its front carries on.
            this.releaseAt = this.time;
            if (!(this.seaSwell.valueAt(this.time) > 0.05)) this.swellAt = this.time;
            this.seaSwell.hit(clamp(0.45 + (this.peak - 3) * 0.12, 0.45, 1), this.time);
        }
        this.combo = n;
        this.peak = n === 0 ? 0 : Math.max(this.peak, n);
    }

    onB2B(value) {
        const n = clamp(Math.round(value) || 0, 0, 4);
        if (n > this.b2b) this.counts.b2bSteps++;
        this.b2b = n;
        this.beaconLevel = n;
    }

    levelUp(level, { silent = false, time = this.time } = {}) {
        const n = Math.max(1, Math.round(Number(level) || 1));
        if (n === this.level) return;
        const up = n > this.level;
        this.wheel.levelUp(n, time, silent || this.reducedMotion);
        this.level = n;
        if (up && !silent) {
            this.counts.levelUps++;
            this.levelUpAt = time;
            // The lighthouse signals once (a long flash), day or night.
            this.signal.hit(1, time + 0.35);
            this.surge.levelUp(time);
            // The day turns in time-lapse: the deck races on from where it stands (never back), and
            // the old pine stirs as it goes over. Not under reduced motion.
            if (!this.reducedMotion) {
                this.lapseFrom = this.lapseRun(time);
                this.lapseAt = time;
                this.galeSwell.hit(0.35, time + 0.6);
            }
        }
    }

    /** How far the level-ups' time-lapses have carried the cloud deck by `time` (metres). */
    lapseRun(time) {
        return this.lapseFrom + LAPSE_RUN * smooth(0, LAPSE, time - this.lapseAt);
    }

    onGameOver() {
        this.counts.gameOvers++;
        this.duskFrom = this.dusk;
        this.duskTarget = 1;
        this.duskAt = this.time;
        this.releaseAt = this.time;
        this.beaconLevel = 0;
    }

    onSessionStart() {
        if (this.duskTarget > 0) this.counts.mornings++;
        this.duskFrom = this.dusk;
        this.duskTarget = 0;
        this.duskAt = this.time;
    }

    resetSession() {
        this.combo = 0;
        this.peak = 0;
        this.b2b = 0;
        this.beaconLevel = 0;
        // The next run starts at level 1; the day keeps the hour it has reached.
        this.level = 1;
        this.wheel.newRun();
    }

    seek(time) {
        this.resetState(Math.max(0, Number(time) || 0));
        this.shadowPass?.invalidate();
    }

    // Sunlit skips on the two open stretches beside the board. A single
    // skips once, a double answers across the bay, a triple fans out. Each
    // cascade bounces further along the channel, in the fallen rows' colours.
    skipFrom({
        at, k, lines, side, palette, deeper,
    }) {
        const column = (side ? 0.555 : 0.39) + (side ? 1 : -1) * (k >> 1) * 0.14;
        const p = this.waterSite(column, 17 - 2 * k);
        if (!p) return;
        const r = this.random;
        const sign = side ? 1 : -1;
        const scale = clamp(p.distance / 700, 0.5, 4) * Math.min(1, this.aspect);
        const plumes = !deeper && lines === 3 ? 3 : 1;
        const travel = (0.28 + this.motion * 0.72) * scale;
        const count = Math.round((deeper ? 32 : 54) * this.moteShare * (0.55 + 0.45 * this.motion));
        for (let j = 0; j < plumes; j++) {
            const colour = palette?.[(j + k) % palette.length] || this._lockRgb;
            const rgb = [0.26 + 1.8 * colour[0], 0.39 + 1.6 * colour[1], 0.44 + 1.8 * colour[2]];
            const height = (deeper ? 31 - k * 3 : 12 + lines * 10 - j * 11) * travel;
            const run = sign * (deeper ? 58 : 104 - 23 * j) * travel;
            const delay = k * (deeper ? 0.21 : 0.13) + j * 0.09;
            for (let i = 0; i < count; i++) {
                const f = i / count;
                const plume = 4 * f * (1 - f);
                const jitter = (r() - 0.5) * 6 * scale;
                this.motes.spawn({
                    x: p.x + run * f + jitter,
                    y: p.y + height * plume + 0.45,
                    z: p.z + run * f * sign * 0.16 + jitter * 2,
                    vx: sign * (4 + r() * 6) * travel,
                    vy: (r() - 0.42) * 12 * travel,
                    vz: jitter,
                    gravity: -37 * scale,
                    born: at + delay + 0.66 * f,
                    life: 0.62 + r() * 0.6,
                    size: (2 + 3.2 * r()) * scale,
                    rgb,
                    kind: MOTE_KIND.glint,
                    seed: r(),
                });
            }
        }
    }

    /** A hard drop throws up a crown and fine spray where the gust starts. */
    splash(p, rgb, power = 1, count = 70) {
        if (!this.motes) return;
        const r = this.random;
        const scale = clamp(p.distance / 500, 0.8, 4);
        for (let i = 0; i < count; i++) {
            const a = r() * TAU;
            // Two in three go up in the column; the rest are the crown, thrown low and wide.
            const crown = i % 3 === 2;
            const s = (crown ? 23 + r() * 14 : 2 + r() * 12) * scale;
            const tint = r() * 1.35;
            this.motes.spawn({
                x: p.x,
                y: p.y + 0.3,
                z: p.z,
                vx: Math.cos(a) * s,
                vy: (crown ? 11 + r() * 9 : 20 + r() * 23) * scale * power,
                vz: Math.sin(a) * s,
                born: this.time + r() * (crown ? 0.2 : 0.1),
                life: 1.6 + r() * 1.2,
                size: (1.9 + r() * 2.6) * scale,
                rgb: [0.6 + rgb[0] * tint, 0.71 + rgb[1] * tint, 0.82 + rgb[2] * tint],
                kind: MOTE_KIND.spray,
                seed: r(),
                gravity: -58 * scale,
            });
        }
        // The column falls back into a breath of mist that drifts off downwind.
        for (let i = 0; i < 5; i++) {
            this.motes.spawn({
                x: p.x + (r() - 0.5) * 14 * scale,
                y: p.y + 2 * scale,
                z: p.z + (r() - 0.5) * 14 * scale,
                vx: 1.6,
                vy: (2.5 + r() * 2.5) * scale,
                vz: -0.8,
                born: this.time + 0.25 + r() * 0.5,
                life: 3 + r() * 1.5,
                size: (7 + r() * 6) * scale,
                rgb: [0.95, 0.95, 0.97],
                kind: MOTE_KIND.mist,
                seed: r(),
                drift: 0.6,
                gravity: 0,
            });
        }
    }

    /** The sea running off the risen rock: breaths of mist off the shores beside the card. */
    drainMist(pull) {
        if (!this.motes) return;
        const count = Math.round(8 + pull * 7.2);
        for (let i = 0; i < count; i++) this.siteQueue.push({ at: this.time, k: -1 });
    }

    /**
     * Breaths of the drain's mist (asked at `at`; `count` of them, the late ones' share included),
     * off the water a site finds now. Hot play burns the mist gold in the low sun.
     */
    mistFrom(at, count = 1) {
        const r = this.random;
        const p = this.waterSite(r(), 6 + r() * 13);
        if (p) {
            const scale = clamp(p.distance / 500, 0.8, 4);
            const warm = clamp(this.heat.level * 0.8 + this.heat.fever * 0.4, 0, 1);
            const rgb = [0.9 + 0.1 * warm, 0.92 - 0.14 * warm, 0.95 - 0.4 * warm];
            for (let i = 0; i < count; i++) {
                this.motes.spawn({
                    x: p.x + (r() - 0.5) * 30 * (1 + i * 0.6),
                    y: p.y + 1,
                    z: p.z + (r() - 0.5) * 30 * (1 + i * 0.6),
                    vx: 0.6,
                    vy: 2.2 * scale,
                    vz: -0.3,
                    born: Math.max(this.time, at + r() * 0.8),
                    life: 3.5 + r() * 2,
                    size: (5 + r() * 6) * scale,
                    rgb,
                    kind: MOTE_KIND.mist,
                    seed: r(),
                    drift: 0.8,
                    gravity: 0,
                });
            }
        }
    }

    /**
     * The great rebound: spray bursts off the shores on both sides of the card, glints on the rock,
     * tinted with the pieces of the rows it cleared (the hotter play runs, the deeper the colour).
     */
    reboundSpray(palette = null) {
        if (!this.motes) return;
        const jobs = [];
        const n = Math.round(42 * (0.5 + 0.5 * this.motion) * this.moteShare);
        for (let k = 0; k < 10; k++) {
            jobs.push({
                at: this.time, k, n, palette,
            });
        }
        this.siteQueue.unshift(...jobs);
    }

    /** Spray off one shore (site `k`, asked at `at`): `count` droplets, tinted from `palette`. */
    sprayFrom(at, k, count = 26, palette = null) {
        const r = this.random;
        const p = this.waterSite(k % 2 ? 0.1 + r() * 0.35 : 0.6 + r() * 0.35, 8 + r() * 11);
        if (p) {
            const scale = clamp(p.distance / 600, 0.7, 3.5);
            const motion = 0.55 + 0.45 * this.motion;
            const tint = palette ? 0.35 + 0.45 * this.heat.level : 0;
            for (let i = 0; i < count; i++) {
                const c = palette ? palette[i % palette.length] : null;
                const a = r() * TAU;
                const s = (5 + r() * 14) * scale;
                this.motes.spawn({
                    x: p.x + (r() - 0.5) * 20 * scale,
                    y: p.y + 0.3,
                    z: p.z + (r() - 0.5) * 20 * scale,
                    vx: Math.cos(a) * s * motion,
                    vy: (14 + r() * 23) * scale * motion,
                    vz: Math.sin(a) * s * motion,
                    born: Math.max(this.time, at + 0.15 + (k % 10) * 0.06 + r() * 0.2),
                    life: 1.6 + r() * 1.2,
                    size: (1.7 + r() * 2.1) * scale,
                    rgb: c ? [
                        1 + (c[0] * 1.5 - 1) * tint, 0.96 + (c[1] * 1.5 - 0.96) * tint, 0.9 + (c[2] * 1.5 - 0.9) * tint,
                    ] : [1, 0.96, 0.9],
                    kind: MOTE_KIND.spray,
                    seed: r(),
                    gravity: -24 * scale,
                });
            }
        }
    }

    // ── Frame ─────────────────────────────────────────────────────────────────────

    update(sim, camera = this._camera) {
        if (this.disposed) return;
        this.time = Number.isFinite(sim.time) ? sim.time : this.time;
        const { time, u } = this;
        const dt = Math.max(0, Math.min(0.25, sim.delta || 0));
        // How hot play runs: sampled once a frame on the world's clock.
        const surge = this.surge.sample(time);
        const { heat } = this;
        heat.punch = surge.punch;
        heat.level = surge.level;
        heat.fever = surge.fever;
        heat.stage = surge.stage;
        const { level, fever } = heat;
        const { motion } = this;
        // Dusk at game over, morning after.
        this.dusk = this.duskFrom + (this.duskTarget - this.duskFrom)
            * smooth(0, this.duskTarget ? TIMING.dusk : TIMING.dawn, time - this.duskAt);
        // The light of the hour.
        const place = this.overrides.hour !== null ? this.overrides.hour : this.wheel.place(time);
        lightAt(place, this._hourLight);
        const L = this.dusk > 0.001 ? blendLight(this._hourLight, this._duskLight, this.dusk * 0.85, this.light) : copyLight(this._hourLight, this.light);
        const weather = weatherAt(time, this.weather);
        const { cover, shower, fog } = weather;
        u.weather.value.set(cover, shower, fog);
        u.sunDir.value.set(L.dir[0], L.dir[1], L.dir[2]);
        u.sunUp.value = L.sunUp;
        u.day.value = L.day;
        u.sun.value.set(L.sun[0], L.sun[1], L.sun[2]).multiplyScalar(1 - shower * 0.32);
        u.fill.value.set(L.fill[0], L.fill[1] * 1.07, L.fill[2]).multiplyScalar(1 + 0.18 * cover);
        u.bounce.value.set(L.bounce[0], L.bounce[1], L.bounce[2]);
        // The sky catches fire as play heats: overhead it deepens, and the cloud deck and the
        // cumulus burn rose and copper in the low sun (less so with the sun high), so the payoff's
        // colour is carried by the sky itself and mirrored in the sea, not poured over the frame.
        const lowSun = 1 - smooth(12, 35, L.el);
        // The great rebound's wave reaches the sky as it runs out over the horizon: for a breath the
        // banks and the deck stand in more of the hour's light.
        const wOut = time - this.waveAt;
        const skyCatch = this.wavePower * smooth(1.6, 3.0, wOut) * (1 - smooth(3.6, 6.4, wOut)) * flashScale();
        const fire = Math.min(1, level * 0.35 + fever * 0.75 + skyCatch * 0.3) * (0.45 + 0.55 * lowSun);
        const deep = 1 - fire * 0.32 - 0.23 * shower;
        const Z = L.zenith;
        u.zenith.value.set(Z[0] * deep * (1 - fire * 0.12), Z[1] * deep * (1 - fire * 0.08), Z[2] * deep);
        u.horizon.value.set(L.horizon[0], L.horizon[1], L.horizon[2]);
        u.glow.value.set(L.glow[0], L.glow[1], L.glow[2]).multiplyScalar(1 - shower * 0.37);
        u.haze.value.set(L.haze[0], L.haze[1], L.haze[2]);
        u.mist.value.set(L.mist[0], L.mist[1], L.mist[2]);
        const C = L.cloudLit;
        const S = L.cloudShade;
        const catchLight = 1 + skyCatch * 0.32;
        u.cloudLit.value.set(C[0] * (1 + fire * 0.4) * catchLight, C[1] * (1 - fire * 0.1) * catchLight, C[2] * (1 - fire * 0.35) * catchLight);
        u.cloudShade.value.set(S[0] * (1 + fire * 0.6), S[1] * (1 - fire * 0.12), S[2] * (1 + fire * 0.05));
        u.water.value.set(L.water[0] * 0.7, L.water[1] * 1.56, L.water[2] * 1.06);
        // The air clears as play heats: the haze and the sea fog thin until, in a fever, the
        // archipelago stands sharp to the horizon with its own darks (the air's light, not more
        // light, is what goes).
        const clearAir = Math.min(0.62, level * 0.32 + fever * 0.38);
        u.hazeDensity.value = L.hazeDensity * (1.12 + 0.54 * (1 - lowSun) + shower * 0.68) * (1 - clearAir);
        u.mistDensity.value = (L.mistDensity * 0.85 + fog * 0.42) * (1 - clearAir * 1.2);
        u.stars.value = L.stars;
        u.lamps.value = Math.max(L.lamps, this.dusk);
        u.dusk.value = this.dusk;
        u.time.value = time;
        u.motion.value = motion;
        // The deck drifts with a constant wind, faster while play runs hot (the extra drift is
        // integrated: a closed form of the clock alone at rest).
        this.windDrift += dt * 7.5 * motion * (level * 0.8 + fever * 0.9);
        // A level-up turns the day in time-lapse: for its few seconds the deck races over and its
        // shadows sweep the islands (closed form in the clock: a seek lands on the same sky).
        const lapse = this.lapseRun(time);
        u.wind.value.set(time * 7.5 + this.windDrift + lapse, time * -2.6 - (this.windDrift + lapse) * 0.35);
        // …and the deck gathers to burn: more of it, so more of the fire, and its shadows sweep the
        // land and the water (darks moving under the gold).
        u.cloudCover.value = 0.22 + 0.35 * cover + 0.13 * fire;

        // ── The rising land ──
        const releasing = time - this.releaseAt < TIMING.swell || this.duskTarget > 0;
        this.liftAsk = relaxLift(this.liftAsk, dt, releasing ? UPLIFT.release : UPLIFT.relax);
        this.liftShown += (this.liftAsk - this.liftShown) * approach(1 / UPLIFT.ease, dt);
        const sea = -this.liftShown;
        // Rock the sea gives up stays wet, drying from the top down; rock it takes back is wet at once.
        if (sea > this.wetLine) this.wetLine = sea;
        else this.wetLine += (sea - this.wetLine) * approach(1 / TIMING.dry, dt);
        u.sea.value = sea;
        u.wetLine.value = this.wetLine;
        if (this.bay.stale && camera && this.fields) {
            const c = this.bayCentre();
            this.bay.x = c ? c.x : 60;
            this.bay.z = c ? c.z : -650;
            this.bay.stale = false;
        }
        if (this.motes) this.serveSites();
        u.drain.value = this.drainSwell.valueAt(time);
        // The rebound's gold on the wet rock (quads, cascade waves, back-to-back, the crown).
        u.rebound.value = this.reboundSwell.valueAt(time);
        // A released chain's swell: it runs in from the horizon toward the eye.
        const sAge = time - this.swellAt;
        u.swell.value.set(this.seaSwell.valueAt(time), 7000 * Math.exp(-1.06 * Math.max(0, sAge)), sAge);
        // A perfect clear: glass, then the breeze line comes back from the horizon.
        const calm = this.calmAt(time);
        // Keep the award lights behind the coastline. The clear of the whole board
        // takes precedence, even when it also counts as a quad and a level change.
        const levelAge = time - this.levelUpAt;
        const passage = smooth(0, 1.25, levelAge) * (1 - smooth(2.8, 5.2, levelAge));
        const bow = calm * (1 - smooth(TIMING.calmHold, TIMING.calmHold + 2.5, time - this.perfectAt));
        const rays = this.rays.valueAt(time);
        const gain = (1 - this.dusk) * motion * flashScale();
        const other = (1 - bow * 0.94) * gain;
        const tail = this.combo ? 1 : 1 - smooth(0, 1.8, time - this.releaseAt);
        const curtain = this.curtain.valueAt(time) * other * (1 - Math.min(1, rays) * 0.58) * tail;
        u.lights.value.set(rays * other, bow * gain, passage * other, curtain);
        u.calm.value = calm;
        u.calmFront.value = this.calmFrontLine(time);
        const spread = time - this.calmSpreadAt;
        u.calmReach.value = spread >= 0 && spread < WAVE.life ? waveRadius(spread) : 1e6;
        // The chain freshens the wind (the fleet heels, the water sparkles), and so does the heat
        // of play; eased, so a broken chain lets the wind drop instead of cutting it.
        const breezeAsk = weather.breeze + 0.08 * Math.min(this.combo, 6) + motion * (level * 0.3 + fever * 0.22);
        this.breezeShown += (breezeAsk - this.breezeShown) * approach(1 / 1.2, dt);
        u.breeze.value = this.breezeShown;
        // Back-to-back: the lighthouse; it also burns and sweeps while a perfect clear's glass holds.
        this.beaconShown += (Math.max(this.beaconLevel / 3, calm * 0.9) - this.beaconShown) * approach(1.2, dt);
        u.beacon.value.set(clamp(this.beaconShown, 0, 1), L.lamps);
        this.signalShown = this.signal.valueAt(time);
        // The great rebound's wave, on the water and in the light.
        const wAge = time - this.waveAt;
        u.wave.value.set(this.waveX, this.waveZ, waveRadius(wAge), this.wavePower * waveStrength(wAge));
        const G = L.glow;
        const peak = Math.max(G[0], G[1], G[2], 1e-3);
        u.waveTint.value.set(0.55 + 0.75 * (G[0] / peak), 0.55 + 0.45 * (G[1] / peak), 0.5 + 0.25 * (G[2] / peak));
        u.gale.value = this.galeSwell.valueAt(time);
        // Noctilucent cloud: only the light night's sky is dark enough to show it.
        u.nightShine.value = clamp(L.stars / 0.4, 0, 1) ** 1.5 * (1 - 0.48 * this.dusk);
        // The heat the materials read: (level, fever, the sails' glow, the gold on the wet rock).
        u.heat.value.set(level, fever, level * 0.3 + fever * 0.85, level * 0.5 + fever * 1.1);

        if (camera) {
            camera.updateMatrixWorld();
            u.eye.value.copy(camera.position);
            u.camRight.value.setFromMatrixColumn(camera.matrixWorld, 0);
            u.camUp.value.setFromMatrixColumn(camera.matrixWorld, 1);
            u.camFwd.value.setFromMatrixColumn(camera.matrixWorld, 2).negate();
            u.tanHalfFov.value = Math.tan(camera.fov * DEG * 0.5);
            u.pixelAngle.value = (2 * u.tanHalfFov.value) / Math.max(1, this.viewportHeight || 1080);
        }
        this.updatePost(camera);
        this.motes?.update();
        for (const part of this.partList) part.update?.(time, dt, this);
    }

    updatePost(camera) {
        const post = this._post;
        const L = this.light;
        const { level, fever } = this.heat;
        // An iris: it closes a little as play heats, so the colours the surge brings stay saturated
        // and the clearing air's darks stay dark.
        post.exposure = L.exposure * (1 - level * 0.08 - fever * 0.08);
        post.shaftColour = L.glow;
        post.saturation = 1.16 + level * 0.08 + fever * 0.07;
        // The rebound's light is carried by the wet rock itself; the frame's bloom swells only a
        // little with it (a frame-wide surge: Reduce flashing scales it), and less in a fever.
        post.bloomBoost = Math.min(0.6, this.u.rebound.value * 0.24 * (1 - fever * 0.4) * flashScale()
            + this.u.calm.value * 0.12);
        // The bloom's faint veil clears as play heats: the halos stay, the darks between them do too.
        post.thin = level * 0.03 + fever * 0.05;
        post.flash = this.flashSwell.valueAt(this.time);
        post.flashColour = L.glow;
        post.sun.strength = 0;
        if (camera) {
            this._sunWorld.set(EYE.x + L.dir[0] * 1000, EYE.y + L.dir[1] * 1000, EYE.z + L.dir[2] * 1000);
            this._sunScreen.copy(this._sunWorld).project(camera);
            const inFront = this._sunScreen.z < 1;
            post.sun.x = this._sunScreen.x * 0.5 + 0.5;
            post.sun.y = 0.5 - this._sunScreen.y * 0.5;
            const margin = Math.max(Math.abs(post.sun.x - 0.5), Math.abs(post.sun.y - 0.5));
            post.sun.onScreen = inFront ? 1 - smooth(0.5, 0.9, margin) : 0;
            post.sun.strength = post.sun.onScreen * L.sunUp * smooth(-1, 5, L.el) * (1 - smooth(14, 32, L.el));
        }
    }

    /** GPU work that must precede the frame: the land's shadow, when the sun has moved. */
    prerender(renderer) {
        if (this.disposed || !this.shadowPass) return;
        this.shadowPass.render(renderer, this.u.sunDir.value);
    }

    getPostState() { return this._post; }

    getState() {
        return {
            quality: this.quality,
            source: this.source ?? null,
            time: this.time,
            level: this.level,
            hour: {
                place: this.light.place,
                from: this.light.from,
                to: this.light.to,
                mix: this.light.mix,
                az: this.light.az,
                el: this.light.el,
                name: HOURS[this.light.from].name,
                of: this.light.hour,
                day: this.light.day,
                sunUp: this.light.sunUp,
            },
            counts: { ...this.counts },
            combo: this.combo,
            peak: this.peak,
            b2b: this.b2b,
            lift: this.liftShown,
            liftAsk: this.liftAsk,
            weather: { ...this.weather },
            sea: this.u.sea.value,
            wetLine: this.wetLine,
            drain: this.u.drain.value,
            swell: this.u.swell.value.x,
            calm: this.u.calm.value,
            beacon: this.u.beacon.value.x,
            rebound: this.u.rebound.value,
            breeze: this.u.breeze.value,
            heat: { ...this.heat },
            dusk: this.dusk,
            fleet: this.parts.fleet?.getState?.() ?? null,
            reducedMotion: this.reducedMotion,
            sceneChildren: this.root.children.length,
            parts: Object.keys(this.parts),
        };
    }

    exportSessionState() {
        const scalars = {};
        for (const key of SNAPSHOT) scalars[key] = this[key];
        return {
            scalars,
            swells: Object.fromEntries(SWELLS.map((key) => [key, this[key].exportState()])),
            lockRgb: this._lockRgb.slice(),
            surge: this.surge.exportState(),
            wheel: this.wheel.exportState(),
            counts: { ...this.counts },
            gusts: this.u.tables.gusts.map((v) => v.toArray()),
            rings: this.u.tables.rings.map((v) => v.toArray()),
            fleet: this.parts.fleet?.exportState?.() ?? null,
            life: this.parts.life?.exportState?.() ?? null,
        };
    }

    importSessionState(state) {
        if (!state?.scalars) return;
        for (const key of SNAPSHOT) if (state.scalars[key] !== undefined) this[key] = state.scalars[key];
        if (state.swells) for (const key of SWELLS) if (state.swells[key]) this[key].importState(state.swells[key]);
        if (state.lockRgb) this._lockRgb = state.lockRgb.slice();
        if (state.surge) this.surge.importState(state.surge);
        this.wheel.importState(state.wheel);
        this.counts = { ...emptyCounts(), ...state.counts };
        if (Array.isArray(state.gusts)) state.gusts.forEach((row, k) => this.u.tables.gusts[k]?.fromArray(row));
        if (Array.isArray(state.rings)) state.rings.forEach((row, k) => this.u.tables.rings[k]?.fromArray(row));
        if (state.fleet) this.parts.fleet?.importState?.(state.fleet);
        if (state.life) this.parts.life?.importState?.(state.life);
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.root.removeFromParent();
        for (const part of this.partList) part.dispose();
        disposeHighCoastTrees(this.trees);
        this.trees = null;
        this.shadowPass?.dispose();
        if (this.textures) {
            for (const name of FIELD_ORDER) {
                this.textures.fields[name].dispose();
                this.textures.cover[name].dispose();
            }
            this.textures.noise.dispose();
            this.textures.lattice.dispose();
        }
        this.root.clear();
        this.partList.length = 0;
    }
}

export { PIECE_LINEAR };
