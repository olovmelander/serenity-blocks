/**
 * Wolfhour's moonlit ranges. Geometry, erosion, how much light each part receives, where snow
 * can lie and how much valley air stands in front of it are baked once on the CPU; rendering is
 * four opaque draws that light each pixel from the moon, cut a crisp snow line through the
 * granite with a noise read, and fade into the valley air.
 * Authored for an orthographic 1000-unit-tall view looking down -Z. All ranges cover
 * +/-2400 world units, so a resize does not regenerate terrain or move its composition.
 * The arrays and the granite's pixels are baked in wolfhour-landscape-bake.js (a first visit: in a
 * worker); this module makes the meshes, the texture and the material from them.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, dot, exp, float, floor, fract, fwidth, hash, length, max, mix, normalize, positionGeometry, sin,
    smoothstep, step, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import {
    GRANITE_SIZE, LIT_RAMP, MOON_LIGHT, RANGES, WOLFHOUR_PALETTE, bakeGranite, bakeRange, landscapeScale,
} from './wolfhour-landscape-bake.js';
import { createWolfhourNightLight } from './wolfhour-sky.js';

const PARALLAX_RESPONSE = Object.freeze([0.18, 0.48, 0.88, 1.24]);
/** Snow glints: the cell (world units) that may hold one, and its light (linear, above bloom). */
const GLINT_CELL = 3.4;
const GLINT_COLOUR = vec3(1.1, 1.2, 1.45);
/** The moon's direction and the moonlit palette, as shader constants. */
const MOON = vec3(MOON_LIGHT.x, MOON_LIGHT.y, MOON_LIGHT.z);
const PALETTE = Object.fromEntries(Object.entries(WOLFHOUR_PALETTE).map(([key, rgb]) => [key, vec3(...rgb)]));
/** The valley air's colour low in the valley and high on the walls (linear, before the grade). */
const MIST_LOW = vec3(0.089, 0.146, 0.237);
const MIST_HIGH = vec3(0.025, 0.045, 0.098);

/**
 * The air at (x, y) of a range's own frame, shared by everything that fades into it: one air for
 * every range, brighter and bluer low in the valley, a little more light on the side under the
 * moon (left). `tint` is the hour of the night's (the night light's `uAir`).
 */
export function wolfhourAir(x, y, tint = null) {
    const air = mix(MIST_LOW, MIST_HIGH, smoothstep(-470, 260, y)).mul(smoothstep(500, -1100, x).mul(0.32).add(0.84));
    return tint ? air.mul(tint) : air;
}

function clamp01(value) {
    return Math.min(1, Math.max(0, value));
}

// On tall screens the same rise over a much shorter run would put the
// walkers on cliffs. Ease only the two walking ridges toward their mean
// heights. The shader, the roots of the trees and each foot share the shift.
export function ridgeAdjustment(range, height) {
    if (range === 2) return -219 - height;
    if (range === 3) return -375 - height;
    return 0;
}

export function portraitRelief(stretch) {
    return clamp01(1 - stretch / 0.78);
}

/** One range's mesh, from its baked arrays (shared, read-only: never written). */
function buildRange(index, qualityScale, seed) {
    const baked = bakeRange(index, qualityScale, seed);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(baked.positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(baked.indices, 1));
    geometry.setAttribute('normal', new THREE.BufferAttribute(baked.normals, 3));
    geometry.setAttribute('aLight', new THREE.BufferAttribute(baked.light, 2));
    geometry.setAttribute('aSurface', new THREE.BufferAttribute(baked.surface, 2));
    geometry.setAttribute('aMoonResponse', new THREE.BufferAttribute(baked.eventLight, 1));
    // The true interpolated skyline, including serrations, is also the wolves' ground.
    const shelf = new Float32Array((baked.positions.length / 3) * 2);
    for (let i = 0; i < shelf.length / 2; i++) {
        const height = baked.positions[(i % baked.crestColumns) * 3 + 1];
        shelf[i * 2] = index >= 2 ? height - baked.positions[i * 3 + 1] : 1000;
        shelf[i * 2 + 1] = ridgeAdjustment(index, height);
    }
    geometry.setAttribute('aShelf', new THREE.BufferAttribute(shelf, 2));
    geometry.userData.crestColumns = baked.crestColumns;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}

/** The granite grain's texture, from its baked pixels. */
function makeGraniteTexture(seed) {
    const map = new THREE.DataTexture(bakeGranite(seed), GRANITE_SIZE, GRANITE_SIZE);
    map.name = 'Wolfhour granite and snow grain';
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
}

/** Creates the landscape without a renderer, camera, texture fetch or animation allocation. */
export function createWolfhourLandscape({
    scene = null, quality = 'High', seed = 7319, nightLight = createWolfhourNightLight(),
} = {}) {
    const scale = landscapeScale(quality);
    const group = new THREE.Group();
    group.name = 'Wolfhour alpine landscape';
    group.matrixAutoUpdate = false;
    group.updateMatrix();
    const uPulse = uniform(0);
    const uTime = uniform(0);
    // How hard play runs (0 at rest): under a waking moon more of the snow glitters, brighter.
    const uSparkle = uniform(0);
    // Moonlight sweeps: a band of brighter moonlight crossing the ranges, as when a gap in the
    // cloud passes (x of its centre in the ranges' own units, its strength, its width); two at once.
    const uSweepA = uniform(new THREE.Vector3(0, 0, 300));
    const uSweepB = uniform(new THREE.Vector3(0, 0, 300));
    // The sparkle ripple: a ring that runs out over the snow from a point (x, y, its radius, its
    // strength), lighting the crystals it passes.
    const uRipple = uniform(new THREE.Vector4(0, 0, 0, 0));
    // Snow glints cost a few hashes on every terrain pixel: Medium and up.
    const glints = !['Minimal', 'Low'].includes(quality);
    const graniteTexture = makeGraniteTexture(seed);
    const material = new THREE.MeshBasicNodeMaterial({
        name: 'Wolfhour moonlit snow and granite',
        depthWrite: true,
        depthTest: true,
        side: THREE.FrontSide,
    });
    const uPortrait = uniform(0);
    const shelf = attribute('aShelf', 'vec2');
    material.positionNode = positionGeometry.add(vec3(0, shelf.y.mul(uPortrait), 0));
    const graniteUV = vec2(
        positionGeometry.x.mul(0.0019).add(positionGeometry.y.mul(0.0007)),
        positionGeometry.y.mul(0.0022),
    );
    material.colorNode = Fn(() => {
        const granite = texture(graniteTexture, graniteUV).toVar();
        // A second, coarser read of the same grain breaks the snow line into drifts,
        // tongues and outcrops; the baked potential decides where the line runs.
        // Stretched down the fall line, so drifts and outcrops run with the slope.
        const broad = texture(graniteTexture, vec2(
            positionGeometry.x.mul(0.0024).add(0.37),
            positionGeometry.y.mul(0.0009).add(positionGeometry.x.mul(0.0003)).add(0.11),
        )).r;
        const surface = attribute('aSurface', 'vec2').toVar();
        const potential = surface.x.sub(0.5).mul(1.35).add(0.5)
            .add(broad.sub(0.5).mul(0.2))
            .add(granite.r.sub(0.5).mul(0.06))
            .toVar();
        const edge = max(fwidth(potential).mul(1.2), 0.012);
        const snow = smoothstep(float(0.5).sub(edge), float(0.5).add(edge), potential);
        const rockGrain = granite.r.mul(0.95).add(0.5).mul(granite.b.mul(-0.38).add(1));
        // Wind-packed drifts: the stretched read also lifts and lowers the snow's light a little,
        // which breaks up the soft facets the smoothed normals leave.
        const snowGrain = granite.r.mul(0.12).add(0.88).add(broad.mul(0.16));
        // Moonlight per pixel from the smoothed normal: a contrast curve applied per vertex
        // and then interpolated would show the triangles.
        // (The stretched read also ribs the light finely down the fall line: flutes too small to bake.)
        const facing = max(dot(normalize(attribute('normal', 'vec3')), MOON).add(broad.sub(0.5).mul(0.2)), 0);
        const lit = smoothstep(LIT_RAMP[0], LIT_RAMP[1], facing).toVar();
        const light = attribute('aLight', 'vec2');
        // The sweeps lean with the moon's light (it falls from the upper left), soft-edged.
        const across = positionGeometry.x.add(positionGeometry.y.mul(0.42)).toVar();
        const sweep = exp(across.sub(uSweepA.x).div(uSweepA.z).pow2().negate()).mul(uSweepA.y)
            .add(exp(across.sub(uSweepB.x).div(uSweepB.z).pow2().negate()).mul(uSweepB.y)).toVar();
        const fromRipple = length(positionGeometry.xy.sub(uRipple.xy)).sub(uRipple.z);
        const ripple = exp(fromRipple.div(uRipple.z.mul(0.07).add(16)).pow2().negate()).mul(uRipple.w).toVar();
        // The hour of the night tints the moonlit side and the shade (the sky's fill) apart.
        const rock = mix(PALETTE.rockShade.mul(nightLight.uShade), PALETTE.rockLit.mul(nightLight.uMoon), lit)
            .mul(light.y).mul(rockGrain);
        const frost = mix(PALETTE.snowShade.mul(nightLight.uShade), PALETTE.snowLit.mul(nightLight.uMoon), lit)
            .mul(light.x).mul(snowGrain)
            // (A sweep lifts the moonlit snow and a little of the shade; the ripple's ring a breath.)
            .mul(sweep.mul(lit.mul(0.95).add(0.3)).add(ripple.mul(0.16)).add(1))
            .toVar();
        if (glints) {
            // Glints: in about one cell in twenty of moonlit snow a crystal catches the moon and
            // twinkles.
            // A glint is never smaller than a pixel, so the camera's drift cannot make it shimmer.
            const gp = positionGeometry.xy.div(GLINT_CELL).toVar();
            const cell = floor(gp);
            const cellId = cell.x.add(4096).mul(1031).add(cell.y.add(4096).mul(7)).toVar();
            const chance = hash(cellId);
            const spot = vec2(hash(cellId.mul(3).add(1)), hash(cellId.mul(3).add(2))).mul(0.6).add(0.2);
            const offset = fract(gp).sub(spot).mul(GLINT_CELL);
            const radius = max(fwidth(positionGeometry.x).mul(0.75), 0.32);
            const twinkle = sin(uTime.mul(1.7).add(hash(cellId.mul(3).add(3)).mul(6.283))).max(0).pow(6);
            const glint = step(uSparkle.mul(-0.016).add(0.955).sub(sweep.mul(0.03)).sub(ripple.mul(0.16)), chance)
                .mul(exp(dot(offset, offset).div(radius.mul(radius)).negate()))
                .mul(twinkle).mul(snow)
                .mul(lit)
                .mul(light.x)
                .mul(uSparkle.mul(0.8).add(1).add(ripple.mul(1.4)));
            frost.addAssign(GLINT_COLOUR.mul(nightLight.uMoon).mul(glint));
        }
        // A wind-packed shelf rolls over into fractured granite. Preserve a clear
        // silver lip at the footfalls even in the coldest shade of the foreground.
        const below = shelf.x;
        const bank = texture(graniteTexture, positionGeometry.xy.mul(vec2(0.00042, 0.00017))).r;
        const roll = below.div(bank.mul(61).add(granite.r.mul(5)).add(48)).toVar();
        const drift = float(1).sub(smoothstep(0.26, 1.55, roll)).toVar();
        const lip = exp(below.mul(-0.15));
        const ice = mix(vec3(0.024, 0.047, 0.091), vec3(0.089, 0.141, 0.244), drift)
            .add(vec3(0.134, 0.19, 0.29).mul(lip)).mul(nightLight.uMoon)
            .mul(lit.mul(0.44).add(granite.r.mul(0.31)).add(0.49))
            .mul(sweep.mul(0.62).add(ripple.mul(0.3)).add(1));
        const ground = mix(mix(rock, frost, snow), ice, drift).add(
            vec3(0.10, 0.13, 0.2).mul(attribute('aMoonResponse', 'float')).mul(uPulse),
        );
        return vec4(mix(ground, wolfhourAir(positionGeometry.x, positionGeometry.y, nightLight.uAir), surface.y), 1);
    })();
    const geometries = [];
    const props = [];
    const motion = { cameraX: 0, cameraY: 0 };
    const recentImpactXs = [];
    let triangles = 0;
    let vertices = 0;
    for (const [index, config] of RANGES.entries()) {
        const geometry = buildRange(index, scale, seed);
        geometries.push(geometry);
        triangles += geometry.index.count / 3;
        vertices += geometry.getAttribute('position').count;
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = config.name;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        group.add(mesh);
    }
    scene?.add(group);
    /** The crest (row 0) of range `index` at local x: its height and depth, interpolated. */
    const crestPoint = (index, x, relief = uPortrait.value) => {
        const geometry = geometries[index];
        const position = geometry.getAttribute('position');
        let lo = 0;
        let hi = geometry.userData.crestColumns - 1;
        const clampedX = Math.max(position.getX(lo), Math.min(position.getX(hi), x));
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (position.getX(mid) < clampedX) lo = mid;
            else hi = mid;
        }
        const t = clamp01((clampedX - position.getX(lo)) / (position.getX(hi) - position.getX(lo)));
        const height = position.getY(lo) + (position.getY(hi) - position.getY(lo)) * t;
        return {
            x: clampedX,
            y: height + relief * ridgeAdjustment(index, height),
            z: position.getZ(lo) + (position.getZ(hi) - position.getZ(lo)) * t,
        };
    };
    /**
     * Props keep their proportions while the terrain stretches with the aspect, or follow a share
     * of the stretch (`squeeze` 0..1: 0 keeps the prop's own width, 1 stretches it with the land).
     */
    const fitProps = () => {
        const stretch = group.scale.x;
        for (const prop of props) {
            const follow = stretch ** (prop.userData.wolfhourSqueeze || 0);
            prop.scale.x = (prop.userData.wolfhourScale * follow) / stretch;
            prop.position.y = prop.userData.wolfhourBase + prop.userData.wolfhourShift * uPortrait.value;
            prop.updateMatrix?.();
        }
    };
    const applyParallax = (camera) => {
        motion.cameraX = Number.isFinite(camera?.position?.x) ? camera.position.x : 0;
        motion.cameraY = Number.isFinite(camera?.position?.y) ? camera.position.y : 0;
        for (let i = 0; i < group.children.length; i++) {
            const mesh = group.children[i];
            // The response is measured in world space; group X scaling is only the
            // framing mechanism, so cancel it when assigning local mesh translation.
            mesh.position.x = (motion.cameraX * (1 - PARALLAX_RESPONSE[i])) / group.scale.x;
            mesh.position.y = motion.cameraY * (1 - PARALLAX_RESPONSE[i]);
            mesh.updateMatrix();
        }
    };
    return {
        group,
        graniteTexture,
        /** The night's light the ranges wear (the sky's, when built with it). */
        nightLight,
        motion,
        parallaxResponse: PARALLAX_RESPONSE,
        applyParallax,
        crestPoint,
        /** Resize a prop stood with addProp (its proportions are kept through aspect changes). */
        setPropScale(object, size) {
            if (!props.includes(object) || !Number.isFinite(size) || size <= 0) return;
            object.userData.wolfhourScale = size;
            object.scale.y = size;
            fitProps();
        },
        /**
         * Stand `object` on range `index` (it moves and scales with that range) at local `x`,
         * `lift` above (negative: below) its crest and `depth` in front of it; `squeeze` is the
         * share of the terrain's aspect stretch its width follows.
         */
        addProp(index, object, {
            x = 0, lift = 0, depth = 4, squeeze = 0,
        } = {}) {
            const mesh = group.children[index];
            const crest = crestPoint(index, x, 0);
            object.userData.wolfhourBase = crest.y + lift;
            object.userData.wolfhourShift = ridgeAdjustment(index, crest.y);
            object.position.set(crest.x, crest.y + lift, crest.z + depth);
            object.userData.wolfhourScale = object.scale.x;
            object.userData.wolfhourSqueeze = Math.min(1, Math.max(0, squeeze));
            mesh.add(object);
            props.push(object);
            fitProps();
            return crestPoint(index, x);
        },
        getImpactOffset(out = {}) {
            const hero = group.children[1];
            out.x = hero.position.x * group.scale.x;
            out.y = hero.position.y;
            out.z = hero.position.z;
            return out;
        },
        triangles,
        vertices,
        /**
         * A band of brighter moonlight (`slot` 0 or 1) centred on `x` of the ranges' own units,
         * `strength` 0..1.5, `width` in the same units. Strength 0: none.
         */
        setSweep(slot, x, strength, width = 300) {
            const sweep = slot === 1 ? uSweepB : uSweepA;
            sweep.value.set(
                Number.isFinite(x) ? x : 0,
                Math.max(0, Math.min(1.5, Number.isFinite(strength) ? strength : 0)),
                Math.max(40, Number.isFinite(width) ? width : 300),
            );
        },
        /**
         * The sparkle ripple: a ring of `radius` round world (`x`, `y`), `strength` 0..1 (0: none).
         * The ranges stretch with the aspect: the point is taken into their own units.
         */
        setRipple(x, y, radius, strength) {
            const stretch = group.scale.x || 1;
            uRipple.value.set(
                Number.isFinite(x) ? x / stretch : 0,
                Number.isFinite(y) ? y : 0,
                Math.max(0, Number.isFinite(radius) ? radius : 0),
                Math.max(0, Math.min(1, Number.isFinite(strength) ? strength : 0)),
            );
        },
        /** How hard play runs (0..1.5, 0 at rest): more of the moonlit snow glitters. */
        setSparkle(value) {
            uSparkle.value = Math.max(0, Math.min(1.5, Number.isFinite(value) ? value : 0));
        },
        update(time, state = {}) {
            const pulse = typeof state === 'number' ? state
                : (state.mountainPulse ?? state.ridgePulse ?? state.pulse ?? 0);
            uPulse.value = Math.max(0, Math.min(1.5, Number.isFinite(pulse) ? pulse : 0));
            uTime.value = Number.isFinite(time) ? time : 0;
        },
        resize(aspect = 16 / 9) {
            const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
            group.scale.x = Math.max(0.23, Math.min(2.7, safeAspect / (16 / 9)));
            uPortrait.value = portraitRelief(group.scale.x);
            group.updateMatrix();
            fitProps();
            // A resize can happen between camera frames: preserve each layer's current
            // world displacement without waiting for the next applyParallax call.
            for (let i = 0; i < group.children.length; i++) {
                const mesh = group.children[i];
                mesh.position.x = (motion.cameraX * (1 - PARALLAX_RESPONSE[i])) / group.scale.x;
                mesh.updateMatrix();
            }
        },
        randomImpactTarget(random = Math.random, { maxAbsX } = {}) {
            const scaleX = group.scale.x;
            const shiftX = group.children[1].position.x * scaleX;
            const localTargetX = (worldX) => (this.impactTarget(worldX, { maxAbsX }).x - shiftX) / scaleX;
            // Find the visible intervals before sampling. Randomizing first and then
            // clamping would pile impacts up at the same inner/outer shoulder edges.
            let ranges = [
                [localTargetX(-1e9), localTargetX(shiftX - 1)],
                [localTargetX(shiftX + 1), localTargetX(1e9)],
            ].filter(([lo, hi]) => hi > lo);
            const totalLength = ranges.reduce((sum, [lo, hi]) => sum + hi - lo, 0);
            if (totalLength <= 0) return this.impactTarget(shiftX, { maxAbsX });
            // History stays in terrain coordinates, so camera motion and resizing
            // cannot disguise a repeat hit on the same rock. Two exclusions always
            // leave at least half the available shoulder length to sample from.
            const separation = Math.min(80, totalLength * 0.12);
            for (const previousX of recentImpactXs) {
                const next = [];
                for (const [lo, hi] of ranges) {
                    if (previousX - separation > lo) next.push([lo, Math.min(hi, previousX - separation)]);
                    if (previousX + separation < hi) next.push([Math.max(lo, previousX + separation), hi]);
                }
                ranges = next;
            }
            const availableLength = ranges.reduce((sum, [lo, hi]) => sum + hi - lo, 0);
            const roll = random();
            let remaining = (Number.isFinite(roll) ? clamp01(roll) : 0.5) * availableLength;
            let selectedX = ranges.at(-1)[1];
            for (const [lo, hi] of ranges) {
                if (remaining <= hi - lo) { selectedX = lo + remaining; break; }
                remaining -= hi - lo;
            }
            recentImpactXs.push(selectedX);
            if (recentImpactXs.length > 2) recentImpactXs.shift();
            return this.impactTarget(selectedX * scaleX + shiftX, { maxAbsX });
        },
        impactTarget(worldX, { maxAbsX } = {}) {
            // An impact belongs to a visible massif shoulder, clear of the central board.
            // Sample the baked crest itself so low tiers and the landing sprite agree.
            const scaleX = group.scale.x;
            const hero = group.children[1];
            const shiftX = hero.position.x * scaleX;
            const localLimit = Number.isFinite(maxAbsX) && maxAbsX > 0
                ? Math.min(760, (maxAbsX + Math.abs(shiftX)) / scaleX) : 760;
            const localMinimum = Math.min(420, localLimit * 0.8);
            const requested = Number.isFinite(worldX) ? (worldX - shiftX) / scaleX : 520;
            let x = (requested < 0 ? -1 : 1)
                * Math.max(localMinimum, Math.min(localLimit, Math.abs(requested)));
            if (Number.isFinite(maxAbsX) && maxAbsX > 0) {
                const boundedWorldX = Math.max(-maxAbsX, Math.min(maxAbsX, x * scaleX + shiftX));
                x = (boundedWorldX - shiftX) / scaleX;
            }
            const geometry = geometries[1];
            const position = geometry.getAttribute('position');
            let lo = 0;
            let hi = geometry.userData.crestColumns - 1;
            while (hi - lo > 1) {
                const mid = (lo + hi) >> 1;
                if (position.getX(mid) < x) lo = mid;
                else hi = mid;
            }
            const t = clamp01((x - position.getX(lo)) / (position.getX(hi) - position.getX(lo)));
            const y = position.getY(lo) + (position.getY(hi) - position.getY(lo)) * t;
            const z = position.getZ(lo) + (position.getZ(hi) - position.getZ(lo)) * t;
            return { x: x * scaleX + shiftX, y: y + hero.position.y, z: z + hero.position.z };
        },
        dispose() {
            group.removeFromParent();
            for (const prop of props) prop.removeFromParent();
            props.length = 0;
            for (const geometry of geometries) geometry.dispose();
            material.dispose();
            graniteTexture.dispose();
            recentImpactXs.length = 0;
            group.clear();
        },
    };
}
