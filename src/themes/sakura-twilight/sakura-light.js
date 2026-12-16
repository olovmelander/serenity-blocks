/**
 * Sakura Twilight — the garden's light, air and wind.
 *
 * Three lights make the picture: a low moon behind the trees (one static shadow map,
 * read by every material), the last rose of the afterglow along the horizon, and the
 * warm lanterns under the blossom. Materials stay unlit node materials and call into this
 * rig, so both renderer backends shade identically: `moonlight()` says where the moon
 * reaches, `lamps()` adds the lanterns, `haze()` gives every surface the same air, `wind()`
 * moves bark and blossom together, and `rings()` is the light a locked piece sends out
 * across the lake and the grass.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, Loop, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, dot, exp, float, length, max, mix, normalize,
    positionWorld, pow, saturate, shadow, sin, smoothstep, texture, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import { sakuraHourAt } from './sakura-hours.js';
import { sakuraWeatherAt } from './sakura-weather.js';
import { widthPcfShadowFilter } from '../shared/width-pcf-shadow-filter.js';
import { redrawStaticShadow } from '../shared/static-shadow-draws.js';

const TAU = Math.PI * 2;
/** The steady evening breeze; hot play freshens it (update()). */
export const SAKURA_BREEZE = 0.24;
export const SAKURA_RING_SLOTS = 6;
/** How long a ring is worth keeping (its light has fallen under a few percent by then). */
const RING_LIFE = 6;
export const SAKURA_RING_SPEED = 6.89;
/** Frames after the shadows were framed on which the static map is drawn again. */
const SHADOW_REDRAWS = new Set([45, 150, 300, 600, 1200]);

/** Unit vector from the scene toward a moon at `azimuth` (right of -Z) and `elevation` degrees. */
export function sakuraMoonDirection(azimuth, elevation, target = new THREE.Vector3()) {
    const a = THREE.MathUtils.degToRad(azimuth);
    const e = THREE.MathUtils.degToRad(elevation);
    return target.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** Four channels of tileable value noise at rising frequencies. */
function createNoiseTexture(rng, size = 128) {
    const data = new Uint8Array(size * size * 4);
    [4, 8, 16, 32].forEach((cells, channel) => {
        const lattice = new Float32Array(cells * cells);
        for (let i = 0; i < lattice.length; i += 1) lattice[i] = rng();
        const at = (x, y) => lattice[(y % cells) * cells + (x % cells)];
        for (let y = 0; y < size; y += 1) {
            for (let x = 0; x < size; x += 1) {
                const fx = (x / size) * cells;
                const fy = (y / size) * cells;
                const x0 = Math.floor(fx);
                const y0 = Math.floor(fy);
                const tx = (fx - x0) * (fx - x0) * (3 - 2 * (fx - x0));
                const ty = (fy - y0) * (fy - y0) * (3 - 2 * (fy - y0));
                const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
                const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
                data[(y * size + x) * 4 + channel] = Math.round((top * (1 - ty) + bottom * ty) * 255);
            }
        }
    });
    const noise = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    noise.wrapS = THREE.RepeatWrapping;
    noise.wrapT = THREE.RepeatWrapping;
    noise.magFilter = THREE.LinearFilter;
    noise.minFilter = THREE.LinearMipmapLinearFilter;
    noise.generateMipmaps = true;
    noise.colorSpace = THREE.NoColorSpace;
    noise.name = 'SakuraValueNoise';
    noise.needsUpdate = true;
    return noise;
}

export class SakuraLight {
    /** `lamps` is the garden's lantern list ([{x, y, z, power}]) in priority order. */
    constructor({ tier, rng = Math.random, lamps = [] }) {
        this.tier = tier;
        this.uTime = uniform(0);
        this.uBoard = uniform(new THREE.Vector4(0.385, 0.615, 0, 0));
        this.uHud = uniform(new THREE.Vector4(-1, -1, -1, -1));
        this.uFeature = uniform(new THREE.Vector4(1, 1, 1, 1));
        this.uBreeze = uniform(1);
        this.moonDirection = sakuraMoonDirection(26.5, 14);
        this.uMoonDir = uniform(this.moonDirection.clone());
        this.uMoonColor = uniform(new THREE.Color(0.5, 0.66, 1.0));
        // Sky: indigo overhead, violet in the middle air, rose where the sun went down.
        this.uZenith = uniform(new THREE.Color(0.004, 0.006, 0.03));
        this.uVault = uniform(new THREE.Color(0.028, 0.017, 0.085));
        this.uHorizon = uniform(new THREE.Color(0.07, 0.038, 0.13));
        this.uAfterglow = uniform(new THREE.Color(0.46, 0.12, 0.17));
        this.uEmber = uniform(new THREE.Color(0.85, 0.34, 0.2));
        this.uGlowDir = uniform(new THREE.Vector2(-0.42, -0.9).normalize());
        this.uSkyLight = uniform(new THREE.Color(0.2, 0.11, 0.24));
        this.uBounce = uniform(new THREE.Color(0.06, 0.035, 0.07));
        this.uHaze = uniform(0.0018);
        this.uMist = uniform(0.003);
        // The high cirrus in shade and lit, and how many stars show (the hours turn them).
        this.uCloudShade = uniform(new THREE.Color(0x241a3c));
        this.uCloudLit = uniform(new THREE.Color(0x4a3a6e));
        this.uStars = uniform(1);
        this.uWaterLevel = uniform(0);
        // Wind: a steady breeze, gusts that roll across the garden, and up to three travelling
        // fronts (SakuraReactions' slots): the first in uFront (x, strength, width), the other
        // two in uFront2 (x, strength, x, strength).
        this.uWindDir = uniform(new THREE.Vector3(0.96, 0, 0.28));
        this.uWind = uniform(SAKURA_BREEZE);
        this.uGust = uniform(0);
        this.uFront = uniform(new THREE.Vector4(0, 0, 14, 0)); // x, strength, width
        this.uFront2 = uniform(new THREE.Vector4(0, 0, 0, 0));
        // Gameplay envelopes shared by every material.
        this.uGlow = uniform(0);
        this.uSpirit = uniform(0);
        this.uLampGain = uniform(1);
        this.uLampColor = uniform(new THREE.Color(2.9, 1.28, 0.4));
        // The hour of the night (sakura-hours.js): the colours above are the first hour's, and
        // setHour() turns them. The lanterns' burn and the lens's iris follow it too.
        this.hour = sakuraHourAt(0);
        this.hourPhase = 0;
        // The air (sakura-weather.js): the first air is the garden as it was built, and
        // setWeather() turns it. The cloud travels on a clock of its own (`uCloudClock`, seconds
        // of drift at the resting pace), so a change of pace never jumps the sky.
        this.weather = sakuraWeatherAt(0);
        this.weatherPhase = 0;
        this.uCloud = uniform(this.weather.cloud);
        this.uWisps = uniform(this.weather.wisps);
        this.uMackerel = uniform(this.weather.mackerel);
        this.uVeil = uniform(this.weather.veil);
        this.uGalaxy = uniform(0);
        this.uCalm = uniform(this.weather.calm);
        this.uBanks = uniform(this.weather.banks);
        this.uCap = uniform(this.weather.cap);
        this.uSea = uniform(this.weather.sea);
        this.uBanner = uniform(this.weather.banner);
        this.uFireflies = uniform(this.weather.fireflies);
        this.uCloudClock = uniform(0);
        this.cloudTime = Number.NaN;
        // Where the moon stands as (azimuth right of -Z, sine of its elevation): the sky's cloud
        // is drawn in those two, and is lit from there.
        this.uMoonAzEl = uniform(new THREE.Vector2(
            Math.atan2(this.moonDirection.x, -this.moonDirection.z),
            this.moonDirection.y,
        ));
        this.lampCount = Math.min(tier.lamps, lamps.length);
        this.lampList = lamps.slice(0, this.lampCount);
        this.lampData = this.lampList.map((lamp) => new THREE.Vector4(lamp.x, lamp.y, lamp.z, lamp.power ?? 1));
        this.lampNodes = this.lampCount > 0 ? uniformArray(this.lampData, 'vec4') : null;
        // Rings: x, z, birth time, strength.
        this.ringData = Array.from({ length: SAKURA_RING_SLOTS }, () => new THREE.Vector4(0, 0, -1000, 0));
        this.ringNodes = uniformArray(this.ringData, 'vec4');
        this.ringCursor = 0;
        this.noiseTexture = createNoiseTexture(rng);
        this.buildShaderFunctions();

        this.moon = new THREE.DirectionalLight(0xffffff, 1);
        this.moon.name = 'SakuraLowMoon';
        this.moon.castShadow = true;
        const { shadow: moonShadow } = this.moon;
        moonShadow.mapSize.set(tier.shadowMap[0], tier.shadowMap[1]);
        // The moon is low: a ground texel spans a long way in depth, so the bias is generous.
        moonShadow.bias = -0.0024;
        moonShadow.normalBias = 0.05;
        moonShadow.radius = 2.4;
        // three r186's PCF (its disc scaled by the texel width on both axes): r187's per-axis disc
        // grained the petals on this 2:1 map. See shared/width-pcf-shadow-filter.js.
        moonShadow.filterNode = widthPcfShadowFilter;
        // The garden never moves under a fixed moon, so its shadows are drawn once.
        moonShadow.autoUpdate = false;
        moonShadow.needsUpdate = true;
        this.shadowNode = shadow(this.moon);
        this.shadowFrames = 0;
        this.shadowDraws = 0;
        this.shadowBox = {
            centre: new THREE.Vector3(0, 7, -24), halfWidth: 78, halfHeight: 34, depth: 320,
        };
        // The first hour and the first air, in full: the haze, the mist, the stars, the river.
        this.paintAir();
    }

    /** Stand the moon somewhere else (each framing has its own) and redraw the shadows. */
    setMoon(azimuth, elevation) {
        sakuraMoonDirection(azimuth, elevation, this.moonDirection);
        this.uMoonDir.value.copy(this.moonDirection);
        this.uMoonAzEl.value.set(
            Math.atan2(this.moonDirection.x, -this.moonDirection.z),
            this.moonDirection.y,
        );
        this.frameShadows();
    }

    /** Aim the shadow camera so its box holds everything the play camera can see. */
    frameShadows() {
        const { moon } = this;
        const {
            centre, halfWidth, halfHeight, depth,
        } = this.shadowBox;
        moon.position.copy(centre).addScaledVector(this.moonDirection, depth * 0.5);
        moon.target.position.copy(centre);
        const { camera } = moon.shadow;
        camera.left = -halfWidth;
        camera.right = halfWidth;
        camera.top = halfHeight;
        camera.bottom = -halfHeight;
        camera.near = 1;
        camera.far = depth;
        camera.updateProjectionMatrix();
        moon.updateMatrixWorld(true);
        moon.target.updateMatrixWorld(true);
        moon.shadow.needsUpdate = true;
        this.shadowFrames = 0;
        this.shadowDraws = 0;
    }

    addTo(group) {
        group.add(this.moon, this.moon.target);
    }

    /** 1 where the moon reaches the fragment, 0 in shadow. */
    // Signed separation from the score panel, measured in screen fractions.
    hudDistance(x, y) {
        const panel = this.uHud;
        return max(max(panel.x.sub(x), x.sub(panel.y)), max(panel.z.sub(y), y.sub(panel.w)));
    }

    clearance(centre) {
        const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(centre, 1)));
        const x = clip.x.div(max(clip.w, 0.001)).mul(0.5).add(0.5);
        const y = clip.y.div(max(clip.w, 0.001)).mul(-0.5).add(0.5);
        const card = smoothstep(0.004, 0.045, max(this.uBoard.x.sub(x), x.sub(this.uBoard.y)));
        return card.mul(smoothstep(0.005, 0.037, this.hudDistance(x, y)));
    }

    moonlight() {
        return float(this.shadowNode);
    }

    noise(coordinate) {
        return texture(this.noiseTexture, coordinate);
    }

    /**
     * The helpers every material shares. The lantern and ring arrays are walked by real
     * shader loops: unrolled in JavaScript they paste ten copies of the lamp maths into
     * every material, and the shader compiler then spends many seconds on the garden's
     * first frame. They stay inline functions (no `setLayout`): in three r186 a function
     * with a layout is generated once and reused, so the uniforms it captures are never
     * declared in the next material that calls it.
     */
    buildShaderFunctions() {
        this.skyFn = Fn(([direction]) => {
            const overhead = saturate(direction.y);
            const low = overhead.oneMinus();
            const flat = normalize(vec2(direction.x, direction.z).add(vec2(0.0001, 0)));
            const toward = dot(flat, this.uGlowDir).mul(0.5).add(0.5);
            const vault = mix(this.uZenith, this.uVault, pow(low, 2.2));
            // A slim, hot western rim below a broad indigo vault. Keep the warm band
            // directional so the moon has its own cool air on the opposite shore.
            const sunset = pow(toward, 7);
            const band = mix(this.uHorizon, this.uAfterglow, sunset);
            const ember = this.uEmber.mul(pow(low, 18).mul(sunset));
            const moonward = saturate(dot(direction, this.uMoonDir));
            const halo = this.uMoonColor.mul(pow(moonward, 9).mul(0.012).add(pow(moonward, 90).mul(0.06)));
            return mix(vault, band, pow(low, 8.1)).add(ember).add(halo)
                .mul(this.uSpirit.mul(0.18).add(1));
        });

        this.hazeFn = Fn(([colour, world, strength]) => {
            const offset = world.sub(cameraPosition);
            const range = length(offset);
            const direction = offset.div(max(range, 0.001));
            const height = max(world.y.sub(this.uWaterLevel), 0.5);
            // The air thins with height (a ray to the summit crosses less of it than one
            // along the water), and a shallow mist lies on the lake itself.
            const thick = height.mul(0.02);
            const column = thick.negate().exp().oneMinus().div(thick);
            const low = exp(height.mul(-0.4));
            const amount = exp(range.mul(this.uHaze.mul(column).add(this.uMist.mul(low))).negate()).oneMinus();
            // The air takes the colour of the sky behind it, so distance melts into the horizon.
            const air = this.skyFn(normalize(vec3(direction.x, max(direction.y, 0).mul(0.5).add(0.035), direction.z)));
            // Aerial perspective cools the shaded slopes well before the sunset
            // floods the very lowest mist. Keep warm light out of foreground blacks.
            const scatter = mix(this.uVault.mul(1.7), air, low.mul(0.35).add(0.52));
            return mix(colour, scatter, saturate(amount.mul(strength)));
        });

        this.ringsFn = Fn(([point]) => {
            // x: band of light on each front, y: the wave under it, zw: outward push.
            const sum = vec4(0).toVar();
            Loop(SAKURA_RING_SLOTS, ({ i }) => {
                const ring = this.ringNodes.element(i);
                const offset = point.sub(ring.xy);
                const radius = max(length(offset), 0.001);
                const age = this.uTime.sub(ring.z);
                const front = radius.sub(age.mul(SAKURA_RING_SPEED));
                // A thin crest followed by a much fainter trough. Keep the
                // reflection legible through two waves crossing at once.
                const wake = front.add(0.75);
                const packet = exp(front.mul(front).mul(-15))
                    .add(exp(wake.mul(wake).mul(-6)).mul(0.46))
                    .mul(ring.w).mul(exp(age.mul(-0.94)))
                    .mul(saturate(age.mul(8)));
                const ripple = sin(front.mul(6.6)).mul(packet);
                sum.addAssign(vec4(packet, ripple, offset.div(radius).mul(ripple)));
            });
            return sum;
        });

        if (!this.lampCount) return;
        this.lampsFn = Fn(([world, normal, shaped]) => {
            const total = float(0).toVar();
            Loop(this.lampCount, ({ i }) => {
                const lamp = this.lampNodes.element(i);
                const offset = lamp.xyz.sub(world);
                const distanceSq = dot(offset, offset);
                const reach = float(1).div(distanceSq.mul(0.05).add(1));
                const order = float(i);
                const flicker = sin(this.uTime.mul(order.mul(0.83).add(6.1)).add(order.mul(2.1)))
                    .mul(sin(this.uTime.mul(order.mul(0.37).add(2.3)).add(order))).mul(0.07).add(0.93);
                const facing = saturate(dot(normal, offset.div(max(distanceSq, 0.0001).sqrt())).mul(0.6).add(0.4));
                total.addAssign(reach.mul(reach).mul(lamp.w).mul(flicker).mul(mix(float(1), facing, shaped)));
            });
            return this.uLampColor.mul(total).mul(this.uLampGain);
        });
    }

    /** Sky radiance seen along a unit direction (no stars, no disc: the dome adds those). */
    sky(direction) {
        return this.skyFn(direction);
    }

    /** Aerial perspective: distance and the mist over the water fade a colour into the air. */
    haze(colour, { world = positionWorld, strength = 1 } = {}) {
        return this.hazeFn(colour, world, float(strength));
    }

    /** Hemisphere ambient: violet sky from above, a dim bounce from the ground. */
    ambient(normal) {
        return mix(this.uBounce, this.uSkyLight, normal.y.mul(0.5).add(0.5));
    }

    /** Warm light from the lanterns reaching a point (optionally shaped by its normal). */
    lamps(world, normal = null) {
        if (!this.lampsFn) return vec3(0);
        return this.lampsFn(world, normal || vec3(0, 1, 0), float(normal ? 1 : 0));
    }

    /**
     * The rings a locked piece sends out: `band` is the light riding each expanding
     * front, `wave` the signed wave under it (for the water), `push` the outward direction
     * scaled by that wave.
     */
    rings(point) {
        const sum = this.ringsFn(point);
        return { band: sum.x, wave: sum.y, push: sum.zw };
    }

    /**
     * Start a ring at world (x, z). It takes a spent slot, else the one with the least light left
     * (strength × its fade), so a lock's small ring never cuts a quad's still spreading across the
     * lake. Allocates nothing.
     */
    ring(x, z, strength) {
        if (!(strength > 0) || !Number.isFinite(x) || !Number.isFinite(z)) return false;
        const now = this.uTime.value;
        let slot = this.ringCursor;
        let least = Infinity;
        for (let step = 0; step < SAKURA_RING_SLOTS; step += 1) {
            const index = (this.ringCursor + step) % SAKURA_RING_SLOTS;
            const ring = this.ringData[index];
            const age = now - ring.z;
            const left = age >= RING_LIFE || age < 0 ? 0 : ring.w * Math.exp(-age * 0.55);
            if (left < least) {
                least = left;
                slot = index;
                if (left === 0) break;
            }
        }
        this.ringData[slot].set(x, z, now, Math.min(1.6, strength));
        this.ringCursor = (slot + 1) % SAKURA_RING_SLOTS;
        return true;
    }

    resetRings() {
        this.ringData.forEach((ring) => ring.set(0, 0, -1000, 0));
        this.ringCursor = 0;
    }

    /** How hard the fronts crossing the garden push at world x (TSL): one bell per front. */
    front(x) {
        const bell = (at, strength) => exp(x.sub(at).div(this.uFront.z).pow2().negate()).mul(strength);
        return bell(this.uFront.x, this.uFront.y)
            .add(bell(this.uFront2.x, this.uFront2.y))
            .add(bell(this.uFront2.z, this.uFront2.w));
    }

    /**
     * World-space wind offset for a point on a tree. `sway` is how far the wind may carry
     * the point (0 at the trunk, 1 at twig tips); `phase` keeps each limb out of step.
     */
    wind({
        world, base, height, treePhase, sway, phase,
    }) {
        const t = this.uTime;
        const along = world.x.mul(this.uWindDir.x).add(world.z.mul(this.uWindDir.z));
        const swell = sin(along.mul(0.05).sub(t.mul(0.85)).add(world.x.mul(0.021))).mul(0.5).add(0.5);
        const force = this.uWind.mul(this.uBreeze).add(this.uGust.mul(swell.mul(0.7).add(0.65)))
            .add(this.front(world.x));
        const lift = saturate(world.y.sub(base.y).div(height));
        const lean = lift.mul(lift).mul(height).mul(0.011).mul(force)
            .mul(sin(t.mul(0.55).add(treePhase.mul(TAU))).mul(0.35).add(0.75));
        const limb = sway.mul(sway).mul(force).mul(
            sin(t.mul(1.5).add(phase.mul(TAU)).add(along.mul(0.21))).mul(0.26)
                .add(sin(t.mul(2.7).add(phase.mul(15.1))).mul(0.11)),
        );
        const bob = sway.mul(force).mul(sin(t.mul(1.9).add(phase.mul(9.4)))).mul(0.07);
        const push = lean.add(limb);
        return vec3(this.uWindDir.x.mul(push), bob.sub(limb.abs().mul(0.15)), this.uWindDir.z.mul(push));
    }

    /**
     * The hour of the night, `phase` hours in (sakura-hours.js): the moonlight, the sky, the air,
     * the cirrus, the stars and the lanterns' flame take its colours. The moon stays where it is,
     * so the static shadow map stands.
     */
    setHour(phase) {
        const p = Number.isFinite(phase) ? phase : this.hourPhase;
        this.hourPhase = p;
        const hour = sakuraHourAt(p, this.hour);
        const paint = (node, rgb) => node.value.setRGB(rgb[0], rgb[1], rgb[2]);
        paint(this.uMoonColor, hour.moon);
        paint(this.uZenith, hour.zenith);
        paint(this.uVault, hour.vault);
        paint(this.uHorizon, hour.horizon);
        paint(this.uAfterglow, hour.afterglow);
        paint(this.uEmber, hour.ember);
        paint(this.uSkyLight, hour.skyLight);
        paint(this.uBounce, hour.bounce);
        paint(this.uLampColor, hour.lampColor);
        paint(this.uCloudShade, hour.cloudShade);
        paint(this.uCloudLit, hour.cloudLit);
        this.paintAir();
        return hour;
    }

    /**
     * The air, `phase` airs in (sakura-weather.js): the cloud and its kinds, the veil, how the
     * lake lies, the mist, what the mountain wears. The hour and the air share the haze, the mist
     * and the stars (paintAir()).
     */
    setWeather(phase) {
        const p = Number.isFinite(phase) ? phase : this.weatherPhase;
        this.weatherPhase = p;
        const weather = sakuraWeatherAt(p, this.weather);
        this.uCloud.value = weather.cloud;
        this.uWisps.value = weather.wisps;
        this.uMackerel.value = weather.mackerel;
        this.uVeil.value = weather.veil;
        this.uCalm.value = weather.calm;
        this.uBanks.value = weather.banks;
        this.uCap.value = weather.cap;
        this.uSea.value = weather.sea;
        this.uBanner.value = weather.banner;
        this.uFireflies.value = weather.fireflies;
        this.paintAir();
        return weather;
    }

    /** What the hour and the air set together: the haze, the mist, the stars, the river of heaven. */
    paintAir() {
        const { hour, weather } = this;
        // (A veil thickens the far air a little; the mist on the water is the air's own to raise.)
        this.uHaze.value = hour.haze * (1 + 0.3 * weather.veil);
        /** The mist on the water at rest; when the game ends it closes in (update()). */
        this.mistAtRest = hour.mist * weather.mist;
        this.uMist.value = this.mistAtRest;
        this.uStars.value = hour.stars * weather.stars;
        this.uGalaxy.value = Math.min(1, hour.galaxy * weather.galaxy);
    }

    /** How dense the moon's shafts stand in the air (SakuraPost multiplies its beams by it). */
    get shafts() {
        return this.hour.beams * this.weather.shafts;
    }

    /** How the hour sets the lens's iris (SakuraPost multiplies its exposure by it). */
    get hourExposure() {
        return this.hour.exposure;
    }

    /**
     * `frame` is the reactions' frame (with `front`, the strongest front in world x, and `fronts`,
     * every front crossing, from SakuraPetalDirector). The boughs bend under `sway` (the gust on
     * its spring) when it is given, else the gust itself.
     *
     * How hot play runs (`level`, `fever`) is the night the garden wears: the breeze freshens,
     * the paper lanterns burn up and the blossom glows from within, and in a fever the festival
     * lanterns blaze. The lanterns' answer to each event is a little smaller then, so the sustained
     * light carries the build instead of every lock pulsing the whole garden.
     */
    update(time, frame = {}) {
        this.uTime.value = Number.isFinite(time) ? Math.max(0, time) : this.uTime.value;
        const clamp01 = (value) => (Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0);
        const level = clamp01(frame.level);
        const fever = clamp01(frame.fever);
        const motion = Number.isFinite(frame.motion) ? clamp01(frame.motion) : 1;
        const hush = clamp01(frame.hush);
        if (Object.hasOwn(frame, 'lead')) {
            const { lead, release } = frame;
            this.uFeature.value.set(
                lead === 'spin' || lead === 'turn' ? release : 0,
                lead === 'level' ? release : 0,
                lead === 'perfect' ? release : 0,
                lead === 'drop' ? release : 0,
            );
        }
        // Slow swells move independently of the hour and weather wheels.
        const seconds = this.uTime.value;
        const breath = Math.sin(seconds * 0.173) * 0.55 + Math.sin(seconds * 0.31) * 0.45;
        this.uBreeze.value = 1 + breath * 0.31 * motion;
        // The cloud's own clock: seconds of travel at the air's pace. A clock that stood still,
        // went back or jumped (a seek, a pause) lands where the resting pace would have brought it.
        const now = this.uTime.value;
        const step = now - this.cloudTime;
        this.cloudTime = now;
        // Scale the distance travelled this frame so changing motion never jumps the sky.
        if (step > 0 && step <= 0.5) this.uCloudClock.value += step * this.weather.drift * motion;
        else if (!(step === 0)) this.uCloudClock.value = now;
        this.uGust.value = clamp01(Number.isFinite(frame.sway) ? frame.sway : frame.gust) * 1.6;
        // (The air sets the breeze at rest; Reduce motion holds a fresh wind to the garden's own.)
        const breeze = SAKURA_BREEZE * (1 + (this.weather.wind - 1) * (this.weather.wind > 1 ? motion : 1));
        this.uWind.value = breeze * (1 - hush * 0.6) + (0.07 * level + 0.06 * fever) * motion * (1 - hush);
        this.uGlow.value = clamp01(Math.max(clamp01(frame.glow), 0.3 * level + 0.35 * fever));
        // The game is over: the mist closes in over the lake and the fireflies settle.
        if (Number.isFinite(this.mistAtRest)) this.uMist.value = this.mistAtRest * (1 + 1.5 * hush);
        this.uBanks.value = this.weather.banks * (1 + 0.9 * hush);
        this.uFireflies.value = this.weather.fireflies * (1 - 0.6 * hush);
        this.uSpirit.value = clamp01(frame.spirit);
        // (The hour sets how the lanterns burn at rest: brightest in the lantern night, low at dawn.)
        this.uLampGain.value = (1 + clamp01(frame.lanterns) * 0.7 * (1 - 0.35 * level)
            + 0.3 * level + 0.35 * fever) * (1 - hush * 0.7) * this.hour.lampGain;
        const fronts = Array.isArray(frame.fronts) && frame.fronts.length ? frame.fronts : null;
        const at = (index) => {
            let front = index === 0 ? frame.front : null;
            if (fronts) front = fronts[index];
            return front && Number.isFinite(front.x) ? front : null;
        };
        const first = at(0);
        const second = at(1);
        const third = at(2);
        const push = (front) => (front ? clamp01(front.strength) * 2.2 : 0);
        this.uFront.value.set(first ? first.x : 0, push(first), 14, 0);
        this.uFront2.value.set(second ? second.x : 0, push(second), third ? third.x : 0, push(third));
        // Pipelines may still be compiling when the first shadow map is drawn; redraw it
        // over its first draws (shared/static-shadow-draws.js) so no late tree is missing from the static map. In the game
        // the prewarm compiles asynchronously and skips what is not ready, so on a busy machine
        // the casters' shadow pipelines can come later than frame 150: a few later redraws
        // (one shadow pass each) keep the near grass from standing in full moonlight.
        this.shadowFrames += 1;
        redrawStaticShadow(this, this.moon.shadow, SHADOW_REDRAWS.has(this.shadowFrames));
    }

    dispose() {
        this.noiseTexture.dispose();
        this.shadowNode.dispose?.();
        this.moon.shadow.dispose();
        this.moon.removeFromParent();
        this.moon.target.removeFromParent();
        this.moon.dispose();
    }
}
