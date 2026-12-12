/**
 * The lip of the ridge. Windrows of jointed basalt break up into talus.
 * Every block shares the local slope of its neighbours and a bevel at the
 * broken top. One static mesh. No per-frame geometry or instance updates.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, clamp, dot, float, max, mix, normalize, positionWorld, smoothstep, texture, vec2, vec3, vec4,
} from 'three/tsl';
import {
    DEG, TAU, mulberry32, plainHeight,
} from './pyrestorm-core.js';

// Bearing from north, distance from the eye, size, number of broken pieces.
const OUTCROPS = [
    [-41, 46, 3.1, 24], [-34, 86, 3.7, 24], [-31, 40, 1.4, 17], [-26, 64, 1.8, 24],
    [-20, 45, 1.05, 16], [-15, 88, 2.4, 21], [10, 78, 2.5, 23], [17, 36, 1.6, 21],
    [23, 58, 2.2, 22], [28, 94, 3.6, 29], [32, 45, 3.1, 20], [36, 64, 4.1, 16],
];

/** Yield between groups, under the same time budget as the terrain grids. */
export function* basaltSteps(detail, channels) {
    const pos = [];
    const normals = [];
    const layer = [];
    const fireSide = [];
    const rng = mulberry32(0xb45417);
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const face = (a, b, c) => {
        pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        ac.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
        const n = ab.cross(ac).normalize();
        normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
        layer.push(a[3], b[3], c[3]);
    };
    const block = (x, z, r, h, slope, angle, nx = 0, nz = 0) => {
        const chip = mulberry32(Math.floor(x * 8743 + z * 12503));
        const y = plainHeight(x, z);
        const sides = 5 + Math.floor(chip() * 3);
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        const width = r * (0.46 + chip() * 0.53);
        const base = [];
        const rim = [];
        const cap = [];
        const top = [x, y + h, z, 1];
        for (let i = 0; i < sides; i++) {
            const a = (TAU * (i + chip() * 0.45)) / sides;
            const u = r * Math.cos(a) * (0.78 + chip() * 0.32);
            const v = width * Math.sin(a);
            const dx = u * ca - v * sa;
            const dz = u * sa + v * ca;
            const dy = slope * dx + dz * 0.18 + h * (chip() - 0.5) * 0.17;
            const inset = 0.62 + chip() * 0.26;
            base.push([x + dx * 1.32, y - r, z + dz * 1.4, 0]);
            rim.push([x + dx, y + h * (0.54 + 0.31 * chip()) + dy, z + dz, 0.48]);
            cap.push([x + dx * inset, y + h + dy * inset, z + dz * inset, 1]);
        }
        for (let i = 0; i < sides; i++) {
            const j = (i + 1) % sides;
            face(base[i], rim[i], base[j]);
            face(base[j], rim[i], rim[j]);
            face(rim[i], cap[i], rim[j]);
            face(rim[j], cap[i], cap[j]);
            face(cap[i], top, cap[j]);
        }
        for (let i = 0; i < sides * 15; i++) fireSide.push(nx, nz);
    };
    for (const [bearing, range, size, count] of OUTCROPS) {
        const x = Math.sin(bearing * DEG) * range;
        const z = -Math.cos(bearing * DEG) * range;
        const dip = (rng() - 0.5) * 0.48;
        const angle = rng() * 1.3 - 0.65;
        for (let i = 0; i < count; i++) {
            const k = i / count;
            const off = (rng() - 0.5) * (3 + 9 * k) * size;
            const dx = off * Math.cos(angle);
            const dz = off * Math.sin(angle) + (rng() - 0.5) * (1.3 + k * 5) * size;
            const r = size * (0.66 + rng() * 0.56) * (0.11 + 0.94 * (1 - k) ** 3);
            // Keep the formation identical on every tier. Omit only scree.
            const h = r * (0.4 + rng() * 0.76);
            const turn = angle + rng() * 0.58;
            if (detail > 1 || k < 0.48) block(x + dx, z + dz, r, h, dip, turn);
        }
        yield 'ridge';
    }
    // Break the low plain's silhouette with upturned ledges of older crust.
    // Follow the actual baked meanders. Face their cut edges into the current.
    for (const {
        id, pts, hw, s,
    } of channels) {
        if (id !== 'main' && id !== 'fissure') continue;
        let next = 0;
        for (let i = 2; i < pts.length - 2; i++) {
            const [x, z] = pts[i];
            if (s[i] < next || z < -5900 || z > -1330 || Math.abs(x) > -z * 0.8) continue;
            const a = Math.atan2(pts[i + 2][1] - pts[i - 2][1], pts[i + 2][0] - pts[i - 2][0]);
            const tx = Math.cos(a);
            const tz = Math.sin(a);
            const side = rng() < 0.5 ? -1 : 1;
            const nx = -tz * side;
            const nz = tx * side;
            const size = 14 + rng() * 31;
            const slip = 0.78 + rng() * 0.89;
            const tilt = rng() * 0.38 - 0.19;
            next = s[i] + size * (4 + rng() * 5);
            for (let j = 0; j < 5; j++) {
                const along = size * (j - 2 + rng() * 0.5);
                const bank = hw[i] * slip + (rng() - 0.5) * size * 1.6;
                const r = size * (0.2 + rng() * 0.74);
                const h = r * (0.13 + rng() * 0.31);
                const axis = a + rng() * 0.82 - 0.41;
                if (detail > 1 || r > size * 0.54) {
                    block(x + along * tx - bank * nx, z + along * tz - bank * nz, r, h, tilt, axis, nx, nz);
                }
            }
            yield 'levee';
        }
    }
    return {
        positions: new Float32Array(pos),
        normals: new Float32Array(normals),
        layer: new Float32Array(layer),
        fireSide: new Float32Array(fireSide),
    };
}

export function basaltGeometry(data) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geometry.setAttribute('aLayer', new THREE.BufferAttribute(data.layer, 1));
    geometry.setAttribute('aFireSide', new THREE.BufferAttribute(data.fireSide, 2));
    return geometry;
}

export function createBasalt(u, t, data) {
    const geometry = basaltGeometry(data);
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'PyrestormBasalt';
    material.fog = false;
    material.colorNode = Fn(() => {
        const P = positionWorld.toVar();
        const N = normalize(attribute('normal', 'vec3')).toVar();
        const level = attribute('aLayer', 'float').clamp(0, 1);
        const side = attribute('aFireSide', 'vec2');
        const bank = dot(side, side);
        const grain = texture(t.noise, vec2(P.x.add(P.z.mul(0.7)), P.y.add(P.z.mul(0.63)))
            .div(bank.mul(110).add(5.6)));
        const felsic = smoothstep(0.3, 0.75, grain.g.mul(0.6).add(grain.b.mul(0.4)));
        const V = normalize(u.eye.sub(P));
        const edge = float(1).sub(clamp(dot(N, V), 0, 1));
        const fire = clamp(dot(N, normalize(vec3(0.12, 0.29, -1))), 0, 1);
        const moon = max(dot(u.rake, N), 0);
        const cool = mix(vec3(0.14, 0.21, 0.34), u.moon, 0.36).mul(moon.mul(0.049));
        const glint = edge.mul(edge).mul(fire).mul(0.45).add(fire.mul(fire).mul(0.055));
        const heat = u.fireColour.mul(glint).mul(u.activity).mul(u.fountain.mul(0.26).add(0.74));
        const shade = level.mul(level).mul(felsic.mul(0.94).add(0.36));
        const rim = clamp(dot(N.xz, side), 0, 1);
        const sheen = u.fireColour.mul(rim.mul(rim).add(0.056)).mul(u.activity).mul(u.lavaHeat.mul(0.48));
        const base = cool.add(heat).add(u.stormLight.mul(0.015)).mul(shade).add(u.ambient.mul(0.054));
        const rock = u.haze.mul(0.27).add(sheen.mul(felsic.add(0.22))).add(base.mul(0.46));
        return vec4(mix(base, rock, bank), 1.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'PyrestormRidge';
    mesh.renderOrder = -1;
    return mesh;
}
