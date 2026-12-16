import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, float, max, min, mix, positionGeometry, sin, smoothstep, vec3, vec4,
} from 'three/tsl';

/**
 * Fronds curl up the outside of the Queen, between the player and the flower.
 * Distance along the shoot is also its unfolding order. The tiny cross section
 * of each blade carries the midrib, translucent edges and a fold down the centre.
 */
export function tendrilGeometry(rich) {
    const xyz = [];
    const silk = [];
    const indices = [];
    const vertex = (p, phase, edge, tip, rank) => {
        xyz.push(p.x, p.y, p.z);
        silk.push(phase, edge, tip, rank);
    };
    const connect = (columns) => {
        const a = xyz.length / 3 - columns * 2;
        for (let k = a; k < a + columns - 1; k += 1) {
            indices.push(k, k + 1, k + columns, k + 1, k + 1 + columns, k + columns);
        }
    };
    const blade = (p, tangent, side, scale, at, rank) => {
        const n = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize().multiplyScalar(side);
        const steps = rich ? 9 : 6;
        for (let i = 0; i <= steps; i += 1) {
            const s = i / steps;
            const d = p.clone().addScaledVector(tangent, scale * s * (0.32 + s * 0.62))
                .addScaledVector(n, scale * s * (1.22 - 0.55 * s));
            d.z += 0.13 * s * side;
            for (const edge of [-1, 0, 1]) {
                const w = Math.sin(Math.PI * s) * scale * 0.19;
                const point = d.clone().addScaledVector(n, edge * w).addScaledVector(tangent, -edge * w * 0.58);
                point.z += Math.abs(edge) * w;
                vertex(point, at + s * 0.115, edge, s, rank);
            }
            if (i) connect(3);
        }
    };
    const paths = [
        [[1.03, 0.32], [1.71, 0.56], [2.28, 1.22], [2.08, 1.94], [1.84, 2.22],
            [1.91, 2.47], [2.17, 2.49], [2.24, 2.31], [2.14, 2.23], [2.07, 2.3]],
        [[1.2, 0.48], [2.04, 0.96], [2.59, 1.59], [2.54, 2.58], [2.06, 3.14],
            [1.51, 3.55], [1.42, 3.94], [1.69, 4.07], [1.83, 3.9], [1.73, 3.78], [1.63, 3.85]],
        [[1.46, 0.64], [2.39, 0.92], [3.03, 1.73], [2.85, 2.89], [2.45, 3.49],
            [2.56, 3.86], [2.88, 3.86], [3.02, 3.62], [2.89, 3.48], [2.78, 3.59]],
    ];
    for (const side of [-1, 1]) {
        paths.forEach((knots, rank) => {
            const curve = new THREE.CatmullRomCurve3(knots.map(([x, y], i) => new THREE.Vector3(side * x, y, -0.57 - 0.28 * Math.sin(i * 1.15 + rank) - rank * 0.08)));
            const steps = rich ? 140 : 86;
            const at = (u) => 0.02 + rank * 0.059 + u * 0.73;
            for (let i = 0; i <= steps; i += 1) {
                const u = i / steps;
                const p = curve.getPointAt(u);
                const d = curve.getTangentAt(u);
                const w = 0.009 - 0.005 * u;
                for (const edge of [-1, 1]) {
                    vertex(
                        new THREE.Vector3(p.x - d.y * edge * w, p.y + d.x * edge * w, p.z),
                        at(u),
                        edge,
                        -1,
                        rank,
                    );
                }
                if (i) connect(2);
            }
            const leaves = rank === 1 ? 12 : 9;
            for (let i = 0; i < leaves; i += 1) {
                const u = 0.226 + (i / leaves) * 0.546;
                blade(
                    curve.getPointAt(u),
                    curve.getTangentAt(u),
                    i % 2 ? side : -side,
                    (0.17 + 0.13 * Math.sin(u * Math.PI)) * (1 - 0.65 * u),
                    at(u),
                    rank,
                );
            }
        });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute('aShoot', new THREE.Float32BufferAttribute(silk, 4));
    geometry.setIndex(indices);
    return geometry;
}

export function createTendrils({ U, tier }) {
    const geometry = tendrilGeometry(tier.frond >= 12);
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, forceSinglePass: true,
    });
    material.name = 'moonlit-greenhouse-tendrils';
    const a = attribute('aShoot', 'vec4');
    material.positionNode = Fn(() => {
        const p = positionGeometry;
        const bend = sin(U.time.mul(0.82).add(p.y.mul(1.7)).add(a.w)).mul(a.x).mul(U.garden.w);
        const width = min(float(1), U.aspect.mul(0.94));
        return vec3(p.x.add(bend.mul(0.071)).mul(width), p.y.add(bend.mul(0.045)), p.z);
    })();
    material.colorNode = Fn(() => {
        const bud = U.queen.x;
        const perfect = U.queen.w.mul(bud);
        const growth = mix(max(U.sync.mul(0.86), bud), bud, smoothstep(0.2, 0.8, a.w));
        const reach = mix(growth, perfect, smoothstep(1.2, 1.8, a.w)).mul(1.13);
        const alive = smoothstep(0, 0.18, reach.sub(a.x));
        const mid = float(1).sub(smoothstep(0, 0.19, abs(a.y)));
        const edge = smoothstep(0.69, 0.98, abs(a.y));
        const leaf = smoothstep(-0.9, -0.05, a.z);
        const tip = clamp(a.z, 0, 1);
        const surge = float(1).sub(smoothstep(0.01, 0.18, abs(reach.sub(a.x).sub(0.16))));
        const light = U.night.lantern.mul(vec3(1.31, 1.17, 0.98));
        const amber = mix(U.night.glow, light, bud);
        const emerald = mix(vec3(0.025, 0.42, 0.25), U.night.glow, 0.42);
        const rose = mix(emerald, vec3(1.0, 0.14, 0.34), perfect.mul(smoothstep(0, 2, a.w)));
        const blade = mix(rose.mul(0.53), amber, mid.mul(0.71).add(edge.mul(0.9)).add(tip.mul(0.25)));
        const bevel = smoothstep(-0.88, 0.81, a.y);
        const pigment = mix(amber, blade.mul(bevel.mul(0.65).add(0.44)), leaf);
        const root = smoothstep(0.12, 0.36, a.x.sub(a.w.mul(0.059)));
        const glint = surge.mul(1.56).mul(U.cueLight).add(0.66).add(perfect.mul(0.23));
        const alpha = alive.mul(root).mul(bud.mul(0.49).add(0.36)).mul(float(1).sub(U.hush));
        return vec4(pigment.mul(glint), alpha);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = 57;
    const full = geometry.index.count;
    return {
        mesh,
        // Keep a single invisible triangle for warm-up during quiet play.
        update() {
            geometry.setDrawRange(0, U.queen.value.x > 0.01 || U.sync.value > 0.01 ? full : 3);
        },
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            material.dispose();
        },
    };
}
