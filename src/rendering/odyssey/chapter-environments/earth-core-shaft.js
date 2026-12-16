/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * THE SHAFT — Earth Core's climb, given real walls (Odyssey overhaul, Act I lane, 2026-10-20).
 *
 * From chapter-local 0.15 the camera looks almost straight up the shaft, and the walls it saw
 * were the colonnade: eighteen 5-7-sided cylinders with ONE height segment, merged into a draw.
 * Seen from below in steep perspective every facet was a flat dark plane tens of units long, and
 * the shorter prisms ended in flat caps the climb passed at local 0.45-0.6 — the "flat dark
 * rectangular slabs" of every capture. The vault beyond them is a sphere 250 u out, so between
 * the prisms the shaft had no wall at all.
 *
 * This is one continuous rock wall around the climb, one draw:
 *   - a CHAMBER round the lake (r ~66) that tapers into the shaft (r ~50) and narrows into a
 *     THROAT (r ~22) where the shaft meets the sea floor — the vent the climb bursts out of, at
 *     the world's own seabed height (y ~98.7, see ADR-0017), the steam pouring through it;
 *   - STRATA: broken ledges every 9-16 u that step inward, so looking up the shaft their
 *     undersides catch the lake's light in rings that recede toward the light at the top;
 *     colonnade bands (vertical basalt jointing) alternate with rough tuff and obsidian bands;
 *   - a CAVE MOUTH toward the opening's lake vista, so the opening frame still looks across open
 *     lava to the far shore (the wall only closes above the opening frame's top edge);
 *   - SPOUTS where the lava falls leave the wall (createShaftFalls below), and the falls' light
 *     on the rock behind them.
 *
 * Lit in-shader (MeshBasicNodeMaterial, no light loop): the lake is the key, BELOW, so the faces
 * that look down at it — the ledge undersides the climb sees — carry the light; the falls add
 * their own warm pools; thin heat cracks burn where the lake does not reach and in the throat;
 * the quench (uSeam) cools them. Opaque, depth-writing, fogged by the scene fog like the rest of
 * the cavern (the steam's fog dissolves it into the vapour).
 *
 * Everything is in the chapter group's LOCAL frame (the group is anchored at the path centre).
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraPosition,
    clamp,
    cross,
    dot,
    exp,
    float,
    length,
    max,
    min,
    mix,
    modelWorldMatrixInverse,
    normalLocal,
    normalize,
    oneMinus,
    pow,
    sin,
    smoothstep,
    sqrt,
    step,
    fract,
    uniform,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { noise2, ridged3 } from './shared/odyssey-tsl-noise.js';
import { computeVertexNormalsSteps, runChapterSteps } from './shared/chapter-build-steps.js';
import {
    EARTH_CORE_THROUGH_STEAM_ORDER, basaltRandom, basaltSurface, earthCoreNoise01, earthCoreVeilTransmission, magmaSurgeTSL,
} from './earth-core.tsl.js';
import { keptByChunk, noteEarthCoreArrays, takeKeptEarthCoreArrays } from './shared/earth-core-kept-arrays.js';

const DEG = Math.PI / 180;

/**
 * The shaft's numbers, in units of height above the lake (h) and radius from its axis (r).
 * THROAT_TOP sits at the world's seabed over the shaft (odysseyWorldHeight(-3, 5) ~ 98.7, lake at
 * world -40): the climb leaves the rock exactly where the ocean's floor would be.
 */
export const SHAFT = Object.freeze({
    /** Wall rows run from just under the lake to the vent's lip. */
    H_BOTTOM: -6,
    H_TOP: 146,
    /** Radius of the lake chamber, the shaft, and the vent throat. */
    R_CHAMBER: 66,
    R_SHAFT: 50,
    R_THROAT: 22,
    /** Chamber -> shaft taper, then shaft -> throat. */
    H_TAPER_LO: 34,
    H_TAPER_HI: 98,
    H_THROAT_LO: 90,
    H_THROAT_TOP: 138,
    /** The vent's lip flares out above the throat (seen only from inside the steam). */
    R_LIP: 36,
    /** The cave mouth toward the opening's lake vista: half-angle at the lake, and its crown. */
    MOUTH_HALF_ANGLE: 74 * DEG,
    MOUTH_CROWN_H: 64,
    /** Grid resolution: columns round the axis, rows per unit of height. */
    COLS: 256,
    ROW_STEP: 1.0,
});

/**
 * The lava falls: azimuth round the axis (0 = toward the opening's vista, which is screen-DOWN
 * while climbing; +90 deg = screen-right), the height of the lip above the lake, the lava's width.
 *
 * WHERE A FALL CAN BE SEEN FROM THE CLIMB. The camera looks straight up, so the frame is a cone
 * round the zenith: +-29 deg toward screen top/bottom, +-46 deg toward the sides. A point on the
 * wall at radius R is in frame only while it is more than R / tan(that angle) above the eye — 0.95 R
 * at the sides, 1.8 R at top and bottom. So the falls stand at the SIDES of the frame (azimuth
 * near +-90 deg), the two big ones from the upper shaft (lips ~95-100, R ~47: in frame from the
 * lake to the climb's middle) and two slim ones from the throat (R ~23: in frame almost to the
 * steam), falling free down the shaft — the wall below them steps outward — into the lake. None
 * stands in the opening frame (the cave mouth's azimuths, |az| < 74 deg below h 64).
 */
export const SHAFT_FALLS = Object.freeze([
    Object.freeze({
        azimuth: 88 * DEG, lipH: 100, width: 3.8, seed: 0.13,
    }),
    Object.freeze({
        azimuth: -92 * DEG, lipH: 94, width: 3.4, seed: 0.41,
    }),
    Object.freeze({
        azimuth: 128 * DEG, lipH: 128, width: 2.4, seed: 0.67, length: 44,
    }),
    Object.freeze({
        azimuth: -135 * DEG, lipH: 122, width: 2.6, seed: 0.89, length: 38,
    }),
]);

/** How far inward (toward the axis) a fall is thrown over its whole drop, world units. */
const FALL_THROW = 7.5;
/** The ribbon is drawn this much wider than the lava in it: the rest is its own light. */
const FALL_HALO = 2.4;
/** Rows along a fall ribbon. */
const FALL_SEGMENTS = 40;

/** Shared by the airborne sheet and the droplets at its foot. */
export function shaftSurgeFront(time, seed) {
    const period = seed.mul(26.0).add(21.0);
    return fract(time.div(period).add(seed.mul(7.3))).mul(period).div(4.2);
}

const smooth01 = (x) => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - (2 * t));
};

/** Wrapped angle difference in (-pi, pi]. */
function angleDelta(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d <= -Math.PI) d += Math.PI * 2;
    return d;
}

/**
 * The shaft's base radius at height h above the lake (before rock relief).
 * @param {number} h
 * @returns {number}
 */
export function shaftRadiusAt(h) {
    const S = SHAFT;
    let r = S.R_CHAMBER + ((S.R_SHAFT - S.R_CHAMBER) * smooth01((h - S.H_TAPER_LO) / (S.H_TAPER_HI - S.H_TAPER_LO)));
    // The throat narrows late and fast (an ease-in): the climb meets it as a closing neck.
    const t = Math.min(1, Math.max(0, (h - S.H_THROAT_LO) / (S.H_THROAT_TOP - S.H_THROAT_LO)));
    r += (S.R_THROAT - S.R_SHAFT) * (t * t * (3 - (2 * t)));
    // The lip: above the throat the rock turns outward, a crater rim round the vent.
    const lip = Math.min(1, Math.max(0, (h - S.H_THROAT_TOP) / (S.H_TOP - S.H_THROAT_TOP)));
    r += (S.R_LIP - S.R_THROAT) * lip * lip;
    return r;
}

/**
 * The cave mouth's half-angle at height h (0 above its crown): the wall is open toward the vista
 * while |azimuth| < this, so the opening frame keeps its lake running to the far shore.
 * @param {number} h
 * @returns {number} radians
 */
export function shaftMouthHalfAngle(h) {
    const S = SHAFT;
    if (h >= S.MOUTH_CROWN_H) return 0;
    const k = Math.max(0, h) / S.MOUTH_CROWN_H;
    return S.MOUTH_HALF_ANGLE * Math.sqrt(Math.max(0, 1 - (k * k)));
}

/**
 * Plan the shaft in the chapter group's local frame.
 * @param {object} opts
 * @param {{x:number, z:number}} opts.axis local XZ of the shaft's axis
 * @param {number} opts.lakeY local Y of the lava lake
 * @param {{x:number, z:number}} opts.vista unit XZ toward the opening frame's lake vista
 *   (azimuth 0); screen-right while climbing is its perpendicular (vista.z, -vista.x) negated —
 *   passed explicitly as `right` so the frame is the chapter's own staging basis.
 * @param {{x:number, z:number}} opts.right unit XZ, azimuth +90 deg
 */
export function planEarthCoreShaft({
    axis, lakeY, vista, right, seed = 1743,
}) {
    const dirAt = (azimuth) => ({
        x: (Math.cos(azimuth) * vista.x) + (Math.sin(azimuth) * right.x),
        z: (Math.cos(azimuth) * vista.z) + (Math.sin(azimuth) * right.z),
    });
    // Strata: seeded thicknesses, ledge depths and bands, shared by the geometry and the plan.
    const random = basaltRandom(seed);
    const strata = [];
    let base = SHAFT.H_BOTTOM - 4;
    while (base < SHAFT.H_TOP + 20) {
        const thickness = 9 + (random() * 7);
        const ledge = 2.2 + (random() * 3.4);
        // 0 = colonnade (vertical jointing), 1 = tuff (rough, warm), 2 = obsidian (dark glassy)
        let band = 2;
        if (random() < 0.45) band = 0;
        else if (random() < 0.6) band = 1;
        strata.push({
            base,
            thickness,
            ledge,
            band,
            columns: 40 + Math.floor(random() * 26),
            hash: random(),
        });
        base += thickness;
    }
    const falls = SHAFT_FALLS.map((f) => {
        const d = dirAt(f.azimuth);
        const r = shaftRadiusAt(f.lipH) - 3.2; // the lip stands proud of the wall (the spout)
        return {
            ...f,
            dir: d,
            inward: { x: -d.x, z: -d.z },
            lip: { x: axis.x + (d.x * r), y: lakeY + f.lipH, z: axis.z + (d.z * r) },
            // Into the lake (with a little under it, hidden by the opaque lava) — or, for the
            // throat's slim falls, a curtain that breaks into spray before it reaches the climb.
            drop: f.length ?? (f.lipH + 1.5),
            breaks: Boolean(f.length),
            impact: f.length ? null : { x: axis.x + (d.x * (r - FALL_THROW)), z: axis.z + (d.z * (r - FALL_THROW)) },
        };
    });
    return {
        axis, lakeY, vista, right, dirAt, strata, falls,
    };
}

/** Which stratum a (warped) height falls in. */
function stratumAt(strata, hw) {
    let lo = 0;
    let hi = strata.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (strata[mid].base <= hw) lo = mid;
        else hi = mid - 1;
    }
    return strata[lo];
}

const _rock = new ImprovedNoise();

/**
 * The rock at one place on the wall: its radius from the axis (the shaft's base radius with the
 * relief, the strata's ledges, the colonnade's grooves and the spouts), and the stratum it is in.
 * The wall's grid is these samples; the sea vent seats its stacks against the same rock.
 * @param {object} plan from planEarthCoreShaft
 * @param {number} azimuth round the axis (0 = toward the vista)
 * @param {number} h height above the lake
 * @returns {{ r: number, st: object, f: number, ledgeAmt: number }}
 */
function sampleShaftWall(plan, azimuth, h) {
    const { strata, falls } = plan;
    const baseR = shaftRadiusAt(h);
    const cx = Math.cos(azimuth);
    const sz = Math.sin(azimuth);
    // Rock relief: broad lumps and mid bulges, read on the unit circle so the ring closes.
    const lumps = _rock.noise(cx * 1.25, (h / 38) + 3.1, sz * 1.25) * 6.5
        + (_rock.noise((cx * 3.4) + 7.7, h / 13, sz * 3.4) * 2.4);
    // Strata undulate a few units round the shaft, so no ledge is a level ring.
    const warp = _rock.noise(cx * 2.1, 0.37, (sz * 2.1) + 11.0) * 3.2;
    const hw = h + warp;
    const st = stratumAt(strata, hw);
    const f = Math.min(1, Math.max(0, (hw - st.base) / st.thickness));
    // Each ledge is BROKEN along its length: only some reaches of it stand out.
    const ledgeRun = smooth01((_rock.noise((cx * 2.6) + (st.hash * 17), st.hash * 31, sz * 2.6) + 0.15) / 0.5);
    const ledgeAmt = smooth01((f - 0.78) / 0.18) * ledgeRun;
    const ledge = st.ledge * ledgeAmt;
    // The face below a ledge leans back a little as it rises.
    const lean = 1.4 * f;
    // Colonnade bands: vertical jointing, a V-groove between flat-faced columns.
    let col = 0;
    if (st.band === 0) {
        const u = ((azimuth / (Math.PI * 2)) * st.columns) + (st.hash * 5.3);
        const tri = Math.abs((u - Math.floor(u)) - 0.5) * 2;
        col = (1 - tri) * 1.5;
    } else if (st.band === 1) {
        col = _rock.noise(cx * 9.0, h / 3.2, sz * 9.0) * 1.1; // rough tuff
    }
    // Sheared ribs cut across several layers. Their roots stay clear of
    // the opening and taper down where the smokers grow from the rim.
    const rib = _rock.noise(cx * 8 + 11.7, h / 26, sz * 8);
    const broken = Math.abs(_rock.noise((cx * 15) + 2.2, h / 4.0, sz * 15));
    const fine = (broken * 2.2 - smooth01((rib + 0.27) * 2.7) * 3.6)
        * (1 - smooth01((h - 102) / 28));
    // Spouts: the lip juts out where each fall leaves the wall, with a channel cut below it.
    let spout = 0;
    for (let k = 0; k < falls.length; k += 1) {
        const arc = angleDelta(azimuth, falls[k].azimuth) * baseR;
        const across = Math.exp(-((arc / 5.5) ** 2));
        const dh = h - falls[k].lipH;
        spout += 7.0 * across * Math.exp(-((dh / 3.2) ** 2));
        spout -= 2.6 * Math.exp(-((arc / 3.2) ** 2)) * smooth01(-dh / 8) * smooth01((dh + falls[k].lipH) / 6);
    }
    return {
        r: baseR + lumps + lean - ledge + col + fine - spout, st, f, ledgeAmt,
    };
}

/**
 * The wall's radius from the axis at an azimuth and a height above the lake: where the rock's face
 * is (the grid's vertices are these; between them the face is their facets).
 * @param {object} plan from planEarthCoreShaft
 * @param {number} azimuth round the axis (0 = toward the vista, +90 deg = `plan.right`)
 * @param {number} h height above the lake
 * @returns {number}
 */
export function shaftWallRadius(plan, azimuth, h) {
    return sampleShaftWall(plan, azimuth, h).r;
}

/**
 * Grid rows displaced per build step, and index rows per step. The grid is the chapter's largest
 * single piece of build work (~0.3-0.5 ms a row in a Node measurement); see chapter-build-steps.js.
 */
const GRID_ROWS_PER_STEP = 4;
const INDEX_ROWS_PER_STEP = 32;

/**
 * The wall's mesh: an indexed (azimuth x height) grid displaced into rock. Attributes:
 *   position, normal (facing the axis), aStrata = (stratum hash, fraction up the stratum,
 *   ledge amount 0..1, band 0/0.5/1).
 * Triangles inside the cave mouth are dropped (a ragged arch toward the vista).
 * @param {object} plan from planEarthCoreShaft
 * @returns {THREE.BufferGeometry}
 */
export function buildShaftWallGeometry(plan) {
    return runChapterSteps(buildShaftWallGeometrySteps(plan));
}

// ── THE WALL'S ARRAYS ARE KEPT ACROSS LAUNCHES (2026-12-12) ─────────────────────────────────────
//
// The grid below is 39,168 samples of the rock, six or seven noise reads each, then its triangles
// and its normals: 33 ms of the page's thread at every launch, for the same arrays every time. So
// the arrays a launch made are kept (shared/earth-core-kept-arrays.js), and a later launch wraps
// them in a geometry and samples nothing. They are taken only when they were made by this chunk's
// code for this plan's own numbers (`shaftWallInputs`); otherwise the wall is built as before.

/**
 * What a wall's arrays are made from besides this file's code: the grid, where the plan stands
 * the shaft, its strata and where its falls leave the wall.
 * @param {object} plan from planEarthCoreShaft
 * @returns {number[]}
 */
export function shaftWallInputs(plan) {
    return [
        SHAFT.COLS, SHAFT.ROW_STEP, SHAFT.H_BOTTOM, SHAFT.H_TOP, 2, // ribbed wall
        plan.axis.x, plan.axis.z, plan.lakeY, plan.vista.x, plan.vista.z, plan.right.x, plan.right.z,
        ...plan.strata.flatMap((st) => [st.base, st.thickness, st.ledge, st.band, st.columns, st.hash]),
        ...plan.falls.flatMap((f) => [f.azimuth, f.lipH]),
    ];
}

/**
 * Whether kept arrays are a whole wall made from `inputs`.
 * @param {Record<string, any>} kept
 * @param {number[]} inputs from shaftWallInputs
 * @returns {boolean}
 */
export function isKeptShaftWall(kept, inputs) {
    const {
        positions, strata, normals, index, facing,
    } = kept || {};
    const count = SHAFT.COLS * (Math.round((SHAFT.H_TOP - SHAFT.H_BOTTOM) / SHAFT.ROW_STEP) + 1);
    return positions instanceof Float32Array && positions.length === count * 3
        && strata instanceof Float32Array && strata.length === count * 4
        && normals instanceof Float32Array && normals.length === count * 3
        && (index instanceof Uint16Array || index instanceof Uint32Array) && index.length > 0 && index.length % 3 === 0
        && Number.isFinite(facing)
        && Array.isArray(kept.inputs) && kept.inputs.length === inputs.length
        && inputs.every((v, i) => v === kept.inputs[i]);
}

/**
 * The wall's geometry on arrays an earlier build made: the same attributes, index and bounds.
 * @param {Record<string, any>} kept arrays `isKeptShaftWall` accepted
 * @returns {THREE.BufferGeometry}
 */
export function shaftWallGeometryFrom(kept) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(kept.positions, 3));
    geometry.setAttribute('aStrata', new THREE.BufferAttribute(kept.strata, 4));
    geometry.setIndex(kept.index instanceof Uint32Array
        ? new THREE.Uint32BufferAttribute(kept.index, 1)
        : new THREE.Uint16BufferAttribute(kept.index, 1));
    geometry.setAttribute('normal', new THREE.BufferAttribute(kept.normals, 3));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    geometry.userData.shaftFacing = kept.facing;
    return geometry;
}

/**
 * buildShaftWallGeometry in steps (it pauses every few grid rows and between the passes).
 * @param {object} plan from planEarthCoreShaft
 * @returns {Generator<void, THREE.BufferGeometry, unknown>}
 */
export function* buildShaftWallGeometrySteps(plan) {
    const by = keptByChunk(import.meta.url);
    const inputs = shaftWallInputs(plan);
    const kept = takeKeptEarthCoreArrays('wall', by, (held) => isKeptShaftWall(held, inputs));
    if (kept) return shaftWallGeometryFrom(kept);
    const { axis, lakeY } = plan;
    const cols = SHAFT.COLS;
    const rows = Math.round((SHAFT.H_TOP - SHAFT.H_BOTTOM) / SHAFT.ROW_STEP) + 1;
    const count = cols * rows;
    const positions = new Float32Array(count * 3);
    const strataAttr = new Float32Array(count * 4);
    const open = new Uint8Array(count);

    for (let j = 0; j < rows; j += 1) {
        const h = SHAFT.H_BOTTOM + (j * SHAFT.ROW_STEP);
        const mouth = shaftMouthHalfAngle(h);
        for (let i = 0; i < cols; i += 1) {
            const azimuth = ((i / cols) * Math.PI * 2) - Math.PI;
            const d = plan.dirAt(azimuth);
            const {
                r, st, f, ledgeAmt,
            } = sampleShaftWall(plan, azimuth, h);
            const v = (j * cols) + i;
            positions[v * 3] = axis.x + (d.x * r);
            positions[(v * 3) + 1] = lakeY + h;
            positions[(v * 3) + 2] = axis.z + (d.z * r);
            strataAttr[v * 4] = st.hash;
            strataAttr[(v * 4) + 1] = f;
            strataAttr[(v * 4) + 2] = ledgeAmt;
            strataAttr[(v * 4) + 3] = st.band * 0.5;
            // The cave mouth, ragged.
            if (mouth > 0) {
                const jag = _rock.noise(azimuth * 3.0, h / 7, 5.5) * 7 * DEG;
                if (Math.abs(azimuth) < mouth + jag) open[v] = 1;
            }
        }
        if ((j + 1) % GRID_ROWS_PER_STEP === 0) yield;
    }

    const indices = [];
    for (let j = 0; j < rows - 1; j += 1) {
        for (let i = 0; i < cols; i += 1) {
            const a = (j * cols) + i;
            const b = (j * cols) + ((i + 1) % cols);
            const c = ((j + 1) * cols) + i;
            const e = ((j + 1) * cols) + ((i + 1) % cols);
            if (open[a] || open[b] || open[c] || open[e]) continue;
            indices.push(a, c, b, b, c, e);
        }
        if ((j + 1) % INDEX_ROWS_PER_STEP === 0) yield;
    }
    yield;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aStrata', new THREE.BufferAttribute(strataAttr, 4));
    geometry.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(indices, 1) : new THREE.Uint16BufferAttribute(indices, 1));
    yield;
    yield* computeVertexNormalsSteps(geometry);
    // The wall is seen from INSIDE: its normals must face the axis. Check the winding against the
    // geometry itself rather than trusting the basis' handedness, and flip it if it came out wrong.
    const nrm = geometry.getAttribute('normal');
    let facing = 0;
    for (let v = 0; v < count; v += 97) {
        const px = positions[v * 3] - axis.x;
        const pz = positions[(v * 3) + 2] - axis.z;
        facing += -(nrm.getX(v) * px) - (nrm.getZ(v) * pz);
    }
    if (facing < 0) {
        const idx = geometry.index.array;
        for (let t = 0; t < idx.length; t += 3) {
            const tmp = idx[t + 1];
            idx[t + 1] = idx[t + 2];
            idx[t + 2] = tmp;
        }
        geometry.index.needsUpdate = true;
        yield;
        yield* computeVertexNormalsSteps(geometry);
    }
    geometry.computeBoundingSphere();
    yield;
    geometry.computeBoundingBox();
    geometry.userData.shaftFacing = facing;
    noteEarthCoreArrays('wall', by, {
        inputs,
        positions,
        strata: strataAttr,
        normals: geometry.getAttribute('normal').array,
        index: geometry.index.array,
        facing,
    });
    return geometry;
}

/**
 * The wall's material. Unlit node material that lights itself (see the file header).
 * @param {object} u chapter uniforms: uTime, uPulseIntensity, uSeam, uOpacity, uDescent
 * @param {object} plan from planEarthCoreShaft
 */
export function createShaftWallMaterial(u, plan) {
    const n3 = earthCoreNoise01();
    const { lakeY, falls } = plan;
    const uFlare = u.uFlare ?? uniform(0);
    const uActivity = u.uActivity ?? uniform(0.5);
    const vP = varying(attribute('position', 'vec3'), 'vShaftP');
    const vN = varying(normalLocal, 'vShaftN');
    const vS = varying(attribute('aStrata', 'vec4'), 'vShaftS');

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = Fn(() => {
        const P = vP.toVar();
        const face = normalize(vN).toVar();
        const rock = basaltSurface(P, P, face, n3, 0.81);
        const N = rock.rockNormal.toVar();
        const S = vS.toVar();
        const h = P.y.sub(lakeY).toVar();
        const hPos = max(h, 0.0).toVar();

        // ── Rock: near-black charred basalt; the bands separate by value and a little hue. A fine
        // grain multiplies everything that is lit, so the light lands on a broken surface. ──
        const band = S.w;
        const basalt = vec3(0.016, 0.014, 0.017);
        const tuff = vec3(0.034, 0.021, 0.014);
        const obsidian = vec3(0.008, 0.009, 0.014);
        const bandCol = mix(mix(basalt, tuff, smoothstep(0.25, 0.3, band)), obsidian, smoothstep(0.75, 0.8, band));
        const plates = rock.plates.toVar();
        const rough = rock.rough.toVar();
        const bandValue = S.x.mul(0.6).add(0.7);
        const albedo = bandCol.mul(rough).mul(bandValue);
        // How much of the fire each band gives back: pale tuff, grey basalt, glassy dark obsidian.
        const bandReflect = mix(mix(float(0.85), float(1.3), smoothstep(0.25, 0.3, band)), float(0.5), smoothstep(0.75, 0.8, band))
            .mul(S.x.mul(0.3).add(0.85));

        // ── THE KEY: the lake, below. Only what looks DOWN at it catches it — the ledges'
        // undersides — so looking up the shaft the strata are rings of firelight on dark rock. ──
        const down = clamp(N.y.negate(), 0.0, 1.0);
        const reach = exp(hPos.div(52.0).negate()).add(exp(hPos.div(190.0).negate()).mul(0.16)).toVar();
        // ...AND THE LIGHT BREATHES WITH THE LAKE (masterpiece pass, 2026-11-17): a fountain
        // below throws its light up the shaft (uFlare, already scaled by the photosensitivity
        // setting where the chapter writes it), and the lake's mood lifts or banks the whole key.
        const breath = magmaSurgeTSL(u.uTime).mul(0.2).add(0.8)
            .mul(uActivity.mul(0.36).add(0.82))
            .mul(uFlare.mul(0.75).add(1.0));
        const glancing = dot(N, vec3(0.52, -0.75, 0.4)).mul(0.5).add(0.5);
        const underside = pow(down, 2.15).mul(glancing.mul(0.95).add(0.32));
        // The lip of each ledge: a thin bright line where the underside turns up into the face.
        const f = S.y;
        const lipLine = smoothstep(0.90, 0.955, f).mul(oneMinus(smoothstep(0.955, 0.995, f))).mul(S.z).toVar();
        const lakeLight = vec3(0.32, 0.082, 0.022)
            .mul(reach.add(uFlare.mul(exp(hPos.div(-120.0))).mul(0.22)))
            .mul(breath)
            .mul(underside.mul(1.12).add(lipLine.mul(0.56)).add(0.023))
            .mul(rough)
            .mul(bandReflect);
        const sulphur = smoothstep(0.54, 0.81, plates).mul(smoothstep(0.15, 0.68, N.y));
        const reflection = pow(max(0.0, dot(N, vec3(0.42, 0.82, -0.38))), 6.0);
        const lit = albedo.mul(0.45).add(lakeLight)
            .add(vec3(0.124, 0.081, 0.034).mul(sulphur))
            .add(vec3(0.038, 0.056, 0.08).mul(reflection).mul(rough))
            .toVar();

        // ── The falls light the rock round them (a warm pool behind each, strongest near) ──
        const fallFade = oneMinus(u.uSeam.mul(0.92));
        const flicker = sin(u.uTime.mul(2.3)).mul(0.06).add(sin(u.uTime.mul(5.1)).mul(0.04)).add(1.0);
        const fallLight = vec3(0.0).toVar();
        falls.forEach((fall) => {
            const mid = vec2(fall.lip.x + (fall.inward.x * FALL_THROW * 0.45), fall.lip.z + (fall.inward.z * FALL_THROW * 0.45));
            const off = vec2(P.x, P.z).sub(mid);
            const d2 = dot(off, off);
            const along = smoothstep(float(fall.lip.y + 6.0), float(fall.lip.y - 4.0), P.y)
                .mul(smoothstep(float(lakeY - 2.0), float(lakeY + 12.0), P.y));
            const toFall = off.negate().div(max(sqrt(d2), 1e-3));
            const facing = clamp(dot(N.xz, toFall).mul(0.7).add(0.3), 0.0, 1.0);
            const pool = exp(d2.div(70.0).negate()).mul(0.75).add(exp(d2.div(420.0).negate()).mul(0.12));
            fallLight.addAssign(vec3(1.0, 0.36, 0.08).mul(pool).mul(along).mul(facing)
                .mul(fall.width / 5.0));
        });
        lit.addAssign(fallLight.mul(rough).mul(fallFade).mul(flicker));
        // A live vent grazes the undersides of nearby shelves. The light
        // source climbs and falls with the same jet that lifts the lake.
        if (u.uFountain && u.uFountainB) {
            const jet = vec3(u.uFountain.x, u.uFountainB.x.mul(0.65).add(lakeY), u.uFountain.y).sub(P).toVar();
            const r2 = dot(jet, jet).add(0.01).toVar();
            const bounce = clamp(dot(N, jet).div(sqrt(r2)).add(0.22), 0, 1)
                .mul(float(380).div(r2.add(380))).mul(u.uFountain.w).mul(fallFade);
            lit.addAssign(vec3(0.92, 0.21, 0.027).mul(bounce).mul(rough));
        }

        // ── Heat: thin cracks that burn where the lake does not reach, the ledge joints, and the
        // vent's throat, which glows from within like a maw. The quench cools them. ──
        // ridged3 over 3 octaves peaks at 0.875: normalised, so the thresholds mean what they say.
        const crackP = vec3(P.x, P.y.mul(0.53), P.z).mul(0.074);
        const veins = ridged3(crackP, 2, n3).div(0.75).toVar();
        const fracture = rock.split.mul(smoothstep(0.46, 0.76, veins)).toVar();
        const core = smoothstep(0.954, 0.997, veins).add(fracture.mul(fracture).mul(0.93));
        const halo = smoothstep(0.79, 0.96, veins).add(fracture);
        const throat = smoothstep(90.0, 132.0, h).toVar();
        const heat = exp(hPos.div(36.0).negate()).mul(0.4).add(0.16).add(throat.mul(0.55));
        const darkGate = oneMinus(clamp(reach.mul(1.6), 0.0, 0.85));
        // Hot seams run up successive ledges, out of phase across the shaft.
        // The roughness is fixed in the rock, so a change of view cannot move the front.
        const travel = sin(hPos.mul(0.108).sub(u.uTime.mul(0.62)).add(plates.mul(3.2)));
        const crackBreath = smoothstep(-0.6, 0.94, travel).mul(0.85).add(0.54);
        const joint = lipLine.mul(smoothstep(0.35, 0.75, n3(P.mul(0.045).add(vec3(3.1, 0.0, 7.7)))));
        const hot = vec3(1.0, 0.33, 0.052).mul(core).mul(1.92)
            .add(vec3(0.75, 0.16, 0.04).mul(halo).mul(0.12))
            .add(vec3(1.0, 0.36, 0.08).mul(joint).mul(0.45))
            // The throat's own ember glow, broken by the rock's grain.
            .add(vec3(0.18, 0.04, 0.009).mul(throat).mul(halo.mul(0.81).add(0.13)).mul(rough));
        const quenched = vec3(0.26, 0.46, 0.52).mul(core.add(joint.mul(0.4))).mul(0.3);
        // The quench cools the shaft's cracks — but not the throat's: the fire reaches the vent's
        // lip, where it meets the sea (masterpiece pass, 2026-11-17).
        const crackLight = mix(hot, quenched, smoothstep(0.2, 0.9, u.uSeam).mul(oneMinus(throat)))
            .mul(heat).mul(mix(darkGate, float(1.0), throat)).mul(crackBreath)
            .mul(u.uPulseIntensity.mul(0.25).add(1.0));
        lit.addAssign(crackLight);

        // THE VENT'S RIM IS PILLOW LAVA (masterpiece pass, 2026-11-17). Under the lip, where the
        // sea is a few units of steam away, the rock is fresh: its seams burn through the vapour,
        // and a slow tide wandering through the rock opens them here and crusts them over there —
        // a reach of the rim splits bright, dims to a dark seam, and its neighbour splits. Bright
        // enough to read through the steam's fog on the rock (it is what the climb sees of the
        // throat from p ~0.04 until the rim leaves the frame).
        // Only the last stretch under the lip: from the lower shaft the throat keeps its sparse
        // thin cracks (a first cut from h 104 filled the climb's vanishing point with blotches).
        const rimHeat = smoothstep(118.0, 138.0, h).toVar();
        const tide = n3(P.mul(0.05).add(vec3(0.0, u.uTime.mul(-0.021), u.uTime.mul(0.016)))).toVar();
        const split = smoothstep(0.42, 0.66, tide).toVar();
        const pillowCore = smoothstep(mix(float(0.92), float(0.83), split), 0.975, veins);
        const pillowHalo = smoothstep(0.70, 0.93, veins).mul(split);
        lit.addAssign(vec3(1.0, 0.47, 0.11).mul(pillowCore).mul(2.4)
            .add(vec3(0.85, 0.16, 0.03).mul(pillowHalo).mul(0.32))
            .mul(rimHeat)
            .mul(mix(float(0.2), float(1.0), split)));

        // A warm rim where an edge turns away (silhouettes at the cave mouth and the ledges).
        const rimView = normalize(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1.0)).xyz.sub(P));
        const rim = pow(oneMinus(clamp(abs(dot(N, rimView)), 0.0, 1.0)), 5.0);
        lit.addAssign(vec3(0.22, 0.065, 0.018).mul(rim).mul(reach.mul(0.8).add(0.12)).mul(0.5));

        return min(lit, mix(vec3(1.1, 0.95, 0.8), vec3(2.6, 1.6, 0.9), rimHeat));
    })();
    // Opaque: early-Z for the largest surface in the chapter. The manager's crossfade reaches it
    // through uOpacity (an authored-opaque uniform target), so it is never forced transparent.
    material.uniforms = { uOpacity: u.uOpacity };
    material.side = THREE.FrontSide;
    material.depthWrite = true;
    material.userData.emitsBloom = true;
    return material;
}

/**
 * The wall mesh.
 * @param {object} u chapter uniforms
 * @param {object} plan from planEarthCoreShaft
 */
export function createShaftWall(u, plan) {
    return runChapterSteps(createShaftWallSteps(u, plan));
}

/**
 * createShaftWall in steps (the geometry's; see buildShaftWallGeometrySteps).
 * @param {object} u chapter uniforms
 * @param {object} plan from planEarthCoreShaft
 * @returns {Generator<void, THREE.Mesh, unknown>}
 */
export function* createShaftWallSteps(u, plan) {
    const geometry = yield* buildShaftWallGeometrySteps(plan);
    yield;
    const material = createShaftWallMaterial(u, plan);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'earth-core-shaft-wall';
    mesh.frustumCulled = false;
    return mesh;
}

/**
 * The lava falls: ONE instanced ribbon draw. Each ribbon leaves its spout on a ballistic curve
 * (thrown a few units inward, accelerating down), turns about its own path to face the camera,
 * and carries a white-hot core in a body of streaks drawn out by its speed, with a halo of its
 * own light (after Cinder Drift's falls). Additive; fades and cools with the quench (uSeam).
 * @param {object} u chapter uniforms (uTime, uSeam, uOpacity, uPulseIntensity)
 * @param {object} plan from planEarthCoreShaft
 */
export function createShaftFalls(u, plan) {
    const { falls } = plan;
    // A strip: (FALL_SEGMENTS + 1) rows x 2 across; uv.x across 0..1, uv.y along 0 (lip)..1 (foot).
    const strip = new THREE.PlaneGeometry(1, 1, 1, FALL_SEGMENTS);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = strip.index;
    geometry.setAttribute('position', strip.getAttribute('position'));
    geometry.setAttribute('uv', strip.getAttribute('uv'));
    geometry.instanceCount = falls.length;
    const aA = new Float32Array(falls.length * 4);
    const aB = new Float32Array(falls.length * 4);
    falls.forEach((f, i) => {
        aA.set([f.lip.x, f.lip.y, f.lip.z, f.width], i * 4);
        // w: the seed, +10 for a fall that breaks into spray before the lake (read back by step).
        aB.set([f.inward.x, f.inward.z, f.drop, f.seed + (f.breaks ? 10 : 0)], i * 4);
    });
    geometry.setAttribute('aFallA', new THREE.InstancedBufferAttribute(aA, 4));
    geometry.setAttribute('aFallB', new THREE.InstancedBufferAttribute(aB, 4));
    strip.dispose();
    // Bounds for instruments (the visibility tests project this box): the whole set of falls.
    const box = new THREE.Box3();
    falls.forEach((f) => {
        box.expandByPoint(new THREE.Vector3(f.lip.x, f.lip.y, f.lip.z));
        box.expandByPoint(new THREE.Vector3(
            f.lip.x + (f.inward.x * FALL_THROW),
            f.lip.y - f.drop,
            f.lip.z + (f.inward.z * FALL_THROW),
        ));
    });
    geometry.boundingBox = box;
    geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());

    const A = attribute('aFallA', 'vec4');
    const B = attribute('aFallB', 'vec4');
    // PlaneGeometry(1,1) rows: v = 1 at the top (+y) -> the lip is v = 1. Flip so s = 0 at the lip.
    const s = oneMinus(uv().y);
    // SURGES (masterpiece pass, 2026-11-17). Every so often the lake behind a spout heaves and a
    // gout of brighter, fuller lava comes over the lip and runs down the fall: a pulse that
    // leaves the lip, takes ~4 s to reach the foot, and is gone. Each fall on its own period
    // (21-47 s, from its seed), so no two surge together twice. A pure function of the clock:
    // `front` is where the pulse is along the fall (past 1.3: none on the way).
    const surgeFront = shaftSurgeFront(u.uTime, fract(B.w));
    const surgeAt = (along) => {
        const gap = sqrt(max(along, 0.0)).sub(surgeFront);
        return exp(gap.mul(gap).mul(-70.0)).mul(oneMinus(smoothstep(1.05, 1.3, surgeFront)));
    };
    const inward = vec3(B.x, 0.0, B.y);
    const drop = B.z;
    // Thrown inward as it leaves the lip (x ~ sqrt(s): constant horizontal speed while the drop
    // accelerates), a slow sway along its length so no fall is a ruled line.
    const sway = sin(s.mul(5.0).add(u.uTime.mul(0.7)).add(B.w.mul(20.0))).mul(0.7).mul(s);
    const centre = A.xyz
        .add(inward.mul(sqrt(s.add(0.0004)).mul(FALL_THROW).add(sway)))
        .add(vec3(0.0, drop.mul(s).negate(), 0.0));
    const tangent = normalize(inward.mul(float(FALL_THROW * 0.5).div(sqrt(s.add(0.01)))).add(vec3(0.0, drop.negate(), 0.0)));
    const camLocal = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1.0)).xyz;
    const side = normalize(cross(tangent, normalize(camLocal.sub(centre))));
    // It spills wide over the lip, narrows as it speeds up, then spreads a little as it drops.
    const spill = oneMinus(smoothstep(0.0, 0.18, s)).mul(0.6);
    const widthNow = A.w.mul(s.mul(0.31).add(1.0).add(spill)).mul(FALL_HALO)
        .mul(surgeAt(s).mul(0.22).add(1.0));
    const material = new THREE.MeshBasicNodeMaterial();
    material.positionNode = centre.add(side.mul(uv().x.sub(0.5).mul(widthNow)));

    const vFall = varying(vec3(s, B.w, length(camLocal.sub(centre))), 'vShaftFall');
    const vSurge = varying(surgeFront, 'vShaftFallSurge');
    // Through the steam: the fall draws after the quench's shell and dims by its fog.
    const vVeil = varying(u.uVeil ? earthCoreVeilTransmission(u.uVeil, centre) : float(1), 'vShaftFallVeil');
    material.colorNode = Fn(() => {
        const along = clamp(vFall.x, 0.0, 1.0);
        const breaks = step(5.0, vFall.y);
        const seed = fract(vFall.y);
        // A fall that passes near the lens would fill a corner of the frame with one blurred wedge
        // of light: it thins out within ~30 u of the eye.
        const nearFade = smoothstep(10.0, 34.0, vFall.z);
        // Clamped: under MSAA a thin far ribbon's uv is extrapolated past 0..1 (the ley-line trap).
        const across = clamp(uv().x, 0.0, 1.0).sub(0.5).mul(FALL_HALO); // +-0.5 = the lava's edges
        // Time since leaving the lip: the texture stretches as the lava speeds up.
        const tFall = sqrt(along);
        const flow = u.uTime.mul(0.55);
        const n1 = noise2(vec2(across.mul(1.6).add(seed.mul(13.0)), tFall.mul(9.0).sub(flow.mul(2.2))));
        const n2 = noise2(vec2(across.mul(5.5).add(n1.mul(0.7)).add(seed.mul(7.0)), tFall.mul(26.0).sub(flow.mul(5.0))));
        // A broad sheet tears into rivulets with independent edges. The
        // narrow spray detaches as the flow accelerates below each lip.
        const streaks = noise2(vec2(across.mul(14).add(n1.mul(1.3)), tFall.mul(16).sub(flow.mul(6))));
        const braid = across.add(n1.sub(0.5).mul(0.38)).add(n2.sub(0.5).mul(0.13)).toVar();
        const seam = smoothstep(0.21, 0.76, streaks.mul(0.7).add(n2.mul(0.3))).toVar();
        const core = oneMinus(abs(braid).mul(1.89));
        // The surge on its way down (see surgeAt): the same pulse, from the fall's own front.
        const surgeGap = sqrt(along).sub(vSurge);
        const surge = exp(surgeGap.mul(surgeGap).mul(-70.0)).mul(oneMinus(smoothstep(1.05, 1.3, vSurge)));
        // Faded in over the lip's spill, so the fall has no bright comet's head from below.
        const lipIn = smoothstep(0.0, 0.052, along);
        // The throat's curtains break into spray over their last half; the big falls meet the lake.
        const footOut = oneMinus(smoothstep(mix(float(0.96), float(0.45), breaks), 1.0, along));
        const threads = smoothstep(0.13, 0.45, seam.add(n2.mul(0.21))).mul(0.73).add(0.27);
        const body = smoothstep(0.0, 0.22, core.add(n2.sub(0.5).mul(1.21)).sub(along.mul(0.14)).add(surge.mul(0.42)))
            .mul(lipIn).mul(footOut);
        const spray = smoothstep(0.64, 0.83, streaks)
            .mul(smoothstep(0.33, 0.78, n2))
            .mul(oneMinus(smoothstep(0.49, 1.09, abs(braid))))
            .mul(oneMinus(body))
            .mul(lipIn)
            .mul(footOut);
        // Hot at the core and at the lip; streaks of cooler skin; it cools a little as it falls.
        const temp = float(0.52).add(max(core, 0.0).mul(0.42)).add(n1.sub(0.5).mul(1.0)).add(n2.sub(0.5).mul(0.45))
            .sub(along.mul(0.2))
            .add(surge.mul(0.55));
        // The fast rivulets expose gold between folds of cooler red skin.
        const folded = temp.add(smoothstep(0.48, 0.82, n2).sub(0.5).mul(0.48))
            .add(seam.sub(0.64).mul(0.65)).toVar();
        const c0 = vec3(0.095, 0.006, 0.004);
        const c1 = vec3(0.78, 0.13, 0.015);
        const c2 = vec3(1.0, 0.42, 0.07);
        const c3 = vec3(1.0, 0.74, 0.40);
        let lava = mix(c0, c1, smoothstep(0.19, 0.59, folded));
        lava = mix(lava, c2, smoothstep(0.59, 0.95, folded));
        lava = mix(lava, c3, smoothstep(0.95, 1.30, folded));
        // Its own light in the air round it.
        const out = max(abs(across).sub(0.42), 0.0);
        const haloLight = exp(out.mul(-4.2)).mul(oneMinus(smoothstep(1.0, FALL_HALO * 0.5, abs(across))))
            .mul(lipIn).mul(footOut);
        const glow = vec3(0.80, 0.20, 0.04).mul(haloLight).mul(0.16);
        const pulse = u.uPulseIntensity.mul(0.2).add(1.0);
        // The quench: the falls dim and redden as the steam comes, and are gone before the seam.
        const quench = oneMinus(smoothstep(0.0, 0.85, u.uSeam));
        const lit = lava.mul(body).mul(threads).add(glow.mul(oneMinus(body)))
            .add(vec3(1.0, 0.31, 0.048).mul(spray))
            .mul(pulse)
            .mul(quench)
            .mul(nearFade)
            .mul(vVeil)
            .mul(u.uOpacity);
        return min(lit, vec3(1.15, 1.0, 0.85));
    })();
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.side = THREE.DoubleSide;
    material.forceSinglePass = true;
    // Additive light must not be fogged toward a bright fog colour (it would paint the halo quad
    // in the fog's colour); the quench fades it instead.
    material.fog = false;
    material.userData.emitsBloom = true;
    material.uniforms = { uOpacity: u.uOpacity };

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'earth-core-shaft-falls';
    mesh.frustumCulled = false;
    mesh.renderOrder = EARTH_CORE_THROUGH_STEAM_ORDER;
    return mesh;
}
