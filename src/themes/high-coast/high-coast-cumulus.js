/**
 * High Coast — the cumulus banks on the horizon.
 *
 * A flat deck seen at a grazing angle is a row of dashes; real cumulus on the horizon are heaps
 * with height. Each bank is one camera-facing card out over the sea and the mainland, a heap of
 * billows: sphere impostors (a row along a flat base, towers above it) united by their height
 * above the card, eroded at the edges by the lattice noise. Each billow carries its own normal,
 * so a bank is lit like a solid: the sun's side bright in the hour's cloud light, the base and
 * the shadowed side in its shade colour, and, when the sun stands behind, a silver lining where
 * the heap is thin. The air between takes the rest (they stand twelve to thirty kilometres out).
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    attribute,
    cos,
    positionLocal,
    positionWorld,
    sin,
    clamp,
    dot,
    exp,
    float,
    floor,
    int,
    max,
    mix,
    normalize,
    smoothstep,
    sqrt,
    uniformArray,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { DEG, EYE, mulberry32 } from './high-coast-core.js';
import { noise3 } from './high-coast-tsl.js';
import { skyColour } from './high-coast-light.js';

/** Billows per bank. */
const BILLOWS = 26;
/**
 * The soft union's width (in bank widths): billows flow into each other instead of creasing. At
 * 0.018 every billow kept its own outline and its own terminator, and a bank read as a pile of
 * balls; wide enough, neighbours merge into masses and only the silhouette keeps their lumps.
 */
const SOFT = 0.05;

/** The banks: bearing (degrees right of the view axis), distance, base height, width, height. */
export function cumulusBanks(count = 9, seed = 0xc0b5) {
    const random = mulberry32(seed);
    const banks = [];
    // The golden band along the horizon (the sun sets near +21°, behind a gap between banks).
    const bearings = [-30, -18, -6, 6, 33, 44, -42, 14, 56, -54, 26, 0].slice(0, count);
    for (let i = 0; i < bearings.length; i++) {
        banks.push({
            bearing: bearings[i] + (random() - 0.5) * 6,
            distance: 13000 + random() * 15000,
            base: 360 + random() * 1130,
            width: 5500 + random() * 4300,
            height: 1950 + random() * 2300,
            seed: random(),
        });
    }
    return banks;
}

/**
 * The billows of a bank in its own frame (x across 0..1 of its width, y up in widths), every one
 * kept inside its card: a flat-bottomed base row, a middle mass, towers off-centre, and small
 * turrets crowning them (the cauliflower).
 */
function billowsFor(bank, random) {
    const out = [];
    const aspect = bank.height / bank.width;
    const inside = (x, y, r) => [Math.min(1 - r - 0.07, Math.max(r + 0.07, x)), Math.min(aspect - r - 0.06, Math.max(r * 0.55, y)), r];
    const baseCount = 8;
    for (let k = 0; k < baseCount; k++) {
        const r = 0.06 + random() * 0.04;
        out.push(inside(0.12 + (0.76 * k) / (baseCount - 1) + (random() - 0.5) * 0.05, r * 0.6, r));
    }
    const centre = 0.32 + random() * 0.36;
    const midCount = 8;
    for (let k = 0; k < midCount; k++) {
        const r = 0.065 + random() * 0.04;
        out.push(inside(centre + (k / (midCount - 1) - 0.5) * 0.46 + (random() - 0.5) * 0.08, aspect * (0.22 + random() * 0.22), r));
    }
    // Towers: a column of overlapping billows that narrows upward, leaning a little.
    const towers = 6;
    const lean = (random() - 0.5) * 0.12;
    for (let k = 0; k < towers; k++) {
        const up = (k + random() * 0.5) / towers;
        const r = (0.07 - 0.03 * up) * (0.85 + random() * 0.3);
        out.push(inside(centre + lean * up + (random() - 0.5) * 0.16, aspect * (0.42 + 0.46 * up), r));
    }
    // Turrets crowning the towers: few, and never much smaller than a tower's billow.
    for (let k = out.length; k < BILLOWS; k++) {
        const r = 0.035 + random() * 0.025;
        out.push(inside(centre + lean * 0.7 + (random() - 0.5) * 0.3, aspect * (0.4 + 0.55 * random()), r));
    }
    return out;
}

export function createCumulus(u, t, tier, count = 9) {
    const banks = cumulusBanks(count);
    const random = mulberry32(0xb111);
    const rows = [];
    const positions = [];
    const uvs = [];
    const cards = [];
    const index = [];
    banks.forEach((bank, b) => {
        const a = bank.bearing * DEG;
        // Each billow row carries its bank's bearing (the bank's frame for lighting).
        for (const [x, y, r] of billowsFor(bank, random)) rows.push(new THREE.Vector4(x, y, r, a));
        const cx = EYE.x + Math.sin(a) * bank.distance;
        const cz = EYE.z - Math.cos(a) * bank.distance;
        // The card faces the eye: its right is the horizontal tangent of the bearing.
        const rx = Math.cos(a);
        const rz = Math.sin(a);
        const w = bank.width;
        const h = bank.height;
        const base = positions.length / 3;
        const corners = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]];
        for (const [sx, sy] of corners) {
            positions.push(cx + rx * w * sx, bank.base + h * sy, cz + rz * w * sx);
            uvs.push(sx + 0.5, sy);
            cards.push(b, w, h, bank.seed);
        }
        index.push(base, base + 2, base + 1, base, base + 3, base + 2);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aCard', new THREE.Float32BufferAttribute(cards, 4));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();

    const billows = uniformArray(rows, 'vec4');
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'HighCoastCumulus';
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    material.fog = false;
    const card = attribute('aCard', 'vec4');
    const st = attribute('uv', 'vec2');
    // Each bank follows the wind at its own distance and grows into the
    // front. Only the vertices move. The base stays level while the towers build.
    material.positionNode = Fn(() => {
        const phase = card.w.mul(6.2832);
        const drift = sin(u.wind.x.mul(card.w.mul(0.00072).add(0.00122)).add(phase));
        const build = u.weather.x.mul(0.53).add(0.67).add(drift.mul(0.15));
        const x = drift.mul(card.y).mul(0.32).mul(u.motion);
        return positionLocal.add(vec3(x, build.sub(1.0).mul(st.y).mul(card.z), x.mul(0.24)));
    })();
    material.colorNode = Fn(() => {
        const id = int(floor(card.x.add(0.5)));
        const w = card.y;
        const h = card.z;
        const aspect = h.div(w);
        // The bank's frame: x across 0..1, y up in widths.
        const p = vec2(st.x, st.y.mul(aspect));
        // The billows' soft union: a log-sum-exp of their heights over the card, and the normal
        // as the same weights' blend of each billow's own (a sphere's) normal.
        const sum = float(0.0).toVar();
        const nrmSum = vec3(0.0).toVar();
        // How far inside the nearest billow (widths; negative outside): the lumps that reach out
        // past the union die off with it, so no cloud grows where no billow is.
        const reach = float(-1.0).toVar();
        for (let k = 0; k < BILLOWS; k++) {
            const b = billows.element(id.mul(BILLOWS).add(k));
            const d = p.sub(b.xy);
            const r2 = b.z.mul(b.z);
            const z = sqrt(max(r2.sub(dot(d, d)), 0.0));
            reach.assign(max(reach, b.z.sub(d.length())));
            const weight = exp(z.div(SOFT).min(40.0)).mul(z.greaterThan(0.0).select(1.0, 0.0));
            sum.addAssign(weight);
            nrmSum.addAssign(vec3(d, z.max(0.004)).div(b.z).mul(weight));
        }
        const top = sum.max(1e-6).log().mul(SOFT).max(0.0)
            .mul(sum.greaterThan(1e-6).select(1.0, 0.0))
            .toVar();
        const nrm = normalize(nrmSum.add(vec3(0.0, 0.0, 1e-4))).toVar();
        // Edges eroded by the lattice (billowing, drifting slowly). The read is warped by a broad
        // one first, so the lumps never line up along a billow's circle.
        const drift = card.w.mul(37.0).add(u.time.mul(0.012));
        const warp = noise3(t.lattice, vec3(p.mul(5.0), drift.mul(0.7).add(3.1)));
        const pw = p.add(vec2(warp.x, warp.y).sub(0.5).mul(0.05));
        const q = vec3(pw.mul(16.0), drift);
        const n = noise3(t.lattice, q);
        const n2 = noise3(t.lattice, q.mul(2.7).add(5.3));
        const n3 = noise3(t.lattice, q.mul(7.1).add(11.9));
        // Lumps both ways round the outline, finer toward the crown; and in the light, the noise's
        // slope bends the normal into cauliflower lobes.
        // Break up the underside with the same eddies that shape the towers.
        const floorCut = smoothstep(0.015, 0.086, p.y.add(warp.x.sub(0.5).mul(0.055)).add(n2.x.sub(0.5).mul(0.022)));
        const crownward = smoothstep(0.1, 0.6, p.y.div(aspect));
        // Billowy erosion (the noise folded about its middle): rounded lumps, never a circle.
        const b1 = n.x.sub(0.5).abs().mul(2.0);
        const b2 = n2.y.sub(0.5).abs().mul(2.0);
        // The lumps are cut from the outline (folded noise: rounded, never a circle), deeper toward
        // the crown where cumulus is cauliflower, shallow at the flat base.
        const lumpy = crownward.mul(0.6).add(0.4);
        const edge = top.add(b1.sub(0.5).mul(0.11).mul(lumpy)).add(b2.sub(0.5).mul(0.06).mul(lumpy))
            .add(n3.x.sub(0.5).mul(crownward.mul(0.03).add(0.01)))
            .add(reach.min(0.0).mul(1.5));
        // Firm at the crown, softer along the sides and the base (it frays into the air there).
        const fray = mix(float(0.074), float(0.034), crownward);
        const margin = st.x.min(st.x.oneMinus()).min(st.y.oneMinus());
        const fade = smoothstep(0.0, 0.086, margin);
        const depth = smoothstep(0, 0.135, edge);
        const alpha = smoothstep(0.0, fray, edge).mul(floorCut).mul(fade).mul(depth.mul(0.32).add(0.68))
            .toVar();
        const nx = noise3(t.lattice, q.add(vec3(0.3, 0.0, 0.0))).x.sub(n.x);
        const ny = noise3(t.lattice, q.add(vec3(0.0, 0.3, 0.0))).x.sub(n.x);
        const nx2 = noise3(t.lattice, q.mul(2.7).add(vec3(5.6, 5.3, 5.3))).y.sub(n2.y);
        const ny2 = noise3(t.lattice, q.mul(2.7).add(vec3(5.3, 5.6, 5.3))).y.sub(n2.y);
        nrm.assign(normalize(nrm.add(vec3(nx, ny, 0.0).mul(-4.0)).add(vec3(nx2, ny2, 0.0).mul(-2.6))));
        // Lighting in the bank's frame: right, up, and out toward the eye.
        const bearing = billows.element(id.mul(BILLOWS)).w;
        const right = vec3(cos(bearing), 0.0, sin(bearing));
        const out = vec3(sin(bearing).negate(), 0.0, cos(bearing));
        const sunCard = vec3(dot(u.sunDir, right), u.sunDir.y, dot(u.sunDir, out));
        // Cloud is lit softly through itself: a wide wrap, the heap's form more than each lump's.
        const lambert0 = clamp(dot(nrm, sunCard).mul(0.5).add(0.5), 0.0, 1.0);
        // A billow's lit side lies under its neighbour's shadow where the heap is deep: the
        // creases between lumps (where the noise folds in) and the heap's middle stay greyer.
        const crease = smoothstep(0.15, 0.65, b1).mul(0.35).add(0.65);
        const lambert = lambert0.mul(crease);
        const height = clamp(p.y.div(aspect), 0.0, 1.0);
        // The base is flat and darker; the sides take the sky's blue.
        const side = u.cloudShade.mul(0.87).add(u.fill.mul(0.24));
        const shade = mix(u.cloudShade.mul(0.43), side, smoothstep(0.0, 0.58, height));
        // A heap up in the air keeps the sun a while after the ground has lost it: the sky's daylight.
        const lit = u.cloudLit.mul(lambert).mul(u.day.mul(0.85).add(0.15));
        // The crowns catch the most light (they stand in the sun above the others' shadow).
        const crown = smoothstep(0.35, 1.0, height).mul(0.35).add(0.8);
        const body = mix(shade, lit.mul(crown), smoothstep(0.14, 0.84, lambert)).toVar();
        const ember = height.mul(0.52).add(lambert.mul(0.74)).mul(crease);
        const lowSun = smoothstep(0.02, 0.48, u.sunDir.y).oneMinus();
        body.addAssign(u.cloudLit.mul(ember.mul(ember)).mul(lowSun).mul(u.day).mul(0.48));
        // Silver lining: thin edges glow when the sun stands behind the bank.
        const behind = clamp(sunCard.z.negate(), 0.0, 1.0);
        const thin = exp(edge.max(0.0).mul(-17.0));
        body.addAssign(u.glow.mul(thin).mul(behind).mul(u.sunUp).mul(1.42));
        // The air: tens of kilometres of it, taking the sky's own colour along this line.
        const along = normalize(positionWorld.sub(u.eye));
        const air = skyColour(u, along, { withSun: false });
        const col = mix(body, air, float(0.19).sub(height.mul(0.11)));
        // Light bleeds through the optically thin rim around the disc.
        const transmission = smoothstep(0.9978, 0.99992, dot(along, u.sunDir)).mul(u.sunUp);
        const weight = sin(u.time.mul(0.027).add(card.w.mul(19.0))).mul(0.34).add(0.52);
        const presence = weight.add(u.weather.x.mul(0.49)).min(1.0);
        return vec4(col, alpha.mul(presence).mul(transmission.oneMinus()).mul(u.day.mul(0.38).add(0.62)));
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'HighCoastCumulus';
    mesh.frustumCulled = false;
    mesh.renderOrder = 11;
    return {
        mesh,
        meshes: [mesh],
        banks,
        update() {},
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}
