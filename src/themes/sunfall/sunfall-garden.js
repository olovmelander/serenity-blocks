/** Sunfall's garden kit. Blender source and packing in scripts/blender/sunfall_garden.py. */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, dot, float, floor, length, max, mix, normalWorld, normalize,
    positionGeometry, positionLocal, positionWorld, sin, smoothstep, uv, vec2, vec3,
} from 'three/tsl';
import kit from './assets/garden.json';
import { mulberry32, SUNFALL_LAYOUT } from './sunfall-core.js';
import { flowerWave, pieceSwatchNode, sfNoise3 } from './sunfall-tsl.js';

export function gardenGeometry(name) {
    const {
        p, n, uv: paint, i,
    } = kit[name];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.scale(0.0001, 0.0001, 0.0001);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n.map((x) => x / 127), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(paint.map((x) => x / 1000), 2));
    g.setIndex(i);
    return g;
}

/** Folded fronds on the lip of the ledge, on the rim, and little orchids among them. */
function plantMaterial(u, flower) {
    const M = attribute('aGarden', 'vec4'); // variety, phase, opening light, bend
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    mat.positionNode = Fn(() => {
        const t = u.windClock.mul(0.95).add(M.y);
        const sway = sin(t).add(sin(t.mul(2.4)).mul(0.26)).mul(u.windGain).mul(M.w);
        const tip = flower ? float(0.45) : positionGeometry.x;
        return positionLocal.add(vec3(sway.mul(0.4), sway, sway.mul(-0.3)).mul(tip));
    })();
    mat.colorNode = Fn(() => {
        const st = uv().toVar();
        const t = clamp(st.y, 0.0, 1.0);
        const x = abs(st.x.sub(0.5)).mul(2.0);
        const N = normalize(normalWorld);
        const facing = clamp(dot(N, vec3(-0.66, 0.74, 0.12)).mul(0.5).add(0.5), 0.0, 1.0);
        const edge = smoothstep(0.72, 1.0, x);
        const sun = u.sunGain.mul(float(1.0).sub(u.sunShade.mul(0.78)));
        const glitter = sin(u.windClock.mul(0.72).add(M.y)).mul(0.22).add(0.78);
        if (flower) {
            const petal = mix(vec3(0.88, 0.18, 0.28), vec3(1.0, 0.79, 0.55), M.x);
            const veins = sin(x.mul(32.0).add(t.mul(2.0))).mul(0.055).add(0.945);
            const lip = mix(vec3(0.6, 0.024, 0.088), vec3(1.0, 0.5, 0.035), smoothstep(0.25, 0.95, st.x));
            const face = mix(petal.mul(veins).mul(t.mul(0.6).add(0.52)), lip, smoothstep(1.0, 2.0, st.y));
            const colour = mix(face, vec3(1.9, 1.1, 0.12), smoothstep(3.0, 4.0, st.y));
            return colour.mul(mix(u.skyZenith.mul(0.25), u.beamCore, facing)
                .mul(sun.add(u.zenithPulse).add(0.38))).add(u.beamCore.mul(edge).mul(sun).mul(0.18));
        }
        const leaf = mix(vec3(0.005, 0.046, 0.048), vec3(0.135, 0.32, 0.018), M.x);
        const vein = float(1.0).sub(smoothstep(0.0, 0.066, x));
        const ribs = sin(t.mul(94.0).sub(x.mul(6.0))).mul(0.052).add(1.0);
        const key = facing.mul(facing).mul(1.45).mul(glitter).add(0.18)
            .mul(sun);
        const light = u.mistTint.mul(0.34).add(u.beamCore.mul(key)).add(u.poolSun.mul(M.z.mul(1.4)));
        const fine = edge.mul(0.22).add(vein.mul(0.15)).mul(facing).mul(glitter)
            .mul(sun);
        return leaf.mul(light).mul(ribs).mul(t.mul(0.82).add(0.26))
            .add(u.poolSun.mul(fine).mul(M.z.add(0.68)));
    })();
    return mat;
}

/** Pendant calcite. Its flutes catch the pool from below and the passage from one side. */
function stoneMaterial(u) {
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    mat.colorNode = Fn(() => {
        const P = positionWorld;
        const N = normalize(normalWorld);
        const folds = clamp(uv().x, 0.0, 1.0);
        const down = clamp(uv().y, 0.0, 1.0);
        const skin = sfNoise3(u, P.mul(vec3(0.64, 0.19, 0.64)));
        const sunward = max(dot(N, normalize(u.foot.sub(P))), 0.0);
        const mouth = max(dot(N, vec3(0.84, 0.04, -0.54)), 0.0);
        const warmth = smoothstep(-160.0, 240.0, P.x).oneMinus();
        const gold = u.beamScatter.mul(sunward.mul(sunward).add(warmth.mul(0.16))).mul(u.sunGain)
            .mul(mix(0.13, 0.88, warmth));
        const jade = mix(u.mistTint, vec3(0.52, 0.53, 0.39), warmth.mul(0.78))
            .mul(mouth.mul(0.42).add(0.12)).mul(u.skyGain);
        const drip = smoothstep(0.65, 0.83, skin.y).mul(folds.mul(folds)).mul(u.wet.add(0.36));
        const texture = skin.x.mul(1.02).add(0.41);
        const collar = float(1.0).sub(smoothstep(0.02, 0.42, down));
        const bounce = u.bounceVault.mul(collar).mul(warmth).mul(0.4).mul(u.sunGain);
        return gold.add(jade).mul(folds.mul(folds)).add(bounce).mul(texture)
            .mul(down.mul(0.7).add(0.42))
            .add(u.beamCore.mul(drip).mul(sunward).mul(0.44));
    })();
    return mat;
}

// (x, roof y, z, width, drop). Measured against the baked shell. The upper ends
// disappear into rock, and the negative spaces between them frame the two dolines.
const SHELVES = [
    [-263, 150, -349, 94, 101], [-289, 141, -376, 63, 53], [-246, 155, -374, 35, 40],
    [-112, 169, -380, 47, 42], [-78, 172, -395, 63, 56], [-34, 178, -374, 76, 80],
    [29, 173, -406, 48, 34], [77, 166, -410, 35, 29], [122, 168, -411, 113, 104],
    [151, 156, -436, 47, 67], [170, 161, -391, 60, 58], [207, 159, -440, 38, 42],
    [236, 127, -383, 38, 41], [256, 116, -361, 57, 84], [266, 105, -341, 62, 121],
    [252, 128, -308, 47, 88], [87, 157, -662, 54, 84], [142, 143, -628, 48, 67],
    [-344, 126, -467, 51, 74], [-306, 134, -476, 35, 41],
];

export function buildGarden(world) {
    const { u, preset, seed } = world;
    const rng = mulberry32(seed ^ 0x7bc2);
    const share = preset.crownShare;
    const poses = {
        fern: [], blade: [], orchid: [], curtain: [],
    };
    const place = (name, p, scale, rot, variety, lit, bend, near = false) => {
        poses[name].push({
            p, scale, rot, near, paint: [variety, rng() * 6.28, lit, bend],
        });
    };
    for (const [x, y, z, w, h] of SHELVES) {
        place('curtain', [x, y + 9, z], [w, h, w], [0, rng() * 2.8 - 1.4, 0], 0, 0, 0);
    }
    const rim = SUNFALL_LAYOUT.oculus;
    // The daylight catches leaves hanging over both lips of the cut.
    for (let i = 0; i < Math.floor(88 * share); i += 1) {
        const a = i * 2.4;
        const x = rim.center[0] + Math.cos(a) * 55;
        const z = rim.center[1] + Math.sin(a) * 43;
        const y = rim.underside + rng() * 4 + 0.5;
        const size = 6 + rng() * 13;
        place(
            i % 4 ? 'blade' : 'fern',
            [x, y, z],
            [size, size, size],
            [rng(), Math.PI - a, -rng() * 1.9],
            rng(),
            1,
            0.55,
        );
    }

    // Frame the eye with rooted clumps. Store the attachment in the rest camera's
    // coordinates. Only a resize changes the matrices, never the moving lens.
    for (const side of [-1, 1]) {
        for (let j = 0; j < 5; j += 1) {
            const high = j >= 3;
            const x = [1.03, 0.84, 0.63, 1.015, 0.745][j];
            const y = [-0.87, -1.015, -1.12, 1.01, 1.14][j];
            const depth = 22 + rng() * 9;
            const size = [7.6, 6.4, 5.2, 6.5, 4.8][j];
            const n = Math.round(14 * share);
            for (let k = 0; k < n; k += 1) {
                const s = size * (0.54 + rng() * 0.78);
                const angle = (high ? -1 : 1) * ((k / n) * 2.06 - 0.2);
                place(
                    k % 3 ? 'blade' : 'fern',
                    [side * x, y, depth],
                    [s, s, s],
                    [(rng() - 0.5) * 1.9, (side > 0 ? Math.PI : 0) + (rng() - 0.5) * 1.65, angle],
                    rng() ** 1.5,
                    0,
                    0.065 * s,
                    true,
                );
            }
            if (j === 0 || (j === 1 && side > 0)) {
                for (let k = 0; k < 5; k += 1) {
                    const s = (0.75 + rng() * 0.9) * (1 - 0.08 * k);
                    place(
                        'orchid',
                        [side * (x - 0.12 - k * 0.028), y + 0.125 + Math.sin(k * 0.9) * 0.071, depth - 3],
                        [s, s, s],
                        [rng() * 0.6, (rng() - 0.5) * 0.8 - side * 0.5, rng() - 0.5],
                        side > 0 ? 0.18 : 0.8,
                        0,
                        0.16,
                        true,
                    );
                }
            }
        }
    }

    const plants = world._track(plantMaterial(u, false));
    const batches = [];
    for (const [name, sites] of Object.entries(poses)) {
        const stone = name === 'curtain';
        let material = plants;
        if (stone) material = world._track(stoneMaterial(u));
        else if (name === 'orchid') material = world._track(plantMaterial(u, true));
        const geometry = world._track(gardenGeometry(name));
        if (!stone) {
            const paint = new Float32Array(sites.flatMap((s) => s.paint));
            geometry.setAttribute('aGarden', new THREE.InstancedBufferAttribute(paint, 4));
        }
        const mesh = world._track(new THREE.InstancedMesh(geometry, material, sites.length));
        mesh.name = `sunfall-${name}`;
        world.partGroups.get(stone ? 'cave' : 'gours').add(mesh);
        batches.push({ mesh, sites });
    }
    const reframe = () => {
        const { rig, aspect } = world;
        const rad = Math.PI / 180;
        const half = Math.tan(rig.fov * rad * 0.5);
        const view = new THREE.Quaternion().setFromEuler(new THREE.Euler(rig.pitch * rad, rig.yaw * rad, 0, 'YXZ'));
        const node = new THREE.Object3D();
        for (const { mesh, sites } of batches) {
            sites.forEach(({
                p, scale, rot, near,
            }, i) => {
                node.position.set(...p);
                node.scale.set(...scale);
                node.rotation.set(...rot, 'YXZ');
                if (near) {
                    const [x, y, depth] = p;
                    node.position.set(x * aspect * depth * half, y * depth * half, -depth).applyQuaternion(view);
                    node.quaternion.premultiply(view);
                    node.scale.multiplyScalar(Math.min(1, aspect * 1.12));
                }
                node.updateMatrix();
                mesh.setMatrixAt(i, node.matrix);
            });
            mesh.instanceMatrix.needsUpdate = true;
            mesh.computeBoundingSphere();
        }
    };
    reframe();
    return { reframe };
}

/**
 * Low, five-petalled flowers on the canopy. Each tuft is a small group of real
 * folded petals, anchored on a crown top. One instanced draw on all tiers.
 */
export function buildWildflowers(world, sites) {
    const { u, preset } = world;
    const rng = mulberry32(world.seed ^ 0x607a);
    const stems = [];
    const marks = [];
    for (const {
        x, top, z, radius,
    } of sites) {
        if (top > 0 || z > -115 || z < -590) continue;
        const d = Math.hypot(x + 150, z + 343);
        const pool = d < 135;
        if (rng() > (pool ? 0.78 : 0.13) * preset.crownShare) continue;
        const hue = rng();
        const count = pool ? 3 + Math.floor(rng() * 7) : 3;
        for (let j = 0; j < count; j += 1) {
            const a = j * 2.4;
            const r = radius * Math.sqrt(rng()) * 0.59;
            stems.push(
                x + r * Math.cos(a),
                top + 0.6 - r * 0.32,
                z + r * Math.sin(a),
                (pool ? 1.15 : 0.82) + rng() * 1.7,
            );
            marks.push(hue, rng(), rng());
        }
    }
    const p = [];
    for (let j = 0; j < 5; j += 1) {
        const a = j * Math.PI * 0.4;
        const tip = (r, off) => [r * Math.sin(a + off), 0.18 + r * Math.cos(a + off) * 0.72, r * Math.cos(a + off)];
        p.push(
            0,
            0,
            0,
            ...tip(0.37, -0.5),
            ...tip(0.59, 0),
            0,
            0,
            0,
            ...tip(0.59, 0),
            ...tip(0.37, 0.5),
        );
    }
    const geometry = world._track(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geometry.setAttribute('aTuft', new THREE.InstancedBufferAttribute(new Float32Array(stems), 4));
    geometry.setAttribute('aPigment', new THREE.InstancedBufferAttribute(new Float32Array(marks), 3));
    const material = world._track(new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
    const A = attribute('aTuft', 'vec4');
    const B = attribute('aPigment', 'vec3');
    const bloom = () => {
        const d = length(A.xz.sub(u.foot.xz));
        const wake = flowerWave(u, d);
        const phase = dot(A.xz, vec2(0.053, 0.038)).add(u.windClock.mul(0.32));
        const day = smoothstep(-0.25, 0.83, sin(phase).add(B.y.mul(0.46)));
        const grove = float(1.0).sub(smoothstep(34.0, 109.0, d));
        const pulse = max(wake, u.zenithPulse).add(u.sunrise.mul(0.4));
        return { day, grove, pulse };
    };
    material.positionNode = Fn(() => {
        const { day, grove, pulse } = bloom();
        const open = day.mul(0.63).add(grove.mul(0.54)).add(pulse.mul(0.85)).min(1.54);
        const sway = sin(B.z.mul(62.0).add(u.windClock.mul(1.72))).mul(0.31).mul(u.windGain);
        return A.xyz.add(vec3(sway, open.mul(0.46), 0.0)).add(positionGeometry.mul(A.w).mul(open));
    })();
    material.colorNode = Fn(() => {
        const { day, grove, pulse } = bloom();
        const pollen = mix(vec3(1.0, 0.16, 0.19), vec3(1.0, 0.75, 0.23), smoothstep(0.24, 0.44, B.x));
        const wild = mix(pollen, vec3(0.98, 0.91, 0.69), smoothstep(0.68, 0.75, B.x));
        const colour = mix(wild, pieceSwatchNode(floor(B.x.mul(7.0))), u.zenithPulse.min(1.0));
        const bright = grove.mul(1.67).add(day.mul(0.25)).mul(u.sunGain).add(pulse.mul(2.5));
        return colour.mul(bright).mul(length(positionGeometry).mul(1.4).add(0.44))
            .add(u.mistTint.mul(0.1)).add(u.beamCore.mul(pulse.mul(0.36)));
    })();
    const mesh = world._track(new THREE.InstancedMesh(geometry, material, stems.length / 4));
    mesh.name = 'sunfall-wildflowers';
    mesh.frustumCulled = false;
    world.partGroups.get('jungle').add(mesh);
}
