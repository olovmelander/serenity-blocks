/**
 * The night the aurora hangs in: a sky dome (gradient, airglow, Milky Way, and the curtain
 * buffer read by view direction), a catalogue of star sprites, and a pool of meteors.
 * Everything is placed by direction from the rendering camera, so the lake's mirror pass
 * reflects stars and meteors without any special handling.
 *
 * The stars and the Milky Way turn round the pole with the hours of the night
 * (aurora-hours.js: `skyTurn`, the cosine and sine of the turn): the catalogue covers the
 * whole ring of sky that can ever come round into view, and a level-up, which moves the
 * night an hour on, is seen as the sky wheeling.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, abs, atan, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, dot, exp, float,
    instanceIndex, instancedBufferAttribute, length, max, mix, normalize, positionGeometry,
    positionWorld, select, sin, smoothstep, sqrt, texture, uniformArray, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { MOON_RADIUS, SKY_POLE } from './aurora-hours.js';

const DOME_RADIUS = 9000;
const STAR_RADIUS = 8200;
/** Stars smaller than this many device pixels shimmer as the camera breathes. */
const MIN_STAR_PIXELS = 1.7;
const DEG = Math.PI / 180;
/**
 * The catalogue's ring of sky, as angles from the pole: everything the turning sky can bring
 * into view (the frame never looks within STAR_NEAR of the pole, and nothing further from it
 * than STAR_FAR ever rises over the range).
 */
const STAR_NEAR = 14 * DEG;
const STAR_FAR = 108 * DEG;
/**
 * The ring is this many times the patch of sky the frame used to hold alone: a tier's
 * `starCount` is the stars of that patch, so the sky keeps its density all the way round.
 */
export const STAR_RING = 2.75;
/** Two directions square to the pole: the frame the catalogue is laid out in. */
const POLE_X = Object.freeze([1, 0, 0]);
const POLE_Y = Object.freeze([0, SKY_POLE[2], -SKY_POLE[1]]);

/**
 * Turn a direction round the pole by the sky's turn (`cs`: its cosine and sine). `way` +1
 * takes a catalogue direction to where it stands tonight (the stars wheel anticlockwise
 * round the pole, as they do looking north); −1 takes a view direction back to the catalogue.
 */
function turnSky(v, cs, way) {
    const pole = vec3(SKY_POLE[0], SKY_POLE[1], SKY_POLE[2]);
    return v.mul(cs.x)
        .add(cross(pole, v).mul(cs.y.mul(-way)))
        .add(pole.mul(dot(pole, v).mul(cs.x.oneMinus())));
}

const direction = (azimuth, elevation) => new THREE.Vector3(
    Math.cos(elevation) * Math.sin(azimuth),
    Math.sin(elevation),
    -Math.cos(elevation) * Math.cos(azimuth),
);

/** The Milky Way crosses the frame on the diagonal the main arc leaves open. */
const GALAXY_A = direction(-45 * DEG, 3 * DEG);
const GALAXY_B = direction(17 * DEG, 54 * DEG);
export const GALAXY_NORMAL = new THREE.Vector3().crossVectors(GALAXY_A, GALAXY_B).normalize();
const GALAXY_U = GALAXY_A.clone();
const GALAXY_V = new THREE.Vector3().crossVectors(GALAXY_NORMAL, GALAXY_U).normalize();

/** Mix the polar cirrus over a sky which already includes the display and the moon.
 * `sheet` carries linear curtain radiance and the cloud opacity along the same sightline.
 */
export function cloudedSky(sky, sheet, u) {
    const thin = sheet.a.mul(-1.2).add(1).max(0);
    // Thin edges scatter the colour above. Thick banks shade their own undersides.
    const scattered = u.skyHorizon.mul(0.8)
        .add(vec3(0.096, 0.116, 0.195).mul(thin))
        .add(u.auroraLight.mul(0.21))
        .add(u.moonLight.mul(0.57))
        .add(sheet.rgb.mul(thin.mul(0.59).add(0.08)));
    return mix(sky, scattered, sheet.a);
}

/** Radiance of the full moon's face: bright against the night, never a blinding disc. */
const MOON_BRIGHTNESS = 1.65;

/**
 * The moon along `rd` in the moonlit hour (aurora-hours.js; `u.moonGlow` is how much of it
 * stands, `u.moonDirection` where it is on its arc): a small pale disc with a softly darkened
 * limb and grey maria, and the glow it lifts in the sky round it. The dome draws it and the
 * cheapest tiers' analytic lake mirrors it.
 * @param {object} u shared world uniforms (moonGlow, moonDirection)
 * @param {import('three/tsl').ShaderNodeObject<any>} rd unit view direction
 * @param {THREE.Texture} noiseTexture shared noise tile
 */
export function moonRadiance(u, rd, noiseTexture) {
    const moon = u.moonDirection;
    const offset = rd.sub(moon).toVar();
    const chord = length(offset);
    // A frame across its face, for the maria.
    const across = normalize(cross(moon, vec3(0, 1, 0))).toVar();
    const face = vec2(dot(offset, across), dot(offset, cross(across, moon))).div(MOON_RADIUS).toVar();
    const r2 = dot(face, face);
    const disc = float(1).sub(smoothstep(0.84, 1.0, sqrt(r2)));
    const limb = sqrt(max(float(1).sub(r2), 0)).mul(0.35).add(0.65);
    const maria = texture(noiseTexture, face.mul(0.21).add(vec2(0.41, 0.63))).level(0);
    const albedo = mix(0.6, 1, smoothstep(0.32, 0.72, maria.b.mul(0.7).add(maria.r.mul(0.3))));
    const light = vec3(1.0, 0.97, 0.9).mul(disc.mul(limb).mul(albedo).mul(MOON_BRIGHTNESS));
    const glow = vec3(0.57, 0.72, 1).mul(exp(chord.mul(-16)).mul(0.19).add(exp(chord.mul(-90)).mul(0.64)));
    return light.add(glow).mul(u.moonGlow);
}

const STAR_TINTS = [
    [0.7, 0.81, 1.0],
    [1.0, 1.0, 1.0],
    [1.0, 0.9, 0.72],
    [1.0, 0.72, 0.5],
];

/**
 * The moon's path on ruffled water: how much of the moon the wavelet facets at a point of the
 * lake throw to the eye. `heading` is the mirrored ray's bearing (a unit vec2 in xz),
 * `slope` the tangent of its elevation and `rough` (0 glassy … 1 ruffled) how widely the
 * facets are tilted. A facet tilted toward or away from the eye lifts or drops the ray a long
 * way, one tilted sideways turns it hardly at all at this grazing angle: that is why the path
 * is long toward the eye and narrow across, wide only where the wind is on the water.
 */
export function moonPath(u, heading, slope, rough) {
    const moon = u.moonDirection;
    const flat = max(length(moon.xz), 1e-3);
    const bearing = moon.xz.div(flat);
    const lift = moon.y.div(flat).sub(slope);
    const tall = rough.mul(0.13).add(0.07);
    const wide = rough.mul(0.04).add(0.012).mul(slope.mul(5).add(1));
    const aside = heading.x.mul(bearing.y).sub(heading.y.mul(bearing.x));
    const ahead = smoothstep(0.2, 0.7, dot(heading, bearing));
    return exp(lift.mul(lift).div(tall.mul(tall).mul(-2)))
        .mul(exp(aside.mul(aside).div(wide.mul(wide).mul(-2))))
        .mul(ahead)
        .mul(u.moonGlow);
}

/**
 * Deterministic star catalogue: directions all round the ring of sky the turning night can
 * bring into view (laid out as the sky stands at the first hour), denser along the galactic
 * plane, with the steep brightness distribution of a real sky (a handful of bright stars,
 * thousands of faint ones).
 */
export function buildStarCatalogue(count, random) {
    const directions = new Float32Array(count * 3);
    const data = new Float32Array(count * 4);
    const tints = new Float32Array(count * 3);
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 40) {
        guard += 1;
        // Even over the ring: the cosine of the angle from the pole, and the angle round it.
        const round = random() * Math.PI * 2;
        const cosPole = Math.cos(STAR_FAR) + random() * (Math.cos(STAR_NEAR) - Math.cos(STAR_FAR));
        const sinPole = Math.sqrt(1 - cosPole * cosPole);
        const ax = Math.cos(round) * sinPole;
        const ay = Math.sin(round) * sinPole;
        const x = SKY_POLE[0] * cosPole + POLE_X[0] * ax + POLE_Y[0] * ay;
        const y = SKY_POLE[1] * cosPole + POLE_X[1] * ax + POLE_Y[1] * ay;
        const z = SKY_POLE[2] * cosPole + POLE_X[2] * ax + POLE_Y[2] * ay;
        const latitude = x * GALAXY_NORMAL.x + y * GALAXY_NORMAL.y + z * GALAXY_NORMAL.z;
        const v = x * GALAXY_V.x + y * GALAXY_V.y + z * GALAXY_V.z;
        // The rift in the galactic bulge blocks both the glow and the catalogue behind it.
        const rift = v * (0.12 - 0.16 * v * v);
        const lane = Math.max(0, 1 - Math.abs(latitude - rift) * 27);
        const plane = latitude / 0.155;
        if (random() > (0.28 + Math.exp(-plane * plane) * (1 - lane * 0.89)) / 1.28) continue;
        const rank = random() ** 6;
        // The first few are the named stars: larger, with diffraction spikes.
        const hero = placed < Math.min(38, Math.ceil(count / 260));
        const brightness = hero ? 0.72 + random() * 0.28 : 0.04 + rank * 0.8;
        directions.set([x, y, z], placed * 3);
        data.set([
            (0.0011 + 0.0032 * brightness ** 0.6) * (hero ? 2.3 : 1),
            0.35 + 5.2 * brightness ** 1.5,
            random() * Math.PI * 2,
            hero ? 1 : 0,
        ], placed * 4);
        const pick = random();
        let tint = STAR_TINTS[1];
        if (pick < 0.26) tint = STAR_TINTS[0];
        else if (pick > 0.9) tint = STAR_TINTS[3];
        else if (pick > 0.71) tint = STAR_TINTS[2];
        tints.set(tint, placed * 3);
        placed += 1;
    }
    return {
        count: placed, directions, data, tints,
    };
}

export class AuroraSky {
    /**
     * @param {object} options
     * @param {THREE.Object3D} options.parent group the sky objects join
     * @param {object} options.preset quality preset
     * @param {import('./aurora-curtains.js').AuroraCurtains} options.curtains
     * @param {THREE.Texture} options.noiseTexture shared noise tile (not owned)
     * @param {object} options.uniforms shared world uniforms (time, activity, viewHeight, aspect, and
     *   the hour of the night: skyZenith, skyHorizon, airglow, starGain, galaxyGain, moonGlow)
     * @param {Function} options.random seeded generator for the catalogue
     */
    constructor({
        parent, preset, curtains, atmosphere = null, noiseTexture, uniforms, random,
    }) {
        this.parent = parent;
        this.preset = preset;
        this.uniforms = uniforms;
        this.atmosphere = atmosphere;
        this.disposed = false;
        this.group = new THREE.Group();
        this.group.name = 'Aurora — sky';
        parent.add(this.group);
        this.geometries = new Set();
        this.materials = new Set();
        this.createDome(curtains, noiseTexture);
        this.createStars(random, curtains);
        this.createMeteors();
    }

    createDome(curtains, noiseTexture) {
        const u = this.uniforms;
        const material = new THREE.MeshBasicNodeMaterial({
            side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
        });
        material.name = 'Aurora — sky dome';
        material.colorNode = Fn(() => {
            const rd = normalize(positionWorld.sub(cameraPosition)).toVar();
            const up = clamp(rd.y, 0, 1).toVar();
            // The hour of the night (aurora-hours.js) sets the gradient and the horizon band:
            // green airglow, or the deep blue rim of the last twilight.
            const sky = mix(u.skyZenith, u.skyHorizon, exp(up.mul(-5.2))).toVar();
            sky.addAssign(u.airglow.mul(exp(up.mul(-13))));

            // Milky Way: a soft band along the galactic plane, broken by cloud structure
            // and a dark dust lane, fading into the horizon haze.
            // It turns round the pole with the stars: read it where this direction stood at the
            // first hour.
            const fixed = turnSky(rd, u.skyTurn, -1).toVar();
            const plane = dot(fixed, vec3(GALAXY_NORMAL.x, GALAXY_NORMAL.y, GALAXY_NORMAL.z));
            If(abs(plane).lessThan(0.46), () => {
                const v = dot(fixed, vec3(GALAXY_V.x, GALAXY_V.y, GALAXY_V.z)).toVar();
                const along = atan(v, dot(fixed, vec3(GALAXY_U.x, GALAXY_U.y, GALAXY_U.z)));
                const at = vec2(along, plane).toVar();
                const broad = texture(noiseTexture, at.mul(0.64).add(0.31)).level(1).toVar();
                const detail = texture(noiseTexture, at.mul(1.65).add(0.67)).level(0).toVar();
                const knots = texture(noiseTexture, at.mul(4.4).add(vec2(0.24, 0.57))).level(1).toVar();
                const rift = v.mul(v.mul(v).mul(-0.16).add(0.12))
                    .add(broad.a.sub(0.5).mul(0.097)).add(detail.b.sub(0.5).mul(0.04))
                    .add(knots.g.sub(0.5).mul(0.019));
                const lat = plane.sub(rift).toVar();
                const dust = exp(lat.mul(lat).mul(detail.a.mul(-2200).sub(890))).toVar();
                const band = exp(plane.mul(plane).mul(-42)).toVar();
                const clouds = smoothstep(0.19, 0.83, broad.b.mul(0.53).add(detail.b.mul(0.33)).add(knots.a.mul(0.14)));
                const granular = detail.g.mul(0.48).add(knots.r.mul(0.52)).toVar();
                const clumps = smoothstep(0.28, 0.79, granular.add(knots.b.sub(0.5).mul(0.36)));
                const density = band.mul(clouds.mul(1.02).add(0.12))
                    .mul(clumps.mul(0.89).add(0.57))
                    .mul(dust.mul(-0.95).add(1));
                const bulge = smoothstep(-0.067, 0.09, lat).mul(broad.b.mul(0.82).add(0.26));
                const stars = mix(vec3(0.38, 0.59, 1), vec3(1.0, 0.64, 0.43), bulge)
                    .add(vec3(0.23, 0.06, 0.19).mul(smoothstep(0.49, 0.72, detail.r)).mul(dust.oneMinus()));
                const outer = smoothstep(0.29, 0.46, abs(plane)).oneMinus();
                sky.addAssign(stars.mul(density).mul(outer)
                    .mul(smoothstep(0.02, 0.25, rd.y).mul(u.galaxyGain.mul(0.26))));
            });

            // A bright display lifts the whole sky a little, as it does to the eye.
            sky.mulAssign(u.activity.mul(0.35).add(1).mul(u.hush.mul(-0.49).add(1)));
            // The moon stands behind the display: the curtains' light adds over it.
            sky.addAssign(moonRadiance(u, rd, noiseTexture));
            const sheet = curtains.sampleSky(rd).toVar();
            sky.addAssign(sheet.rgb);
            sky.assign(cloudedSky(sky, sheet, u));
            // Below the horizon only the lake and the shore are ever drawn.
            sky.mulAssign(smoothstep(-0.06, 0.0, rd.y).mul(0.75).add(0.25));
            // The same air every surface sees: low arcs sink into the mist over the water.
            if (this.atmosphere) {
                return this.atmosphere.apply(sky, cameraPosition.add(rd.mul(DOME_RADIUS)), { patchy: false });
            }
            return sky;
        })();
        const geometry = new THREE.SphereGeometry(DOME_RADIUS, 48, 24);
        this.dome = new THREE.Mesh(geometry, material);
        this.dome.name = 'Aurora — sky dome';
        this.dome.renderOrder = 900;
        this.dome.frustumCulled = false;
        this.geometries.add(geometry);
        this.materials.add(material);
        this.group.add(this.dome);
    }

    createStars(random, curtains) {
        const u = this.uniforms;
        const catalogue = buildStarCatalogue(Math.round(this.preset.starCount * STAR_RING), random);
        this.starCount = catalogue.count;
        const geometry = new THREE.PlaneGeometry(1, 1);
        const material = new THREE.MeshBasicNodeMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        });
        material.name = 'Aurora — stars';
        const placed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(catalogue.directions, 3));
        // Where the star stands tonight: turned once a vertex, and carried to the pixel.
        const dir = varying(turnSky(placed, u.skyTurn, 1), 'auroraStarDirection');
        const data = instancedBufferAttribute(new THREE.InstancedBufferAttribute(catalogue.data, 4));
        const tint = instancedBufferAttribute(new THREE.InstancedBufferAttribute(catalogue.tints, 3));
        const pixels = data.x.mul(u.viewHeight);
        const drawn = max(pixels, MIN_STAR_PIXELS).mul(data.w.mul(1.3).add(1));
        material.vertexNode = Fn(() => {
            const clip = cameraProjectionMatrix.mul(cameraViewMatrix)
                .mul(vec4(cameraPosition.add(dir.mul(STAR_RADIUS)), 1)).toVar();
            const size = drawn.div(u.viewHeight).mul(2);
            const offset = positionGeometry.xy.mul(vec2(size.div(u.aspect), size));
            // A star the night has turned under the horizon is not drawn at all.
            return select(
                dir.y.lessThan(-0.03),
                vec4(0, 0, 2, 1),
                vec4(clip.xy.add(offset.mul(clip.w)), clip.z, clip.w),
            );
        })();
        const p = uv().sub(0.5).mul(2);
        const r2 = dot(p, p);
        const core = exp(r2.mul(-8.5)).add(exp(r2.mul(-2.4)).mul(0.1));
        const spikes = exp(abs(p.x).mul(-3.3)).mul(exp(p.y.mul(p.y).mul(-260)))
            .add(exp(abs(p.y).mul(-3.3)).mul(exp(p.x.mul(p.x).mul(-260))))
            .mul(data.w)
            .mul(1.85);
        // Scintillation: two incommensurate flickers, stronger low in the sky where the
        // light crosses more air.
        const low = smoothstep(0.1, 0.55, dir.y).oneMinus();
        const flicker = sin(u.time.mul(2.3).add(data.z)).mul(sin(u.time.mul(3.71).add(data.z.mul(1.7))));
        const twinkle = flicker.mul(low.mul(0.3).add(0.12)).add(1).mul(u.hush.mul(-0.58).add(1));
        // A sprite clamped up to the minimum size keeps its energy, not its radiance.
        const energy = pixels.div(drawn).mul(pixels.div(drawn)).mul(data.w.mul(0.52).add(1.18));
        const horizon = smoothstep(0.0, 0.13, dir.y);
        const reddened = mix(vec3(1.0, 0.78, 0.6), vec3(1), smoothstep(0.02, 0.3, dir.y));
        // A moonlit or a twilit sky hides the faint stars: the hour scales them all.
        const display = varying(curtains.sampleSky(dir), 'auroraStarSky');
        const glare = smoothstep(0.06, 0.85, dot(display.rgb, vec3(0.22, 0.66, 0.12)));
        const occulted = float(1).sub(smoothstep(
            MOON_RADIUS * 0.92,
            MOON_RADIUS * 1.15,
            length(dir.sub(u.moonDirection)),
        )).mul(u.moonGlow);
        const transmission = display.a.mul(-1.1).add(1).mul(glare.mul(-0.78).add(1)).mul(occulted.oneMinus());
        material.colorNode = tint.mul(reddened).mul(data.y.mul(u.starGain)).mul(core.add(spikes))
            .mul(twinkle)
            .mul(energy)
            .mul(horizon)
            .mul(transmission);
        const mesh = new THREE.InstancedMesh(geometry, material, catalogue.count);
        mesh.name = 'Aurora — star catalogue';
        mesh.frustumCulled = false;
        mesh.renderOrder = -900;
        this.stars = mesh;
        this.geometries.add(geometry);
        this.materials.add(material);
        this.group.add(mesh);
    }

    createMeteors() {
        const u = this.uniforms;
        const slots = Math.max(1, this.preset.meteorSlots);
        this.meteorSlots = slots;
        // start direction + launch time; end direction + duration; brightness, tail, width, warmth
        this.meteorStart = Array.from({ length: slots }, () => new THREE.Vector4(0, 1, 0, -100));
        this.meteorEnd = Array.from({ length: slots }, () => new THREE.Vector4(0, 1, 0, 1));
        this.meteorLook = Array.from({ length: slots }, () => new THREE.Vector4(0, 0.3, 0.004, 0));
        const start = uniformArray(this.meteorStart, 'vec4');
        const end = uniformArray(this.meteorEnd, 'vec4');
        const look = uniformArray(this.meteorLook, 'vec4');
        const geometry = new THREE.PlaneGeometry(1, 1);
        const material = new THREE.MeshBasicNodeMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        });
        material.name = 'Aurora — meteors';
        const a = start.element(instanceIndex);
        const b = end.element(instanceIndex);
        const c = look.element(instanceIndex);
        const age = u.time.sub(a.w);
        const progress = clamp(age.div(b.w), 0, 1);
        const alive = age.greaterThanEqual(0).and(age.lessThan(b.w));
        material.vertexNode = Fn(() => {
            const head = progress;
            const tail = max(progress.sub(c.y), 0);
            const at = (fraction) => cameraProjectionMatrix.mul(cameraViewMatrix)
                .mul(vec4(cameraPosition.add(normalize(mix(a.xyz, b.xyz, fraction)).mul(STAR_RADIUS)), 1));
            const clipHead = at(head).toVar();
            const clipTail = at(tail).toVar();
            const clip = at(mix(tail, head, positionGeometry.x.add(0.5))).toVar();
            const aspect = vec2(u.aspect, 1);
            const heading = clipHead.xy.div(clipHead.w).sub(clipTail.xy.div(clipTail.w)).mul(aspect);
            const along = heading.div(max(heading.length(), 1e-5));
            const across = vec2(along.y.negate(), along.x).div(aspect);
            const offset = across.mul(positionGeometry.y.mul(c.z).mul(2));
            return select(alive, vec4(clip.xy.add(offset.mul(clip.w)), clip.z, clip.w), vec4(0, 0, 2, 1));
        })();
        // Clamped: with MSAA a pixel whose centre lies off the quad extrapolates its uv past it,
        // and pow of a negative base is NaN, which the bloom spreads into a black block.
        const lengthwise = clamp(uv().x, 0, 1);
        const sideways = uv().y.sub(0.5).mul(2);
        // Leave the last part of the quad for the far side of the head. Otherwise
        // the large fireball ends in a conspicuous flat cut across the trail.
        const core = lengthwise.sub(0.976);
        const along = core.mul(mix(46, 114, smoothstep(0.004, 0.013, c.z)));
        const trail = lengthwise.pow(2.1).mul(exp(sideways.mul(sideways).mul(-13)))
            .mul(smoothstep(0.964, 0.982, lengthwise).oneMinus());
        const headGlow = exp(along.mul(along).negate().sub(sideways.mul(sideways).mul(4.5)));
        const vapor = exp(lengthwise.oneMinus().mul(-4)).mul(exp(sideways.mul(sideways).mul(-2.6)))
            .mul(smoothstep(0.935, 0.99, lengthwise).oneMinus());
        const life = max(sin(progress.mul(Math.PI)), 0).pow(0.55);
        const meteorTint = mix(vec3(0.75, 1.0, 0.9), vec3(1.0, 0.86, 0.7), c.w);
        material.colorNode = meteorTint.mul(trail.mul(0.88).add(headGlow.mul(3.7)))
            .add(vec3(0.26, 0.48, 1).mul(vapor.mul(0.33))).mul(c.x).mul(life);
        const mesh = new THREE.InstancedMesh(geometry, material, slots);
        mesh.name = 'Aurora — meteor pool';
        mesh.frustumCulled = false;
        mesh.renderOrder = -880;
        this.meteors = mesh;
        this.geometries.add(geometry);
        this.materials.add(material);
        this.group.add(mesh);
    }

    /** Fraction of its flight a slot's meteor has flown at `time` (1 or more: the slot is free). */
    meteorProgress(slot, time) {
        const age = time - this.meteorStart[slot].w;
        return age < 0 ? 0 : age / this.meteorEnd[slot].w;
    }

    /** Whether a meteor can start at `time` without cutting one still in flight. */
    hasFreeMeteorSlot(time) {
        for (let slot = 0; slot < this.meteorSlots; slot += 1) {
            if (this.meteorProgress(slot, time) >= 1) return true;
        }
        return false;
    }

    /**
     * Launch a meteor between two sky directions (unit vectors as [x, y, z]). Takes a free
     * slot, or else the meteor furthest through its flight; allocates nothing.
     */
    launchMeteor(time, from, to, {
        duration = 0.8, brightness = 1.6, tail = 0.34, width = 0.0032, warmth = 0,
    } = {}) {
        if (this.disposed) return false;
        let slot = 0;
        let furthest = -1;
        for (let i = 0; i < this.meteorSlots; i += 1) {
            const progress = this.meteorProgress(i, time);
            if (progress > furthest) {
                furthest = progress;
                slot = i;
            }
        }
        this.meteorStart[slot].set(from[0], from[1], from[2], time);
        this.meteorEnd[slot].set(to[0], to[1], to[2], Math.max(0.15, duration));
        this.meteorLook[slot].set(brightness, tail, width, warmth);
        return true;
    }

    resetMeteors() {
        for (const slot of this.meteorStart) slot.w = -100;
    }

    /** Keep the dome centred on the camera so the sky sits at infinity. */
    update(camera) {
        if (this.disposed) return;
        this.dome.position.copy(camera.position);
    }

    getDiagnostics() {
        return { stars: this.starCount, meteorSlots: this.meteorSlots };
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.group.removeFromParent();
        this.stars.dispose();
        this.meteors.dispose();
        for (const geometry of this.geometries) geometry.dispose();
        for (const material of this.materials) material.dispose();
        this.geometries.clear();
        this.materials.clear();
        this.group.clear();
    }
}
