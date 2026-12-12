/**
 * Sunfall — the world: the authored doline drawn with the theme's node materials.
 *
 * Nine parts (`SUNFALL_PARTS`):
 * - `sky`: the tropical sky outside, seen through the oculus and the far doline.
 * - `cave`: the chamber shell (Blender-authored, Cycles-baked light per vertex).
 * - `jungle`: the canopy of instanced crowns on the doline floor, and the surface forest
 *   leaning over the oculus rim.
 * - `beam`: dust in the sunfall (the column itself is integrated in the post, with depth).
 * - `mist`: the Exhale cloud and the cataract's spray shell (the deck and the valley mist
 *   are integrated in the post).
 * - `water`: the cataract, the flood threads and the rain that glitters only in the light.
 * - `roots`: strands of aerial roots either side of the card, with the young leaves of locks.
 * - `birds`: cave swiftlets crossing the chamber.
 * - `gours`: the rimstone ledge the eye stands on.
 *
 * `SunfallWorld.prepare()` loads the authored assets; a world built without them (unit tests)
 * has every part but the authored ones empty.
 */
import * as THREE from 'three/webgpu';
import {
    CANOPY_LEVEL,
    PIECE_CODES,
    PIECE_SWATCH_RGB,
    SUNFALL_CLEAR,
    SUNFALL_LAYOUT,
    SUNFALL_PARTS,
    SUNFALL_SEED,
    SUNFALL_SHAFTS,
    footFor,
    mulberry32,
    planDoline,
    solveBowSun,
} from './sunfall-core.js';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { SUNFALL_PIXEL_RATIO_CAP, resolveSunfallQuality } from './sunfall-quality.js';
import { bakeAllSunfallTexturesSteps, bakeUnderstoryGridSteps } from './sunfall-bake.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';
import { attributeFloats } from '../shared/attribute-floats.js';
import { freshGeometry } from '../shared/fresh-geometry.js';
import { CROWN_LOD, crownLevel, simplifyCrownSteps } from './sunfall-crown-lod.js';
import { disposeSunfallAssets, loadSunfallAssets } from './sunfall-assets.js';
import { sunfallBakes } from './sunfall-bakes.js';
import { cameraRigFor } from './sunfall-composition.js';
import {
    createCrownMaterial,
    createTrunkMaterial,
    createUnderstoryMaterial,
    createShellMaterial,
    createSkyMaterial,
    createSunfallUniforms,
} from './sunfall-tsl.js';
import { buildGarden, buildWildflowers } from './sunfall-garden.js';
import { buildSunfallLife } from './sunfall-life.js';

const DEG = Math.PI / 180;
/**
 * The index lists a crown's lesser levels are drawn from, worked out once for each authored crown
 * (keyed by its vertex array, which every start's view of the asset shares).
 * @type {WeakMap<object, Uint16Array[]>}
 */
const CROWN_LEVELS = new WeakMap();

/**
 * A crown variant's geometry at each level of detail: the authored one, then one view per
 * `CROWN_LOD.triangles` over the same vertices with a shorter index list. The views are the
 * world's own to dispose (`track`). Written as steps: the first build of a session works the
 * lists out, and yields on `clock` while it does.
 */
function* crownGeometriesSteps(authored, track, clock) {
    const key = authored.attributes.position.array;
    let lists = CROWN_LEVELS.get(key);
    if (!lists) {
        const positions = attributeFloats(authored.attributes.position, 3);
        lists = yield* simplifyCrownSteps(positions, authored.index.array, CROWN_LOD.triangles, clock);
        CROWN_LEVELS.set(key, lists);
    }
    return [authored, ...lists.map((list) => {
        const geometry = freshGeometry(authored);
        // (a view of a crown an earlier build drew carries that build's instances)
        geometry.deleteAttribute('aCrown');
        geometry.deleteAttribute('aGrow');
        geometry.setIndex(new THREE.BufferAttribute(list, 1));
        return track(geometry);
    })];
}

/** How large a tier's frame is beside High's: a finer frame keeps more of a crown's triangles. */
function crownDetail(tier) {
    const ratio = SUNFALL_PIXEL_RATIO_CAP[tier] ?? SUNFALL_PIXEL_RATIO_CAP.High;
    return ratio / SUNFALL_PIXEL_RATIO_CAP.High;
}

/** How long one slice of the jungle's build runs before it yields to the page (ms). */
const BUILD_SLICE_MS = 8;
/** The sunfall's gold in a fever (linear): a deep late-afternoon gold, never cream. */
const GILT_CORE = new THREE.Vector3(1.0, 0.62, 0.26);
const GILT_SCATTER = new THREE.Vector3(1.0, 0.66, 0.3);
/** The sun through thin cloud (linear): silver-white. */
const SILVER_CORE = new THREE.Vector3(0.9, 0.96, 1.0);
/** How much of its piece's pigment a shaft takes at a perfect clear (more reads as stage light). */
const SHAFT_STAIN = 0.32;
/** How far over the pool the bow's arch stands (metres above the canopy at the foot). */
const BOW_LIFT = 74;
const NO_HEAT = Object.freeze({
    punch: 0, level: 0, fever: 0, stage: 0,
});

export class SunfallWorld {
    /** Load the authored assets (resolves to null if `isCurrent` turns false meanwhile). */
    static prepare(options = {}) {
        return loadSunfallAssets(options);
    }

    /**
     * The same, never throwing: without the authored geometry (a failed load) the world still
     * has its sky, its light and its life, so the theme never blocks the game.
     */
    static disposeAssets(assets) {
        disposeSunfallAssets(assets);
    }

    /** A world whose build is left to `build()` or `buildSteps()` (the theme's, breathing). */
    static unbuilt(options = {}) {
        return new SunfallWorld({ ...options, build: false });
    }

    static async prepareSafely(options = {}) {
        // The textures' bakes (a first visit's ~60-90 ms) run in a worker while the assets load.
        const baking = sunfallBakes();
        try {
            return await loadSunfallAssets(options);
        } catch (error) {
            console.warn('[Sunfall] Authored assets failed to load; the doline is drawn without them.', error);
            return null;
        } finally {
            await baking;
        }
    }

    /**
     * @param {object} [options]
     * @param {boolean} [options.build=true]  build the world here, at once; false leaves it to
     *   `build()` or `buildSteps()` (the theme builds it breathing: shared/build-steps.js)
     */
    constructor({
        scene = null,
        camera = null,
        quality = 'High',
        seed = SUNFALL_SEED,
        parts = null,
        assets = null,
        build = true,
    } = {}) {
        this.preset = resolveSunfallQuality(quality);
        this.seed = seed >>> 0;
        this.plan = planDoline(this.seed, this.preset);
        this.assets = assets;

        this.scene = scene || new THREE.Scene();
        this.scene.background = new THREE.Color(SUNFALL_CLEAR);
        this.camera = camera || new THREE.PerspectiveCamera(52, 16 / 9, 0.5, 4000);
        this.camera.near = 0.5;
        this.camera.far = 4000;
        this.aspect = 16 / 9;
        this.rig = cameraRigFor(this.aspect);
        this.restCamera();

        this.pointerX = 0;
        this.pointerY = 0;
        this.customCameraOverride = false;
        /** The post stack's inputs for this frame (see `_post`). */
        this.postState = {
            time: 0, exposure: 1, bloomBoost: 0, flash: 0, flashColour: null,
        };

        /** Made by the build (buildSteps): the textures, the uniforms, the parts and their life. */
        this.textures = null;
        this.u = null;
        this.partGroups = new Map();
        this.disposables = [];
        this.visibleParts = new Set(SUNFALL_PARTS);
        this.life = null;
        this.partsFilter = parts;
        this.built = false;
        if (build) this.build();
    }

    /** Build the world at once (the constructor's default); a world already built is left as it is. */
    build() {
        return drainSteps(this.buildSteps());
    }

    /**
     * The build as steps (the theme breathes between them: shared/build-steps.js), the same work
     * in the same order: the textures, the sky and the cave, the jungle's crowns, its understory
     * (the grid, then its normals), the trunks and the gours, then the life. Built in one task, a
     * first visit's held the switch's worst frame at ~46 ms (2026-10-31).
     */
    * buildSteps() {
        if (this.built) return this;
        this.built = true;
        const { assets } = this;
        this.textures = yield* bakeAllSunfallTexturesSteps(this.seed, assets);
        this.u = createSunfallUniforms(this.textures, assets?.manifest);
        this.u.eye = new THREE.Vector3();

        for (const partName of SUNFALL_PARTS) {
            const g = new THREE.Group();
            g.name = `sunfall-${partName}`;
            this.scene.add(g);
            this.partGroups.set(partName, g);
        }

        this._buildSky();
        if (assets) {
            this._buildCave();
            yield 'sky and cave';
            yield* this._buildJungleSteps();
            this._buildGours();
            yield 'forest floor';
            this.garden = buildGarden(this);
        }
        yield 'jungle';
        this.life = buildSunfallLife(this);
        if (this.partsFilter) this.setParts(this.partsFilter);
        return this;
    }

    _track(resource) {
        if (resource && typeof resource.dispose === 'function') this.disposables.push(resource);
        return resource;
    }

    setParts(partsFilter = null) {
        let list = SUNFALL_PARTS;
        if (Array.isArray(partsFilter)) list = partsFilter;
        else if (partsFilter) list = String(partsFilter).split(',').map((s) => s.trim()).filter(Boolean);
        this.visibleParts = new Set(list);
        for (const [name, g] of this.partGroups.entries()) g.visible = this.visibleParts.has(name);
    }

    isPartVisible(name) {
        return this.visibleParts.has(name);
    }

    setPointer(px = 0, py = 0) {
        this.pointerX = Number.isFinite(px) ? Math.max(-1, Math.min(1, px)) : 0;
        this.pointerY = Number.isFinite(py) ? Math.max(-1, Math.min(1, py)) : 0;
    }

    restCamera() {
        const { rig } = this;
        this.camera.fov = rig.fov;
        this.camera.position.set(...rig.position);
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.set(rig.pitch * DEG, rig.yaw * DEG, 0);
        this.camera.updateProjectionMatrix();
        this.camera.updateMatrixWorld(true);
    }

    _buildSky() {
        const group = this.partGroups.get('sky');
        const material = this._track(createSkyMaterial(this.u));
        const geometry = this._track(new THREE.SphereGeometry(3600, 48, 24));
        const mesh = new THREE.Mesh(geometry, material);
        mesh.renderOrder = 100;
        mesh.frustumCulled = false;
        group.add(mesh);
    }

    _buildCave() {
        const group = this.partGroups.get('cave');
        const material = this._track(createShellMaterial(this.u, { kind: 'shell' }));
        this.assets.shell.forEach((geometry) => {
            const mesh = new THREE.Mesh(geometry, material);
            mesh.renderOrder = 20;
            group.add(mesh);
        });
    }

    _buildGours() {
        const group = this.partGroups.get('gours');
        const material = this._track(createShellMaterial(this.u, { kind: 'ledge' }));
        this.assets.ledge.forEach((geometry) => {
            const mesh = new THREE.Mesh(geometry, material);
            mesh.renderOrder = 0;
            group.add(mesh);
        });
    }

    /**
     * The canopy on the doline floor (the authored plan), and the surface forest leaning over
     * the oculus rim outside (seen from beneath against the sky, so its trees have trunks).
     */
    _buildJungle() {
        drainSteps(this._buildJungleSteps());
    }

    /**
     * `_buildJungle` as steps (buildSteps): the same crowns, understory and trunks from the same
     * draws, yielding between crown variants once a slice has run BUILD_SLICE_MS, and round the
     * understory.
     */
    * _buildJungleSteps() {
        const clock = stepClock(BUILD_SLICE_MS);
        const group = this.partGroups.get('jungle');
        const { plan, crowns, manifest } = this.assets;
        const [vs0, vs1] = manifest?.crownVerticalScale || [0.92, 0.26];
        const share = Math.max(0.15, Math.min(1, this.preset.crownShare ?? 1));
        const rng = mulberry32(this.seed ^ 0xc0c0);
        const sites = [];
        for (let i = 0; i < plan.count; i += 1) {
            const radius = plan.crown[i * 4];
            if (!(radius > 7 || rng() < share)) continue;
            const packed = plan.crown[i * 4 + 2];
            sites.push({
                x: plan.position[i * 3],
                top: plan.position[i * 3 + 1],
                z: plan.position[i * 3 + 2],
                radius,
                variant: Math.floor(packed),
                tone: packed - Math.floor(packed),
                kind: plan.crown[i * 4 + 3],
                trunk: 0,
            });
        }
        const rim = SUNFALL_LAYOUT.oculus;
        const rimCount = 56;
        for (let i = 0; i < rimCount; i += 1) {
            const a = (i / rimCount) * Math.PI * 2 + (rng() - 0.5) * 0.12;
            const k = 1.04 + rng() * rng() * 0.72;
            const x = rim.center[0] + Math.cos(a) * rim.radii[0] * k;
            const z = rim.center[1] + Math.sin(a) * rim.radii[1] * k;
            const ground = rim.surface + (k - 1) * rim.radii[0] * 0.035 - 2;
            const height = 24 + rng() * 18;
            sites.push({
                x,
                top: ground + height,
                z,
                radius: 6 + rng() * 6,
                variant: Math.floor(rng() * crowns.length),
                tone: rng(),
                kind: 1,
                trunk: height,
            });
        }
        // Shrubs rooting in cracks below the forest ring break up the bare rim.
        for (let i = 0; i < 22; i += 1) {
            const a = i * 2.4 + Math.sin(i * 3.8) * 0.19;
            sites.push({
                x: rim.center[0] + Math.cos(a) * 59,
                top: rim.underside + 8 + rng() * 8,
                z: rim.center[1] + Math.sin(a) * 48,
                radius: 3.2 + rng() * 8.3,
                variant: i % crowns.length,
                tone: 0.68,
                kind: 1,
                trunk: 0,
            });
        }
        const material = this._track(createCrownMaterial(this.u));
        const eye = this.rig.position;
        const detail = crownDetail(this.preset.tier);
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const sc = new THREE.Vector3();
        const p = new THREE.Vector3();
        const euler = new THREE.Euler();
        // New Growth: which crowns stand near a spot, so a shoot can flush the nearest few.
        this.crownIndex = new Map();
        this.growAttrs = [];
        for (let variant = 0; variant < crowns.length; variant += 1) {
            if (clock.due()) {
                yield 'crowns';
                clock.restart();
            }
            const mine = sites.filter((site) => Math.min(crowns.length - 1, Math.max(0, site.variant)) === variant);
            if (!mine.length) continue;
            // One draw per level of detail in use: the crowns seen large from the authored
            // mesh, the rest from fewer of its triangles (sunfall-crown-lod.js). The sites are
            // walked in the plan's order whatever draw each goes to, so the dice fall as before.
            const geometries = yield* crownGeometriesSteps(crowns[variant], (geometry) => this._track(geometry), clock);
            const levels = mine.map((site) => crownLevel(
                site.radius,
                Math.hypot(site.x - eye[0], site.top - eye[1], site.z - eye[2]),
                detail,
            ));
            const draws = new Map();
            for (let level = 0; level <= CROWN_LOD.triangles.length; level += 1) {
                const count = levels.reduce((n, l) => n + (l === level ? 1 : 0), 0);
                if (!count) continue;
                const grow = new Float32Array(count * 4);
                const growAttr = new THREE.InstancedBufferAttribute(grow, 4).setUsage(THREE.DynamicDrawUsage);
                this.growAttrs.push(growAttr);
                draws.set(level, {
                    mesh: new THREE.InstancedMesh(geometries[level], material, count),
                    data: new Float32Array(count * 4),
                    grow,
                    growAttr,
                    meshIndex: this.growAttrs.length - 1,
                    filled: 0,
                });
            }
            mine.forEach((site, i) => {
                const draw = draws.get(levels[i]);
                const {
                    mesh, data, grow, meshIndex,
                } = draw;
                const k = draw.filled;
                draw.filled += 1;
                const vs = site.radius * (vs0 + vs1 * site.tone);
                p.set(site.x, site.top, site.z);
                // Crowns are never round: an elliptical footprint and a small lean each.
                q.setFromEuler(euler.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14, 'YXZ'));
                const stretch = 0.82 + rng() * 0.36;
                sc.set(site.radius * stretch, vs * (0.9 + rng() * 0.2), site.radius / Math.sqrt(stretch));
                m.compose(p, q, sc);
                mesh.setMatrixAt(k, m);
                data[k * 4] = site.tone;
                data[k * 4 + 1] = site.radius;
                data[k * 4 + 2] = rng();
                // Class: 1 for an emergent, +2 for a smaller crown in natural flush (about 3 %).
                data[k * 4 + 3] = (site.kind > 0.5 ? 1 : 0) + (site.radius < 8 && rng() < 0.035 ? 2 : 0);
                grow.set([-1, -100, 18, 0], k * 4);
                const cell = `${Math.floor(p.x / 16)},${Math.floor(p.z / 16)}`;
                if (!this.crownIndex.has(cell)) this.crownIndex.set(cell, []);
                this.crownIndex.get(cell).push([meshIndex, k, p.x, p.z]);
            });
            for (const { mesh, data, growAttr } of draws.values()) {
                mesh.geometry.setAttribute('aCrown', new THREE.InstancedBufferAttribute(data, 4));
                mesh.geometry.setAttribute('aGrow', growAttr);
                mesh.instanceMatrix.needsUpdate = true;
                mesh.computeBoundingSphere();
                mesh.renderOrder = 10;
                group.add(mesh);
            }
        }
        yield 'crowns';
        buildWildflowers(this, sites);
        yield* this._buildUnderstorySteps(group);
        // Trunks for the trees seen against the sky.
        const trunks = sites.filter((site) => site.trunk > 0);
        if (trunks.length) {
            const geo = this._track(new THREE.CylinderGeometry(0.7, 1.0, 1, 7, 1, true));
            geo.translate(0, -0.5, 0);
            const mat = this._track(createTrunkMaterial(this.u));
            const mesh = new THREE.InstancedMesh(geo, mat, trunks.length);
            trunks.forEach((site, k) => {
                const vs = site.radius * (vs0 + vs1 * site.tone);
                p.set(site.x, site.top - vs * 0.5, site.z);
                q.setFromAxisAngle(new THREE.Vector3(rng() - 0.5, 0, rng() - 0.5).normalize(), (rng() - 0.5) * 0.25);
                const r = 0.45 + site.radius * 0.05;
                sc.set(r, site.trunk - vs * 0.5, r);
                m.compose(p, q, sc);
                mesh.setMatrixAt(k, m);
            });
            mesh.instanceMatrix.needsUpdate = true;
            mesh.computeBoundingSphere();
            mesh.renderOrder = 11;
            group.add(mesh);
        }
    }

    /** The understory layer under the crowns: deep foliage in every gap of the canopy. */
    _buildUnderstory(group) {
        drainSteps(this._buildUnderstorySteps(group));
    }

    /** `_buildUnderstory` as steps: its grid baked in slices, a breath after it and after its mesh. */
    * _buildUnderstorySteps(group) {
        const floorGrid = this.assets.manifest?.floorGrid;
        if (!floorGrid || !this.textures.canopyHeights) return;
        const grid = yield* bakeUnderstoryGridSteps(floorGrid, this.textures.canopyHeights);
        yield 'understory grid';
        const geometry = this._track(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.BufferAttribute(grid.position, 3));
        geometry.setAttribute('aMask', new THREE.BufferAttribute(grid.mask, 1));
        geometry.setIndex(new THREE.BufferAttribute(grid.index, 1));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, this._track(createUnderstoryMaterial(this.u)));
        mesh.name = 'sunfall-understory';
        mesh.renderOrder = 9;
        group.add(mesh);
        yield 'understory';
    }

    applySnapshot(snap) {
        if (!snap) return;
        const { u } = this;
        const st = snap.station;
        const wt = snap.weather;
        u.time.value = snap.time;
        u.sunDir.value.set(snap.sunDir[0], snap.sunDir[1], snap.sunDir[2]);
        u.fringeAngle.value = snap.fringeAngle;
        u.cloudHoleOpen.value = snap.cloudHoleOpen;
        u.beamWarmth.value = st.beamWarmth;
        u.cloudFloor.value = st.cloudFloor;
        // The bakes of the two stations the sun is between.
        const w = [0, 0, 0, 0, 0];
        w[st.index] += 1 - st.mix;
        w[st.nextIndex] += st.mix;
        u.stationW.value.set(w[0], w[1], w[2], w[3]);
        u.stationW4.value = w[4];
        const foot = footFor(snap.sunDir, CANOPY_LEVEL);
        u.foot.value.set(foot[0], foot[1], foot[2]);

        ['skyZenith', 'skyRim', 'beamCore', 'beamScatter', 'poolSun', 'bounceVault', 'caveShadow', 'mistTint',
            'gourBlue'].forEach((key) => u[key].value.set(...st[key]));
        // The sun through thin cloud is silver, not gold (the weather's).
        const cool = (wt.cool ?? 0) * 0.7;
        if (cool > 0) {
            u.beamCore.value.lerp(SILVER_CORE, cool);
            u.beamScatter.value.lerp(SILVER_CORE, cool);
        }
        // A fever (and the crown) gilds the sunfall: the column and its light burn gold.
        const gild = snap.gild ?? 0;
        if (gild > 0) {
            u.beamCore.value.lerp(GILT_CORE, gild);
            u.beamScatter.value.lerp(GILT_SCATTER, gild);
        }
        u.prism.value = snap.prism ?? 0;
        u.fingerFloor.value = snap.fingerFloor ?? 0.14;
        u.dripScale.value = wt.dripScale;
        u.mistScale.value = wt.mistScale;
        u.cloudOpacity.value = wt.cloudOpacity;
        u.sprayRate.value = wt.sprayRate;
        u.rain.value = wt.rain ?? 0;
        u.steam.value = wt.steam ?? 0;
        u.shafts.value = wt.shafts ?? 1;
        u.cool.value = wt.cool ?? 0;
        const pass = snap.cloudPass;
        if (pass) u.cloudPass.value.set(pass[0], pass[1], pass[2], pass[3]);
        u.sunShade.value = snap.sunShade ?? 0;

        // The sun's strength: a closing cloud over the oculus at game over, a small lift at zenith
        // (the crown's light is the pool's colours and the bow, not a whiter column).
        const zenith = snap.zenithPulse;
        u.sunGain.value = (1 - snap.overCloudClose * 0.82) * (1 + zenith * 0.06) * (wt.sun ?? 1);
        u.skyGain.value = 1 - snap.overCloudClose * 0.5;

        const wave = snap.clearEvents?.at(-1);
        u.blossomWave.value.set(
            wave ? Math.min(99, snap.time - wave.time) : 99,
            wave?.lines ?? 0,
            wave?.cascade ?? 0,
            snap.reducedMotion ? 0.36 : 1,
        );
        u.sunrise.value = snap.morningPulse ?? 0;
        u.flushPulse.value = snap.flushPulse;
        u.flushU.value = snap.flushU ?? 0.5;
        u.flushColor.value.set(...snap.flushColor);
        u.flushWorldPos.value.set(...snap.flushWorldPos);
        u.snapPulse.value = snap.snapPulse;
        u.snapU.value = snap.snapU;
        u.snapColor.value.set(...snap.snapColor);
        u.kick.value.set(snap.kickL ?? 0, snap.kickR ?? 0);
        u.steamClock.value = snap.steamClock ?? 0;
        u.windClock.value = snap.windClock ?? snap.time;
        u.windGain.value = snap.windGain ?? 1;
        u.swiftClock.value = snap.swiftClock ?? snap.time;
        u.moteGain.value = snap.moteGain ?? 1 + snap.comboLift;
        u.showerPulse.value = snap.showerPulse;
        u.ripenPulse.value = snap.ripenPulse;
        u.ripenRow.value = snap.ripenRow;
        u.ripenCodesPacked.value = snap.ripenCodesPacked;
        u.cataractPulse.value = snap.cataractPulse;
        u.cataractAge.value = snap.cataractAge ?? 99;
        u.cataractHold.value = snap.cataractHold ?? 0;
        u.rainbowStrength.value = snap.rainbowStrength;
        u.comboLift.value = snap.comboLift;
        u.comboColumns.value = snap.comboShafts ?? snap.comboColumns;
        u.sevenfoldPulse.value = snap.sevenfoldPulse;
        this._packShafts(snap);
        // The cataract's spray stands while the water pours and the bow is held.
        u.spray.value = Math.min(1, Math.max(Math.min(1, snap.cataractPulse) * 1.3, snap.rainbowStrength));
        u.exhalePulse.value = snap.exhalePulse;
        u.exhaleAge.value = snap.exhaleAge ?? 99;
        u.floodThreads.value = snap.floodThreads;
        u.echoBoost.value = snap.echoBoost;
        u.turningPulse.value = snap.turningPulse;
        // The crowns round the pool flush in every piece's pigment: the crown's zenith, and a
        // fever's new growth (it greens back slowly when the hands rest).
        u.zenithPulse.value = Math.min(1.2, zenith + (snap.poolFlush ?? 0));
        u.overCloudClose.value = snap.overCloudClose;
        u.wet.value = snap.wet ?? Math.max(snap.cataractPulse, snap.showerPulse * 0.6);
        this._post(snap);

        if (!this.customCameraOverride) this._driveCamera(snap);
        this.camera.updateMatrixWorld(true);
        this.u.eye.copy(this.camera.position);

        // The one bow: always 41.3° off the direction from the eye to the top of the cataract's
        // spray, so its arch stands over the pool (the spray is in the air's integral).
        const bowSun = solveBowSun([
            foot[0] - this.camera.position.x,
            foot[1] + BOW_LIFT - this.camera.position.y,
            foot[2] - this.camera.position.z,
        ]);
        u.bowSun.value.set(bowSun[0], bowSun[1], bowSun[2]);
        this.life?.update(snap);
        this._growShoots(snap);
    }

    /**
     * The chain's shafts for the shaders: live ones packed at the front (an idle slot costs
     * nothing), each with its light's tint: the sun's, or its own piece's pigment at a perfect clear.
     */
    _packShafts(snap) {
        const { u } = this;
        const open = snap.shaftOpen;
        const rows = u.shaftRows.array;
        let live = 0;
        if (open) {
            const pigment = snap.shaftPigment ?? 0;
            for (let k = 0; k < SUNFALL_SHAFTS.length; k += 1) {
                if (!(open[k] > 0.004)) continue;
                const shaft = SUNFALL_SHAFTS[k];
                rows[live * 2].set(shaft.x, shaft.z, open[k], shaft.radius);
                const swatch = PIECE_SWATCH_RGB[PIECE_CODES[(k * 3 + 1) % PIECE_CODES.length]];
                const stain = pigment * SHAFT_STAIN;
                rows[live * 2 + 1].set(
                    1 + (swatch[0] * 2.2 - 1) * stain,
                    1 + (swatch[1] * 2.2 - 1) * stain,
                    1 + (swatch[2] * 2.2 - 1) * stain,
                    0,
                );
                live += 1;
            }
        }
        u.shaftCount.value = live;
    }

    /** Flush the crowns nearest each new shoot in its piece's colour (New Growth). */
    _growShoots(snap) {
        if (!this.growAttrs?.length) return;
        if (snap.sessionSerial !== this.growSession) {
            this.growSession = snap.sessionSerial;
            this.grownShoots = new Map();
            this.growAttrs.forEach((attr) => {
                for (let i = 0; i < attr.count; i += 1) attr.array[i * 4] = -1;
                attr.needsUpdate = true;
            });
        }
        for (const shoot of snap.newGrowthShoots || []) {
            if (this.grownShoots.get(shoot.slot) === shoot.birthTime) continue;
            this.grownShoots.set(shoot.slot, shoot.birthTime);
            const [x, , z] = shoot.worldPos;
            const near = [];
            const cx = Math.floor(x / 16);
            const cz = Math.floor(z / 16);
            for (let dx = -1; dx <= 1; dx += 1) {
                for (let dz = -1; dz <= 1; dz += 1) {
                    for (const entry of this.crownIndex.get(`${cx + dx},${cz + dz}`) || []) {
                        near.push([Math.hypot(entry[2] - x, entry[3] - z), entry]);
                    }
                }
            }
            near.sort((a, b) => a[0] - b[0]);
            near.slice(0, 4).forEach(([, [meshIndex, k]], j) => {
                const attr = this.growAttrs[meshIndex];
                attr.array.set([shoot.codeIndex, shoot.birthTime + j * 0.12, shoot.tau, 1], k * 4);
                attr.needsUpdate = true;
            });
        }
    }

    /**
     * What the post stack wears this frame (the theme hands it to `SunfallPost.update`). The
     * light of a payoff lives in the world's own colours (the bow, the pool, the threads), so
     * the bloom and the exposure flash stay small, and the iris closes a little as play heats
     * and adds light to the column, keeping the colours saturated and the cave dark.
     */
    _post(snap) {
        const heat = snap.heat || NO_HEAT;
        const cataract = Math.min(1, snap.cataractPulse);
        const zenith = snap.zenithPulse;
        const post = this.postState;
        post.time = snap.time;
        post.exposure = 1 - heat.level * 0.04 - heat.fever * 0.06 - zenith * 0.1;
        post.bloomBoost = cataract * 0.22 + zenith * 0.12 + heat.fever * 0.06;
        post.flash = cataract * 0.12 + zenith * 0.1;
        post.flashColour = snap.station.beamCore;
    }

    _driveCamera(snap) {
        // The narrow rig magnifies lateral motion by the inverse of its aspect.
        const motion = snap.reducedMotion ? 0 : Math.min(1, this.aspect);
        const t = snap.time;
        const { rig } = this;
        const heat = snap.heat || NO_HEAT;
        const drift = [Math.sin(t * 0.157) * 0.48, Math.cos(t * 0.123) * 0.29];
        this.camera.position.set(
            rig.position[0] + (drift[0] + this.pointerX * 1.6) * motion,
            rig.position[1] + (drift[1] + this.pointerY * 0.9) * motion,
            rig.position[2],
        );
        this.camera.rotation.order = 'YXZ';
        // Each event nods the eye toward the pool (riding on a floor under rapid play).
        this.camera.rotation.set(
            (rig.pitch + Math.sin(t * 0.091) * 0.25 * motion - this.pointerY * 0.6 * motion
                - heat.punch * 0.35 * motion) * DEG,
            (rig.yaw + Math.sin(t * 0.071) * 0.3 * motion - this.pointerX * 0.8 * motion) * DEG,
            0,
        );
        // The eye leans into the doline as play heats.
        this.camera.translateZ(-(heat.level * 0.8 + heat.fever * 1.15) * motion);
        this.camera.updateMatrixWorld(true);
        // The shared breath every theme carries: it leans toward the doline and back.
        applyCameraBreath(this.camera, t, { distance: 105, scale: motion });
    }

    /** The drawing buffer's height in pixels (sizes that must stay a pixel or two wide). */
    setViewportHeight(pixels) {
        if (pixels > 0) this.u.pixelAngle.value = (2 * Math.tan(((this.camera.fov || 52) * Math.PI) / 360)) / pixels;
    }

    /** The board's rectangle in NDC (the leaves of a lock open at its rows' heights). */
    setBoardViewport(viewport) {
        this.boardViewport = viewport || null;
    }

    setAspect(width, height) {
        if (width > 0 && height > 0) {
            this.aspect = width / height;
            this.camera.aspect = this.aspect;
            this.rig = cameraRigFor(this.aspect);
            this.life?.strands.reframe();
            this.garden?.reframe();
            this.life?.flight.reframe();
            if (!this.customCameraOverride) this.restCamera();
            this.camera.updateProjectionMatrix();
        }
    }

    getState() {
        return {
            parts: [...this.visibleParts],
            crowns: this.assets?.plan?.count ?? 0,
            rig: this.rig.name,
        };
    }

    dispose() {
        this.life?.dispose();
        for (const g of this.partGroups.values()) this.scene?.remove(g);
        this.partGroups.clear();
        for (const item of this.disposables) {
            try {
                item.dispose();
            } catch {
                // already released
            }
        }
        this.disposables.length = 0;
        this.textures?.dispose();
        disposeSunfallAssets(this.assets);
        this.assets = null;
    }
}

export const SUNFALL_REST_EYE = SUNFALL_LAYOUT.eye;
