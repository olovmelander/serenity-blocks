/**
 * Sakura Twilight — a moonlit cherry garden, shared by the isolated playground and both
 * player backends.
 *
 * SakuraWorld is the composition root: it decides where the trees and lanterns stand,
 * owns the light rig, the lake, the garden and the sky, frames the camera, and forwards
 * gameplay envelopes to them each frame.
 */
import * as THREE from 'three/webgpu';
import { SakuraBackdrop } from './sakura-backdrop.js';
import { SakuraCranes } from './sakura-cranes.js';
import {
    planPaperLanterns, sakuraLampList, sakuraPlacements, sakuraViewFor,
} from './sakura-composition.js';
import { SakuraForest } from './sakura-forest.js';
import { SakuraFoxes } from './sakura-foxes.js';
import { SakuraGarden } from './sakura-garden.js';
import { SakuraLight } from './sakura-light.js';
import { SakuraPetalDirector } from './sakura-petal-director.js';
import { SakuraPetals } from './sakura-petals.js';
import { sakuraTier } from './sakura-quality.js';
import { SakuraSky } from './sakura-sky.js';
import { SakuraSpirits } from './sakura-spirits.js';
import { SakuraShowpieces } from './sakura-showpieces.js';
import { SAKURA_STAGE_DEPTH, SakuraStage } from './sakura-stage.js';
import { SakuraTerrain, sakuraLand, sakuraSurfaceHeight } from './sakura-terrain.js';
import { SAKURA_UNMIRRORED_LAYER, SakuraWater } from './sakura-water.js';
import { drainSteps } from '../shared/build-steps.js';
import { easeStep, nearestStep } from '../shared/mood-clock.js';
import { SAKURA_HOURS, sakuraHourDrift, sakuraHourName } from './sakura-hours.js';
import { sakuraWeatherDrift, sakuraWeatherIndex, sakuraWeatherName } from './sakura-weather.js';

const UNMIRRORED = new RegExp(`^Sakura(${['SpringGrass', 'FallenBlossom', 'Fireflies', 'Foxfire', 'PetalFlashes',
    'MistBank', 'PetalsInTheAir', 'Splash', 'Helix', 'PetalBlizzard'].join('|')})`);
// Open water whatever the shape of the banks: straight out from the cove.
const LAKE_HEART_Z = -22;
/** How quickly the night takes a level's step, per second: most of the way in four seconds. */
const HOUR_FOLLOW = 0.6;

export class SakuraWorld {
    constructor({
        scene, camera, quality = 'High', rng = Math.random, assets, petalWorker = false, samples = 0,
    }) {
        this.scene = scene;
        /** Step the petals in a worker (the theme in play; never tests and captures). */
        this.petalWorker = petalWorker;
        this.camera = camera;
        this.quality = quality;
        this.tier = sakuraTier(quality);
        /** The scene pass's samples; the lake's mirror takes the same (shared/scene-antialias.js). */
        this.samples = samples;
        this.rng = rng;
        this.assets = assets;
        this.group = new THREE.Group();
        this.group.name = 'Sakura Twilight — moonlit garden';
        this.disposed = false;
        this.built = false;
        this.view = null;
        this.scratch = new THREE.Vector3();
        this.scratchRight = new THREE.Vector3();
        this.scratchUp = new THREE.Vector3();
        // The hour of the night (sakura-hours.js): the clock turns it, and every level is one
        // hour on. `hourStep` is the levels' share, eased toward `level - 1` the short way round.
        this.level = 1;
        this.hourStep = 0;
        // The air (sakura-weather.js) turns by its own clock. A capture may hold one air or one
        // hour still (`pinWeather`, `pinHour`): null lets the clocks run.
        this.weatherPin = null;
        this.hourPin = null;
    }

    /** Hold one air still (its id or number; null hands it back to the clock). */
    pinWeather(value) {
        this.weatherPin = sakuraWeatherIndex(value);
        return this.weatherPin;
    }

    /** Hold one hour still (its number; null hands it back to the clock and the level). */
    pinHour(value) {
        // (Only a number names an hour: blank text, a list or a boolean hands it back.)
        const named = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
        const hour = named ? Number(value) : Number.NaN;
        this.hourPin = Number.isFinite(hour)
            ? ((Math.round(hour) % SAKURA_HOURS.length) + SAKURA_HOURS.length) % SAKURA_HOURS.length : null;
        return this.hourPin;
    }

    /** How many airs into the night it is at `time`. */
    weatherPhase(time = this.light?.uTime.value ?? 0) {
        return this.weatherPin ?? sakuraWeatherDrift(time);
    }

    build() {
        drainSteps(this.buildSteps());
        return this;
    }

    /**
     * The build as steps, a part to a step (the terrain, the forest, the water, the petals…): run
     * at once by build(), or with a breath between steps while the theme comes in
     * (shared/build-steps.js). The same parts in the same order, from the same random sequence.
     */
    * buildSteps() {
        if (this.disposed) throw new Error('Cannot rebuild a disposed SakuraWorld.');
        if (this.built) return;
        if (!this.assets) throw new Error('[Sakura] SakuraWorld needs its loaded assets before it can build.');
        this.built = true;
        this.scene.add(this.group);
        const { tier, rng, assets } = this;
        // Where things stand is decided first: the lanterns' light is part of the rig.
        this.placements = sakuraPlacements(rng, tier.groveTrees);
        this.paperLanterns = planPaperLanterns(this.placements, assets.trees, tier.paperLanterns, rng);
        this.lanterns = sakuraLampList(this.paperLanterns);
        this.light = new SakuraLight({ tier, rng, lamps: this.lanterns });
        this.light.addTo(this.group);
        yield 'light';
        const { light } = this;
        // Each part is owned before it builds: if one throws halfway, dispose() still
        // reaches whatever it had already made.
        this.terrain = new SakuraTerrain({ light, rng });
        this.group.add(this.terrain.group);
        this.terrain.build();
        yield 'terrain';
        this.sky = new SakuraSky({ light, tier, rng });
        this.group.add(this.sky.group);
        yield* this.sky.buildSteps();
        yield 'sky';
        this.backdrop = new SakuraBackdrop({
            light, fuji: assets.fuji, impostors: assets.impostors, tier, rng,
        });
        this.group.add(this.backdrop.group);
        this.backdrop.build();
        yield 'backdrop';
        this.forest = new SakuraForest({
            light, assets, tier, placements: this.placements, lanterns: this.lanterns, rng,
        });
        this.group.add(this.forest.group);
        this.forest.build();
        yield 'forest';
        // (The showpieces first, unbuilt: the gate in the garden glows by their gate light.)
        this.showpieces = new SakuraShowpieces({ light, tier, blossoms: assets.blossoms });
        this.garden = new SakuraGarden({
            light,
            props: assets.props,
            blossoms: assets.blossoms,
            tier,
            paperLanterns: this.paperLanterns,
            rng,
            gateEmber: this.showpieces.uGate,
        });
        this.group.add(this.garden.group);
        this.garden.build();
        yield 'garden';
        this.foxes = new SakuraFoxes({ light, fox: assets.fox, quality: this.quality });
        this.group.add(this.foxes.group);
        this.foxes.build();
        this.foxes.buildStarFox();
        yield 'foxes';
        this.water = new SakuraWater({
            light, sky: this.sky, tier, samples: this.samples,
        });
        this.group.add(this.water.group);
        this.water.build();
        yield 'water';
        this.spirits = new SakuraSpirits({
            light, props: assets.props, tier, rng,
        });
        this.group.add(this.spirits.group);
        this.spirits.build();
        yield 'spirits';
        const crownPoints = this.forest.sampleCrownPoints(Math.min(1200, tier.petals));
        this.petals = new SakuraPetals({
            light, blossoms: assets.blossoms, tier, rng, crownPoints, worker: this.petalWorker,
        });
        this.group.add(this.petals.group);
        this.petals.build();
        yield 'petals';
        this.group.add(this.showpieces.group);
        // Share the rounded, notched geometry between the falling and flowering petals.
        this.showpieces.build(this.petals.mesh.geometry);
        // The star fox goes through the gate: a great ring leaves its feet and it flares.
        this.showpieces.onArrive = (x, z, power) => {
            this.light?.ring(x, z, 1.6 * power);
            this.spirits?.flash(x, this.showpieces.gate.top, z, 1.8 * power);
        };
        yield 'showpieces';
        // The cranes: a small flight that crosses the night sky now and then (sakura-cranes.js).
        // They draw their chances from a seed of their own, never from `rng`, so the garden built
        // around them is the garden it was; and the lake mirrors them (not in UNMIRRORED).
        this.cranes = new SakuraCranes({ light, tier });
        this.group.add(this.cranes.group);
        this.cranes.build();
        yield 'cranes';
        this.excludeFromMirror();
        this.prepareCamera(this.camera.aspect);
        this.director = new SakuraPetalDirector({
            stage: this.stage,
            sim: this.petals.sim,
            tier,
            rng,
            crownPoints,
            surface: sakuraSurfaceHeight,
            effects: {
                ring: (x, z, strength) => this.light?.ring(x, z, strength),
                flash: (x, y, z, strength) => this.spirits?.flash(x, y, z, strength),
                star: (strength, shower) => this.sky?.shoot(strength, shower),
                floatLantern: (x, z, vx, vz, power) => this.floatLantern(x, z, vx, vz, power),
                skyLantern: (x, y, z, delay) => this.spirits?.releaseSky(x, y, z, delay),
                splash: (x, z, strength) => this.showpieces?.splash(x, z, strength),
                helix: (x, y, z, side, strength, height) => this.showpieces?.helix(x, y, z, side, strength, height),
                // A back-to-back: a ring leaves the gate's feet (its light is the frame's corona).
                gate: (strength) => {
                    const gate = this.showpieces?.gate;
                    if (gate) this.light?.ring(gate.x, gate.z, 0.5 + 0.6 * strength);
                },
                spirit: (strength) => this.showpieces?.spirit(strength),
            },
        });
    }

    /** Keep the near, small things the lake never shows out of its reflection pass. */
    excludeFromMirror() {
        const unmirror = (object) => object.layers.set(SAKURA_UNMIRRORED_LAYER);
        this.group.traverse((object) => {
            if (object.isMesh && UNMIRRORED.test(object.name)) unmirror(object);
        });
        this.foxes.group.traverse(unmirror);
        this.camera.layers.enable(SAKURA_UNMIRRORED_LAYER);
        this.water.bindCamera(this.camera);
    }

    /**
     * Build the moon's shadow rig with one cheap direct render: only the ground is drawn,
     * so the rest of the garden is not compiled a second time for the canvas.
     */
    primeShadows(renderer) {
        const hidden = this.group.children.filter((child) => child !== this.terrain.group && !child.isLight
            && child.visible);
        hidden.forEach((child) => Object.assign(child, { visible: false }));
        try {
            renderer.render(this.scene, this.camera);
        } finally {
            hidden.forEach((child) => Object.assign(child, { visible: true }));
        }
    }

    /** Set a lantern afloat at (x, z), or on the nearest open water beyond it. */
    floatLantern(x, z, vx, vz, power) {
        // From wherever the bank is, walk toward the middle of the lake until afloat.
        let lakeX = x;
        let lakeZ = z;
        for (let step = 0; step < 24 && sakuraLand(lakeX, lakeZ) > -0.8; step += 1) {
            lakeX -= Math.sign(lakeX) * Math.min(2, Math.abs(lakeX));
            lakeZ += Math.sign(LAKE_HEART_Z - lakeZ) * Math.min(1.5, Math.abs(LAKE_HEART_Z - lakeZ));
        }
        if (sakuraLand(lakeX, lakeZ) > -0.8) return false;
        return this.spirits?.launchWater(lakeX, lakeZ, vx, vz, power) ?? false;
    }

    /**
     * A new level: the night turns one hour on from wherever the clock has brought it. Aloud it
     * eases there (see `update`); `silent` (a rebuilt world, a capture) is there at once. A new
     * run goes back to the first level's hour the short way round the night.
     */
    setLevel(level, { silent = false } = {}) {
        const wanted = Number(level);
        this.level = Number.isFinite(wanted) ? Math.max(1, Math.min(9999, Math.round(wanted))) : this.level;
        if (silent) this.hourStep = nearestStep(this.hourStep, this.level - 1, SAKURA_HOURS.length);
        return this.level;
    }

    /** How many hours into the night it is at `time`: the level's step and the clock's turn. */
    hourPhase(time = this.light?.uTime.value ?? 0) {
        return this.hourPin ?? this.hourStep + sakuraHourDrift(time);
    }

    /** The measured board card in screen fractions (y down), or null for the default. */
    setBoard(rect, hud = null) {
        if (!this.stage) return;
        this.stage.hud = hud;
        if (hud) this.light.uHud.value.set(hud.x0, hud.x1, hud.y0, hud.y1);
        else this.light.uHud.value.set(-1, -1, -1, -1);
        this.stage.setBoard(rect);
        this.light.uBoard.value.set(this.stage.board.x0, this.stage.board.x1, rect ? 1 : 0, 0);
        this.placeFoxfire();
    }

    /** Stand the spirit flames either side of the board card. */
    placeFoxfire() {
        const { stage, spirits } = this;
        if (!stage || !spirits) return;
        const { board } = stage;
        this.showpieces?.setMargins(stage, this.scratch);
        const halfWidth = (board.x1 - board.x0) * SAKURA_STAGE_DEPTH * stage.tanH;
        const halfHeight = (board.y1 - board.y0) * SAKURA_STAGE_DEPTH * stage.tanV;
        spirits.setRing(
            stage.centre(SAKURA_STAGE_DEPTH, this.scratch),
            this.scratchRight.copy(stage.right).multiplyScalar(halfWidth + 0.55),
            this.scratchUp.copy(stage.up).multiplyScalar(halfHeight),
        );
    }

    /** Forget every effect in flight (new session, settings off). */
    resetEffects() {
        this.director?.reset();
        this.petals?.reset();
        this.spirits?.reset();
        this.foxes?.reset();
        this.foxes?.flyStar();
        this.showpieces?.reset();
        // (The skein in the air is forgotten; the cranes' timetable goes on.)
        this.cranes?.reset();
        this.light?.resetRings();
        this.sky?.reset();
    }

    prepareCamera(aspect) {
        const view = sakuraViewFor(Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9);
        const { camera } = this;
        camera.fov = view.fov;
        camera.near = 0.3;
        camera.far = 4000;
        camera.position.set(view.position[0], view.position[1], view.position[2]);
        camera.lookAt(view.target[0], view.target[1], view.target[2]);
        camera.updateProjectionMatrix();
        if (this.view !== view) {
            // Each framing keeps the moon in its own corner of the sky.
            this.view = view;
            this.light?.setMoon(view.moon[0], view.moon[1]);
        }
        if (!this.stage) this.stage = new SakuraStage(camera);
        else this.stage.refresh();
        // (The star fox flies through the open sky of whichever framing this is.)
        this.showpieces?.setView(view, camera.aspect);
        this.placeFoxfire();
        // (The foxes turn to face whoever is watching, from wherever that is.)
        this.foxes?.setViewer(view.position[0], view.position[2]);
    }

    update(time, dt, frame = {}) {
        if (!this.built || this.disposed || !this.director) return;
        const { light } = this;
        const direction = light.uWindDir.value;
        // (The foxes first: where one lands, shakes or digs, the petals lying there are lifted.)
        this.foxes.update(dt, frame);
        const env = this.director.apply(frame, dt, {
            x: direction.x, z: direction.z, strength: light.uWind.value * light.uBreeze.value,
        });
        this.foxes.kicks.forEach((kick) => env.fields.push(kick));
        // (A still air keeps most of the crowns' petals on the bough: sakura-weather.js.)
        env.fall = light.weather.fall;
        // The hour: the clock turns it by itself (a function of the time alone, so a seek and a
        // night lived through agree); a level's step eases in on top, the short way round. A slow
        // change of colour is not motion: neither reduced motion nor the effects setting holds it.
        const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
        const follow = 1 - Math.exp(-step * HOUR_FOLLOW);
        this.hourStep = easeStep(this.hourStep, this.level - 1, follow, SAKURA_HOURS.length);
        const clock = Number.isFinite(time) ? Math.max(0, time) : light.uTime.value;
        light.setHour(this.hourPhase(clock));
        // The air turns by its own clock beside the hours: like them a slow change, never gated.
        light.setWeather(this.weatherPhase(clock));
        light.update(time, { ...frame, front: env.front, fronts: env.fronts });
        this.petals.update(dt, env, frame.heat);
        this.foxes.flyStar(this.showpieces);
        this.sky.update(frame);
        this.spirits.update(time, frame, env.swarm);
        this.showpieces.update(time, dt, frame, light.weather.stream * (0.21 - (frame.power || 0) * 0.145));
        // The cranes fly by the garden's clock; `frame.hush` (the game is over) keeps a flight due
        // on the ground. Scenery, and slow: neither reduced motion nor the effects setting holds them.
        this.cranes.update(clock, dt, frame);
    }

    getDiagnostics() {
        return {
            quality: this.quality,
            ...(this.forest?.stats || {}),
            ...(this.garden?.stats || {}),
            ...(this.water?.getDiagnostics() || {}),
            farTrees: this.backdrop?.count || 0,
            lanterns: this.lanterns?.length || 0,
            lamps: this.light?.lampCount || 0,
            petals: this.petals?.sim?.counts() || null,
            level: this.level,
            // The hour the night is nearest, and how far round it is.
            hour: sakuraHourName(this.light?.hourPhase ?? 0),
            hourPhase: this.light?.hourPhase ?? 0,
            // And the air it is nearest.
            weather: sakuraWeatherName(this.light?.weatherPhase ?? 0),
            weatherPhase: this.light?.weatherPhase ?? 0,
            // The cranes: how many are in the air, on which route, when the next flight sets out.
            cranes: this.cranes?.getDiagnostics() || null,
        };
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.petals?.dispose();
        this.showpieces?.dispose();
        this.showpieces = null;
        this.cranes?.dispose();
        this.cranes = null;
        this.spirits?.dispose();
        this.water?.dispose();
        this.foxes?.dispose();
        this.garden?.dispose();
        this.forest?.dispose();
        this.backdrop?.dispose();
        this.sky?.dispose();
        this.terrain?.dispose();
        this.light?.dispose();
        this.petals = null;
        this.spirits = null;
        this.foxes = null;
        this.director = null;
        this.stage = null;
        this.water = null;
        this.garden = null;
        this.forest = null;
        this.backdrop = null;
        this.sky = null;
        this.terrain = null;
        this.light = null;
        this.camera?.layers.disable(SAKURA_UNMIRRORED_LAYER);
        this.group.removeFromParent();
        this.group.clear();
    }
}
