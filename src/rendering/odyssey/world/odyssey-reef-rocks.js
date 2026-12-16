/**
 * The seamount and its outcrops, for both the bake worker and the synchronous reef.
 * Blender provides the fractures, overhangs and local sky visibility. Seat the growth
 * against the actual triangles after scaling, leaning and turning each piece.
 */
import { REEF_ROCK_FORMS } from './odyssey-reef-rock-forms.js';

const forms = [];
const shaped = new WeakMap();

function readForm(id) {
    if (forms[id]) return forms[id];
    const bytes = Uint8Array.from(atob(REEF_ROCK_FORMS[id]), (c) => c.charCodeAt(0));
    const data = new DataView(bytes.buffer);
    const count = data.getUint16(0, true);
    const start = 2 + (4 * count);
    const indices = new Uint16Array((bytes.length - start) / 2);
    for (let i = 0; i < indices.length; i += 1) indices[i] = data.getUint16(start + (2 * i), true);
    forms[id] = { bytes, count, indices };
    return forms[id];
}

function unit(x, y, z) {
    const length = Math.hypot(x, y, z);
    return length < 1e-8 ? [0, 1, 0] : [x / length, y / length, z / length];
}

// A weak key keeps the scratch mesh out of the plan that crosses the worker boundary.
function shape(stack) {
    if (shaped.has(stack)) return shaped.get(stack);
    const { bytes, count, indices } = readForm(stack.form);
    const height = stack.topY - stack.baseY;
    const turn = stack.form === 0 ? 0 : (stack.seed * 2.4) + 0.17;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const vertices = [];
    for (let i = 0; i < count; i += 1) {
        const j = 2 + (i * 4);
        const x = ((bytes[j] / 255) - 0.5) * 3;
        const h = (((bytes[j + 1] / 255) * 4.1) - 0.9) / 3;
        const z = ((bytes[j + 2] / 255) - 0.5) * 3;
        const sky = bytes[j + 3] / 255;
        const rise = Math.max(0, h);
        const lean = rise * rise * height;
        const radius = stack.baseR + ((stack.topR - (0.32 * stack.baseR)) * rise);
        const p = [
            stack.x + (((cos * x) - (sin * z)) * radius) + ((stack.leanX || 0) * lean),
            stack.baseY + (h * height) + (Math.min(h, 0) * stack.baseR),
            stack.z + (((sin * x) + (cos * z)) * radius) + ((stack.leanZ || 0) * lean),
        ];
        // Deep blue in the joints, verdigris on the ledges, pale limestone where the
        // crown catches light. Keep the low faces dark enough to show the undercuts.
        const exposed = sky * sky * (0.38 + (0.62 * rise));
        const turf = sky * Math.max(0, 1 - (Math.abs(h - 0.76) * 3.4));
        const c = [
            0.037 + (exposed * 0.36) + (turf * 0.05),
            0.047 + (exposed * 0.35) + (turf * 0.18),
            0.078 + (exposed * 0.26) + (turf * 0.07),
        ];
        vertices.push({ p, c, n: [0, 0, 0] });
    }
    const faces = [];
    for (let j = 0; j < indices.length; j += 3) {
        const a = vertices[indices[j]];
        const b = vertices[indices[j + 1]];
        const c = vertices[indices[j + 2]];
        const ux = b.p[0] - a.p[0];
        const uy = b.p[1] - a.p[1];
        const uz = b.p[2] - a.p[2];
        const vx = c.p[0] - a.p[0];
        const vy = c.p[1] - a.p[1];
        const vz = c.p[2] - a.p[2];
        const nx = (uy * vz) - (uz * vy);
        const ny = (uz * vx) - (ux * vz);
        const nz = (ux * vy) - (uy * vx);
        if ((nx * nx) + (ny * ny) + (nz * nz) < 1e-12) continue;
        const n = unit(nx, ny, nz);
        for (const v of [a, b, c]) {
            v.n[0] += n[0];
            v.n[1] += n[1];
            v.n[2] += n[2];
        }
        faces.push({
            a, b, c, n,
        });
    }
    vertices.forEach((v) => { v.n = unit(...v.n); });
    const result = { vertices, faces };
    shaped.set(stack, result);
    return result;
}

/** Cast straight down through the crown. The highest hit wins at an overhang. */
export function reefCrownAt(stack, x, z) {
    const { faces } = shape(stack);
    let top = -Infinity;
    for (const { a, b, c } of faces) {
        const ax = a.p[0];
        const az = a.p[2];
        const ux = b.p[0] - ax;
        const uz = b.p[2] - az;
        const vx = c.p[0] - ax;
        const vz = c.p[2] - az;
        const det = (ux * vz) - (uz * vx);
        if (det >= -1e-9) continue;
        const u = (((x - ax) * vz) - ((z - az) * vx)) / det;
        if (u < 0 || u > 1) continue;
        const v = ((ux * (z - az)) - (uz * (x - ax))) / det;
        if (v >= 0 && u + v <= 1) top = Math.max(top, ((1 - u - v) * a.p[1]) + (u * b.p[1]) + (v * c.p[1]));
    }
    if (Number.isFinite(top)) return { x, y: top, z };
    // A tall stack leaning away from the centre of its foot can leave a
    // planting point over empty water. Move the root onto its upper lip.
    const bearing = Math.atan2(z - stack.z, x - stack.x);
    const [lx, ly, lz] = reefLedge(stack, bearing, stack.topY);
    return { x: lx, y: ly, z: lz };
}

/** Find an upward lip close to the desired bearing and elevation for a fan or tree. */
export function reefLedge(stack, angle, y) {
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    let best = -Infinity;
    let ledge;
    for (const { p, n } of shape(stack).vertices) {
        const x = p[0] - stack.x;
        const z = p[2] - stack.z;
        const reach = (x * dx) + (z * dz);
        const score = reach + (4 * n[1]) - Math.abs(p[1] - y) - (0.64 * Math.abs((x * dz) - (z * dx)));
        if (score > best) {
            best = score;
            ledge = p;
        }
    }
    return ledge;
}

/**
 * Project a stack onto its sloping bed along the refracted sun. Each receiver
 * looks up the ray to the nearest point of the rock's tapered axis. Deep sand
 * also loses sky near the foot. The ground already reads sun shade in R.
 */
export function addReefShade(data, plate, plan, heightAt, seaLevel, sun) {
    const { res, extent } = plate;
    const step = extent / res;
    const x0 = plate.x - (extent / 2) + (step / 2);
    const z0 = plate.z - (extent / 2) + (step / 2);
    const dx = sun[0] / sun[1];
    const dz = sun[2] / sun[1];
    const shade = (rock, density = 1) => {
        const height = rock.topY - rock.baseY;
        const vx = (rock.leanX || 0) - dx;
        const vz = (rock.leanZ || 0) - dz;
        const den = Math.max(1e-8, (vx * vx) + (vz * vz));
        const range = rock.baseR * 1.65;
        const x1 = rock.x + (height * vx);
        const z1 = rock.z + (height * vz);
        const left = Math.max(0, Math.floor((Math.min(rock.x, x1) - range - x0) / step));
        const right = Math.min(res - 1, Math.ceil((Math.max(rock.x, x1) + range - x0) / step));
        const back = Math.max(0, Math.floor((Math.min(rock.z, z1) - range - z0) / step));
        const front = Math.min(res - 1, Math.ceil((Math.max(rock.z, z1) + range - z0) / step));
        for (let j = back; j <= front; j += 1) {
            for (let i = left; i <= right; i += 1) {
                const x = x0 + (i * step);
                const z = z0 + (j * step);
                const y = heightAt(x, z);
                if (y > seaLevel - 12 || y >= rock.topY) continue;
                const base = y - rock.baseY;
                const rx = x - rock.x - (dx * base);
                const rz = z - rock.z - (dz * base);
                const t = Math.max(0, base, Math.min(height, ((rx * vx) + (rz * vz)) / den));
                const r = rock.topR + ((rock.baseR - rock.topR) * (1 - (t / height)));
                const dist = Math.hypot(rx - (t * vx), rz - (t * vz));
                const softness = 4 + ((t - base) * 0.33);
                const cast = Math.min(1, Math.max(0, 0.5 + (((0.78 * r) - dist) / softness)));
                const foot = Math.max(0, 1 - (Math.hypot(x - rock.x, z - rock.z) / range));
                // The deep floor already gets almost no direct sun. A dense
                // projected shadow there reads as a hole in the blue haze.
                const direct = Math.min(1, Math.max(0, (y - seaLevel + 145) / 82));
                const weight = Math.max(foot, (cast * 24) / (24 + t - base)) * density * direct * 0.65;
                const p = ((j * res) + i) * 4;
                data[p] = Math.max(data[p], Math.round(Math.min(1, weight) * 255));
            }
        }
    };
    if (plan.tower) shade(plan.tower);
    plan.pinnacles.forEach(shade);
    if (plan.needle) shade(plan.needle);
    for (const b of [...plan.boulders, ...plan.mounds]) {
        const bed = heightAt(b.x, b.z);
        const topY = b.y + (b.r * b.squash);
        if (topY > bed) {
            shade({
                x: b.x, z: b.z, baseY: bed - 1, topY, baseR: b.r, topR: b.r * 0.53,
            }, Math.min(0.52, (topY - bed) / b.r));
        }
    }
}

/** Keep broad faces on the fractures and roll the light over their weathered edges. */
export function addReefRock(sink, stack) {
    const corner = (v, n) => ({
        p: v.p,
        c: v.c,
        n: unit(v.n[0] + (0.6 * n[0]), v.n[1] + (0.6 * n[1]), v.n[2] + (0.6 * n[2])),
    });
    for (const {
        a, b, c, n,
    } of shape(stack).faces) {
        sink.tri(corner(a, n), corner(b, n), corner(c, n));
    }
}
