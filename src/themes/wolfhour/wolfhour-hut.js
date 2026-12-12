/** A timber cottage on the far side of the valley, looking out over a snowfield. */
import * as THREE from 'three/webgpu';
import {
    attribute, exp, float, mix, positionGeometry, smoothstep, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import cottage from './assets/cottage.json';
import { plantBelt } from './wolfhour-forest.js';
import { createWolfhourNightLight } from './wolfhour-sky.js';

const FIRE = vec3(3.2, 1.25, 0.34);
const GLOW = vec3(0.27, 0.105, 0.026);
const [windowX, windowY] = cottage.hearth.map((v) => v / 100);
const [flueX, flueY] = cottage.chimney.map((v) => v / 100);

// The cabin occupies a clearing in a spur beyond the answering wolf. In its
// local frame the ground is level under the sill and falls away to the right.
function clearing(x) {
    const slope = Math.max(0, Math.abs(x) - 48);
    const fall = x < 0 ? 0.13 : 0.32;
    const jag = Math.sin(x * 0.026) * 9 + Math.cos(x * 0.047) * 4 + Math.sin(x * 0.174);
    return Math.min(1, slope / 105) * jag - Math.min(186, slope * fall);
}

/** Three stands of distant pines and the moonlit slope in one landscape layer. */
function foothill(quality, nightLight, noiseMap, uTime, uInvStretch) {
    const pos = [];
    const paint = [];
    const offsets = [];
    const vertex = (x, y, z, tint, offset = 0) => {
        pos.push(x, y, z);
        paint.push(...tint);
        offsets.push(offset);
    };
    const lean = quality === 'Minimal' || quality === 'Low';
    const rows = [
        [0, [0.196, 0.272, 0.414]], [6, [0.108, 0.161, 0.275]],
        [43, [0.044, 0.079, 0.151]], [104, [0.019, 0.037, 0.071]],
        [256, [0.078, 0.115, 0.183]],
    ];
    const step = lean ? 12 : 6;
    for (let x = -800; x < 1050; x += step) {
        for (let i = 0; i < rows.length - 1; i++) {
            for (const [a, b] of [[0, 0], [1, 0], [1, 1], [1, 1], [0, 1], [0, 0]]) {
                const rx = x + a * step;
                const [depth, tint] = rows[i + b];
                vertex(rx, clearing(rx) - depth, depth * 0.42, tint);
            }
        }
    }
    // A path leads out from the steps. Its edges catch the light as it
    // turns downhill and disappears into the band of ground mist.
    const path = (t, edge) => {
        const d = 3 + t * 118;
        const x = t * (58 * Math.cos(t * 7.3) + 3 * Math.sin(t * 26) - 48) - 2;
        const width = 3.8 + 9 * t + 0.6 * Math.sin(t * 53);
        const light = edge === -1 ? [0.163, 0.235, 0.335] : [0.089, 0.132, 0.22];
        const shade = edge === 0 ? [0.064, 0.098, 0.17] : light;
        vertex(x + edge * width, -d, d * 0.42 + 1, shade);
    };
    for (let i = 0; i < 40; i++) {
        for (const edge of [-1, 0]) {
            path(i / 40, edge);
            path(i / 40, edge + 1);
            path((i + 1) / 40, edge);
            path((i + 1) / 40, edge);
            path(i / 40, edge + 1);
            path((i + 1) / 40, edge + 1);
        }
    }
    // A taller stand behind the roof outlines the clearing. Shorter trees step
    // down the slope on each side so their scale is legible through the mist.
    const belts = [
        {
            spacing: lean ? 10 : 6.4, height: [29, 89], below: [0, 18], depth: -12, seed: 916, density: 0.94,
        },
        {
            spacing: lean ? 13 : 9, height: [21, 64], below: [12, 59], depth: 29, seed: 517, density: 0.79,
        },
        {
            spacing: lean ? 21 : 12, height: [24, 72], below: [83, 135], depth: 73, seed: 413, density: 0.71,
        },
    ];
    for (const belt of belts) {
        const front = belt.depth > 0;
        const grove = belt.depth > 60;
        const keepOut = front ? [[-116, 93], [-1061, -705], [690, 1061]] : [[-52, 45]];
        const trees = plantBelt({
            ...belt,
            range: 1,
            keepOut: grove ? [[-1061, -286], [-117, 18], [263, 1061]] : keepOut,
            haze: 0,
        }, (x) => ({ y: clearing(x) + (front ? 0 : 11), z: 0 }));
        for (let i = 0; i < trees.positions.length; i += 3) {
            const air = front ? 0.19 : 0.38;
            pos.push(trees.positions[i], trees.positions[i + 1], trees.positions[i + 2]);
            offsets.push(trees.offsets[i / 3]);
            paint.push(trees.tints[i] + 0.064 * air, trees.tints[i + 1] + 0.098 * air, trees.tints[i + 2] + 0.167 * air);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('pigment', new THREE.Float32BufferAttribute(paint, 3));
    geometry.setAttribute('treeX', new THREE.Float32BufferAttribute(offsets, 1));
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const shift = attribute('treeX', 'float').mul(uInvStretch.sub(1));
    material.positionNode = positionGeometry.add(vec3(shift, 0, 0));
    const p = positionGeometry.xy;
    const base = attribute('pigment', 'vec3').mul(nightLight.uMoon);
    const streak = noiseMap ? texture(noiseMap, vec2(p.x.mul(0.0016).add(uTime.mul(0.003)), p.y.mul(0.015))).r : float(0.5);
    const powder = noiseMap ? texture(noiseMap, p.mul(vec2(0.006, 0.025))).g : float(0.5);
    const haze = smoothstep(-15, 140, p.y.negate().add(streak.sub(0.5).mul(92)));
    const air = vec3(0.095, 0.146, 0.246).mul(nightLight.uAir);
    const snow = base.mul(streak.mul(0.33).add(powder.mul(0.47)).add(0.6));
    material.colorNode = mix(snow, air, haze.mul(0.88));
    return { geometry, material };
}

/** Firelight's slow flicker at `time`: three incommensurate sines, a few percent deep. */
export function hutFlicker(time) {
    const t = Number.isFinite(time) ? time : 0;
    return 0.94 + Math.sin(t * 2.3) * 0.025 + Math.sin(t * 3.7 + 1.3) * 0.018 + Math.sin(t * 0.61 + 0.4) * 0.02;
}

/** Creates the hut. `noiseMap` (the sky's noise tile) frays the smoke; without it there is none. */
export function createWolfhourHut({
    quality = 'High', noiseMap = null, nightLight = createWolfhourNightLight(),
} = {}) {
    const group = new THREE.Group();
    group.name = 'Wolfhour hut';
    const glen = new THREE.Group();
    const house = new THREE.Group();
    group.add(glen);
    glen.add(house);
    const uTime = uniform(0);
    const uFlicker = uniform(1);
    const uInvStretch = uniform(1);
    const meshes = [];
    const mesh = (name, geometry, material, parent = house) => {
        const m = new THREE.Mesh(geometry, material);
        m.name = name;
        parent.add(m);
        meshes.push(m);
        return m;
    };
    const hill = foothill(quality, nightLight, noiseMap, uTime, uInvStretch);
    const ridge = mesh('Wolfhour pine clearing', hill.geometry, hill.material, glen);
    house.position.set(0, -1.6, 48);

    // One draw for the Blender mesh including the snow, logs, porch and glass.
    const geometry = new THREE.BufferGeometry();
    const timber = new Float32Array(cottage.finish.length * 4);
    cottage.finish.forEach((id, i) => timber.set(cottage.palette[id], i * 4));
    geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(cottage.position, (v) => v / 100), 3));
    geometry.setAttribute('timber', new THREE.BufferAttribute(timber, 4));
    geometry.setIndex(cottage.index);
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const tint = attribute('timber', 'vec4');
    material.colorNode = tint.rgb.mul(nightLight.uMoon).add(FIRE.mul(uFlicker).mul(tint.w));
    mesh('Wolfhour cottage', geometry, material);

    // Firelight scattered in the mist and across the snow outside the door.
    const glowMaterial = new THREE.MeshBasicNodeMaterial({
        name: 'Wolfhour hut glow',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        premultipliedAlpha: true,
    });
    const g = uv().sub(0.5).mul(2);
    const r2 = g.dot(g);
    // A small bright core round the window and a wide, low spread along the valley mist.
    const halo = exp(r2.mul(-14)).mul(0.6).add(exp(r2.mul(-3)).mul(0.28)).mul(float(1).sub(r2).max(0));
    const spill = exp(g.x.sub(0.05).div(0.23).pow2().add(g.y.add(0.31).div(0.095).pow2())
        .negate());
    glowMaterial.outputNode = vec4(GLOW.mul(halo.mul(0.69).add(spill.mul(1.6))).mul(uFlicker), 0);
    const glow = mesh('Wolfhour hut glow', new THREE.PlaneGeometry(70, 38), glowMaterial);
    glow.position.set(windowX, windowY + 0.4, 34);
    glow.renderOrder = 2;

    // Smoke: a thin moonlit thread that leans with the wind and frays as it rises.
    if (noiseMap && quality !== 'Minimal') {
        const smokeMaterial = new THREE.MeshBasicNodeMaterial({
            name: 'Wolfhour hut smoke', transparent: true, depthWrite: false, side: THREE.DoubleSide,
        });
        const s = uv();
        const rise = s.y;
        const fray = texture(noiseMap, vec2(s.x.mul(0.8).add(0.3), rise.mul(1.6).sub(uTime.mul(0.05)))).r;
        // The foot of the quad is the chimney (u = 0.5); the thread leans left as it climbs.
        const across = s.x.sub(0.5).add(rise.mul(rise).mul(0.4)).sub(fray.sub(0.5).mul(rise.mul(0.5)));
        const width = rise.mul(0.2).add(0.065);
        const thread = exp(across.div(width).pow2().mul(-1.6));
        const fade = smoothstep(0, 0.06, rise).mul(float(1).sub(smoothstep(0.35, 1, rise)));
        smokeMaterial.colorNode = mix(vec3(0.025, 0.033, 0.058), vec3(0.44, 0.52, 0.68), rise).mul(nightLight.uAir);
        smokeMaterial.opacityNode = thread.mul(fade).mul(fray.mul(0.7).add(0.45)).mul(0.84).clamp(0, 1);
        mesh('Wolfhour hut smoke', new THREE.PlaneGeometry(26, 46), smokeMaterial)
            .position.set(flueX, flueY + 23, -3.2);
    }

    let motion;
    return {
        group,
        fit(stretch, size, cameraMotion) {
            motion = cameraMotion;
            uInvStretch.value = 1 / stretch;
            ridge.scale.x = stretch;
            house.scale.set(size, size, 1);
        },
        update(time) {
            // The hamlet moves less than the wolf's ledge but more than the massif.
            if (motion) glen.position.set(-motion.cameraX * 0.126, -motion.cameraY * 0.126, 0);
            uTime.value = Number.isFinite(time) ? time : 0;
            uFlicker.value = hutFlicker(time);
        },
        dispose() {
            group.removeFromParent();
            for (const m of meshes) {
                m.geometry.dispose();
                m.material.dispose();
            }
            meshes.length = 0;
            group.clear();
        },
    };
}
