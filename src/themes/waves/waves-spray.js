/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Waves — water in the air: the lip's standing rain, the spray a clear or a lock throws, and
 * the spindrift (the plume the offshore wind tears off the shoulder's crest). The white water a
 * dolphin tears up is in waves-splash.js; the white water where the lip lands, in
 * waves-whitewater.js.
 *
 * Everything here is slow motion, like the wave: a drop leaves the lip at the speed the water
 * was drawn over it and falls under a fraction of gravity, so it hangs, turns the low sun into
 * a spark and drifts back past the eye. Nothing is stepped on the CPU: a drop's flight is
 * closed form from the moment it left, so a held frame (four lines) holds every drop in the
 * air for free.
 *
 * All three are additive, premultiplied, and write alpha 0: light is added to the frame and
 * nothing else is touched.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, abs, attribute, cameraPosition, cameraViewMatrix, clamp, cos, dot, exp, float, fract, length, max, mix,
    normalize, positionGeometry, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import {
    FLOW, TAU, WAVE, mulberry32, wavePoint,
} from './waves-core.js';
import { GRAVITY } from './waves-acts.js';
import { LANDED_WHOLE, LANDING_ARC } from './waves-water.js';

/** Gravity in the wave's slow motion (metres a second squared): waves-acts.js has the number. */
export { GRAVITY };

export const additive = (name) => {
    const material = new THREE.MeshBasicNodeMaterial({
        fog: false,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        premultipliedAlpha: true,
        forceSinglePass: true,
        // A streak's axes turn with the drop's flight, so its winding does too.
        side: THREE.DoubleSide,
    });
    material.name = name;
    return material;
};

export const cameraRight = () => vec3(cameraViewMatrix[0].x, cameraViewMatrix[1].x, cameraViewMatrix[2].x);
export const cameraUp = () => vec3(cameraViewMatrix[0].y, cameraViewMatrix[1].y, cameraViewMatrix[2].y);

/** A quad turned to the eye and drawn out along a velocity, as the eye sees it. */
export const streak = (centre, velocity, size, stretchPerSpeed) => {
    const viewVel = cameraViewMatrix.mul(vec4(velocity, 0.0)).xyz;
    const speed = length(viewVel.xy);
    const along = viewVel.xy.div(max(speed, 1e-3));
    const across = vec2(along.y.negate(), along.x);
    const stretch = float(1.0).add(speed.mul(stretchPerSpeed));
    const local = along.mul(positionGeometry.y.mul(size).mul(stretch)).add(across.mul(positionGeometry.x.mul(size)));
    return centre.add(cameraRight().mul(local.x)).add(cameraUp().mul(local.y));
};

/**
 * How a drop takes the hour: a little of the sky, and the sun (or the moon) when it stands
 * behind it. `light` = the hour's colours (waves-tsl.js createLight).
 */
export const dropLight = (position, sun, warm, light) => {
    const toDrop = normalize(position.sub(cameraPosition));
    const forward = clamp(dot(toDrop, sun), 0.0, 1.0);
    const f2 = forward.mul(forward);
    const f8 = f2.mul(f2).mul(f2).mul(f2);
    return vec3(0.5, 0.62, 0.7).mul(light.skyTint).mul(0.6)
        .add(vec3(2.6, 1.7, 0.8).mul(f8.mul(f8)).mul(1.8).add(vec3(1.4, 0.95, 0.5).mul(f2.mul(f2)).mul(0.5))
            .mul(light.fireTint))
        .mul(mix(vec3(1.0), vec3(1.15, 1.0, 0.82), warm));
};

export const bead = () => {
    // Sky caught in the lower meniscus, with a smaller sun image on the
    // opposite side. Keep a soft central lobe when a bead is subpixel.
    const p = uv().sub(0.5).mul(2.0).toVar();
    const radius2 = dot(p, p);
    const glint = p.sub(vec2(-0.22, 0.28));
    const rim = float(1).sub(smoothstep(0.08, 0.44, abs(radius2.sub(0.47))))
        .mul(smoothstep(-0.04, 0.65, p.y.negate()));
    return exp(radius2.mul(-3.6)).mul(0.58)
        .add(exp(dot(glint, glint).mul(-16)).mul(1.05)).add(rim.mul(0.54))
        .mul(float(1).sub(smoothstep(0.65, 1.0, radius2)));
};

export const quads = (count) => {
    const base = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    geometry.setAttribute('position', base.getAttribute('position'));
    geometry.setAttribute('uv', base.getAttribute('uv'));
    geometry.instanceCount = count;
    return { base, geometry };
};

// ── The lip's standing rain ─────────────────────────────────────────────────────────────────

/**
 * Drops leaving the lip's torn edge all along the throw, each on its own loop.
 * Seeds: x where along the throw, y how far back in the torn edge (and its size),
 * z its loop's phase and length, w its speed.
 */
export function createLipRain({
    tier, U, shape, seed = 3,
}) {
    const count = tier.droplets;
    const rand = mulberry32(seed * 7919 + 11);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count * 4; i += 1) seeds[i] = rand();
    const { base, geometry } = quads(count);
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));

    const s = attribute('aSeed', 'vec4');
    const material = additive('waves-lip-rain');
    const d = shape.landing.sub(1.2).add(s.x.mul(WAVE.throwLength + 2.5));
    const z = d.negate();
    const life = s.z.mul(2.8).add(2.4);
    const age = fract(s.z.mul(7.31).add(s.x.mul(3.17)).add(U.time.div(life))).mul(life);
    const lip = shape.lipAngle(d);
    const torn = smoothstep(WAVE.lipCrest + 0.25, WAVE.lipClosed - 0.4, lip);
    // (The water's own numbers: a landed lip is a whole curtain, and its rain leaves its foot.)
    const landed = smoothstep(WAVE.lipClosed - LANDING_ARC, WAVE.lipClosed - 0.04, lip);
    const reach = mix(float(0.12), float(1.6), torn).mul(U.tear.mul(0.9).add(1.0))
        .mul(float(1.0).sub(landed.mul(LANDED_WHOLE)));
    const row = float(1.0).sub(s.y.mul(reach).mul(0.75).div(lip.mul(WAVE.rho)));
    const from = shape.point(row, z).position;
    const before = shape.point(row.sub(0.014), z).position;
    const tangent = normalize(from.sub(before));
    // Thrown harder while the lip is throwing.
    const speed = s.w.mul(0.9).add(0.45).mul(FLOW.u).mul(U.tear.mul(0.8).add(1.0));
    const stray = vec3(sin(s.w.mul(91.0)), cos(s.x.mul(57.0)), sin(s.y.mul(33.0))).mul(0.13);
    const launch = tangent.mul(speed).add(vec3(0.0, 0.0, FLOW.z)).add(stray);
    const velocity = launch.add(vec3(0.0, age.mul(-GRAVITY), 0.0));
    const centre = from.add(launch.mul(age)).add(vec3(0.0, age.mul(age).mul(-0.5 * GRAVITY), 0.0));
    const fade = smoothstep(0.0, 0.25, age)
        .mul(float(1.0).sub(smoothstep(life.mul(0.7), life, age)))
        .mul(smoothstep(0.0, 0.2, centre.y));
    // Bigger where the lip is really falling.
    const size = s.y.mul(s.y).mul(0.037).add(0.012).mul(torn.mul(0.75).add(0.4));
    const twinkle = sin(U.time.mul(s.w.mul(5.0).add(2.0)).add(s.x.mul(40.0))).mul(0.35).add(0.75);
    material.positionNode = streak(centre, velocity, size, 0.35);
    const vLook = varying(dropLight(centre, U.sun, U.warm, U.light).mul(fade).mul(twinkle), 'vWaveRain');
    material.outputNode = Fn(() => vec4(vLook.mul(bead()), 0.0))();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'waves-lip-rain';
    mesh.frustumCulled = false;
    mesh.renderOrder = 30;
    return {
        mesh,
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            base.dispose();
            material.dispose();
        },
    };
}

// ── Thrown spray ────────────────────────────────────────────────────────────────────────────

const POOL_STRIDE = 12;
/**
 * How many drops from the write cursor a new drop looks through for one that is spent (gone, or
 * in the sea). With none spent among them it takes the one nearest its end and the cursor moves
 * past them all, so a throw on top of a held quad's throw skips over it to the spent drops beyond
 * (touching a drop or two of it on the way), and when the pool is truly full it thins what hangs
 * in the air instead of cutting a hole in it. A spent drop at the cursor (the usual case) costs
 * one look.
 */
const POOL_PROBE = 256;

/** `rgb` leaned toward one colour of the spectrum (`hue` in radians) by `amount`. */
function spectrum(hue, amount, rgb, out) {
    out[0] = rgb[0] * (1 + amount * Math.cos(hue));
    out[1] = rgb[1] * (1 + amount * Math.cos(hue - 2.094));
    out[2] = rgb[2] * (1 + amount * Math.cos(hue + 2.094));
    return out;
}

// The simulation keeps its slots and reuse order. The draw stops at the last slot that can
// contribute now. Future births past it schedule a rescan, as does the last visible slot's
// expiry. Zero instances skips the draw on both backends while the mesh can still precompile.
export function createParticleDrawRange(geometry, buffer, lifeOffset) {
    let limit = 0;
    let changeAt = Infinity;
    return {
        reset() {
            limit = 0;
            changeAt = Infinity;
            geometry.instanceCount = 0;
        },
        include(slot) {
            limit = Math.max(limit, slot + 1);
            geometry.instanceCount = limit;
            changeAt = -Infinity;
        },
        update(time) {
            if (time < changeAt) return;
            changeAt = Infinity;
            geometry.instanceCount = 0;
            const { array, stride } = buffer;
            for (let i = limit - 1; i >= 0; i--) {
                const at = i * stride;
                const birth = array[at + 3];
                const end = birth + Math.max(0.05, array[at + lifeOffset]);
                if (time >= end) {
                    if (i === limit - 1) limit = i;
                } else if (time < birth) {
                    changeAt = Math.min(changeAt, birth);
                } else {
                    geometry.instanceCount = i + 1;
                    changeAt = Math.min(changeAt, end);
                    break;
                }
            }
        },
    };
}

/**
 * A ring buffer of drops thrown by events. Each is written once, when it leaves:
 * (x, y, z, birth), (vx, vy, vz, size), (r, g, b, life); the vertex stage flies it from there.
 * The cursor goes round in turn, but a new drop takes the first spent drop a few places ahead of
 * it, or, with none spent there, the one nearest its end: a drop still in the air is overwritten
 * only when every drop near the cursor is still in the air too.
 */
export class SprayPool {
    constructor({ tier, U, seed = 5 }) {
        this.count = tier.spray;
        this.U = U;
        this.seed = seed;
        this.rand = mulberry32(seed * 104729 + 3);
        this.cursor = 0;
        /** The moment the drops being thrown leave (what is still in the air is read against it). */
        this.now = 0;
        this.data = new Float32Array(this.count * POOL_STRIDE);
        const { base, geometry } = quads(this.count);
        this.buffer = new THREE.InstancedInterleavedBuffer(this.data, POOL_STRIDE);
        this.buffer.setUsage(THREE.DynamicDrawUsage);
        this.drawRange = createParticleDrawRange(geometry, this.buffer, 11);
        geometry.setAttribute('aStart', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
        geometry.setAttribute('aFlight', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
        geometry.setAttribute('aTint', new THREE.InterleavedBufferAttribute(this.buffer, 4, 8));
        this.base = base;
        this.geometry = geometry;

        const aStart = attribute('aStart', 'vec4');
        const aFlight = attribute('aFlight', 'vec4');
        const aTint = attribute('aTint', 'vec4');
        const material = additive('waves-spray');
        const age = U.time.sub(aStart.w);
        const life = max(aTint.w, 0.05);
        const alive = smoothstep(0.0, 0.06, age).mul(float(1.0).sub(smoothstep(life.mul(0.55), life, age)));
        const t = max(age, 0.0);
        const velocity = aFlight.xyz.add(vec3(0.0, t.mul(-GRAVITY), 0.0));
        const centre = aStart.xyz.add(aFlight.xyz.mul(t)).add(vec3(0.0, t.mul(t).mul(-0.5 * GRAVITY), 0.0));
        const fade = alive.mul(smoothstep(-0.05, 0.12, centre.y));
        const light = dropLight(centre, U.sun, U.warm, U.light);
        // Respawn air pockets are stored with a signed diameter in the same pool.
        const stretch = aFlight.w.lessThan(0).select(0.04, 0.35);
        material.positionNode = streak(centre, velocity, abs(aFlight.w).mul(fade.mul(0.4).add(0.6)), stretch);
        // A drop carries the colour of what threw it, and still sparks in the sun.
        const lit = aTint.rgb.mul(light.g.mul(0.55).add(0.5)).add(light.mul(0.35)).mul(fade);
        const vLook = varying(vec4(lit, aFlight.w), 'vWaveSpray');
        material.outputNode = Fn(() => {
            const shine = bead().toVar();
            If(vLook.w.lessThan(0), () => {
                const p = uv().sub(0.5).mul(2).toVar();
                const r = dot(p, p);
                const rim = float(1).sub(smoothstep(0.025, 0.21, abs(r.sub(0.64))));
                const highlight = p.sub(vec2(-0.36, 0.43));
                shine.assign(rim.mul(p.y.mul(0.36).add(0.62))
                    .add(exp(dot(highlight, highlight).mul(-22)).mul(1.35)));
            });
            return vec4(vLook.rgb.mul(shine), 0);
        })();
        this.material = material;
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.name = 'waves-spray';
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 31;
        this.reset();
    }

    reset() {
        this.rand = mulberry32(this.seed * 104729 + 3);
        this.cursor = 0;
        this.now = 0;
        this.drawRange.reset();
        // Born long ago: nothing is in the air.
        for (let i = 0; i < this.count; i += 1) {
            const at = i * POOL_STRIDE;
            this.data.fill(0, at, at + POOL_STRIDE);
            this.data[at + 3] = -1e4;
            this.data[at + 11] = 0.1;
        }
        this.buffer.needsUpdate = true;
    }

    /** Seconds of flight drop `i` still has to give at `now` (≤ 0: spent, or gone into the sea). */
    remaining(i, now) {
        const d = this.data;
        const at = i * POOL_STRIDE;
        const t = now - d[at + 3];
        const left = d[at + 11] - t;
        if (left <= 0 || t <= 0) return left;
        // Fallen into the water: drawn no more (the shader fades it out under the surface).
        const y = d[at + 1] + d[at + 5] * t - 0.5 * GRAVITY * t * t;
        return y < -0.05 ? 0 : left;
    }

    /** The slot the next drop takes; the cursor moves on past it (or past every drop looked at). */
    slotFor(now) {
        const probe = Math.min(POOL_PROBE, this.count);
        let best = this.cursor;
        let least = Infinity;
        for (let k = 0; k < probe; k += 1) {
            const i = (this.cursor + k) % this.count;
            const left = this.remaining(i, now);
            if (left <= 0) {
                this.cursor = (i + 1) % this.count;
                return i;
            }
            if (left < least) {
                least = left;
                best = i;
            }
        }
        this.cursor = (this.cursor + probe) % this.count;
        return best;
    }

    /**
     * One drop written by hand at `now`, leaving (x, y, z) at `birth` (past or future): a
     * dolphin's splash (waves-splash.js) is choreographed drop by drop.
     */
    drop(now, birth, x, y, z, vx, vy, vz, size, rgb, life) {
        this.now = now;
        this.put(birth, x, y, z, vx, vy, vz, size, rgb, life);
    }

    /** One drop, leaving (x, y, z) at `time` with a velocity. */
    put(time, x, y, z, vx, vy, vz, size, rgb, life) {
        const slot = this.slotFor(this.now);
        const at = slot * POOL_STRIDE;
        const d = this.data;
        d[at] = x;
        d[at + 1] = y;
        d[at + 2] = z;
        d[at + 3] = time;
        d[at + 4] = vx;
        d[at + 5] = vy;
        d[at + 6] = vz;
        d[at + 7] = size;
        d[at + 8] = rgb[0];
        d[at + 9] = rgb[1];
        d[at + 10] = rgb[2];
        d[at + 11] = life;
        this.drawRange.include(slot);
        this.buffer.needsUpdate = true;
    }

    /**
     * A crown: `n` drops thrown up and outward from a point on the water.
     * @param {number[]} out  outward speed range, @param {number[]} up  upward speed range (m/s);
     * `toward` adds speed toward the eye (+z), so a crown under a board card comes out from under it
     */
    crown(time, x, y, z, {
        n = 24, out = [0.15, 0.55], up = [0.45, 1.0], size = 0.03, rgb = [1, 1, 1], life = [1.6, 2.8], radius = 0.12,
        toward = 0,
    } = {}) {
        const { rand } = this;
        this.now = time;
        for (let k = 0; k < n; k += 1) {
            const a = rand() * TAU;
            const speed = out[0] + (out[1] - out[0]) * rand();
            const r = Math.sqrt(rand()) * radius;
            this.put(
                time + rand() * 0.08,
                x + Math.cos(a) * r,
                y + 0.02,
                z + Math.sin(a) * r,
                Math.cos(a) * speed + FLOW.u * 0.25,
                up[0] + (up[1] - up[0]) * rand() ** 0.7,
                Math.sin(a) * speed + FLOW.z * 0.5 + toward,
                size * (0.5 + rand()),
                rgb,
                life[0] + (life[1] - life[0]) * rand(),
            );
        }
    }

    /**
     * A column: `n` drops thrown almost straight up from a point on the water, the fastest first,
     * so it stands for a moment as a spout before it falls back as rain.
     * @param {number[]} up  upward speed range (m/s); `lean` = (x, z) it leans toward as it rises
     */
    column(time, x, y, z, {
        n = 50, up = [0.9, 2.2], out = 0.16, size = 0.034, rgb = [1, 1, 1], life = [2.4, 3.8], radius = 0.1,
        lean = [0, 0], beads = 0.03,
    } = {}) {
        const { rand } = this;
        this.now = time;
        for (let k = 0; k < n; k += 1) {
            const a = rand() * TAU;
            const share = rand();
            const speed = up[0] + (up[1] - up[0]) * share;
            const r = Math.sqrt(rand()) * radius;
            const drift = out * (0.4 + rand());
            this.put(
                // The fast drops of its head leave first; the slow ones of its foot follow.
                time + (1 - share) * 0.3 + rand() * 0.05,
                x + Math.cos(a) * r,
                y + 0.02,
                z + Math.sin(a) * r,
                Math.cos(a) * drift + lean[0] * share + FLOW.u * 0.2,
                speed,
                Math.sin(a) * drift + lean[1] * share + FLOW.z * 0.4,
                size * (0.5 + rand()) + beads * rand() ** 4,
                rgb,
                life[0] + (life[1] - life[0]) * rand(),
            );
        }
    }

    /**
     * The lip throws: `n` drops leave its edge between two distances ahead, along the way the
     * water was going, harder than the standing rain. `flown` = seconds of flight the earliest
     * of them are given at once; `beads` = metres the largest drops add to their size; `prism`
     * (0..1) = how far each drop's light is split toward a colour of its own; `spread` = how
     * strongly the speeds crowd toward the slow end (1 = evenly).
     */
    throwLip(time, open, {
        from = 3, to = 16, n = 120, speed = [0.9, 2.2], size = 0.03, rgb = [1, 0.95, 0.85], life = [2.2, 3.8],
        delay = 0.3, flown = 0.9, beads = 0, prism = 0, spread = 1.6,
    } = {}) {
        const { rand } = this;
        this.now = time;
        const edge = { x: 0, y: 0, z: 0 };
        const inner = { x: 0, y: 0, z: 0 };
        const tint = [1, 1, 1];
        for (let k = 0; k < n; k += 1) {
            const d = from + (to - from) * rand();
            wavePoint(1 - rand() * 0.03, d, open, edge);
            wavePoint(0.95, d, open, inner);
            let tx = edge.x - inner.x;
            let ty = edge.y - inner.y;
            const len = Math.hypot(tx, ty) || 1;
            tx /= len;
            ty /= len;
            const v = speed[0] + (speed[1] - speed[0]) * rand() ** spread;
            // Some are written as already in flight: the sheet is in the air the moment it is thrown.
            this.put(
                time + rand() * delay - rand() * flown,
                edge.x,
                edge.y,
                edge.z,
                tx * v + (rand() - 0.5) * 0.3,
                ty * v + (rand() - 0.5) * 0.3 + 0.12,
                FLOW.z + (rand() - 0.5) * 0.35,
                // Mostly fine spray; `beads` adds the few big drops that hang like glass.
                size * (0.45 + rand() * 1.1) + beads * rand() ** 4,
                prism > 0 ? spectrum(rand() * TAU, prism, rgb, tint) : rgb,
                life[0] + (life[1] - life[0]) * rand(),
            );
        }
    }

    /**
     * A wheel of spray: `n` drops leave the wall all round the tube at one distance, turning
     * with the water and flung ahead toward the eye of the barrel.
     */
    swirl(time, open, {
        d = 4, n = 90, turn = 1.9, ahead = 1.5, size = 0.04, rgb = [0.8, 1, 0.95], life = [2.4, 3.6],
    } = {}) {
        const { rand } = this;
        this.now = time;
        const at = { x: 0, y: 0, z: 0 };
        const next = { x: 0, y: 0, z: 0 };
        for (let k = 0; k < n; k += 1) {
            const phase = k / n;
            const row = 0.04 + phase * 0.9;
            const strand = Math.sin(phase * TAU * 3.5);
            const where = d + strand * 0.56 + (rand() - 0.5) * 0.38;
            wavePoint(row, where, open, at);
            wavePoint(row + 0.02, where, open, next);
            let tx = next.x - at.x;
            let ty = next.y - at.y;
            const len = Math.hypot(tx, ty) || 1;
            tx /= len;
            ty /= len;
            // In a concave barrel a tangent by itself takes a bead back through
            // the glass. The crest peels inward in three twisting ropes of spray.
            const inX = -at.x / (WAVE.a * 1.2);
            const inY = (WAVE.b - at.y) / (WAVE.b * 1.2);
            const peel = 1.45 + strand * 0.46;
            this.put(
                time + phase * 0.60,
                at.x + inX * 0.28,
                at.y + inY * 0.28,
                at.z,
                tx * turn + inX * peel,
                ty * turn + inY * peel,
                -ahead * (0.7 + rand() * 0.6),
                size * (0.56 + rand() + 0.5 * strand * strand),
                rgb,
                life[0] + (life[1] - life[0]) * rand(),
            );
        }
    }

    dispose() {
        this.mesh.removeFromParent();
        this.geometry.dispose();
        this.base.dispose();
        this.material.dispose();
    }
}

// ── Spindrift ───────────────────────────────────────────────────────────────────────────────

/**
 * Soft sheets of spray: the plume the offshore wind tears off the shoulder's crest ahead and
 * carries back over the wave. (The white water where the lip comes down is waves-whitewater.js:
 * it covers what is behind it, and light added to an evening sea does not show.)
 * Seeds: x where along the crest, y size and height, z loop.
 */
export function createMist({
    tier, U, shape, noise, seed = 9,
}) {
    const count = Math.max(4, tier.mist);
    const rand = mulberry32(seed * 6151 + 5);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
        seeds[i * 4] = (i + rand()) / count;
        seeds[i * 4 + 1] = rand();
        seeds[i * 4 + 2] = rand();
        seeds[i * 4 + 3] = rand();
    }
    const { base, geometry } = quads(count);
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));

    const s = attribute('aSeed', 'vec4');
    const material = additive('waves-spindrift');
    const life = s.z.mul(4.0).add(6.0);
    const phase = fract(s.z.mul(5.3).add(s.x.mul(2.7)).add(U.time.div(life)));
    const age = phase.mul(life);
    // Off the crest ahead, carried up and back over the wave by the wind.
    const dPlume = shape.crest.add(s.x.mul(s.x).mul(62.0)).sub(1.0);
    const top = shape.point(float(1.0), dPlume.negate()).position;
    const centre = top.add(vec3(1.25, 0.34, FLOW.z * 0.5).mul(age)).add(vec3(0.0, s.y.mul(0.5), 0.0));
    const size = s.y.mul(2.2).add(2.2).add(age.mul(0.85));
    const fade = smoothstep(0.0, 0.18, phase).mul(float(1.0).sub(smoothstep(0.45, 1.0, phase)));
    // (The offshore wind streams the plume back harder: the sea's own state.)
    const strength = U.sea.y.mul(0.048).add(0.019);
    // Lit like everything in the air here: mostly by the sun standing behind it.
    const toMist = normalize(centre.sub(cameraPosition));
    const forward = clamp(dot(toMist, U.sun), 0.0, 1.0);
    const f2 = forward.mul(forward);
    const f4 = f2.mul(f2);
    const light = vec3(0.34, 0.42, 0.5).mul(U.light.skyTint)
        .add(vec3(2.4, 1.35, 0.55).mul(f4.mul(f4)).mul(0.7).add(vec3(1.0, 0.62, 0.3).mul(f2).mul(0.35))
            .mul(U.light.fireTint))
        .mul(mix(vec3(1.0), vec3(1.15, 1.0, 0.82), U.warm));
    material.positionNode = centre
        .add(cameraRight().mul(positionGeometry.x.mul(size).mul(1.9)))
        .add(cameraUp().mul(positionGeometry.y.mul(size)));
    const vLook = varying(light.mul(fade).mul(strength), 'vWaveMist');
    const vSeed = varying(vec4(s.x, s.y, s.z, phase), 'vWaveMistSeed');
    material.outputNode = Fn(() => {
        const p = uv().sub(0.5).mul(2.0);
        const d = length(p);
        // A torn puff, not a disc: the noise eats its edge and drifts through it.
        const at = uv().mul(0.42).add(vec2(vSeed.x.mul(7.3), vSeed.y.mul(3.1)))
            .add(vec2(vSeed.w.mul(0.22), U.time.mul(0.012)));
        const wisp = texture(noise, at).b.mul(0.7).add(texture(noise, at.mul(2.3)).a.mul(0.3));
        const torn = smoothstep(0.0, 0.55, wisp.sub(d.mul(d).mul(0.62)));
        const soft = float(1.0).sub(smoothstep(0.55, 1.0, d));
        return vec4(vLook.mul(torn).mul(soft), 0.0);
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'waves-spindrift';
    mesh.frustumCulled = false;
    mesh.renderOrder = 29;
    return {
        mesh,
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            base.dispose();
            material.dispose();
        },
    };
}
