import * as THREE from 'three/webgpu';
import {
    Fn, attribute, dot, exp, float, max, mix, normalWorld, positionWorld, smoothstep, vec3,
} from 'three/tsl';
import cabin from './assets/shore-cabin.json';

// Two little landings below the treeline. The larger windows face down the lake.
// Bearing as x / depth, depth, scale, turn, then minimum light in the windows.
const HOUSES = [
    [-0.443, 613, 1.64, -0.3, 0.79],
    [-0.39, 632, 1.14, 0.11, 0.12],
    [-0.485, 637, 0.88, 0.72, 0.06],
    [0.364, 624, 1.29, -0.89, 0.47],
    [0.4, 637, 0.89, -0.24, 0.13],
];

/** Two narrow fans of warm light across the ice. Their length grows with the mist. */
export function windowReflections(point, grain, u) {
    const depth = point.y.negate().max(1);
    const bearing = point.x.div(depth);
    const fromShore = float(1).div(depth).sub(1 / 630).max(0)
        .toVar();
    const spread = fromShore.mul(0.73).add(0.008);
    const delta = bearing.add(grain.g.sub(0.5).mul(0.008)).toVar();
    const column = (x) => {
        const d = delta.sub(x).div(spread).toVar();
        return exp(d.mul(d).negate());
    };
    const glow = column(HOUSES[0][0]).add(column(HOUSES[3][0]).mul(0.63));
    const reach = exp(fromShore.mul(-370).div(u.mistGain.add(0.6)));
    const broken = smoothstep(0.26, 0.8, grain.r).mul(0.79).add(0.21);
    return vec3(0.77, 0.28, 0.051).mul(glow.mul(reach).mul(broken).mul(u.windows));
}

/** Bake the cabins and their snow shelves into one mesh, including on the analytic mirror tiers. */
export function createShore(land) {
    const positions = [];
    const info = [];
    const indices = [];
    HOUSES.forEach(([bearing, depth, size, angle, floor], i) => {
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const start = positions.length / 3;
        const vertex = (x, y, z, surface) => {
            positions.push(
                bearing * depth + size * (x * cos + z * sin),
                (y + 1.33) * size,
                -depth + size * (z * cos - x * sin),
            );
            info.push(surface, floor, i * 2.71, Math.exp(-(x * x + z * z) / 170));
        };
        // The export splits timber, powder and emissive windows at the face boundaries.
        const surfaces = new Uint8Array(cabin.points.length);
        for (const [a, b, c, surface] of cabin.faces) {
            surfaces[a] = surface;
            surfaces[b] = surface;
            surfaces[c] = surface;
            indices.push(start + a, start + b, start + c);
        }
        cabin.points.forEach(([x, y, z], k) => vertex(x, y, z, surfaces[k]));
        const top = positions.length / 3;
        const sides = 17;
        vertex(0, 0, 0, 1);
        for (let k = 0; k < sides; k += 1) {
            const a = (k * 2 * Math.PI) / sides;
            const radius = 1 + 0.12 * Math.sin(a * 4 + i);
            const x = Math.cos(a) * radius;
            const z = Math.sin(a) * radius;
            vertex(x * 11, -0.12, z * 10, 1);
            vertex(x * 23, -2.35, z * 17, 1);
            const j = top + k * 2 + 1;
            const next = top + ((k + 1) % sides) * 2 + 1;
            indices.push(top, next, j, j, next, j + 1, next, next + 1, j + 1);
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('cabin', new THREE.Float32BufferAttribute(info, 4));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const u = land.uniforms;
    const material = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    material.colorNode = Fn(() => {
        const paint = attribute('cabin', 'vec4').toVar();
        const level = smoothstep(-0.2, 0.6, u.time.mul(0.049).add(paint.z).sin());
        const fire = mix(paint.y, 1, level).mul(u.windows);
        const gold = vec3(1, 0.39, 0.088).mul(fire);
        const powder = vec3(0.14, 0.2, 0.35).add(u.auroraLight.mul(0.76))
            .mul(max(dot(normalWorld, vec3(-0.55, 0.8, 0.36)), 0).mul(0.83).add(0.26));
        const day = mix(vec3(0.023, 0.014, 0.019), powder, smoothstep(0.2, 0.8, paint.x));
        const lit = day.add(gold.mul(paint.w.mul(0.098).add(smoothstep(1.2, 1.8, paint.x).mul(4.5))));
        return land.atmosphere.apply(lit, positionWorld);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Aurora — far shore cabins';
    land.group.add(mesh);
    land.geometries.add(geometry);
    land.materials.add(material);
}
