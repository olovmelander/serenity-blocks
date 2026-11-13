/**
 * Abyme — the trace. One material on a shell round the camera sphere-traces every view ray
 * through the nested boards (abyme-core.js): the top slot's board, the board carved on the
 * face of whichever of its cells the ray is over, the board carved on that cell's face, and
 * so on down, as long as a cell of the next scale is still wider than a pixel or two. Below
 * that, the faces are shaded with the next board as an engraving.
 *
 * The distance field is exact for the stone (rounded boxes, the well's walls, the open top
 * of each board) and every step is also stopped at the edge of the cell it is in, at every
 * scale, so a monolith in the next cell is never stepped over: the march is a DDA in all but
 * name. Above a scale's relief the plane over it bounds everything, so rays cross open air
 * in one step.
 *
 * Shading: one key light (the mood's), soft shadows and occlusion marched in the same field,
 * a hemisphere of sky from the open front, and the pieces' colours as a glow at the foot of
 * every seam. Fog and the key's in-scatter are measured in the camera's scale, so the scales
 * above fade into a lit haze: their monoliths stand in it like mountains.
 */
import * as THREE from 'three/webgpu';
import {
    Break, Fn, If, Loop, abs, bool, cameraPosition, clamp, cos, dot, exp, float, floor, fract, hash, int, ivec2, length, log2, max, min, mix,
    mod, normalize, positionWorld, pow, reflect, round, select, sign, sin, smoothstep, sqrt, textureLoad, uniform, uniformArray,
    vec2, vec3, vec4,
} from 'three/tsl';
import {
    ABYME, CHILD_X, CHILD_Y, CLEAR_SINK, CODE_COUNT, GEOMETRY_SLOTS, LEVEL_SLOTS, RELIEF_TOP,
    TOP_OFFSET,
} from './abyme-core.js';

const S = ABYME.SCALE;
const INV_S = 1 / S;
const TOP_SCALE = 1 / (S * S);
/**
 * How far past a bounding plane or box a step may reach: less than anything stands inside it
 * (the stone is inset by GAP from a cell's edge and the relief stops short of RELIEF_TOP).
 */
const BOUND_PASS = 0.012;
/** Anchor units (in the dive's scale) of clear air in front of the eye before the fog starts. */
const AIR_CLEAR = 30;
/** Ruins: the chance of one in a bottom-row cell, and their heights (a share of a monolith). */
const RUIN_ODDS = 0.42;
const RUIN_LOW = 0.07;
const RUIN_SPAN = 0.2;
/** The penumbra's width: smaller is softer. */
const SHADOW_SOFTNESS = 9;
/** Rows of the animation table per slot. */
export const ANIM_ROWS = 4;

const COMP = ['x', 'y', 'z', 'w'];
/** A cell's piece code and side mask as the texture stores them (bytes). */
const byte = (x) => round(x.mul(255));

export function createTraceUniforms() {
    return {
        topOffset: uniform(new THREE.Vector3(...TOP_OFFSET)),
        pixelAngle: uniform(0.001),
        /** A scale is traced as geometry while one of its cells is wider than this many pixels. */
        lodPixels: uniform(2.2),
        time: uniform(0),
        lightDir: uniform(new THREE.Vector3(0.35, 0.8, 0.48).normalize()),
        lightColor: uniform(new THREE.Color(3.2, 2.2, 1.3)),
        skyColor: uniform(new THREE.Color(0.05, 0.06, 0.1)),
        groundColor: uniform(new THREE.Color(0.02, 0.016, 0.014)),
        fogColor: uniform(new THREE.Color(0.012, 0.014, 0.022)),
        hazeColor: uniform(new THREE.Color(0.5, 0.33, 0.18)),
        /** Fog per anchor unit, and how far the haze lets the far scales show. */
        fogDensity: uniform(0.0011),
        stone: uniform(new THREE.Color(0.055, 0.05, 0.048)),
        seamGain: uniform(1),
        keyGlow: uniform(new THREE.Color(1.0, 0.62, 0.3)),
        /** How open the sky over the stack is (1) or how shut by it (0). */
        open: uniform(1),
        /** Seconds since the session began (a slow shimmer on the seams). */
        surge: uniform(0),
        /** 0 the picture; 1 hit/miss and distance; 2 normals; 3 occlusion and shadow. */
        debug: uniform(0),
        /**
         * The dive's scale: anchor units per unit of the camera's current scale (SCALE^-phase).
         * The air is measured in it, so it never jumps when the anchor moves down a scale.
         */
        zoom: uniform(1),
        /** A perfect clear's light, 0..1, fading: every seam and engraving burns. */
        radiance: uniform(0),
        /** The camera's own axes (world): right, up, forward. */
        camRight: uniform(new THREE.Vector3(1, 0, 0)),
        camUp: uniform(new THREE.Vector3(0, 1, 0)),
        camForward: uniform(new THREE.Vector3(0, 0, -1)),
        /**
         * The spiral: the keystone's place in the image plane (tangent units) and how far the
         * view turns per e-fold of distance from it, radians. 0 is a plain view.
         */
        whirlCentre: uniform(new THREE.Vector2(0, 0)),
        whirl: uniform(0),
        palette: uniformArray(Array.from({ length: CODE_COUNT }, () => new THREE.Vector4(1, 1, 1, 0)), 'vec4'),
        /** Per slot: [lockP, lockDrop, clearP, clearCount], [4 falling cells], [4 cleared rows], [code, resetP, glowId, glowAge]. */
        anim: uniformArray(Array.from({ length: LEVEL_SLOTS * ANIM_ROWS }, () => new THREE.Vector4(-1, 0, -1, 0)), 'vec4'),
    };
}

/** Signed distance to a rounded box (centre c, half size b, edge radius r). */
const roundBox = (p, c, b, r) => {
    const q = abs(p.sub(c)).sub(b).add(r);
    return length(max(q, 0)).add(min(max(q.x, max(q.y, q.z)), 0)).sub(r);
};

/** Outward normal of a rounded box at p. */
const roundBoxNormal = (p, c, b, r) => {
    const local = p.sub(c);
    const q = abs(local).sub(b).add(r);
    const outside = max(q, 0);
    const axis = select(
        q.x.greaterThan(max(q.y, q.z)),
        vec3(1, 0, 0),
        select(q.y.greaterThan(q.z), vec3(0, 1, 0), vec3(0, 0, 1)),
    );
    const n = select(length(outside).greaterThan(1e-6), outside.div(max(length(outside), 1e-6)), axis);
    return normalize(n.mul(sign(local).add(vec3(1e-6, 1e-6, 1e-6))));
};

/** Extent of a monolith in its cell (0..1 each way) from the mask of its same-piece sides. */
const cellBox = (mask, height) => {
    const left = mod(mask, 2);
    const right = mod(floor(mask.mul(0.5)), 2);
    const down = mod(floor(mask.mul(0.25)), 2);
    const up = floor(mask.mul(0.125));
    // A side shared with its own piece runs on past the cell by the edge radius, so the
    // rounding falls in the neighbour (which is the same stone) and leaves no groove.
    const shut = (side) => mix(float(ABYME.GAP), float(-ABYME.ROUND), side);
    const x0 = shut(left);
    const x1 = float(1).sub(shut(right));
    const y0 = shut(down);
    const y1 = float(1).sub(shut(up));
    const centre = vec3(x0.add(x1).mul(0.5), y0.add(y1).mul(0.5), height.sub(0.5).mul(0.5));
    const half = vec3(x1.sub(x0).mul(0.5), y1.sub(y0).mul(0.5), height.add(0.5).mul(0.5));
    return { centre, half };
};

/**
 * The ruins: worn stumps of older games, fixed to the cells where they stand (they never slide
 * with a clear). Commoner in the lower rows, as an old stack's base would be; a cell's ruin is a
 * fraction of a monolith's height, so the player's own stones always stand clear of them.
 * Cells are whole numbers from 0, so every hash input is an exact positive integer.
 */
const ruinHeight = (c) => {
    const seed = c.x.add(c.y.mul(16)).add(101);
    const roll = hash(seed);
    const odds = float(RUIN_ODDS).mul(float(1).sub(c.y.div(ABYME.ROWS * 0.75)).max(0));
    const isKey = c.x.equal(ABYME.KEY_X).and(c.y.equal(ABYME.KEY_Y));
    return select(roll.lessThan(odds).and(isKey.not()), hash(seed.add(57)).mul(RUIN_SPAN).add(RUIN_LOW), float(0));
};

/**
 * Emit the field at `p` (anchor units). `rd` and `t` (the ray and how far along it) size the
 * scales to trace and the cell exits. Options:
 *   exits  also return the distance along `rd` to the edge of the cell `p` is in (any scale)
 *   info   also return what is nearest: kind, scale, the primitive and the deepest cell
 */
function emitField(p, rd, t, u, boardTex, {
    exits = false, info = false, pieces = true, lean = false,
} = {}) {
    const q = p.mul(TOP_SCALE).add(u.topOffset).toVar();
    const unit = float(S * S).toVar();
    // Distances in this scale's units → anchor units. Below `unit` by the flattening of each
    // scale's relief as it nears the size where it is only an engraving (so nothing pops).
    const scale = float(S * S).toVar();
    // The face the top board is carved on.
    const d = q.z.mul(unit).toVar();
    // Bounds (planes over a scale, a board's box) stop a step but never a ray: `bound` is a
    // true lower bound on what lies past them, `pass` reaches a little through them.
    const bound = float(1e9).toVar();
    const pass = float(1e9).toVar();
    const exitT = float(1e9).toVar();
    // Heat a cell hands down to the boards carved on it (a burning row burns all the way down).
    const carried = float(0).toVar();
    const out = {
        d, bound, pass, exitT,
    };
    let record = null;
    if (info) {
        record = {
            kind: int(0).toVar(), // 0 the far face, 1 monolith, 2 wall, 3 falling piece
            level: int(-1).toVar(),
            q: vec3(0, 0, 1).toVar(),
            centre: vec3(0, 0, -1).toVar(),
            half: vec3(1e4, 1e4, 1).toVar(),
            unit: float(S * S).toVar(),
            code: float(0).toVar(),
            shade: float(0).toVar(),
            deep: int(-1).toVar(),
            deepQ: vec3(0).toVar(),
            deepCell: vec2(0).toVar(),
            deepTop: float(0).toVar(),
            deepUnit: float(S * S).toVar(),
            deepCode: float(0).toVar(),
            deepShift: float(0).toVar(),
            flat: float(1).toVar(),
            heat: float(0).toVar(),
        };
        Object.assign(out, record);
    }
    const consider = (dist, kind, level, centre, half, code, shade, heat = float(0)) => {
        if (!info) {
            d.assign(min(d, dist));
            return;
        }
        If(dist.lessThan(d), () => {
            d.assign(dist);
            record.kind.assign(kind);
            record.level.assign(level);
            record.q.assign(q);
            record.centre.assign(centre);
            record.half.assign(half);
            record.unit.assign(unit);
            record.flat.assign(scale.div(unit));
            record.code.assign(code);
            record.shade.assign(shade);
            record.heat.assign(heat);
        });
    };

    const invRd = vec3(1).div(rd.add(sign(rd).add(0.5).sign().mul(1e-7))).toVar();

    Loop({
        start: int(0), end: int(GEOMETRY_SLOTS), type: 'int', condition: '<', name: 'lv',
    }, ({ lv }) => {
        const row0 = u.anim.element(lv.mul(ANIM_ROWS));
        const row3 = u.anim.element(lv.mul(ANIM_ROWS).add(3));
        // A locked piece dropping out of the air onto its cells: four fused stones, outside the
        // grid's own cells and traced before this scale's bound (it may fall from above it).
        // (The occlusion's samples leave it out: it is in flight for a fraction of a second.)
        if (pieces) {
            const fall = row0.y.mul(float(1).sub(row0.x.mul(row0.x)));
            // The piece's bounding box (row 2 holds it while a lock plays): only a point that
            // could be nearer the piece than to anything found so far looks at its four stones
            // (under fast play every scale has a piece in the air, at every step of every ray).
            const extent = u.anim.element(lv.mul(ANIM_ROWS).add(2));
            const span = vec3(
                extent.x.add(extent.z).add(1).mul(0.5),
                extent.y.add(extent.w).add(1).mul(0.5),
                fall.add(ABYME.BLOCK - 0.5).mul(0.5),
            );
            const reach = vec3(
                extent.z.sub(extent.x).add(1).mul(0.5),
                extent.w.sub(extent.y).add(1).mul(0.5),
                fall.add(ABYME.BLOCK + 0.5).mul(0.5),
            );
            const near = roundBox(q, span, reach, 0).mul(scale);
            If(row0.x.greaterThanEqual(0).and(near.lessThan(d)), () => {
                const cells = u.anim.element(lv.mul(ANIM_ROWS).add(1));
                // One loop over the four cells (unrolled, it was four copies in every field).
                Loop({
                    start: int(0), end: int(4), type: 'int', condition: '<', name: 'fc',
                }, ({ fc }) => {
                    const packed = select(fc.equal(0), cells.x, select(
                        fc.equal(1),
                        cells.y,
                        select(fc.equal(2), cells.z, cells.w),
                    )).toVar();
                    If(packed.greaterThanEqual(0), () => {
                        const cx = mod(packed, 16);
                        const cy = mod(floor(packed.div(16)), 32);
                        const mask = floor(packed.div(512));
                        const box = cellBox(mask, float(ABYME.BLOCK));
                        const centre = box.centre.add(vec3(cx, cy, fall));
                        const dist = roundBox(q, centre, box.half, ABYME.ROUND).mul(scale);
                        consider(dist, 3, lv, centre, box.half, row3.x, float(0.6), float(0.25));
                    });
                });
            });
        }

        // Over this scale's relief: the plane above it bounds everything here and below.
        // The bound reaches a little past the plane, so a ray never converges on the plane
        // itself (nothing of this scale stands within PASS of it).
        If(q.z.greaterThan(RELIEF_TOP), () => {
            bound.assign(min(bound, q.z.sub(RELIEF_TOP).mul(scale)));
            pass.assign(min(pass, q.z.sub(RELIEF_TOP).add(BOUND_PASS).mul(scale)));
            Break();
        });

        // The well's walls: left, right and below the board, open at the top.
        const wallH = float(ABYME.FRAME);
        const wallZ = wallH.sub(0.5).mul(0.5);
        const wallHalfZ = wallH.add(0.5).mul(0.5);
        const left = roundBox(q, vec3(-0.5, 9.75, wallZ), vec3(0.5, 10.25, wallHalfZ), ABYME.ROUND);
        const right = roundBox(q, vec3(10.5, 9.75, wallZ), vec3(0.5, 10.25, wallHalfZ), ABYME.ROUND);
        const below = roundBox(q, vec3(5, -0.5, wallZ), vec3(6, 0.5, wallHalfZ), ABYME.ROUND);
        const wall = min(left, min(right, below));
        if (info) {
            const wc = select(
                left.lessThan(min(right, below)),
                vec3(-0.5, 9.75, wallZ),
                select(right.lessThan(below), vec3(10.5, 9.75, wallZ), vec3(5, -0.5, wallZ)),
            );
            const wh = select(below.lessThan(min(left, right)), vec3(6, 0.5, wallHalfZ), vec3(0.5, 10.25, wallHalfZ));
            consider(wall.mul(scale), 2, lv, wc, wh, float(0), float(0.5), carried);
        } else consider(wall.mul(scale));

        // Outside the board: its bounding box (the open top) and nothing finer.
        const inside = q.x.greaterThanEqual(0).and(q.x.lessThan(ABYME.COLS))
            .and(q.y.greaterThanEqual(0)).and(q.y.lessThan(ABYME.ROWS));
        If(inside.not(), () => {
            const box = max(roundBox(q, vec3(5, 10, 0), vec3(5, 10, RELIEF_TOP), 0.0), 0);
            bound.assign(min(bound, box.mul(scale)));
            pass.assign(min(pass, box.add(BOUND_PASS).mul(scale)));
            Break();
        });

        // A clear: the cleared rows sink, then the rows above slide down over them.
        const clearP = row0.z;
        // (The occlusion's samples, `lean`, see the board as it stands: a clear in flight and the
        // ruins make no shade worth their code there.)
        const clearing = lean ? bool(false) : clearP.greaterThanEqual(0);
        const slide = select(clearing, smoothstep(0, 1, clearP.sub(CLEAR_SINK).div(1 - CLEAR_SINK)), float(0));
        const sinkClear = select(clearing, smoothstep(0, 1, clearP.div(CLEAR_SINK)), float(0));
        const rows = u.anim.element(lv.mul(ANIM_ROWS).add(2));
        const count = row0.w;
        const segment = float(0).toVar();
        for (let k = 0; k < 4; k += 1) {
            If(clearing.and(count.greaterThan(k)).and(rows[COMP[k]].add(1).sub(slide.mul(k + 1)).lessThanEqual(q.y)), () => {
                segment.assign(k + 1);
            });
        }
        const shift = slide.mul(segment);
        const srcY = q.y.add(shift);
        // The row about to be closed over, if this point is in its shrinking gap.
        const nextRow = select(segment.lessThan(0.5), rows.x, select(
            segment.lessThan(1.5),
            rows.y,
            select(segment.lessThan(2.5), rows.z, rows.w),
        ));
        const gapLo = nextRow.sub(shift);
        // (The gap opens only once the slide begins: through the sink the cleared rows are still
        // there, burning and going down.)
        const inGap = clearing.and(slide.greaterThan(1e-4)).and(segment.lessThan(count))
            .and(q.y.greaterThanEqual(gapLo));
        const gapHi = nextRow.add(1).sub(slide.mul(segment.add(1)));
        const cell = vec2(floor(q.x), floor(clamp(srcY, 0, ABYME.ROWS - 0.001))).toVar();
        const texel = textureLoad(boardTex, ivec2(int(cell.x), int(cell.y).add(lv.mul(ABYME.ROWS))));
        const isKey = cell.x.equal(ABYME.KEY_X).and(cell.y.equal(ABYME.KEY_Y));
        const code = byte(texel.r);
        const mask = byte(texel.g);
        // A row being cleared sinks into the face; in the slide it is gone.
        const cleared = clearing.and(
            rows.x.equal(cell.y).or(rows.y.equal(cell.y)).or(rows.z.equal(cell.y)).or(rows.w.equal(cell.y)),
        ).and(segment.lessThan(0.5).or(shift.lessThan(1e-4)));
        const resetP = row3.y;
        const sink = select(cleared, float(1).sub(sinkClear), float(1))
            .mul(select(resetP.greaterThanEqual(0), float(1).sub(smoothstep(0, 1, resetP)), float(1)));
        const filled = code.greaterThan(0.5).and(inGap.not());
        const height = select(isKey, float(ABYME.BLOCK), select(filled, sink.mul(ABYME.BLOCK), float(0))).toVar();
        // The ruin of the cell this point is over (fixed to the cell, so read where the point is,
        // not where a slide brings its row from), and of the cell the row comes from (whose
        // carved board sits on it).
        const here = vec2(floor(q.x), floor(clamp(q.y, 0, ABYME.ROWS - 0.001)));
        const ruinHere = ruinHeight(here).mul(ABYME.BLOCK).toVar();
        const face = select(isKey.or(filled), height, ruinHeight(cell).mul(ABYME.BLOCK)).toVar();
        const local = vec3(q.x.sub(cell.x), srcY.sub(cell.y), q.z);

        // A cleared row burns white-hot as it sinks; a piece that just landed here flares in its
        // colour (its id's byte is the slot's glowing one). Either reaches the boards carved on it.
        let cellHeat = null;
        if (info) {
            const burning = select(cleared.and(isKey.not()), float(1).sub(sinkClear).mul(1.35), float(0));
            const landed = select(
                row3.w.greaterThanEqual(0).and(byte(texel.b).equal(row3.z)).and(isKey.not()).and(filled),
                exp(row3.w.mul(-2.4)),
                float(0),
            );
            cellHeat = max(burning.add(landed), carried).toVar();
        }
        If(height.greaterThan(0.004), () => {
            const box = cellBox(select(isKey, float(0), mask), height);
            const dist = roundBox(local, box.centre, box.half, ABYME.ROUND).mul(scale);
            if (info) {
                const centre = box.centre.add(vec3(cell.x, cell.y.sub(shift), 0));
                consider(dist, 1, lv, centre, box.half, select(isKey, float(9), code), texel.b, cellHeat);
            } else consider(dist);
        });

        if (!lean) {
            If(ruinHere.greaterThan(0.004), () => {
                const box = cellBox(float(0), ruinHere);
                const dist = roundBox(vec3(q.x.sub(here.x), q.y.sub(here.y), q.z), box.centre, box.half, ABYME.ROUND)
                    .mul(scale);
                if (info) {
                    consider(dist, 4, lv, box.centre.add(vec3(here.x, here.y, 0)), box.half, float(0), float(0.35), carried);
                } else consider(dist);
            });
        }

        if (exits) {
            // A slide moves the rows over the ruins, which stay put: their cells' edges too.
            const dx = select(rd.x.greaterThan(0), here.x.add(1), here.x).sub(q.x).mul(invRd.x);
            const dy = select(rd.y.greaterThan(0), here.y.add(1), here.y).sub(q.y).mul(invRd.y);
            exitT.assign(min(exitT, max(min(dx, dy), 0).mul(unit)));
            // Distance along the ray to this cell's edge (a gap's edges are its own).
            const xEdge = select(rd.x.greaterThan(0), cell.x.add(1), cell.x);
            const yLo = select(inGap, gapLo, cell.y.sub(shift));
            const yHi = select(inGap, gapHi, cell.y.add(1).sub(shift));
            const yEdge = select(rd.y.greaterThan(0), yHi, yLo);
            const tx = xEdge.sub(q.x).mul(invRd.x);
            const ty = yEdge.sub(q.y).mul(invRd.y);
            exitT.assign(min(exitT, max(min(tx, ty), 0).mul(unit)));
        }

        if (info) {
            record.deep.assign(lv);
            record.deepQ.assign(q);
            record.deepCell.assign(cell);
            record.deepTop.assign(face);
            record.deepUnit.assign(unit);
            record.deepCode.assign(select(isKey, float(9), select(filled, code, float(0))));
            record.deepShift.assign(shift);
        }

        // The board this cell carries, if a cell of it is still wider than a pixel or two.
        // Its relief flattens as its cells shrink toward that size, so the change from stone
        // to engraving is never seen.
        const childUnit = unit.mul(INV_S);
        const childPixels = childUnit.div(max(t.mul(u.pixelAngle), 1e-7));
        If(childPixels.lessThan(u.lodPixels), () => {
            Break();
        });
        const flatten = max(smoothstep(u.lodPixels, u.lodPixels.mul(3), childPixels), 0.04);
        const origin = vec3(cell.x.add(CHILD_X), cell.y.sub(shift).add(CHILD_Y), face);
        const child = q.sub(origin).mul(S);
        q.assign(vec3(child.x, child.y, child.z.div(flatten)));
        if (info) carried.assign(cellHeat);
        unit.assign(childUnit);
        scale.assign(scale.mul(INV_S).mul(flatten));
    });
    return out;
}

/**
 * The engraving: what the board a face carries looks like once its cells are a pixel or so
 * wide. Returns { lift, wall, cover }: how much of the pixel is raised stone (0..1), wall,
 * and how much of it the board covers at all, box-filtered over the pixel's footprint.
 */
function emitEngraving(qc, footprint, slot, boardTex, u) {
    const lift = float(0).toVar();
    const wallLight = float(0).toVar();
    const glow = vec3(0).toVar();
    // Four nearest cells, weighted by how much of the pixel each one covers.
    const w = clamp(footprint, 0.02, 4);
    const base = floor(qc.xy.sub(0.5));
    const f = qc.xy.sub(base).sub(0.5);
    const inBoard = qc.x.greaterThan(0).and(qc.x.lessThan(ABYME.COLS)).and(qc.y.greaterThan(0))
        .and(qc.y.lessThan(ABYME.ROWS));
    If(inBoard, () => {
        for (let k = 0; k < 4; k += 1) {
            const ox = k % 2;
            const oy = Math.floor(k / 2);
            const c = base.add(vec2(ox, oy));
            const cx = clamp(c.x, 0, ABYME.COLS - 1);
            const cy = clamp(c.y, 0, ABYME.ROWS - 1);
            const texel = textureLoad(boardTex, ivec2(int(cx), int(cy).add(int(slot).mul(ABYME.ROWS))));
            const isKey = cx.equal(ABYME.KEY_X).and(cy.equal(ABYME.KEY_Y));
            const on = select(isKey.or(byte(texel.r).greaterThan(0.5)), float(1), float(0));
            // Tent weights over the footprint: sharp when the cell is large, a blur when not.
            const sharp = float(1).div(w);
            const wx = clamp((ox === 1 ? f.x : float(1).sub(f.x)).sub(0.5).mul(sharp).add(0.5), 0, 1);
            const wy = clamp((oy === 1 ? f.y : float(1).sub(f.y)).sub(0.5).mul(sharp).add(0.5), 0, 1);
            lift.addAssign(on.mul(wx).mul(wy));
            const code = select(isKey, float(9), byte(texel.r));
            glow.addAssign(u.palette.element(int(clamp(code, 0, CODE_COUNT - 1))).xyz.mul(on.mul(wx).mul(wy)));
        }
    });
    // The board's own walls: thin raised lines round three sides.
    const edge = min(min(abs(qc.x.add(0.5)), abs(qc.x.sub(ABYME.COLS + 0.5))), abs(qc.y.add(0.5)));
    const onWall = qc.y.greaterThan(-1).and(qc.y.lessThan(ABYME.ROWS)).and(qc.x.greaterThan(-1))
        .and(qc.x.lessThan(ABYME.COLS + 1));
    wallLight.assign(select(onWall, clamp(float(0.5).add(w.mul(0.5)).sub(edge).div(max(w, 0.5)), 0, 1), float(0)));
    return { lift, wall: wallLight, glow };
}

/**
 * The material: a back-faced shell centred on the camera. `preset` sizes the march:
 *   steps, shadowSteps (0 = analytic sky occlusion only), aoSteps.
 */
export function createTraceMaterial({ uniforms: u, boardTex, preset }) {
    const material = new THREE.MeshBasicNodeMaterial({
        side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
    });
    material.name = 'Abyme — trace';
    const steps = preset.steps ?? 96;
    const shadowSteps = preset.shadowSteps ?? 24;
    const aoSteps = preset.aoSteps ?? 4;

    material.colorNode = Fn(() => {
        const ro = cameraPosition.toVar();
        const rd = normalize(positionWorld.sub(cameraPosition)).toVar();
        // The spiral (a combo's): the view ray is turned about the keystone's place in the
        // image by an angle that grows with the log of the distance from it, so the scales
        // nested round the keystone turn one against the next, an Escher whirl into the
        // abyss. Continuous everywhere but the keystone itself, where it is held.
        If(abs(u.whirl).greaterThan(1e-4), () => {
            const fwd = dot(rd, u.camForward);
            const img = vec2(dot(rd, u.camRight), dot(rd, u.camUp)).div(max(fwd, 1e-3));
            const v = img.sub(u.whirlCentre);
            const r = max(length(v), 1e-4);
            const angle = u.whirl.mul(log2(r.max(0.012).div(0.6))).mul(0.6931);
            const c = cos(angle);
            const sn = sin(angle);
            const turned = vec2(v.x.mul(c).sub(v.y.mul(sn)), v.x.mul(sn).add(v.y.mul(c))).add(u.whirlCentre);
            rd.assign(normalize(u.camForward.add(u.camRight.mul(turned.x)).add(u.camUp.mul(turned.y))));
        });
        const t = float(0.02).toVar();
        const hit = int(0).toVar();
        const tMax = float(9000);
        const lastD = float(1e9).toVar();

        Loop({
            start: int(0), end: int(steps), type: 'int', condition: '<', name: 'march',
        }, () => {
            const p = ro.add(rd.mul(t));
            const f = emitField(p, rd, t, u, boardTex, { exits: true });
            const eps = t.mul(u.pixelAngle).mul(0.35);
            lastD.assign(f.d);
            If(f.d.lessThan(eps), () => {
                hit.assign(1);
                Break();
            });
            // Never past the edge of a cell without looking at the next one.
            t.addAssign(max(min(min(f.d, f.pass), f.exitT.add(eps.mul(0.5))), eps.mul(0.5)));
            If(t.greaterThan(tMax), () => {
                Break();
            });
        });
        // A ray that spent its budget among the stone (a grazing one, far off) shades what it
        // is nearest rather than opening a hole of sky in the wells.
        If(hit.equal(0).and(t.lessThan(tMax.mul(0.25))).and(lastD.lessThan(t.mul(u.pixelAngle).mul(12))), () => {
            hit.assign(1);
        });

        const L = normalize(u.lightDir).toVar();
        const colour = vec3(0).toVar();
        const sunCos = dot(rd, L);
        // The sky over the wells: the air's dark at the horizon, the mood's sky overhead, the
        // light's haze round it and its disc. `sun` 0 leaves the disc out (a reflection that
        // the shadow already decides).
        const skyAt = (dir, disc = 1) => {
            const c = max(dot(dir, L), 0);
            // A mirror shows the halo dimmer than the eye does: the stone's polish is not a
            // perfect one, and the full halo mirrored in a whole wall reads as a blown patch.
            const halo = disc === 1 ? 1 : 0.3;
            const glow = pow(c, 12).mul(0.22 * halo).add(pow(c, 80).mul(0.7 * halo)).add(pow(c, 900).mul(disc * 14));
            // A band of light along the horizon under the light, the rest of the sky dark.
            const horizon = exp(abs(dir.z).mul(-14)).mul(pow(c, 3).mul(0.22).add(0.025));
            const up = clamp(dir.z.mul(1.6).add(0.1), 0, 1);
            return mix(u.fogColor.mul(1.4), u.skyColor.mul(1.3), up)
                .add(u.hazeColor.mul(glow.add(horizon)).mul(u.open));
        };
        const sky = skyAt(rd).toVar();

        If(hit.equal(1), () => {
            const p = ro.add(rd.mul(t)).toVar();
            const info = emitField(p, rd, t, u, boardTex, { info: true });
            // The normal of whatever is nearest, in its own scale (uniform scaling keeps it).
            // (A flattened scale's normal is turned back into the true shape's.)
            const boxN = roundBoxNormal(info.q, info.centre, info.half, float(ABYME.ROUND));
            const n = select(
                info.kind.equal(0),
                vec3(0, 0, 1),
                normalize(vec3(boxN.x, boxN.y, boxN.z.div(info.flat.max(0.04)))),
            ).toVar();
            const hitUnit = select(info.kind.equal(0), float(S * S), info.unit).toVar();
            // Back off the surface before any secondary ray.
            const lift = max(t.mul(u.pixelAngle).mul(2), hitUnit.mul(0.004));
            const origin = p.add(n.mul(lift)).toVar();

            // ── occlusion: the field a few radii out along the normal ──
            const occlusion = float(0).toVar();
            if (aoSteps > 0) {
                Loop({
                    start: int(1), end: int(aoSteps + 1), type: 'int', condition: '<', name: 'ao',
                }, ({ ao: k }) => {
                    const kf = float(k);
                    const h = hitUnit.mul(0.035).mul(kf.mul(kf)).toVar();
                    const fo = emitField(origin.add(n.mul(h)), rd, t, u, boardTex, { pieces: false, lean: true });
                    const fd = min(fo.d, fo.bound);
                    occlusion.addAssign(clamp(h.sub(fd).div(h), 0, 1).div(kf));
                });
            }
            const ao = clamp(float(1).sub(occlusion.mul(2 / Math.max(1, aoSteps))), 0.08, 1).toVar();

            // ── shadow: a soft march toward the light ──
            // (Only where the stone faces the light at all: elsewhere neither its light nor its
            // glint is there to shadow, and half the frame faces away from a low light.)
            const shadow = float(1).toVar();
            if (shadowSteps > 0) {
                If(dot(n, L).greaterThan(-0.02), () => {
                // A soft march (the penumbra from the closest miss, after Quilez's improved
                // estimate), stopped at cell edges like the view march so it never steps over
                // a monolith in the next cell.
                    const ts = hitUnit.mul(0.02).toVar();
                    const previous = float(1e9).toVar();
                    Loop({
                        start: int(0), end: int(shadowSteps), type: 'int', condition: '<', name: 'sh',
                    }, () => {
                        const fs = emitField(origin.add(L.mul(ts)), L, t, u, boardTex, { exits: true });
                        const h = fs.d.toVar();
                        // The field jumps where a scale's bound gives way to its stone: there the
                        // closest-miss estimate has nothing to work with, so take the plain one.
                        const y = select(h.lessThan(previous.mul(1.8)), h.mul(h).div(previous.mul(2)), float(0));
                        const near = sqrt(max(h.mul(h).sub(y.mul(y)), 0));
                        shadow.assign(min(shadow, near.mul(SHADOW_SOFTNESS).div(max(ts.sub(y), 1e-4))));
                        previous.assign(max(h, 1e-5));
                        const minStep = ts.mul(0.025).add(t.mul(u.pixelAngle));
                        ts.addAssign(max(min(min(h, fs.pass), fs.exitT.add(minStep)), minStep));
                        If(shadow.lessThan(0.01).or(ts.greaterThan(hitUnit.mul(160))), () => {
                            Break();
                        });
                    });
                    shadow.assign(smoothstep(0, 1, clamp(shadow, 0, 1)));
                }).Else(() => {
                    shadow.assign(0);
                });
            }

            // ── the stone ──
            const { code } = info;
            const tone = info.shade.sub(0.5).mul(0.25).add(1);
            const albedo = u.stone.mul(tone).toVar();
            const isKey = code.greaterThan(8.5);
            albedo.assign(select(isKey, u.stone.mul(0.7), albedo));
            const isWall = info.kind.equal(2);
            albedo.assign(select(isWall, u.stone.mul(1.15), albedo));
            // A ruin is older stone: a touch paler and worn matte.
            const isRuin = info.kind.equal(4);
            albedo.assign(select(isRuin, u.stone.mul(1.3), albedo));

            // A face carries the next board: an engraving once its cells are tiny.
            const facing = n.z.greaterThan(0.6);
            const footprint = t.mul(u.pixelAngle).div(info.deepUnit).mul(S);
            const childQ = info.deepQ.sub(vec3(
                info.deepCell.x.add(CHILD_X),
                info.deepCell.y.sub(info.deepShift).add(CHILD_Y),
                info.deepTop,
            )).mul(S);
            const onFace = facing.and(abs(childQ.z).lessThan(S * 0.05)).and(info.deep.greaterThanEqual(0));
            const engrave = emitEngraving(childQ, footprint, clamp(info.deep.add(1), 0, LEVEL_SLOTS - 1), boardTex, u);
            const raised = select(onFace, engrave.lift, float(0));
            const walled = select(onFace, engrave.wall, float(0));
            // Raised cells catch the light; the floor between them sits in their shade.
            const engraveShade = mix(float(0.7), float(1.25), raised).add(walled.mul(0.5));
            albedo.mulAssign(select(onFace, engraveShade, float(1)));

            // ── light: polished black stone ──
            const cosV = clamp(dot(n, rd.negate()), 0, 1);
            const lambert = max(dot(n, L), 0);
            const halfway = normalize(L.sub(rd));
            const sun = u.lightColor.mul(u.open.mul(0.85).add(0.15).add(u.radiance.mul(0.7))).mul(shadow);
            const hemi = mix(u.groundColor, u.skyColor, n.z.mul(0.5).add(0.5).clamp(0, 1));
            colour.assign(albedo.mul(sun.mul(lambert).add(hemi.mul(ao).mul(2.4))));
            // The polish: the sky mirrored (Schlick), and the light's glint off every edge.
            const schlick = float(1).sub(cosV);
            const fresnel = schlick.mul(schlick).mul(schlick).mul(schlick).mul(schlick)
                .mul(0.92)
                .add(0.04);
            // Engraved faces are matter: their polish is broken by the carving.
            const polish = select(onFace, mix(float(0.8), float(0.35), clamp(footprint.mul(-1).add(1.5), 0, 1)), float(1))
                .mul(select(isKey, float(1.5), float(1))).mul(select(isRuin, float(0.3), float(1)));
            const mirrored = skyAt(reflect(rd, n), 0).mul(fresnel).mul(ao).mul(polish);
            // Two lobes: a sharp glint and a broader sheen, so every rounded edge that turns
            // toward the light draws a line of it.
            const nh = max(dot(n, halfway), 0);
            const glint = pow(nh, 260).mul(3.2).add(pow(nh, 90).mul(0.025)).mul(fresnel.mul(8).add(0.3))
                .mul(polish);
            colour.addAssign(mirrored.add(sun.mul(glint)));
            // The board each face carries, glowing faintly in its pieces' colours: every top is
            // a small live mirror of the board as it is now.
            colour.addAssign(select(onFace, engrave.glow, vec3(0)).mul(u.seamGain).mul(u.radiance.mul(6).add(1))
                .mul(0.06)
                .mul(ao));

            // ── the seams: the pieces' colour from deep in the cracks ──
            const height = info.q.z;
            const side = abs(n.z).lessThan(0.5).and(info.kind.equal(1).or(info.kind.equal(3)));
            const glowColour = u.palette.element(int(clamp(code, 0, CODE_COUNT - 1))).xyz;
            const foot = exp(height.negate().div(0.16)).mul(0.9).add(exp(height.negate().div(0.035)).mul(1.8));
            const seam = select(side, foot, float(0)).mul(u.seamGain).mul(ao.mul(0.6).add(0.4))
                .mul(info.heat.mul(4).add(1))
                .mul(u.radiance.mul(2.5).add(1));
            colour.addAssign(glowColour.mul(seam).mul(0.55));
            // Heat: a cleared row's white fire, a landing's flare, all over the stone.
            const hot = mix(glowColour, vec3(1, 0.93, 0.82), clamp(info.heat.sub(0.6), 0, 1));
            colour.addAssign(hot.mul(info.heat.mul(info.heat)).mul(0.9));
            // The keystone: a faint light of its own along its edges.
            const keyRim = select(isKey.and(side), foot.mul(0.8), float(0));
            colour.addAssign(u.keyGlow.mul(keyRim).mul(0.5));

            // ── air: fog and the light's in-scatter, in the camera's scale ──
            // Clear near the eye (the stack must stay black), thickening past the board.
            const airDistance = max(t.div(u.zoom).sub(AIR_CLEAR), 0);
            const fogAmount = float(1).sub(exp(airDistance.mul(u.fogDensity).negate()));
            const inscatter = u.fogColor.add(u.hazeColor.mul(pow(max(sunCos, 0), 10).mul(0.26).add(0.035)).mul(u.open));
            colour.assign(mix(colour, inscatter, fogAmount));
            If(u.debug.greaterThan(0.5), () => {
                const d1 = vec3(1, fract(log2(t).mul(0.5)), float(info.level).div(4));
                const d2 = n.mul(0.5).add(0.5);
                const d3 = vec3(ao, shadow, select(onFace, raised, float(-0.2)).add(0.2));
                const kindColour = select(info.kind.equal(0), vec3(0.3), select(
                    info.kind.equal(1),
                    vec3(1),
                    select(info.kind.equal(2), vec3(1, 0.1, 0.1), vec3(0.1, 1, 0.1)),
                ));
                const d4 = kindColour.mul(float(info.level).add(1).div(5));
                const d5 = vec3(info.heat, float(info.deep).div(4), float(info.level).div(4));
                colour.assign(select(u.debug.lessThan(1.5), d1, select(
                    u.debug.lessThan(2.5),
                    d2,
                    select(u.debug.lessThan(3.5), d3, select(u.debug.lessThan(4.5), d4, d5)),
                )));
            });
        }).Else(() => {
            colour.assign(select(u.debug.greaterThan(0.5), vec3(0, 0, 0.3), sky));
        });

        return vec4(max(colour, 0), 1);
    })();
    return material;
}

export function createTraceMesh(material) {
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), material);
    mesh.name = 'Abyme — trace shell';
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    mesh.scale.setScalar(5);
    return mesh;
}
