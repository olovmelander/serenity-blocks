/**
 * Crystal Cave — the composition root.
 *
 * Builds the cave from the authored cavern (rock, crystals, pool, air, event light),
 * frames the camera, and turns the reaction director's envelopes and cues into light:
 * which crystals a lock charges, where a fan leaves the board, which tips the lattice
 * links. Shared by the production theme and the playground, so both draw the same cave.
 *
 * It also spends how hot play runs (the director's surge: level and fever). Calm play looks
 * as it always did. Warm: the hall takes notice — the glow-worms on the vault wake, the stones'
 * resting glow lifts a little and the hum's standing bands begin to climb, faster as it heats,
 * while the colours deepen and the iris closes. Hot: the lattice starts to link the great tips,
 * chain or not, and the lamps' halos in the damp air hold back so the dark between the stones
 * stays dark. Fever: the hall sings — a chorus of waves keeps every stone ringing between clears,
 * the heart at the far end beats with light, glitter falls from the vault, the lattice
 * completes and the view leans into the hall. When the hands rest it breathes back to the
 * quiet cave.
 */
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { CLEAR_CAUSTIC } from './crystal-cave-caustics.js';
import { createCaveLightSteps } from './crystal-cave-light.js';
import { createGemField } from './crystal-cave-gems.js';
import { createCaveShards } from './crystal-cave-shards.js';
import { createCaveRock } from './crystal-cave-rock.js';
import { createCavePool } from './crystal-cave-water.js';
import { createCaveAir } from './crystal-cave-air.js';
import { CRYSTAL_CAVE_AIR, createCaveAirLight, planAtmosphereLamps } from './crystal-cave-atmosphere.js';
import { SPARK_KIND, createCaveEffects } from './crystal-cave-effects.js';
import { CRYSTAL_CAVE_STAGE_DEPTH, CrystalCaveStage } from './crystal-cave-stage.js';
import { CRYSTAL_CAVE_WAVE_SPEED } from './crystal-cave-reactions.js';
import { resolveCrystalCaveQuality } from './crystal-cave-quality.js';
import { applyCameraBreath, easedMotion } from '../shared/camera-breath.js';
import { drainSteps } from '../shared/build-steps.js';
import { easeStep, nearestStep } from '../shared/mood-clock.js';
import { flashScale } from '../../utils/photosensitivity.js';
import {
    CRYSTAL_CAVE_HOURS, CRYSTAL_CAVE_HOUR_FOLLOW, crystalCaveHourAt, crystalCaveHourDrift, crystalCaveHourName,
} from './crystal-cave-hours.js';
import {
    CRYSTAL_CAVE_VEINS, crystalCaveVeinAt, crystalCaveVeinDrift, crystalCaveVeinName,
} from './crystal-cave-veins.js';

const FAMILIES = 5;
const GROW_SECONDS = 1.15;
const MAX_ACTIONS = 128;
/** The rock's resting gains (crystal-cave-rock.js); play raises them from here. */
const ROCK_GAIN = 0.85;
const SKY_GAIN = 2.4;
const POOL_GAIN = 0.22;
/** The cave air's resting thickness (crystal-cave-light.js); the hour scales it. */
const HAZE_DENSITY = 0.0105;
/** The hum's bands climb this fast at rest (radians per second). */
const HUM_SPEED = 3.2;
/** Seconds a broken chain's lattice takes to let go of its links, newest first. */
const LATTICE_LET_GO = 1.3;
/** Glitter falling from the vault per second at the height of a fever. */
const GLITTER_RATE = 28;
/** The most light the waves in flight carry together (one strong wave is about 1). */
const WAVE_LIGHT = 1.15;
// Patches of open water below the turquoise fan, amber spars, rose island,
// sapphire chandelier and amethyst shore in the authored hall (x, z, family).
const POOL_LIGHT_SITES = [[-9, 3, 0], [8, -4, 4], [10, -46, 3], [-12, -25, 2], [9, 7, 1]];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const smooth01 = (value) => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
};

/** World position of a point on a crystal's axis: 0 = root, 1 = apex. */
function alongCrystal(crystal, fraction, target = new THREE.Vector3()) {
    const reach = (crystal.height + crystal.tip) * fraction;
    const apex = Math.max(0, fraction * 2 - 1);
    target.set((crystal.apexX ?? 0) * crystal.radius * apex, reach, (crystal.apexZ ?? 0) * crystal.depth * apex);
    target.applyQuaternion(new THREE.Quaternion(crystal.qx, crystal.qy, crystal.qz, crystal.qw));
    return target.set(target.x + crystal.x, target.y + crystal.y, target.z + crystal.z);
}

export class CrystalCaveWorld {
    /**
     * @param {object} options
     * @param {boolean} [options.build=true] false: the owner builds it, by build() or in steps
     *   (buildSteps(), the theme breathing between them: shared/build-steps.js)
     */
    constructor({
        scene, camera, assets, quality = 'High', build = true,
    }) {
        if (!scene?.add) throw new TypeError('CrystalCaveWorld requires a Three.js scene');
        if (!assets?.geometry) throw new TypeError('CrystalCaveWorld requires the loaded cavern');
        this.scene = scene;
        this.camera = camera;
        this.assets = assets;
        this.quality = resolveCrystalCaveQuality(quality);
        this.poolLevel = assets.meta.poolLevel;
        this.time = 0;
        this.seed = 90210;
        this.disposed = false;
        // The hour above the cave (crystal-cave-hours.js): the clock turns it, and every level is
        // one hour on. `hourStep` is the levels' share, eased toward `level - 1` the short way
        // round. A reset (a new session, a seek) keeps them: the run's level is the theme's. The
        // stones' vein (crystal-cave-veins.js) turns on its own clock the same way.
        this.level = 1;
        this.hourStep = 0;
        this.hour = crystalCaveHourAt(0);
        this.veinStep = 0;
        this.vein = crystalCaveVeinAt(0);
        this.group = new THREE.Group();
        this.group.name = 'Crystal Cave';
        scene.add(this.group);
        if (build) this.build();
    }

    random() {
        this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
        return this.seed / 4294967296;
    }

    build() {
        return drainSteps(this.buildSteps());
    }

    /**
     * The build as steps (the theme breathes between them: shared/build-steps.js), the same work
     * in the same order. Built in one task in the constructor, with the light's noise bake, it held
     * the first-visit switch's worst frame at 49 ms (the world 27 ms of it, 2026-10-31).
     */
    * buildSteps() {
        const { preset } = this.quality;
        const { assets } = this;
        this.light = yield* createCaveLightSteps();
        yield 'light';
        this.rock = createCaveRock({
            light: this.light,
            geometry: assets.geometry,
            lightScale: assets.meta.lightScale,
            poolLevel: this.poolLevel,
            relief: preset.relief,
            caustics: assets.caustics,
        });
        this.group.add(this.rock.mesh);

        // Small crystals thin out on the lower tiers; everything of size always stays.
        // Drawn nearest first: clusters overlap heavily, and the depth test then spares the
        // traced shader every stone that is hidden behind another.
        const [eyeX, eyeY, eyeZ] = assets.meta.camera.eye;
        const range = (crystal) => Math.hypot(crystal.x - eyeX, crystal.y - eyeY, crystal.z - eyeZ);
        this.crystals = assets.crystals
            .filter((crystal) => crystal.group > 0 || crystal.height >= 2.2 || crystal.seed < preset.druzy)
            .sort((first, second) => range(first) - range(second));
        this.gems = createGemField({
            light: this.light,
            capacity: this.crystals.length,
            bounces: preset.bounces,
            dispersion: preset.dispersion,
            inclusions: preset.inclusions,
            seeThrough: preset.refraction,
        });
        this.gems.setCrystals(this.crystals.map((crystal) => ({ ...crystal, growth: crystal.group === 0 ? 1 : 0 })));
        this.group.add(this.gems.mesh);
        this.shards = createCaveShards({ light: this.light, quality: this.quality.name });
        this.group.add(this.shards.mesh);
        yield 'rock and gems';

        // The light in the air: the post gathers it along the view, the pool along its mirror.
        this.shaftLevel = uniform(1);
        this.airLight = createCaveAirLight({
            light: this.light,
            lamps: this.getAtmosphereLamps(),
            poolLevel: this.poolLevel,
            skylight: assets.meta.skylight,
            shaft: this.shaftLevel,
        });

        // The chimney's light: where it enters and where it meets the water (a back-to-back
        // pours light down it).
        const sky = assets.meta.skylight;
        this.skyTop = new THREE.Vector3(...sky.position);
        this.skyFoot = new THREE.Vector3(...sky.target);
        this.skyAxis = this.skyFoot.clone().sub(this.skyTop);
        this.skyLength = this.skyAxis.length();
        this.skyAxis.normalize();
        this.skySpread = Math.tan(sky.angle * 0.5);

        this.pool = createCavePool({
            light: this.light,
            scene: this.scene,
            poolLevel: this.poolLevel,
            reflectionScale: preset.reflectionScale,
            caustics: assets.caustics,
            reflectionAtlas: assets.poolReflection,
            eye: assets.meta.camera.eye,
            refraction: preset.refraction,
            rings: preset.rings,
            air: this.airLight,
        });
        this.group.add(this.pool.mesh);

        this.indexCrystals();
        yield 'air light, pool and index';
        this.air = createCaveAir({
            light: this.light,
            assets: { ...assets, tips: this.tips },
            wave: this.rock.controls,
            quality: preset,
            shaft: this.shaftLevel,
        });
        this.group.add(this.air.group);

        this.effects = createCaveEffects({ light: this.light, poolLevel: this.poolLevel, quality: preset });
        this.effects.setHandlers({
            arrive: (payload) => this.onMoteArrive(payload),
            splash: (x, z, strength, tint) => this.onSplash(x, z, strength, tint),
        });
        this.group.add(this.effects.group);
        this.stage = new CrystalCaveStage(this.camera);
        this.actions = Array.from({ length: MAX_ACTIONS }, () => ({
            active: false, at: 0, kind: '', a: 0, b: 0, c: 0,
        }));
        this.tintScratch = new THREE.Color();
        this.tintHold = new THREE.Color();
        this.pointA = new THREE.Vector3();
        this.pointB = new THREE.Vector3();
        this.pointC = new THREE.Vector3();
        this.prepareCamera(this.camera.aspect || 16 / 9);
        this.reset();
        return this;
    }

    /** Lookup tables the reactions need: who can be charged, who links, who grows. */
    indexCrystals() {
        const { crystals } = this;
        const boardPoint = new THREE.Vector3(0, 2.5, 11);
        const heart = new THREE.Vector3(3, 4, -96);
        const scratch = new THREE.Vector3();
        this.fromBoard = new Float32Array(crystals.length).fill(-1);
        this.fromHeart = new Float32Array(crystals.length).fill(-1);
        this.body = crystals.map((crystal) => alongCrystal(crystal, 0.28));
        this.tipOf = crystals.map((crystal) => alongCrystal(crystal, 1));
        this.targets = Array.from({ length: FAMILIES * 2 }, () => []);
        this.anySide = [[], []];
        const big = [];
        crystals.forEach((crystal, index) => {
            if (crystal.group !== 0) return;
            scratch.set(crystal.x, crystal.y, crystal.z);
            this.fromBoard[index] = scratch.distanceTo(boardPoint) / CRYSTAL_CAVE_WAVE_SPEED;
            this.fromHeart[index] = scratch.distanceTo(heart) / CRYSTAL_CAVE_WAVE_SPEED;
            const side = crystal.x < 0 ? 0 : 1;
            if (crystal.height >= 3 && crystal.z > -48 && crystal.z < 16) {
                const entry = { index, distance: this.body[index].distanceTo(boardPoint) };
                this.targets[crystal.family * 2 + side].push(entry);
                this.anySide[side].push(entry);
            }
            if (crystal.height >= 6.5) big.push(index);
        });
        [...this.targets, ...this.anySide].forEach((list) => {
            list.sort((first, second) => first.distance - second.distance);
            list.length = Math.min(list.length, 12);
        });
        // Glints: the largest tips first, so a smaller budget keeps the heroes.
        this.tips = crystals
            .map((crystal, index) => ({ crystal, index }))
            .filter(({ crystal }) => crystal.group === 0 && crystal.height > 2.2)
            .sort((first, second) => second.crystal.radius - first.crystal.radius)
            .map(({ crystal, index }) => ({
                x: this.tipOf[index].x,
                y: this.tipOf[index].y,
                z: this.tipOf[index].z,
                size: crystal.radius,
                family: crystal.family,
                axis: this.tipOf[index].clone().sub(this.body[index]).normalize(),
            }));

        // The lattice: a tree over the big tips grown outward from the player (Prim),
        // so a longer chain reaches deeper into the cave.
        const { beams } = this.quality.preset;
        const nodes = big
            .sort((first, second) => this.tipOf[first].distanceTo(boardPoint) - this.tipOf[second].distanceTo(boardPoint))
            .slice(0, Math.max(2, beams + 1));
        this.lattice = [];
        const joined = [nodes[0]];
        const waiting = nodes.slice(1);
        while (waiting.length > 0 && joined.length > 0 && this.lattice.length < beams) {
            let best = null;
            for (const from of joined) {
                for (const to of waiting) {
                    const span = this.tipOf[from].distanceTo(this.tipOf[to]);
                    if (span < 4) continue;
                    if (!best || span < best.span) best = { from, to, span };
                }
            }
            if (!best) break;
            this.lattice.push(best);
            joined.push(best.to);
            waiting.splice(waiting.indexOf(best.to), 1);
        }

        // Sprout sites, nearest the board first: growth spreads outward over a game.
        const sites = new Map();
        crystals.forEach((crystal, index) => {
            if (crystal.group <= 0) return;
            if (!sites.has(crystal.group)) sites.set(crystal.group, []);
            sites.get(crystal.group).push(index);
        });
        this.sites = [...sites.values()]
            .map((members) => ({
                members,
                x: crystals[members[0]].x,
                z: crystals[members[0]].z,
                family: crystals[members[0]].family,
                growth: 0,
                target: 0,
            }))
            .sort((first, second) => Math.hypot(first.x, first.z - 11) - Math.hypot(second.x, second.z - 11));
        this.heartTip = new THREE.Vector3(3, 18, -96);
        this.heartIndex = -1;
        let tallest = 0;
        crystals.forEach((crystal, index) => {
            if (crystal.group === 0 && crystal.z < -85 && crystal.height > tallest) {
                tallest = crystal.height;
                this.heartIndex = index;
                this.heartTip.copy(this.tipOf[index]);
            }
        });
    }

    /** The lamps of the light in the air: the big crystals' clusters (crystal-cave-atmosphere.js). */
    getAtmosphereLamps() {
        return planAtmosphereLamps(this.crystals, alongCrystal);
    }

    /**
     * What the post's light in the air needs from the world. When the post draws the
     * skylight's shaft it claims it, and the air's mesh beam is hidden. `hour` is the hour above
     * the cave (the post rests its iris where the hour says).
     */
    getAtmosphere() {
        return {
            air: this.airLight,
            claimShaft: () => this.air.hideBeam(),
            hour: this.hour,
        };
    }

    /**
     * A new level: the day above turns one hour on and the stones one vein on, from wherever the
     * clocks have brought them. They ease there in update(); `silent` (a rebuilt world, a capture)
     * is there at once. A new run goes back to the first level's the short way round.
     */
    setLevel(level, { silent = false } = {}) {
        const wanted = Number(level);
        this.level = Number.isFinite(wanted) ? Math.max(1, Math.min(9999, Math.round(wanted))) : this.level;
        if (silent) {
            this.hourStep = nearestStep(this.hourStep, this.level - 1, CRYSTAL_CAVE_HOURS.length);
            this.veinStep = nearestStep(this.veinStep, this.level - 1, CRYSTAL_CAVE_VEINS.length);
        }
        return this.level;
    }

    /** How many hours into the day it is at `time`: the level's step and the clock's turn. */
    hourPhase(time = this.time) {
        return this.hourStep + crystalCaveHourDrift(time);
    }

    /** How many veins round the stones are at `time`: the level's step and the veins' own clock. */
    veinPhase(time = this.time) {
        return this.veinStep + crystalCaveVeinDrift(time);
    }

    /**
     * The vein the stones show at `time`, written into the families' colours: every crystal, the
     * light it throws on the rock and in the air, and every spark and beam read them. Like the
     * hour, a slow change of colour that neither reduced motion nor the effects setting holds.
     */
    applyVein(time, dt) {
        const follow = 1 - Math.exp(-Math.max(0, dt) * CRYSTAL_CAVE_HOUR_FOLLOW);
        this.veinStep = easeStep(this.veinStep, this.level - 1, follow, CRYSTAL_CAVE_VEINS.length);
        this.veinPhaseNow = this.veinPhase(time);
        const gems = crystalCaveVeinAt(this.veinPhaseNow, this.vein);
        const colours = this.light.familyColors;
        for (let family = 0; family < colours.length; family++) {
            colours[family].setRGB(gems[family][0], gems[family][1], gems[family][2]);
        }
        return gems;
    }

    /**
     * The hour above the cave at `time`, written into the cave's light: the skylight's tint and
     * strength, the stones' glow, the air. A slow change of colour is not motion: reduced motion
     * does not hold it, nor does the effects setting.
     */
    applyHour(time, dt) {
        const follow = 1 - Math.exp(-Math.max(0, dt) * CRYSTAL_CAVE_HOUR_FOLLOW);
        this.hourStep = easeStep(this.hourStep, this.level - 1, follow, CRYSTAL_CAVE_HOURS.length);
        const hour = crystalCaveHourAt(this.hourPhase(time), this.hour);
        this.hourPhaseNow = this.hourPhase(time);
        const u = this.light.uniforms;
        u.skyTint.value.setRGB(hour.sky[0], hour.sky[1], hour.sky[2]);
        u.skyLevel.value = hour.skyGain;
        u.stoneGlow.value = hour.stones;
        u.hazeColor.value.setRGB(hour.haze[0], hour.haze[1], hour.haze[2]);
        u.hazeDensity.value = HAZE_DENSITY * hour.hazeDensity;
        this.rock.controls.poolGain.value = POOL_GAIN * hour.pool;
        return hour;
    }

    prepareCamera(aspect) {
        const { camera } = this;
        if (!camera || !Number.isFinite(aspect) || aspect <= 0) return;
        const rest = this.assets.meta.camera;
        this.portrait = aspect < 0.9;
        camera.fov = this.portrait ? 72 : rest.fov;
        camera.aspect = aspect;
        camera.near = 0.2;
        camera.far = 320;
        this.eye = new THREE.Vector3(...rest.eye);
        this.aim = new THREE.Vector3(...rest.target);
        /** Into the hall: the view leans this way as play heats. */
        this.forward = this.aim.clone().sub(this.eye).normalize();
        camera.position.copy(this.eye);
        camera.lookAt(this.aim);
        camera.updateProjectionMatrix();
        this.stage?.refresh();
    }

    setBoard(rect) {
        this.stage.setBoard(rect);
    }

    schedule(delay, kind, a = 0, b = 0, c = 0) {
        let slot = this.actions.find((action) => !action.active);
        if (!slot) {
            // Every slot is waiting: the soonest plays now, a moment early, and makes room.
            slot = this.actions.reduce((soonest, action) => (action.at < soonest.at ? action : soonest));
            slot.active = false;
            this.runAction(slot);
        }
        slot.active = true;
        slot.at = this.time + delay;
        slot.kind = kind;
        slot.a = a;
        slot.b = b;
        slot.c = c;
    }

    familyTint(family, target = this.tintScratch) {
        return target.copy(this.light.familyColors[clamp(Math.round(family), 0, FAMILIES - 1)]);
    }

    /** A mote reached its crystal: the stone rings, and its tip flashes when the light gets there. */
    onMoteArrive(index) {
        if (!(index >= 0)) return;
        const crystal = this.crystals[index];
        this.gems.pulse(index, this.time, 1.15, this.time);
        this.effects.spark(SPARK_KIND.flare, this.body[index], this.pointC.set(0, 0, 0), this.familyTint(crystal.family), {
            life: 0.5, size: crystal.radius * 2.4, strength: 0.9,
        });
        this.schedule(0.5, 'tip', index);
    }

    onSplash(x, z, strength, tint) {
        // A handful of sparks may land together; one ring is enough for each patch of water.
        if (this.time - this.lastSplash < 0.07) return;
        this.lastSplash = this.time;
        this.pool.ring(x, z, this.time, clamp(strength * 2.2, 0.12, 0.5), tint);
    }

    burst(origin, count, speed, tint, options = {}) {
        for (let index = 0; index < count; index += 1) {
            const angle = this.random() * Math.PI * 2;
            const lift = this.random();
            this.pointC.set(
                Math.cos(angle) * speed * (0.4 + this.random() * 0.8) + (options.push ?? 0),
                (0.3 + lift * 1.3) * speed * (options.rise ?? 1),
                Math.sin(angle) * speed * (0.3 + this.random() * 0.5) - speed * 0.35,
            );
            this.effects.spark(SPARK_KIND.burst, origin, this.pointC, tint, {
                life: 0.8 + this.random() * 0.9,
                size: 0.09 + this.random() * 0.13,
                strength: options.strength ?? 0.9,
                gravity: options.gravity ?? 5.5,
                drag: 1.3,
                phase: this.random() * 6.28,
                star: index % 5 === 0 ? 1 : 0,
            });
        }
    }

    shower(count) {
        for (let index = 0; index < count; index += 1) {
            this.pointA.set((this.random() - 0.5) * 62, 14 + this.random() * 9, 6 - this.random() * 44);
            this.pointC.set(0, -1.4 - this.random() * 1.6, 0);
            this.effects.spark(SPARK_KIND.fall, this.pointA, this.pointC, this.familyTint(Math.floor(this.random() * FAMILIES)), {
                life: 3.4 + this.random() * 2.4,
                size: 0.07 + this.random() * 0.1,
                strength: 0.95,
                gravity: 0.9,
                drag: 0.55,
                phase: this.random() * 6.28,
                star: index % 4 === 0 ? 1 : 0,
            });
        }
    }

    /** Reserve the space under the score for the right rosette on short screens. */
    bankSpan(side, pattern) {
        const { board, tanH, tanV } = this.stage;
        const outside = side < 0 ? board.x0 : 1 - board.x1;
        if (outside < 0.045) return 0;
        const clearance = board.y1 - this.stage.scoreBottom - 0.05;
        let limit = 12.6;
        if (pattern === 'crown' && side > 0 && this.stage.scoreBottom > 0) {
            limit = CRYSTAL_CAVE_STAGE_DEPTH * 2 * tanV * clamp(clearance, 0.2, 0.63);
        }
        return Math.min(limit, outside * CRYSTAL_CAVE_STAGE_DEPTH * 2 * tanH * 0.9);
    }

    crownRoot(side, span, target) {
        const { stage } = this;
        const strip = side < 0 ? stage.board.x0 : 1 - stage.board.x1;
        const margin = 0.5 * (strip - span / (2 * stage.tanH * CRYSTAL_CAVE_STAGE_DEPTH));
        return stage.edge(side, 0.015, CRYSTAL_CAVE_STAGE_DEPTH, target, -margin);
    }

    /** Fit a shaft or splay to the visible strip beside this card, including portrait. */
    bankCaustic(side, row, pattern, strength, hue, reach = 1) {
        const { stage } = this;
        const depth = CRYSTAL_CAVE_STAGE_DEPTH;
        const span = this.bankSpan(side, pattern) * reach;
        if (!span) return;
        const wheel = pattern === 'spin' || pattern === 'mini' || pattern === 'crown';
        let height = wheel ? span : Math.min(Math.max(span, 5), depth * stage.tanV);
        if (pattern === 'drop') height = 2.6 + strength * 4;
        const root = pattern === 'crown' ? this.crownRoot(side, span, this.pointB)
            : stage.edge(side, row, depth, this.pointB);
        this.effects.caustic(root, side, pattern, span, height, strength, this.time, hue);
    }

    /** Turn one cue from the director into light. */
    perform(cue, frame) {
        const { effects, stage } = this;
        // A resting stage can be several dozen screen pixels off the card after the camera
        // drifts. Use the pose that drew the board's last frame when the first cue arrives.
        if (this.stageAt !== this.time) {
            stage.refresh();
            this.stageAt = this.time;
        }
        if (cue.type === 'lock') {
            const tint = cue.tinted ? this.tintScratch.setRGB(cue.tint[0], cue.tint[1], cue.tint[2], THREE.SRGBColorSpace)
                : this.familyTint(cue.family);
            const lockTint = this.tintHold.copy(tint);
            const side = cue.side < 0 ? 0 : 1;
            const edge = stage.edge(cue.side, cue.row, CRYSTAL_CAVE_STAGE_DEPTH, this.pointA);
            let pool = this.targets[cue.family * 2 + side];
            if (pool.length === 0) pool = this.anySide[side];
            const wanted = Math.min(pool.length, 2 + Math.round(cue.strength * 2.5));
            const start = pool.length > 0 ? Math.floor(this.random() * pool.length) : 0;
            for (let pick = 0; pick < wanted; pick += 1) {
                const target = pool[(start + pick) % pool.length];
                const reach = this.body[target.index].distanceTo(edge);
                for (let twin = 0; twin < 2; twin += 1) {
                    this.pointB.copy(edge);
                    this.pointB.y += (this.random() - 0.5) * 1.4;
                    this.pointC.set(cue.side * (1 + this.random() * 3), 2.5 + this.random() * 4.5, -1 - this.random() * 3);
                    effects.mote(
                        this.pointB,
                        this.body[target.index],
                        0.34 + reach * 0.013 + this.random() * 0.16 + twin * 0.09,
                        lockTint,
                        0.36 + cue.strength * 0.2,
                        twin === 0 ? target.index : -1,
                        this.pointC,
                    );
                }
            }
            this.burst(edge, 5 + Math.round(cue.strength * 9), 3.2 + cue.strength * 3, lockTint, { push: cue.side * 2.6 });
            // A glint where the piece touched down, so the light is seen to leave the board.
            effects.spark(SPARK_KIND.flare, edge, this.pointC.set(0, 0, 0), lockTint, {
                life: 0.42, size: 1.5 + cue.strength * 1.6, star: 1,
            });
            const foot = stage.cell(cue.column, 0, CRYSTAL_CAVE_STAGE_DEPTH, this.pointB);
            this.pool.ring(foot.x, foot.z - 1.5, this.time, 0.22 + cue.strength * 0.45, lockTint);
            if (cue.hard) {
                this.bankCaustic(cue.side, cue.row, 'drop', 0.38 + cue.drop * 0.65, cue.family / FAMILIES);
                if (cue.drop > 0.3) this.shower(Math.round(5 + cue.drop * 11));
            }
        } else if (cue.type === 'wave') {
            // Each wave has its own shell (slot): waves cross side by side and none re-centres another.
            const far = cue.count > 0;
            const origin = far ? this.heartTip : stage.centre(CRYSTAL_CAVE_STAGE_DEPTH, this.pointA);
            const { waves } = this.rock.controls;
            waves[Math.abs(Math.trunc(cue.slot)) % waves.length].value.set(origin.x, origin.y, origin.z, 0);
            this.gems.pulseWave(this.time, far ? this.fromHeart : this.fromBoard, 0.5 + cue.strength * 0.7);
            const white = this.tintScratch.setRGB(0.6, 1, 0.95);
            this.pool.ring(origin.x, far ? origin.z + 6 : origin.z - 2, this.time, cue.strength * 0.76, white);
            [[-6.5, 5, 0.12], [6.5, 3, 0.16], [-8, -10, 0.42], [8.5, -13, 0.46], [0, -30, 0.86], [-4, -52, 1.3]]
                .slice(0, Math.max(2, this.pool.slots - 3))
                .forEach(([x, z, delay]) => this.schedule(far ? 1.9 - delay : delay, 'ring', x, z, cue.strength * 0.48));
        } else if (cue.type === 'clear') {
            // Each wave of a cascade fans wider, throws more light and burns in the next colour.
            const deep = Math.max(0, (cue.count || 1) - 1);
            if (deep === 0) this.fanHue = this.random();
            for (const side of [-1, 1]) {
                const edge = stage.edge(side, cue.row, CRYSTAL_CAVE_STAGE_DEPTH, this.pointA);
                const hue = this.fanHue + deep * 0.17 + side * 0.04;
                const reach = Math.min(1, 0.55 + cue.lines * 0.11 + deep * 0.055);
                this.bankCaustic(side, cue.row, CLEAR_CAUSTIC[cue.lines], cue.strength, hue, reach);
                this.burst(
                    edge,
                    3 + cue.lines * 2 + deep * 2,
                    4 + cue.lines + deep * 0.8,
                    this.familyTint(Math.floor(this.random() * FAMILIES)),
                    { push: side * (4.5 + deep), strength: 1 },
                );
                if (cue.lines >= 4) {
                    this.schedule(0.39, 'fan', side, clamp(cue.row + 0.075, 0, 1), cue.strength * 0.64);
                }
            }
        } else if (cue.type === 'grow') {
            let wanted = cue.count;
            for (const site of this.sites) {
                if (wanted === 0) break;
                if (site.target === 1) continue;
                site.target = 1;
                wanted -= 1;
                this.schedule((cue.count - wanted - 1) * 0.16, 'sprout', this.sites.indexOf(site));
            }
            // A full shore answers with light instead.
            for (; wanted > 0 && this.sites.length > 0; wanted -= 1) {
                this.schedule(wanted * 0.12, 'sprout', Math.floor(this.random() * this.sites.length));
            }
        } else if (cue.type === 'shower') {
            const batch = Math.round(this.quality.preset.sparks * 0.07);
            for (let wave = 0; wave < 4; wave += 1) this.schedule(wave * 0.22, 'shower', batch);
        } else if (cue.type === 'combo') {
            const lit = Math.min(this.lattice.length, Math.ceil(frame.lattice * this.lattice.length + 0.5));
            for (let index = 0; index < lit; index += 1) {
                const link = this.lattice[index];
                this.gems.pulse(link.from, this.time, 0.9, this.time);
                this.gems.pulse(link.to, this.time + 0.12, 0.9, this.time);
            }
            const newest = this.lattice[Math.max(0, lit - 1)];
            if (newest) {
                this.burst(this.tipOf[newest.to], 8, 2.6, this.familyTint(this.crystals[newest.to].family), { gravity: 2.2 });
                this.effects.spark(
                    SPARK_KIND.flare,
                    this.tipOf[newest.to],
                    this.pointC.set(0, 0, 0),
                    this.familyTint(this.crystals[newest.to].family),
                    { life: 0.7, size: 3.4, star: 1 },
                );
            }
            this.pool.ring(
                cue.count % 2 === 0 ? -7 : 7,
                2 - (cue.count % 5) * 4,
                this.time,
                0.25 + cue.strength * 0.3,
                this.familyTint(cue.count % FAMILIES),
            );
        } else if (cue.type === 'spin') {
            // A full wheel for a twist that cleared, a small turn of light for one that did not.
            const scale = clamp(cue.strength / 0.8, 0.35, 1.5);
            const outside = cue.side < 0 ? stage.board.x0 : 1 - stage.board.x1;
            const mini = cue.strength < 0.6;
            const reach = mini ? 0.39 : 0.57;
            const span = this.bankSpan(cue.side, 'spin') * reach;
            const inset = -span / (4 * stage.tanH * CRYSTAL_CAVE_STAGE_DEPTH);
            const edge = stage.edge(cue.side, clamp(cue.row, 0.20, 0.78), CRYSTAL_CAVE_STAGE_DEPTH, this.pointA, inset);
            const radius = Math.min(2.2, outside * stage.tanH * CRYSTAL_CAVE_STAGE_DEPTH * 0.40) * scale;
            const tint = this.tintHold.copy(this.familyTint(cue.family));
            effects.spiral(edge, radius, cue.side, tint, mini);
            effects.spark(SPARK_KIND.flare, edge, this.pointC.set(0, 0, 0), tint, {
                life: 0.9, size: 2.1 * scale, star: 1,
            });
            this.pool.ring(edge.x, edge.z - 2, this.time, 0.8 * scale, tint);
            this.bankCaustic(
                cue.side,
                clamp(cue.row, 0.2, 0.78),
                mini ? 'mini' : 'spin',
                cue.strength,
                cue.family / FAMILIES,
                reach,
            );
        } else if (cue.type === 'release') {
            // The chain broke: its lattice lets go link by link (holdLattice).
            this.releasedAt = this.time;
        } else if (cue.type === 'skyfall') {
            // Back-to-back: the skylight opens (the shaft and the stone it lights brighten) and its
            // light comes down the chimney and across the water to both sides of the board — more
            // of it, and in every mineral's colour, for each difficult clear in a row. It leaves
            // the shaft where the shaft is seen, between the water and the vault.
            const run = Math.max(1, cue.count);
            for (const side of [-1, 1]) this.bankCaustic(side, 0.29, 'skyfall', cue.strength, 0.53 + run * 0.06);
            const count = Math.round(8 + cue.strength * 6 + run * 4);
            for (let index = 0; index < count; index += 1) {
                this.skyAt(this.poolLevel + 2 + this.random() * 24, this.pointA);
                const side = index % 2 === 0 ? -1 : 1;
                const edge = stage.edge(side, 0.2 + this.random() * 0.65, CRYSTAL_CAVE_STAGE_DEPTH, this.pointB);
                this.pointC.set(side * 3 + (this.random() - 0.5) * 6, 5 + this.random() * 7, 3);
                const tint = run >= 2 && index % 3 !== 0
                    ? this.familyTint(index % FAMILIES) : this.tintScratch.setRGB(1, 0.9, 0.72);
                const seconds = 1.2 + this.random() * 0.6 + index * 0.025;
                effects.mote(this.pointA, edge, seconds, tint, 0.5 + run * 0.06, -1, this.pointC);
            }
            // The light breaks in low on the shaft, where it is seen, and the water takes it.
            const sky = this.tintScratch.setRGB(0.8, 0.92, 1);
            const breaks = this.skyAt(this.poolLevel + 12, this.pointB);
            effects.spark(SPARK_KIND.flare, breaks, this.pointC.set(0, 0, 0), sky, {
                life: 1.4, size: 6 + run * 2.5, strength: 0.75, star: 1,
            });
            this.pool.ring(this.skyFoot.x, this.skyFoot.z, this.time, 0.7 + run * 0.15, sky);
            // The lattice answers: every linked stone rings with it.
            this.lattice.forEach((link, index) => {
                this.gems.pulse(link.to, this.time + 0.2 + index * 0.03, 0.8 + run * 0.1, this.time);
            });
        } else if (cue.type === 'crown') {
            for (const side of [-1, 1]) {
                this.bankCaustic(side, 0.015, 'crown', 1.35, 0.07 + side * 0.04);
                this.schedule(0.57, 'corona', side);
            }
            // A perfect clear: every grown crystal rings in turn, nearest the board first, and
            // every stone the lattice links rings with them.
            let order = 0;
            this.sites.forEach((site, index) => {
                if (site.target !== 1) return;
                this.schedule(0.12 + order * 0.05, 'chime', index);
                order += 1;
            });
            this.lattice.forEach((link, index) => {
                this.gems.pulse(link.from, this.time + 0.1 + index * 0.04, 1.3, this.time);
                this.gems.pulse(link.to, this.time + 0.14 + index * 0.04, 1.3, this.time);
            });
        } else if (cue.type === 'heart') {
            const tint = this.tintHold.copy(this.familyTint(4));
            effects.spark(SPARK_KIND.flare, this.heartTip, this.pointC.set(0, 0, 0), tint, {
                life: 1.6, size: 14 * cue.strength + 6, star: 1,
            });
            this.pointA.copy(this.heartTip);
            this.burst(this.pointA, Math.round(16 + cue.strength * 22), 7, tint, { gravity: 2.5, rise: 1.4 });
        } else if (cue.type === 'levelChimes') {
            for (const side of [-1, 1]) this.bankCaustic(side, 0.12, 'chimes', 0.85, this.level * 0.2);
            for (let family = 0; family < FAMILIES; family += 1) {
                this.schedule(0.14 + family * 0.21, 'chord', (this.level + family) % FAMILIES, (this.level + family) % 2);
            }
        } else if (cue.type === 'wither') {
            // A pending shower or a comet arrival would relight the banks after the game ended.
            this.actions.forEach((action) => { action.active = false; });
            this.effects.settle();
            for (const side of [-1, 1]) this.bankCaustic(side, 0.28, 'farewell', 0.47, 0.53);
            this.sites.forEach((site) => { site.target = 0; });
            this.linksHeld = 0;
            this.latticePeak = 0;
            this.lattice.forEach((_link, index) => this.effects.setBeamTarget(index, 0));
        }
    }

    runAction(action) {
        if (action.kind === 'tip') {
            const crystal = this.crystals[action.a];
            this.effects.spark(SPARK_KIND.flare, this.tipOf[action.a], this.pointC.set(0, 0, 0), this.familyTint(crystal.family), {
                life: 0.55, size: crystal.radius * 3.2 + 0.5, strength: 1, star: 1,
            });
        } else if (action.kind === 'ring') {
            this.pool.ring(action.a, action.b, this.time, action.c, this.tintScratch.setRGB(0.55, 1, 0.94));
        } else if (action.kind === 'fan') {
            this.bankCaustic(action.a, action.b, 'double', action.c, this.fanHue + 0.14, 0.87);
        } else if (action.kind === 'corona') {
            const side = action.a;
            const span = this.bankSpan(side, 'crown');
            if (!span) return;
            const centre = this.crownRoot(side, span, this.pointA);
            centre.addScaledVector(this.stage.right, side * span * 0.5).addScaledVector(this.stage.up, span * 0.54);
            const tint = this.tintHold.setRGB(1, 0.78, 0.38);
            this.effects.spiral(centre, span * 0.37, side, tint, false);
            this.effects.spark(SPARK_KIND.flare, centre, this.pointC.set(0, 0, 0), tint, {
                life: 1.7, size: span * 0.47, strength: 0.83, star: 1,
            });
            this.pool.ring(centre.x, centre.z - 2, this.time, 0.91, tint);
        } else if (action.kind === 'shower') {
            this.shower(action.a);
        } else if (action.kind === 'sprout') {
            const site = this.sites[action.a];
            if (!site) return;
            const tint = this.tintHold.copy(this.familyTint(site.family));
            this.pointA.set(site.x, this.poolLevel + 0.6, site.z);
            this.burst(this.pointA, 9, 3.4, tint, { gravity: 3, rise: 1.5 });
            this.pool.ring(site.x * 0.86, site.z, this.time, 0.42, tint);
            site.members.forEach((index, order) => this.gems.pulse(index, this.time + order * 0.07, 1.2, this.time));
        } else if (action.kind === 'chord') {
            // A new level sounds five minerals in succession. Light rises out of each crystal's
            // reflection, meets its tip and rings the stone. Prefer specimens visible beside the card.
            const candidates = this.targets[action.a * 2 + action.b];
            if (!candidates.length) return;
            let best = null;
            let nearest = Infinity;
            const bank = action.b ? (1 + this.stage.board.x1) * 0.5 : this.stage.board.x0 * 0.5;
            for (const candidate of candidates) {
                const tip = this.tipOf[candidate.index];
                this.pointA.copy(tip).project(this.camera);
                const score = Math.abs(this.pointA.x * 0.5 + 0.5 - bank)
                    + Math.max(0, Math.abs(this.pointA.y) - 0.65);
                if (score < nearest) { best = candidate; nearest = score; }
            }
            if (!best) return;
            const tip = this.tipOf[best.index];
            this.pointA.set(tip.x * 0.8, this.poolLevel + 0.18, tip.z + 0.9);
            this.pointC.set(action.b ? 0.9 : -0.9, 2.1, 1.2);
            const tint = this.familyTint(action.a);
            this.pool.ring(this.pointA.x, this.pointA.z, this.time, 0.66, tint);
            this.effects.mote(this.pointA, tip, 0.86, tint, 0.48, best.index, this.pointC);
        } else if (action.kind === 'chime') {
            const site = this.sites[action.a];
            if (!site) return;
            site.members.forEach((index, order) => this.gems.pulse(index, this.time + order * 0.05, 1.5, this.time));
            this.pointA.set(site.x, this.poolLevel + 1.4, site.z);
            this.effects.spark(SPARK_KIND.flare, this.pointA, this.pointC.set(0, 0, 0), this.familyTint(site.family), {
                life: 0.8, size: 2.6, strength: 0.8, star: 1,
            });
        }
    }

    /** The point on the skylight's axis at a height (world y), in `target`. */
    skyAt(height, target) {
        const fall = clamp((this.skyTop.y - height) / (this.skyTop.y - this.skyFoot.y), 0, 1);
        return target.copy(this.skyTop).addScaledVector(this.skyAxis, fall * this.skyLength);
    }

    /** One grain of the glitter a fever shakes from the vault. */
    glitter() {
        this.glitterCount = (this.glitterCount + 1) % 4;
        this.pointA.set((this.random() - 0.5) * 62, 14 + this.random() * 9, 6 - this.random() * 60);
        this.pointC.set(0, -1.2 - this.random() * 1.4, 0);
        const tint = this.familyTint(Math.floor(this.random() * FAMILIES));
        this.effects.spark(SPARK_KIND.fall, this.pointA, this.pointC, tint, {
            life: 3.6 + this.random() * 2.2,
            size: 0.07 + this.random() * 0.1,
            strength: 0.9,
            gravity: 0.8,
            drag: 0.55,
            phase: this.random() * 6.28,
            star: this.glitterCount === 0 ? 1 : 0,
        });
    }

    /** A link of the lattice lets go: its beam falls as a line of sparks. */
    dropLink(index) {
        const link = this.lattice[index];
        if (!link || this.effects.beamLevelOf(index) < 0.15) return;
        for (let step = 0; step < 5; step += 1) {
            this.pointA.copy(this.tipOf[link.from]).lerp(this.tipOf[link.to], (step + this.random()) / 5);
            this.pointC.set((this.random() - 0.5) * 1.5, this.random() * 1.2, (this.random() - 0.5) * 1.5);
            const tint = this.familyTint(this.crystals[link.to].family);
            this.effects.spark(SPARK_KIND.fall, this.pointA, this.pointC, tint, {
                life: 2 + this.random() * 1.6,
                size: 0.1 + this.random() * 0.09,
                gravity: 2.6,
                drag: 0.7,
                phase: this.random() * 6.28,
            });
        }
    }

    /**
     * The lattice holds every link the chain has earned for as long as the chain lives (resting
     * hands dim it, they do not break it); when it breaks the links let go one by one, newest
     * first, each falling as a line of sparks. Hot play links the hall too, chain or not: the
     * first links wake dimly as the heat passes hot, and a fever completes the lattice.
     */
    holdLattice(frame, dt) {
        const count = this.lattice.length;
        this.latticePeak = frame.combo >= 2 ? Math.max(this.latticePeak, frame.lattice) : 0;
        const chained = frame.combo >= 2 ? Math.min(count, Math.ceil(this.latticePeak * count + 0.5)) : 0;
        const { level, fever } = this.heat;
        // A broken chain is felt: the links the heat holds stay quiet a few seconds after it.
        const quiet = smooth01((this.time - this.releasedAt - 2.5) / 2);
        const heated = Math.floor(count * (smooth01((level - 0.5) / 0.35) * 0.35 + fever * 0.45) * quiet);
        const earned = Math.max(chained, heated);
        if (earned >= this.linksHeld) {
            this.linksHeld = earned;
        } else if (dt > 0) {
            const before = Math.ceil(this.linksHeld - 1e-6);
            this.linksHeld = Math.max(earned, this.linksHeld - dt * Math.max(3, count / LATTICE_LET_GO));
            for (let index = Math.ceil(this.linksHeld - 1e-6); index < before; index += 1) this.dropLink(index);
        }
        const lit = Math.ceil(this.linksHeld - 1e-6);
        // A chain's links burn full; links the heat alone woke burn softer until the fever.
        const chainedLevel = Math.min(1, 0.5 + frame.lattice * 0.5 + fever * 0.2);
        const heatedLevel = 0.32 + fever * 0.45;
        this.lattice.forEach((_link, index) => {
            let target = 0;
            if (index < chained) target = chainedLevel;
            else if (index < lit) target = heatedLevel;
            this.effects.setBeamTarget(index, target);
        });
    }

    /**
     * @param {number} time simulation seconds
     * @param {number} dt
     * @param {object} [director] the reaction director; its cues are consumed here
     * @param {{x:number,y:number}} [pointer] smoothed pointer, -1..1
     */
    update(time, dt = 0, director = null, pointer = null) {
        if (this.disposed || !Number.isFinite(time) || !Number.isFinite(dt)) return;
        this.time = time;
        // Reduced motion (Settings or the system): the camera eases to rest, flashes soften and
        // sparks stop shimmering.
        this.motionState ??= {};
        const motion = easedMotion(this.motionState, dt);
        this.effects?.setFlicker?.(motion);
        const u = this.light.uniforms;
        u.time.value = time;
        u.motion.value = motion;
        u.flashScale.value = flashScale();
        const hour = this.applyHour(time, dt);
        this.applyVein(time, dt);
        // Independently of the hour and vein, a sloping band of light catches the
        // hanging stones, then the banks and finally the pool. Let its hue crossfade
        // between minerals without changing the pieces or their family assignments.
        const turn = Math.max(0, time) / 17;
        const source = Math.floor(turn) % FAMILIES;
        u.sheetTint.value.copy(this.light.familyColors[source])
            .lerp(this.light.familyColors[(source + 1) % FAMILIES], smooth01(turn % 1));
        u.sheet.value.set(
            0.53 * Math.cos(time * 0.109) * motion,
            0.84,
            0.21,
            -3.4 + (Math.sin(time * 0.236 - 1.4) * 9 + Math.cos(time * 0.093) * 3) * motion,
        );
        // This sweep has its own clock, so the same day and vein can illuminate
        // different banks. It moves slowly through the patch, fading before changing bank.
        const passage = (Math.max(time, 0) + 5) / 23;
        const phase = passage % 1;
        const [poolX, poolZ, poolFamily] = POOL_LIGHT_SITES[Math.floor(passage) % POOL_LIGHT_SITES.length];
        const focus = Math.sin(phase * Math.PI) ** 2;
        u.poolFocus.value.set(
            poolX + (phase - 0.5) * 7,
            poolZ + Math.sin(phase * Math.PI * 2) * 2.5,
            focus * (0.48 + hour.skyGain * 0.62),
        );
        u.focusTint.value.copy(this.light.familyColors[poolFamily]);
        const frame = director?.getFrame?.() ?? null;
        const { heat } = this;
        if (!frame) {
            // No director: the hall at rest, in this hour's light.
            this.rock.controls.gain.value = ROCK_GAIN * hour.stones;
            this.rock.controls.skyGain.value = SKY_GAIN * hour.skyGain;
            this.air.controls.worms.value = hour.worms;
            this.air.controls.shaft.value = hour.skyGain;
        }
        if (frame) {
            heat.level = Number.isFinite(frame.level) ? frame.level : 0;
            heat.fever = Number.isFinite(frame.fever) ? frame.fever : 0;
            heat.punch = Number.isFinite(frame.punch) ? frame.punch : 0;
            heat.warm = smooth01((heat.level - 0.15) / 0.6);
            const { warm, fever } = heat;
            // Momentary flares are frame-wide light: Reduce flashing keeps a trace of them (ADR-0021).
            const flashes = u.flashScale.value;
            const skylight = Number.isFinite(frame.skylight) ? frame.skylight : 0;
            u.energy.value = frame.energy;
            u.resonance.value = frame.resonance;
            // Reduced motion keeps the board's light as a softer pulse.
            u.flash.value = frame.flash * (0.5 + 0.5 * motion) * flashScale();
            u.flashColor.value.setRGB(frame.flashColor[0], frame.flashColor[1], frame.flashColor[2], THREE.SRGBColorSpace);
            for (let family = 0; family < FAMILIES; family += 1) u.familyLevel.array[family] = frame.familyLevel[family];
            // The hall leans in as play heats: the stone takes more of the crystals' light, the
            // glow-worms wake, the skylight opens, the lamps in the damp air burn brighter.
            const { controls } = this.rock;
            // (The hour above the cave sets where each rests: the stones' share, the skylight's, the
            // glow-worms' waking.)
            controls.gain.value = ROCK_GAIN * hour.stones * (1 + warm * 0.03 + fever * 0.05);
            controls.skyGain.value = SKY_GAIN * hour.skyGain * (1 + fever * 0.12 + skylight * 0.5 * flashes);
            this.air.controls.worms.value = frame.worms * 1.6 + warm * 0.4 + fever * 0.75 - frame.dim * 0.4
                + hour.worms;
            const opened = (frame.shaft * 1.3 + skylight * 1.1) * flashes + warm * 0.05 + fever * 0.12;
            this.air.controls.shaft.value = (hour.skyGain + opened) * (1 - frame.dim * 0.6);
            // The lamps' halos in the damp air are what would turn the hall milky: they hold back
            // as the stones' own light rises, so the air stays dark between the crystals.
            this.airLight.uniforms.gain.value = CRYSTAL_CAVE_AIR.lampGain * (1 - warm * 0.2 - fever * 0.15);
            for (let index = 0; index < director.cueCount; index += 1) this.perform(director.cues[index], frame);
            director.clearCues();
            // Every wave in flight has its own shell in the stone and the air. Together they carry
            // no more light than about one strong wave: a cascade fills the hall with rings, it
            // does not wash the rock out.
            const waves = frame.waves ?? [frame.wave];
            let carried = 0;
            controls.waves.forEach((_shell, slot) => {
                if (waves[slot]?.active) carried += waves[slot].strength;
            });
            const share = carried > WAVE_LIGHT ? WAVE_LIGHT / carried : 1;
            controls.waves.forEach((shell, slot) => {
                const view = waves[slot];
                shell.value.w = view?.active ? view.radius : -100;
                controls.waveStrengths.value.setComponent(slot, view?.active ? view.strength * share : 0);
            });
            this.holdLattice(frame, dt);
            // A fever lights the far end of the hall: the heart beats with light, and glitter
            // falls from the vault for as long as it lasts.
            if (fever > 0.3 && time >= this.nextBeacon) {
                this.effects.spark(SPARK_KIND.flare, this.heartTip, this.pointC.set(0, 0, 0), this.familyTint(4), {
                    life: 1.5, size: 5 + fever * 9, strength: 0.45 + fever * 0.45, star: 1,
                });
                if (this.heartIndex >= 0) this.gems.pulse(this.heartIndex, time, 0.5 + fever * 0.7, time);
                this.nextBeacon = time + 1.25 - fever * 0.35;
            }
            this.trickle += dt * fever * fever * GLITTER_RATE * (0.5 + 0.5 * motion);
            while (this.trickle >= 1) {
                this.trickle -= 1;
                this.glitter();
            }
        }
        // The hum's standing bands climb faster as play heats (more so with motion allowed).
        this.humPhase = (this.humPhase + dt * (HUM_SPEED + (heat.warm * 1.6 + heat.fever * 2.6) * motion)) % 6283.1853;
        u.humPhase.value = this.humPhase;
        for (const action of this.actions) {
            if (action.active && action.at <= time) {
                action.active = false;
                this.runAction(action);
            }
        }
        // Water drips from the vault whether or not anyone is playing.
        if (this.assets.drips.count > 0 && time >= this.nextDrip) {
            const pick = Math.floor(this.random() * this.assets.drips.count);
            const [x, y, z] = [0, 1, 2].map((axis) => this.assets.drips.positions[pick * 3 + axis]);
            const fall = Math.sqrt(Math.max(0, ((y - this.poolLevel) * 2) / 9.8));
            this.pointA.set(x, y, z);
            this.pointC.set(0, -0.5, 0);
            this.effects.spark(SPARK_KIND.burst, this.pointA, this.pointC, this.tintScratch.setRGB(0.55, 0.95, 1), {
                life: fall + 0.5, size: 0.09, strength: 0.8, gravity: 9.8, drag: 0,
            });
            this.nextDrip = time + 0.9 + this.random() * 2.6;
        }
        // Sprouts grow with a little overshoot and withdraw smoothly.
        for (const site of this.sites) {
            if (site.growth === site.target) continue;
            const step = dt / (site.target > site.growth ? GROW_SECONDS : 1.6);
            site.growth = site.target > site.growth ? Math.min(1, site.growth + step) : Math.max(0, site.growth - step);
            site.members.forEach((index, order) => {
                const local = clamp(site.growth * 1.35 - order * 0.07, 0, 1);
                const eased = 1 - (1 - local) ** 3;
                this.gems.setGrowth(index, eased * (1 + 0.16 * Math.sin(local * Math.PI)));
            });
        }
        this.effects.update(dt);
        this.lattice.forEach((link, index) => {
            this.effects.aimBeam(
                index,
                this.tipOf[link.from],
                this.tipOf[link.to],
                this.light.familyColors[this.crystals[link.from].family],
                this.light.familyColors[this.crystals[link.to].family],
                index * 0.37,
            );
        });

        // A slow drift reveals the depth inside the stones.
        const { camera } = this;
        const sway = this.portrait ? 0.35 : 1;
        camera.position.set(
            this.eye.x + (Math.sin(time * 0.071) * 1.05 + (pointer?.x ?? 0) * 0.6) * sway * motion,
            this.eye.y + (Math.sin(time * 0.093 + 1.3) * 0.34 - (pointer?.y ?? 0) * 0.25) * motion,
            this.eye.z + Math.sin(time * 0.05) * 0.5 * motion,
        );
        // The view leans into the hall as play heats, and a little more on every hit.
        camera.position.addScaledVector(this.forward, (heat.warm * 0.5 + heat.fever * 0.8 + heat.punch * 0.3) * motion);
        const aimX = this.aim.x + camera.position.x * 0.22;
        camera.lookAt(aimX, this.aim.y, this.aim.z);
        // The shared breath (shared/camera-breath.js) on top of the drift above, pivoting on
        // the same aim point, on the same ease.
        const { position } = camera;
        applyCameraBreath(camera, time, {
            distance: Math.hypot(aimX - position.x, this.aim.y - position.y, this.aim.z - position.z),
            scale: motion,
        });
    }

    /** Back to the idle cave: no pulses, no sprouts, no light in flight. */
    reset() {
        this.camera.position.copy(this.eye);
        this.camera.lookAt(this.aim);
        this.stageAt = -Infinity;
        this.seed = 90210;
        this.time = 0;
        this.nextDrip = 1.5;
        this.lastSplash = -10;
        this.heat = {
            level: 0, fever: 0, punch: 0, warm: 0,
        };
        this.humPhase = 0;
        this.linksHeld = 0;
        this.latticePeak = 0;
        this.releasedAt = -Infinity;
        this.nextBeacon = 0;
        this.trickle = 0;
        this.glitterCount = 0;
        this.fanHue = 0;
        this.actions.forEach((action) => { action.active = false; });
        this.effects.reset();
        this.pool.reset();
        this.gems.clearPulses();
        this.sites.forEach((site) => {
            site.growth = 0;
            site.target = 0;
            site.members.forEach((index) => this.gems.setGrowth(index, 0));
        });
        const u = this.light.uniforms;
        u.energy.value = 0;
        u.resonance.value = 0;
        u.flash.value = 0;
        u.familyLevel.array.fill(1);
        u.humPhase.value = 0;
        const { controls } = this.rock;
        controls.waves.forEach((shell) => { shell.value.w = -100; });
        controls.waveStrengths.value.set(0, 0, 0, 0);
        controls.gain.value = ROCK_GAIN;
        controls.skyGain.value = SKY_GAIN;
        this.airLight.uniforms.gain.value = CRYSTAL_CAVE_AIR.lampGain;
        this.air.controls.worms.value = 0;
        this.air.controls.shaft.value = 1;
    }

    getDiagnostics() {
        return {
            quality: this.quality.name,
            crystals: this.gems.count,
            floatingShards: this.shards.count,
            cavernTriangles: this.assets.meta.counts?.triangles ?? 0,
            sprouts: this.sites.length,
            grown: this.sites.filter((site) => site.growth > 0.5).length,
            lattice: this.lattice.length,
            activeSparks: this.effects.activeSparks(),
            pools: { ...this.effects.counts, rings: this.pool.slots },
            air: this.air.counts,
            reflection: Boolean(this.pool.reflection),
            level: this.level,
            // The hour above the cave the light is nearest, and how far round the day it is.
            hour: crystalCaveHourName(this.hourPhaseNow ?? 0),
            hourPhase: this.hourPhaseNow ?? 0,
            // The vein the stones are nearest, and how far round the veins they are.
            vein: crystalCaveVeinName(this.veinPhaseNow ?? 0),
            veinPhase: this.veinPhaseNow ?? 0,
        };
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        // A world stopped part-way through its steps has only some of its parts.
        this.effects?.dispose();
        this.air?.dispose();
        this.pool?.dispose();
        this.gems?.dispose();
        this.shards?.dispose();
        this.rock?.dispose();
        this.light?.dispose();
        this.group.removeFromParent();
        this.group.clear();
    }
}
