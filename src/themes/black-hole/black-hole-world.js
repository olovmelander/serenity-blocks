/**
 * Shared Black Hole artwork: the playground and the production theme build exactly this.
 * The world owns every scene object, the baked textures, the event director and the camera
 * choreography; its owner supplies simulation seconds, a renderer, and gameplay events
 * through `director`.
 *
 * The hole's mood turns by the clock in every mode (black-hole-moods.js): gold accretion, a
 * blue-white furnace, a nebula field, red quiescence and a starved ring, each resting a while and
 * then melting into the next. The mood scales the look the director computes from play, so the
 * heat of play builds on top of it; a level is one mood forward, eased in over a few seconds.
 */
import * as THREE from 'three/webgpu';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { ThemeCameraRig } from '../shared/camera-rig.js';
import { BlackHoleDirector, DIRECTOR_LIMITS } from './black-hole-director.js';
import {
    HOLE, createLensMaterial, createLensMesh, createLensUniforms,
} from './black-hole-lens.js';
import { BlackHoleMatter } from './black-hole-matter.js';
import { BlackHoleTrails } from './black-hole-trails.js';
import { BlackHoleEchoes } from './black-hole-echoes.js';
import { BlackHoleMagneticArcs } from './black-hole-magnetic-arcs.js';
import {
    LATTICE_SIZE, bakeDiskTexture, bakeDiskTextureSteps, bakeLattice, bakeSkyRows, bakeSkyTexture, createRandom,
} from './black-hole-noise.js';
import { resolveBlackHoleQuality } from './black-hole-quality.js';
import { easeStep, moodDrift } from '../shared/mood-clock.js';
import {
    MOOD_COUNT, MOOD_HOLD, MOOD_PERIOD, moodAt, moodName,
} from './black-hole-moods.js';

/** The artwork is authored for this seed: the galaxy, the gas and the camera's phases. */
export const BLACK_HOLE_SEED = 20261005;
const DISK_TEXTURE_SIZE = [512, 256];

/** The camera circles the hole at this distance and elevation before the slow wander. */
const ORBIT_RADIUS = Math.hypot(105, 968);
const ORBIT_ELEVATION = Math.asin(105 / ORBIT_RADIUS);
/** Never let the camera inside the sphere the lens starts marching from. */
const MIN_ORBIT_RADIUS = HOLE.BOUND * HOLE.RS_WORLD * 1.12;
const BASE_FOV = 60;
/** Seconds for the gas at the inner edge to circle the hole when nothing is happening. */
const INNER_ORBIT_SECONDS = 13;
/** Turns of inner-edge rotation between two resets of the shear phases. */
const FLOW_PERIOD = 2.2;
const RIGID_RATE = 0.42;
/** A fed piece leaves the board this far toward the hole, as a fraction of the way there. */
const FEED_DEPTH = 0.6;
/** The hole rests in the free space beside the boards; a gap narrower than this is no rest. */
const MIN_GAP = 0.16;
/** Where it rests when there is no gap to speak of (portrait, a row of boards), in NDC. */
const FALLBACK_FRAME = 0.33;
/** Radians per second of the slow side-to-side wander, and how briskly it crosses the board. */
const FRAME_RATE = 0.03;
const FRAME_CROSSING = 0.012;
/** How fast a level's step eases toward its mood (1/s): a few seconds, never a jump. */
const MOOD_EASE = 0.8;

const bakeCache = new Map();
function cached(key, bake) {
    if (!bakeCache.has(key)) bakeCache.set(key, bake());
    return bakeCache.get(key);
}

/** CPU bakes for a tier, shared across worlds; `seed` and the sizes are the whole key. */
export function bakeBlackHoleTextures(preset, seed = BLACK_HOLE_SEED) {
    const [skyWidth, skyHeight] = preset.skySize;
    const [diskWidth, diskHeight] = DISK_TEXTURE_SIZE;
    return {
        disk: {
            data: cached(
                `disk:${seed}:${diskWidth}x${diskHeight}`,
                () => bakeDiskTexture(diskWidth, diskHeight, seed % 65521),
            ),
            width: diskWidth,
            height: diskHeight,
        },
        sky: {
            data: cached(
                `sky:${seed}:${skyWidth}x${skyHeight}`,
                () => bakeSkyTexture(skyWidth, skyHeight, seed % 9973),
            ),
            width: skyWidth,
            height: skyHeight,
        },
        lattice: {
            data: cached(`lattice:${seed}`, () => bakeLattice(seed % 7919)),
            width: LATTICE_SIZE,
            height: LATTICE_SIZE,
        },
    };
}

/** Milliseconds of baking between yields to the event loop. */
const BAKE_SLICE_MS = 7;
const yieldToLoop = () => new Promise((resolve) => { setTimeout(resolve, 0); });

/**
 * The same bakes as bakeBlackHoleTextures(), spread over short slices so a loading screen
 * keeps animating while the galaxy is painted.
 */
export async function bakeBlackHoleTexturesAsync(preset, seed = BLACK_HOLE_SEED) {
    const [width, height] = preset.skySize;
    const [diskWidth, diskHeight] = DISK_TEXTURE_SIZE;
    const skyKey = `sky:${seed}:${width}x${height}`;
    if (!bakeCache.has(skyKey)) {
        const data = new Uint8Array(width * height * 4);
        let row = 0;
        while (row < height) {
            const started = performance.now();
            while (row < height && performance.now() - started < BAKE_SLICE_MS) {
                const next = Math.min(height, row + 4);
                bakeSkyRows(data, width, height, seed % 9973, row, next);
                row = next;
            }
            // eslint-disable-next-line no-await-in-loop
            if (row < height) await yieldToLoop();
        }
        // A synchronous bake may have finished first; either result is the same bytes.
        if (!bakeCache.has(skyKey)) bakeCache.set(skyKey, data);
    }
    // The gas in slices too, a task each (in one task it held a first visit's switch frame 28 ms).
    const diskKey = `disk:${seed}:${diskWidth}x${diskHeight}`;
    if (!bakeCache.has(diskKey)) {
        const steps = bakeDiskTextureSteps(diskWidth, diskHeight, seed % 65521);
        let next;
        do {
            // eslint-disable-next-line no-await-in-loop
            await yieldToLoop();
            next = steps.next();
        } while (!next.done);
        if (!bakeCache.has(diskKey)) bakeCache.set(diskKey, next.value);
    }
    // The lattice (a few ms) in a task of its own: not with the gas's last slice, nor the caller's.
    const latticeKey = `lattice:${seed}`;
    if (!bakeCache.has(latticeKey)) {
        await yieldToLoop();
        cached(latticeKey, () => bakeLattice(seed % 7919));
        await yieldToLoop();
    }
    return bakeBlackHoleTextures(preset, seed);
}

function dataTexture(bake, name, { srgb = false, mipmaps = false, repeatT = false } = {}) {
    const texture = new THREE.DataTexture(bake.data, bake.width, bake.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.name = name;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = repeatT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    texture.generateMipmaps = mipmaps;
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.needsUpdate = true;
    return texture;
}

export class BlackHoleWorld {
    constructor({
        scene, camera, quality = 'High', seed = BLACK_HOLE_SEED, bakes = null,
    }) {
        if (!scene?.add) throw new TypeError('BlackHoleWorld requires a Three.js scene');
        this.scene = scene;
        this.camera = camera;
        this.quality = resolveBlackHoleQuality(quality);
        this.preset = this.quality.preset;
        this.seed = seed;
        this.disposed = false;
        this.time = 0;
        this.reducedMotion = false;
        this.stillTime = 0;
        this.group = new THREE.Group();
        this.group.name = 'Black Hole — world';
        scene.add(this.group);

        const textures = bakes ?? bakeBlackHoleTextures(this.preset, seed);
        this.diskTexture = dataTexture(textures.disk, 'Black Hole — accretion gas', { mipmaps: true, repeatT: true });
        this.skyTexture = dataTexture(textures.sky, 'Black Hole — galaxy', { srgb: true });
        // Bakes handed in by an older caller may predate the lattice; it is cheap to make here.
        const lattice = textures.lattice ?? bakeBlackHoleTextures(this.preset, seed).lattice;
        this.latticeTexture = dataTexture(lattice, 'Black Hole — sky lattice', { repeatT: true });

        this.uniforms = createLensUniforms();
        // The Milky Way crosses the disk plane steeply, so the two never read as one band.
        this.uniforms.diskToSky.value.setFromMatrix4(
            new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(1.02, 0.55, 0.38)),
        );
        this.lensMaterial = createLensMaterial({
            uniforms: this.uniforms,
            diskTexture: this.diskTexture,
            skyTexture: this.skyTexture,
            latticeTexture: this.latticeTexture,
            steps: this.preset.marchSteps,
            stepScale: this.preset.stepScale,
            starLayers: this.preset.starLayers,
            detail: this.preset.diskDetail,
            shadowAlpha: this.preset.enablePost === true,
        });
        this.lens = createLensMesh(this.lensMaterial);
        this.group.add(this.lens);

        this.director = new BlackHoleDirector({ seed: seed ^ 0x2b7e15, infallSlots: this.preset.infallSlots });
        this.matter = new BlackHoleMatter({
            parent: this.group, preset: this.preset, lens: this.uniforms, gasTexture: this.diskTexture,
        });
        this.echoes = new BlackHoleEchoes(this.matter.group, this.matter.uniforms);
        this.trails = new BlackHoleTrails(this.matter, this.preset.diskDetail);
        this.arcs = new BlackHoleMagneticArcs(this.matter, this.preset.diskDetail ? 60 : 32);
        /** Refraction rings for the post chain: centre (uv, y down), radius in screen heights. */
        this.ripples = Array.from({ length: DIRECTOR_LIMITS.ripples }, () => ({
            x: 0.5, y: 0.5, radius: 0, strength: 0,
        }));
        /** The hole on screen: uv (y down). */
        this.holeScreen = new THREE.Vector2(0.5, 0.5);
        this.scratch = {
            point: new THREE.Vector3(),
            origin: new THREE.Vector3(),
            right: new THREE.Vector3(),
            down: new THREE.Vector3(),
            forward: new THREE.Vector3(),
            tint: new THREE.Vector3(),
        };

        const random = createRandom(seed ^ 0x9e3779b9);
        this.phase = {
            driftX: random() * Math.PI * 2,
            driftY: random() * Math.PI * 2,
            swayX: random() * Math.PI * 2,
            swayY: random() * Math.PI * 2,
            swayZ: random() * Math.PI * 2,
            a: random() * Math.PI * 2,
            b: random() * Math.PI * 2,
            c: random() * Math.PI * 2,
            d: random() * Math.PI * 2,
        };
        this.hole = new THREE.Vector3();
        this.cameraTarget = new THREE.Vector3();
        this.cameraSmoothed = new THREE.Vector3();
        this.lookSmoothed = new THREE.Vector3();
        this.rollAxis = new THREE.Vector3(0, 0, 1);
        this.rollQuaternion = new THREE.Quaternion();
        this.roll = 0;
        this.framing = new THREE.Vector2();
        this.queueTop = null;
        this.pointer = { x: 0, y: 0 };
        this.energy = 0;
        /** How close the camera has drawn in as play heats (world units; see orbitTarget). */
        this.pull = 0;
        /** Turns the inner edge has made; the gas pattern is a function of this alone. */
        this.diskTurns = 0;
        this.wakeTime = 0;
        this.diskRate = 1;
        /**
         * The game's level (a level is one mood forward), the level's eased step on the wheel of
         * moods and the live mood's factors (black-hole-moods.js). The level is the game's, so
         * reset() keeps it; the step snaps to it there.
         */
        this.gameLevel = 1;
        this.moodStep = 0;
        this.mood = moodAt(0);
        /**
         * Fixed framing for stills: { azimuth, elevation, radius } in radians / world units,
         * { frame } as the hole's horizontal place in NDC, { up } in world units, and
         * optionally { fov } in degrees and { roll } in radians.
         */
        this.pose = null;

        this.rig = new ThemeCameraRig(camera, {
            focus: { x: 0, y: 0, z: 0 },
            breathe: false, // the orbital float below is the breathing
            pointer: false, // and it applies its own parallax and bank
            idlePhase: 0,
        });
        this.viewHeight = 1080;
        this.prepareCamera(camera.aspect || 16 / 9);
        this.reset();
    }

    prepareCamera(aspect) {
        if (!this.camera || !Number.isFinite(aspect) || aspect <= 0) return;
        const { camera } = this;
        camera.fov = this.pose?.fov ?? BASE_FOV;
        camera.aspect = aspect;
        camera.near = 1;
        camera.far = 20000;
        camera.updateProjectionMatrix();
        this.updatePixelAngle();
    }

    /** Drawing-buffer size in device pixels: sizes the stars and motes and picks the gas mip. */
    setViewport(width, height) {
        if (!(width > 0) || !(height > 0)) return;
        this.viewHeight = height;
        this.matter.setViewport(width, height);
        this.updatePixelAngle();
    }

    /**
     * Report where a board sits on screen (fractions of the viewport, top-left origin), so a
     * locked piece leaves from where it landed. Slot 0 is the lone board.
     */
    setBoardRect(slot, rect) {
        this.director.setBoard(slot, rect);
        if (slot === 0) this.queueTop = Number.isFinite(rect?.queueTop) ? rect.queueTop : null;
    }

    updatePixelAngle() {
        const fov = THREE.MathUtils.degToRad(this.camera?.fov ?? BASE_FOV);
        this.uniforms.pixelAngle.value = (2 * Math.tan(fov / 2)) / Math.max(1, this.viewHeight);
    }

    setReducedMotion(reduced) {
        if (reduced === true && !this.reducedMotion) {
            this.stillTime = this.time;
            this.rig.reset();
        }
        this.reducedMotion = reduced === true;
        this.director.setReducedMotion(this.reducedMotion);
    }

    /** The hole floats a little, so the composition is never quite still. */
    holeDrift(time, out) {
        const t = time * 0.045;
        const { driftX, driftY } = this.phase;
        return out.set(
            (Math.sin(t + driftX) + Math.cos(t * 1.34 + driftX)) * 0.5 * 55,
            (Math.cos(t * 0.89 + driftY) + Math.sin(t * 1.67 + driftY)) * 0.5 * 32,
            (Math.sin(t * 0.73 + driftX) + Math.cos(t * 1.1 + driftY)) * 0.5 * 24,
        );
    }

    /**
     * Where the camera wants to be: a slow, complete orbit of the hole whose elevation
     * floats across the disk plane and whose radius dollies in and out.
     */
    orbitTarget(time, out) {
        const { phase, pose } = this;
        const azimuth = pose?.azimuth ?? time * 0.075
            + Math.sin(time * 0.021 + phase.a) * 0.3
            + Math.sin(time * 0.043 + phase.b) * 0.12;
        const elevation = pose?.elevation ?? ORBIT_ELEVATION + 0.026
            + Math.sin(time * 0.043 + phase.c) * 0.167
            + Math.sin(time * 0.019 + phase.d) * 0.113;
        const zoom = 1
            + Math.sin(time * 0.038 + phase.d) * 0.15
            + Math.sin(time * 0.013 + phase.a) * 0.06;
        // The hole looms as play heats: the orbit draws in, a tenth of the way at a fever.
        const pushIn = this.reducedMotion ? 0 : this.energy * 24 + this.pull;
        // In solo portrait the only clear view is above the queue. Pull back so
        // the ring still fits there at the nearest point of the orbit.
        const band = this.portraitBand();
        const distance = band ? (312 / band) * (1 + (zoom - 0.8) * 0.34) : ORBIT_RADIUS * zoom;
        const radius = Math.max(MIN_ORBIT_RADIUS, pose?.radius ?? distance - pushIn);
        const flat = Math.cos(elevation) * radius;
        return out.set(Math.sin(azimuth) * flat, Math.sin(elevation) * radius, Math.cos(azimuth) * flat);
    }

    portraitBand() {
        return !this.pose && this.camera.aspect < 0.92 && this.queueTop > 0
            ? THREE.MathUtils.clamp(this.queueTop, 0.068, 0.26) : 0;
    }

    updateCamera(time, dt, snap = false) {
        const { camera, phase, pose } = this;
        if (!camera) return;
        const still = this.reducedMotion ? 0 : 1;
        const { energy } = this;
        this.orbitTarget(this.reducedMotion ? this.stillTime : time, this.cameraTarget);
        if (!pose) {
            const sway = (0.5 + energy * 0.32) * still;
            const swayX = Math.sin(time * 0.22 + phase.swayX) * 8.5 + Math.cos(time * 0.09 + phase.swayY) * 5.2;
            const swayY = Math.cos(time * 0.18 + phase.swayY) * 5.8 + Math.sin(time * 0.11 + phase.swayZ) * 3.8;
            this.cameraTarget.x += swayX * sway + this.hole.x * 0.08 + this.pointer.x * 96;
            this.cameraTarget.y += swayY * sway + this.hole.y * 0.06 - this.pointer.y * 54;
            this.cameraTarget.z += this.hole.z * 0.15;
        }
        if (snap) this.cameraSmoothed.copy(this.cameraTarget);
        else this.cameraSmoothed.lerp(this.cameraTarget, Math.min(1, dt * (1.8 + energy * 0.9)));

        // Shift the frustum instead of turning away from the hole. Its silhouette
        // remains circular even at the edge, and every projected particle, feed
        // unprojection and refraction centre uses the same camera matrices.
        const distance = this.hole.distanceTo(this.cameraSmoothed) || 1;
        const frameTime = this.reducedMotion ? this.stillTime : time;
        const halfHeight = distance * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
        const band = this.portraitBand();
        const x = band ? -0.33 + 0.12 * Math.sin(frameTime * 0.049)
            : pose?.frame ?? this.frameTarget(frameTime) - this.pointer.x * 0.022;
        // The solo score card occupies the upper inside corner of the right gap.
        const dip = THREE.MathUtils.smoothstep(x, 0.16, 0.59);
        let y = 0.08 + Math.sin(frameTime * 0.037 + phase.c) * 0.112 + this.pointer.y * 0.026 - dip * 0.43;
        if (pose) y = -(pose.up ?? 0) / halfHeight;
        if (band) y = 1 - band;
        const follow = snap ? 1 : Math.min(1, dt * (2.4 + energy * 1.2));
        this.lookSmoothed.lerp(this.hole, follow);
        this.framing.x += (x - this.framing.x) * follow;
        this.framing.y += (y - this.framing.y) * follow;
        const limit = Math.max(0, 1 - 158 / (halfHeight * camera.aspect));
        this.framing.x = THREE.MathUtils.clamp(this.framing.x, -limit, limit);
        const shiftX = -this.framing.x * camera.aspect * 0.5;
        camera.setViewOffset(camera.aspect, 1, shiftX, this.framing.y * 0.5, camera.aspect, 1);

        this.rig.setFocus(this.lookSmoothed.x, this.lookSmoothed.y, this.lookSmoothed.z);
        this.rig.apply(dt, this.cameraSmoothed);

        const rollTarget = pose ? pose.roll ?? 0 : (
            Math.sin(time * 0.064 + phase.swayY) * 0.108 + Math.cos(time * 0.035 + phase.swayZ) * 0.075
        ) * (1 + energy * 0.3) * still - this.pointer.x * 0.016;
        this.roll = snap ? rollTarget : this.roll + (rollTarget - this.roll) * Math.min(1, dt * 2);
        this.rollQuaternion.setFromAxisAngle(this.rollAxis, this.roll);
        camera.quaternion.multiply(this.rollQuaternion);
        // The shared breath (shared/camera-breath.js) on top of the orbit and its roll, pivoting on
        // the point the rig looks at: off under reduced motion and in a still's fixed pose.
        applyCameraBreath(camera, time, {
            distance: camera.position.distanceTo(this.lookSmoothed),
            scale: this.reducedMotion || pose ? 0 : 1,
        });
        camera.updateMatrixWorld();
        this.lens.position.copy(camera.position);
    }

    /**
     * Where the hole sits across the frame, in NDC. It rests in the free space to one side of
     * the boards, drifts a little there, and now and then glides behind them to the other.
     */
    frameTarget(time) {
        const board = this.director.boards[0];
        const leftGap = board.left;
        const rightGap = 1 - board.right;
        const left = leftGap >= MIN_GAP ? board.left - 1 : -FALLBACK_FRAME;
        const right = rightGap >= MIN_GAP ? board.right : FALLBACK_FRAME;
        // Starts well into the left gap and stays for the first minute and a half.
        const swing = Math.sin(time * FRAME_RATE - 2.9);
        const side = swing / Math.sqrt(swing * swing + FRAME_CROSSING);
        const drift = Math.sin(time * 0.041 + this.phase.d) * 0.035;
        return left + (right - left) * (side * 0.5 + 0.5) + drift;
    }

    /** Advance the gas: one rigid turn count plus two shear phases that take turns resetting. */
    updateDisk(dt) {
        this.diskTurns += (dt / INNER_ORBIT_SECONDS) * this.diskRate;
        const cycle = this.diskTurns / FLOW_PERIOD;
        const a = cycle - Math.floor(cycle);
        const b = (cycle + 0.5) - Math.floor(cycle + 0.5);
        const u = this.uniforms;
        u.diskRigid.value = (this.diskTurns * RIGID_RATE) % 1;
        u.flowA.value = (a - 0.5) * FLOW_PERIOD;
        u.flowB.value = (b - 0.5) * FLOW_PERIOD;
        // Each phase is faded out while its shear is at its extreme and about to reset.
        u.flowMix.value = Math.abs(2 * a - 1);
        // The wakes precess more slowly than the gas flowing through them. Their pitch
        // opens and closes as fresh material arrives, even during a long quiet game.
        this.wakeTime += dt * (this.reducedMotion ? 0.45 : 1);
        const t = this.wakeTime;
        const angle = t * 0.337 + 0.78 * Math.sin(t * 0.14);
        u.tide.value.set(
            Math.cos(angle),
            Math.sin(angle),
            0.55 + 0.28 * Math.sin(t * 0.31) + 0.17 * Math.cos(t * 0.163),
            0.5 + 0.32 * Math.sin(t * 0.124) + 0.18 * Math.sin(t * 0.043 + 1.4),
        );
        u.wake.value.set(
            ((this.diskTurns * 0.23) % 1) * Math.PI * 2,
            4.1 + 1.55 * Math.sin(t * 0.046 + 0.6) + 0.65 * Math.sin(t * 0.077),
            0.79 + 0.29 * Math.sin(t * 0.055 - 0.4) + this.energy * 0.26,
        );
    }

    /** World-space launch frame of a fed piece: where its centroid is and one cell each way. */
    resolveFeed(infall) {
        const { camera, scratch } = this;
        const {
            point, origin, right, down, forward,
        } = scratch;
        camera.getWorldDirection(forward);
        point.set(infall.u * 2 - 1, 1 - infall.v * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        const depth = camera.position.distanceTo(this.hole) * FEED_DEPTH;
        origin.copy(camera.position).addScaledVector(point, depth / Math.max(0.2, point.dot(forward)));
        const span = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth;
        right.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(infall.cellWidth * span * camera.aspect);
        down.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(-infall.cellHeight * span);
        // The stream sweeps round with the gas from wherever it starts on the disk's clock.
        point.copy(origin).sub(this.hole).applyMatrix3(this.uniforms.worldToDisk.value);
        const stream = infall;
        stream.landAzimuth = Math.atan2(point.z, point.x) + infall.swirl;
    }

    // ── Mood: the clock turns the look, a level is a step on top ─────────────

    /**
     * The game's level. Each level is one mood forward on top of the clock's own turn; the step
     * eases in over a few seconds (`silent` snaps it, for a rebuild or a seek).
     */
    setLevel(level, { silent = false } = {}) {
        const asked = Math.round(Number(level));
        this.gameLevel = Number.isFinite(asked) ? Math.max(1, asked) : 1;
        if (silent) {
            this.stepMood(1);
            this.applyDirector();
        }
    }

    /**
     * Where the hole stands on its wheel of moods, heading for: one step a level, turned on by
     * the clock. The whole part names a mood, the fraction is how far it has melted into the next.
     */
    moodPhase() {
        return (this.gameLevel - 1) + moodDrift(this.time, MOOD_PERIOD, MOOD_HOLD);
    }

    /** The live mood's name (diagnostics). */
    moodName() {
        return moodName(this.moodStep + moodDrift(this.time, MOOD_PERIOD, MOOD_HOLD));
    }

    /**
     * The live mood's factors. The clock's turn is exact (a function of the time alone, so a seek
     * and a replay agree); the level's step eases in by `k` (1 snaps), the short way round.
     */
    stepMood(k) {
        this.moodStep = easeStep(this.moodStep, this.gameLevel - 1, k, MOOD_COUNT);
        moodAt(this.moodStep + moodDrift(this.time, MOOD_PERIOD, MOOD_HOLD), this.mood);
    }

    /** Copy the director's state into the uniforms the shaders read, scaled by the mood. */
    applyDirector() {
        const {
            director, uniforms: u, scratch, mood,
        } = this;
        this.energy = director.energy;
        this.diskRate = director.diskRate;
        u.diskHeat.value = director.diskHeat * mood.heat;
        u.diskGain.value = director.diskGain * mood.gain;
        u.ringGain.value = director.ringGain * mood.ring;
        u.diskTint.value.fromArray(director.diskTint).multiply(scratch.tint.fromArray(mood.tint));
        u.ringTint.value.fromArray(director.ringTint).multiply(scratch.tint.fromArray(mood.ringTint));
        u.skyGain.value = director.skyGain * mood.sky;
        u.nebulaGain.value = director.nebulaGain * mood.nebula;
        u.starGain.value = mood.stars;
        u.coronaGain.value = mood.corona;
        // Compact the live events. At rest a disk crossing reads no event rows at all.
        let spots = 0;
        for (const spot of director.hotspots) {
            if (!spot.active || spot.strength <= 0.002) continue;
            u.hotspot.array[spots].set(spot.azimuth, spot.radius, spot.width, spot.strength);
            u.hotspotTint.array[spots].set(spot.color[0], spot.color[1], spot.color[2], 0);
            spots += 1;
        }
        for (let i = spots; i < u.hotspotCount.value; i += 1) u.hotspot.array[i].w = 0;
        u.hotspotCount.value = spots;
        let waves = 0;
        for (const wave of director.waves) {
            if (!wave.active || wave.strength <= 0.002) continue;
            u.wave.array[waves].set(wave.radius, wave.strength, wave.width, 0);
            waves += 1;
        }
        for (let i = waves; i < u.waveCount.value; i += 1) u.wave.array[i].y = 0;
        u.waveCount.value = waves;
        for (let slot = 0; slot < director.infalls.length; slot += 1) {
            const infall = director.infalls[slot];
            if (infall.active && infall.fresh) {
                infall.fresh = false;
                this.resolveFeed(infall);
                this.matter.setInfall(slot, infall, scratch.origin, scratch.right, scratch.down);
            } else this.matter.setInfall(slot, infall, null);
        }
        scratch.point.copy(this.hole).project(this.camera);
        this.holeScreen.set(scratch.point.x * 0.5 + 0.5, 0.5 - scratch.point.y * 0.5);
        for (let slot = 0; slot < director.ripples.length; slot += 1) {
            const ripple = director.ripples[slot];
            const target = this.ripples[slot];
            target.x = ripple.fromHole ? this.holeScreen.x : ripple.x;
            target.y = ripple.fromHole ? this.holeScreen.y : ripple.y;
            target.radius = ripple.radius;
            target.strength = ripple.active ? ripple.strength : 0;
        }
        this.matter.update({
            time: this.time, turns: this.diskTurns, director, heat: u.diskHeat.value,
        });
        this.arcs.update(director.bursts, this.reducedMotion);
        this.echoes.update(director);
        this.trails.update(director, this.wakeTime);
    }

    update(time, dt = 0, pointer = null) {
        if (this.disposed || !Number.isFinite(time) || !Number.isFinite(dt)) return;
        this.time = time;
        if (pointer && !this.reducedMotion) {
            const ease = Math.min(1, dt * 3.4);
            this.pointer.x += (pointer.x - this.pointer.x) * ease;
            this.pointer.y += (pointer.y - this.pointer.y) * ease;
        }
        this.director.update(dt);
        if (this.director.shakeAmount > 0) this.rig.shake(this.director.shakeAmount, this.director.shakeDuration);
        this.energy = this.director.energy;
        this.diskRate = this.director.diskRate;
        this.pull = this.director.level * 40 + this.director.fever * 55;
        this.holeDrift(this.reducedMotion ? this.stillTime : time, this.hole);
        this.uniforms.holePosition.value.copy(this.hole);
        this.updateDisk(dt);
        this.updateCamera(time, dt);
        this.stepMood(1 - Math.exp(-MOOD_EASE * dt));
        this.applyDirector();
    }

    /** Rewind every stateful layer; replaying the same events then reproduces the frame. */
    reset() {
        if (this.disposed) return;
        this.time = 0;
        this.stillTime = 0;
        this.energy = 0;
        this.pull = 0;
        this.diskTurns = 0;
        this.wakeTime = 0;
        this.diskRate = 1;
        this.roll = 0;
        this.pointer.x = 0;
        this.pointer.y = 0;
        this.rig.reset();
        this.director.reset();
        this.holeDrift(0, this.hole);
        this.uniforms.holePosition.value.copy(this.hole);
        this.updateDisk(0);
        this.updateCamera(0, 0, true);
        this.stepMood(1);
        this.applyDirector();
    }

    getDiagnostics() {
        return {
            quality: this.quality.name,
            marchSteps: this.preset.marchSteps,
            diskTurns: this.diskTurns,
            mood: this.moodName(),
            cameraDistance: this.camera ? this.camera.position.distanceTo(this.hole) / HOLE.RS_WORLD : 0,
            director: this.director.getDiagnostics(),
            matter: this.matter.getDiagnostics(),
        };
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.arcs.dispose();
        this.echoes.dispose();
        this.trails.dispose();
        this.matter.dispose();
        this.lens.geometry.dispose();
        this.lensMaterial.dispose();
        this.diskTexture.dispose();
        this.skyTexture.dispose();
        this.latticeTexture.dispose();
        this.group.removeFromParent();
        this.group.clear();
    }
}
