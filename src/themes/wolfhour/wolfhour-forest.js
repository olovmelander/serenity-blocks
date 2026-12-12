/**
 * Wolfhour's spruce: snow-laden conifers standing along the lower ridges. Each belt is one opaque
 * draw parented to its range (it moves with that range), built once on the CPU: every tree is a
 * trunk with asymmetric, drooping sprays and a dusting of snow on the windward boughs. Trees stand on and just below the crest, so most of them
 * are silhouettes against the mist behind; those lower down fade into the same valley air as the
 * rock (wolfhourAir). A vertex correction keeps each tree's own width when the terrain stretches
 * with the aspect, while its foot stays where it stands.
 */
import * as THREE from 'three/webgpu';
import {
    attribute, dot, mix, positionGeometry, positionLocal, smoothstep, uniform, vec3,
} from 'three/tsl';
import { portraitRelief, ridgeAdjustment, wolfhourAir } from './wolfhour-landscape.js';
import { createWolfhourNightLight } from './wolfhour-sky.js';

/**
 * The belts: which range, how closely trees stand, their heights and how far below the crest
 * they may stand, how much air is in front of them, and the stretches kept clear (terrain x):
 * the pack and the answering wolf on the spurs, the hut's window, and the scout's path on the
 * foreground ridge.
 */
export const FOREST_BELTS = Object.freeze([
    Object.freeze({
        range: 2,
        spacing: 6,
        height: [29, 86],
        below: [50, 132],
        depth: 132,
        haze: 0.33,
        keepOut: Object.freeze([[-618, -462], [357, 858]]),
        density: 0.85,
        seed: 47,
        minTier: 1,
    }),
    Object.freeze({
        range: 2,
        spacing: 4.7,
        height: [20, 48],
        below: [0, 24],
        // In front of the rock's relief just below the crest, behind the hut and the mist bank.
        depth: 60,
        haze: 0.1,
        keepOut: Object.freeze([[330, 835], [-827, -650], [-600, -470]]),
        density: 0.76,
        seed: 11,
        minTier: 1,
    }),
    Object.freeze({
        range: 3,
        spacing: 5.8,
        height: [27, 68],
        below: [0, 28],
        depth: 50,
        haze: 0,
        keepOut: Object.freeze([[415, 1130], [-605, -450]]),
        density: 0.56,
        seed: 29,
        minTier: 0,
        // Tall spruce framing the foreground at both edges of the frame; the scout walks in from
        // behind the right-hand ones.
        giants: Object.freeze([[-884, 161], [-844, 134], [-805, 72], [-753, 106], [821, 89], [852, 135], [913, 173]]),
    }),
]);

const TIERS = Object.freeze({
    Minimal: -1, Low: 0, Medium: 1, High: 1, Ultra: 1, Extreme: 1,
});
/** Only this much of each ridge is ever on screen (terrain x, any aspect, with parallax). */
const REACH = 1060;

const NEEDLES = Object.freeze([0.0055, 0.0075, 0.012]);
const SNOW_LIT = Object.freeze([0.085, 0.123, 0.198]);
const SNOW_SHADE = Object.freeze([0.021, 0.035, 0.067]);

function random(seed) {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

/** Smooth 1D value noise for clumping (0..1). */
function clump(x, seed) {
    const hash = (i) => {
        let h = Math.imul(i, 374761393) + Math.imul(seed, 668265263);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    };
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return hash(i) + (hash(i + 1) - hash(i)) * u;
}

/**
 * One spruce as triangles appended to `out`: positions (foot at base), tints, its air, and each
 * vertex's x offset from the trunk (for the aspect correction).
 */
function addSpruce(out, base, height, fog, rand, shift) {
    const hero = height > 82;
    const tiers = (hero ? 16 : 7) + Math.floor(rand() * 4);
    const width = height * (0.13 + rand() * 0.1);
    const lean = (rand() - 0.5) * 0.075;
    let layer = 0;
    const vertex = (x, y, tint) => {
        out.shifts.push(shift);
        out.positions.push(base[0] + x + lean * y, base[1] + y, base[2] + layer);
        out.tints.push(...tint);
        out.fog.push(fog);
        out.offsets.push(x + lean * y);
    };
    const h = height;
    const trunk = h * 0.024;
    vertex(-trunk, 0, NEEDLES); vertex(trunk, 0, NEEDLES); vertex(0, h, NEEDLES);
    const shade = rand() * 0.32 + 0.52;
    // Opposing boughs fork at different heights. Short, drooping sprays
    // catch snow on the windward side, leaving dark hollows underneath.
    for (let i = 0; i < tiers; i++) {
        const t = (i + 1) / tiers;
        const span = (0.1 + 0.9 * t ** 0.75) * width;
        for (const dir of [-1, 1]) {
            const y = h * (1.025 - t * 0.76 + (rand() - 0.5) / tiers);
            const reach = span * (0.64 + rand() * 0.55) * dir;
            const fall = h * (0.07 + 0.8 / tiers + rand() * 0.04);
            const lit = (dir < 0 ? SNOW_LIT : SNOW_SHADE).map((v) => v * shade * (0.55 + rand() * 0.45));
            const point = (fraction, lift, tint) => {
                const bow = fraction * (1.42 - 0.42 * fraction);
                vertex(reach * fraction, y - fall * bow + (lift * h) / tiers, tint);
            };
            layer += 0.02;
            point(0, 0.58, lit); point(1, -0.3, NEEDLES); point(-0.2, -1.5, NEEDLES);
            const sprays = hero ? 6 : 2;
            for (let j = 0; j < sprays; j++) {
                const u = j / sprays;
                const end = u + (0.75 + rand() * 0.48) / sprays;
                const snow = rand() < 0.24 ? NEEDLES : lit;
                layer += 0.005;
                point(u, 0.45, snow); point(end, -0.18 - rand() * 0.46, NEEDLES);
                point(u, -0.52, NEEDLES);
                if (hero) {
                    point(u, 0.35, snow); point(end, -0.2, snow); point(u + 0.05, 0.02, NEEDLES);
                    point(u, 0.13, NEEDLES); point(end - 0.09, -0.87, NEEDLES); point(u, -0.32, NEEDLES);
                }
            }
        }
    }
}

/**
 * Build one belt's trees from its range's crest: `crestAt(x)` gives { y, z } of the crest at
 * terrain x. Returns the arrays (pure: no three objects).
 */
export function plantBelt(belt, crestAt) {
    const rand = random(belt.seed * 7919 + 17);
    const out = {
        positions: [], tints: [], fog: [], offsets: [], shifts: [], trees: 0,
    };
    for (let x = -REACH; x <= REACH; x += belt.spacing * (0.6 + rand() * 0.8)) {
        const kept = belt.keepOut.some(([a, b]) => x > a && x < b);
        const cluster = clump(x * 0.012, belt.seed);
        const roll = rand();
        if (kept || roll > belt.density * (0.35 + cluster * 1.3)) continue;
        const crest = crestAt(x);
        const below = belt.below[0] + (belt.below[1] - belt.below[0]) * rand() ** 2;
        const height = (belt.height[0] + (belt.height[1] - belt.height[0]) * rand() ** 1.4)
            * (0.78 + cluster * 0.4) * (1 - (below / belt.below[1]) * 0.25);
        const y = crest.y - below;
        // Trees lower on the slope stand deeper in the valley air.
        const fog = Math.min(0.9, belt.haze + (below / Math.max(1, belt.below[1])) * 0.22
            + Math.max(0, Math.min(1, (-160 - y) / 310)) * 0.18);
        addSpruce(out, [x, y, crest.z + belt.depth + rand() * 6], height, fog, rand, ridgeAdjustment(belt.range, crest.y));
        out.trees += 1;
    }
    for (const [x, height] of belt.giants ?? []) {
        const crest = crestAt(x);
        // Surviving trunks at the edge frame the scout's entrance.
        addSpruce(out, [x, crest.y - 6, crest.z + belt.depth + 20], height, 0, rand, ridgeAdjustment(belt.range, crest.y));
        out.trees += 1;
    }
    return out;
}

/** Creates the spruce belts for a tier. Stand them with `stand(landscape)`; refit on resize. */
export function createWolfhourForest({ quality = 'High', nightLight = createWolfhourNightLight() } = {}) {
    const tier = TIERS[quality] ?? 1;
    const uInvStretch = uniform(1);
    const uPortrait = uniform(0);
    const material = new THREE.MeshBasicNodeMaterial({
        name: 'Wolfhour spruce', side: THREE.DoubleSide,
    });
    const offset = attribute('aOffsetX', 'float');
    material.positionNode = positionLocal.add(vec3(offset.mul(uInvStretch.sub(1)), attribute('aShift', 'float').mul(uPortrait), 0));
    // The hour of the night tints the moonlit snow on the boughs as it does the ranges' (the bright
    // tints), and the dark needles and shaded snow as it does their shade.
    const tint = attribute('aTint', 'vec3');
    const moonlit = smoothstep(0.028, 0.075, dot(tint, vec3(0.2126, 0.7152, 0.0722)));
    material.colorNode = mix(
        tint.mul(mix(nightLight.uShade, nightLight.uMoon, moonlit)),
        wolfhourAir(positionGeometry.x, positionGeometry.y, nightLight.uAir),
        attribute('aFog', 'float'),
    );
    const meshes = [];
    let trees = 0;
    return {
        meshes,
        get trees() { return trees; },
        /** Plant each belt on its range of `landscape` (once). */
        stand(landscape) {
            for (const belt of FOREST_BELTS) {
                if (belt.minTier > tier) continue;
                const planted = plantBelt(belt, (x) => landscape.crestPoint(belt.range, x, 0));
                const geometry = new THREE.BufferGeometry();
                geometry.setAttribute('position', new THREE.Float32BufferAttribute(planted.positions, 3));
                geometry.setAttribute('aTint', new THREE.Float32BufferAttribute(planted.tints, 3));
                geometry.setAttribute('aFog', new THREE.Float32BufferAttribute(planted.fog, 1));
                geometry.setAttribute('aShift', new THREE.Float32BufferAttribute(planted.shifts, 1));
                geometry.setAttribute('aOffsetX', new THREE.Float32BufferAttribute(planted.offsets, 1));
                geometry.computeBoundingSphere();
                const mesh = new THREE.Mesh(geometry, material);
                mesh.name = `Wolfhour spruce (range ${belt.range})`;
                mesh.frustumCulled = false;
                landscape.group.children[belt.range].add(mesh);
                meshes.push(mesh);
                trees += planted.trees;
            }
        },
        /** Keep each tree's own width while the terrain stretches by `stretch`. */
        fit(stretch) {
            uPortrait.value = portraitRelief(stretch);
            uInvStretch.value = Number.isFinite(stretch) && stretch > 0 ? 1 / stretch : 1;
        },
        dispose() {
            for (const mesh of meshes) {
                mesh.removeFromParent();
                mesh.geometry.dispose();
            }
            material.dispose();
            meshes.length = 0;
        },
    };
}
