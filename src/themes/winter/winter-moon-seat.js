/**
 * Winter — the moon's seat (CPU only, three-free).
 *
 * The moon has a home in the picture (MOON in winter-core.js: on the right, over the stand of
 * ghosts), but what is on screen in front of the picture changes: one board with its stats panel,
 * two boards, four side by side, the rail of controls in the corner, an upright phone. Standing
 * always at its home it was behind the settings rail when one played alone. So it is seated: of
 * all the places in the frame it takes the one nearest its home whose disc is in clear sky, and
 * where the frame has none wide enough it is drawn a little smaller.
 *
 * Everything here is measured in the rest frame (the camera at rest for the frame's shape:
 * restRay and restPoint in winter-core.js), in fractions of it or in frame heights, so a seat is
 * the same on every size of screen of one shape.
 */

import {
    DEG, EYE, FRAME_TREES, MOON, bearingFor, groundHeight, moonDirection, restExtent, restPoint, restRay,
} from './winter-core.js';

/**
 * What the moon keeps clear of, and how much each matters. Room is in radii of its own disc; a
 * weight is what a radius of trespass costs, against one for a radius of distance from its home.
 */
export const MOON_SEAT = Object.freeze({
    /** Clear sky between its limb and the frame's edge, a panel or the rail, a card, a treetop. */
    edgeRoom: 0.4,
    panelRoom: 0.45,
    cardRoom: 0.3,
    treeRoom: 0.3,
    edgeWeight: 90,
    panelWeight: 70,
    cardWeight: 45,
    treeWeight: 5,
    /** Its lower limb stays over the far range's summits. */
    floor: 15.4 * DEG,
    floorWeight: 30,
    /**
     * A framing tree as the moon sees it: how wide each kind of ghost stands under its load (a
     * share of its height), how fast it widens below its top, and how wide its top itself is
     * (it bows).
     */
    treeWide: Object.freeze({
        sentinel: 0.115, matron: 0.13, leaner: 0.075, gnome: 0.3, twins: 0.3,
    }),
    treeTaper: 0.5,
    treeTip: 0.045,
    /** How far left it may go on a wide screen: it belongs to the right of the board. */
    leftmost: 0.52,
    /** The sky it may stand in runs this far down the frame. */
    lowest: 0.66,
    /**
     * Where no sky is wide enough for it (the strip over four boards) it is drawn smaller rather
     * than behind a card: the sizes it may take (1 = MOON.radius), and what a size costs.
     */
    sizes: Object.freeze([1, 0.88, 0.76]),
    narrowSizes: Object.freeze([1, 0.88, 0.76, 0.58, 0.48]),
    sizeWeight: 8,
});

const seatRay = [0, 0, 0];
const seatPoint = { x: 0, y: 0, along: 1 };
const seatExtent = [0, 0];

/** The framing trees as discs on the rest frame: centre and radius, all in frame heights. */
function treeDiscs(aspect, left) {
    const discs = [];
    const hy = restExtent(aspect, seatExtent)[1];
    FRAME_TREES.forEach(([fraction, dist, height, kind]) => {
        const az = bearingFor(fraction, aspect);
        const x = Math.sin(az) * dist;
        const z = -Math.cos(az) * dist;
        const top = groundHeight(x, z) + height;
        const widest = (MOON_SEAT.treeWide[kind] ?? 0.12) * height;
        for (let i = 0; i <= 12; i++) {
            const down = (i / 12) * height;
            const wide = Math.min(widest, MOON_SEAT.treeTip * height + MOON_SEAT.treeTaper * down);
            restPoint(x - EYE.x, top - down - EYE.y, z - EYE.z, aspect, seatPoint);
            if (!(seatPoint.along > 0.15)) continue;
            // (How large a metre is drawn there: the lens stretches what stands off its axis.)
            const r = wide / (2 * hy * dist * seatPoint.along * seatPoint.along);
            // (Only what can come near the sky the moon may stand in.)
            if (seatPoint.x * aspect + r < left * aspect - 0.2 || seatPoint.y - r > MOON_SEAT.lowest + 0.2) continue;
            discs.push({ x: seatPoint.x * aspect, y: seatPoint.y, r });
        }
    });
    return discs;
}

/** How far a point (both in frame heights) is from a rect given in screen fractions. */
function rectAway(px, py, rect, aspect) {
    const dx = Math.max(rect.x0 * aspect - px, 0, px - rect.x1 * aspect);
    const dy = Math.max(rect.y0 - py, 0, py - rect.y1);
    return Math.hypot(dx, dy);
}

/** What a gap narrower than the room wanted costs (0 when there is room). */
const shortOf = (gap, room, r) => (gap < room * r ? ((room * r - gap) / r) ** 2 : 0);

/** Everything a seat is weighed against, for a frame's shape and a layout. */
function seatScene(aspect, layout) {
    const a = Math.max(0.2, Number.isFinite(aspect) ? aspect : 16 / 9);
    const hy = restExtent(a, seatExtent)[1];
    const tanR = Math.tan(MOON.radius);
    moonDirection(a, seatRay);
    restPoint(seatRay[0], seatRay[1], seatRay[2], a, seatPoint);
    const left = a >= 1 ? MOON_SEAT.leftmost : 0.04;
    return {
        a,
        hy,
        /** The tangent of the radius it is weighed at (moonPlace tries its smaller sizes too). */
        tanR,
        left,
        homeX: seatPoint.x * a,
        homeY: seatPoint.y,
        homeR: tanR / Math.max(seatPoint.along, 0.2) / (2 * hy),
        cards: layout?.cards ?? [],
        panels: [layout?.hud, layout?.rail].filter(Boolean),
        trees: treeDiscs(a, left),
    };
}

/** What stands too near a seat (a point of the rest frame), each part weighed; and its disc's radius. */
function trespassAt(scene, sx, sy, out) {
    const S = MOON_SEAT;
    const { a } = scene;
    restRay(sx, sy, a, seatRay);
    restPoint(seatRay[0], seatRay[1], seatRay[2], a, seatPoint);
    // (Its disc is drawn in the lens's image plane: larger toward the frame's edge.)
    const r = scene.tanR / Math.max(seatPoint.along, 0.2) / (2 * scene.hy);
    const px = sx * a;
    out.radius = r;
    out.edge = S.edgeWeight * (shortOf(px - r, S.edgeRoom, r) + shortOf(a - px - r, S.edgeRoom, r)
        + shortOf(sy - r, S.edgeRoom, r) + shortOf(1 - sy - r, S.edgeRoom, r));
    out.panels = 0;
    for (let i = 0; i < scene.panels.length; i++) {
        out.panels += S.panelWeight * shortOf(rectAway(px, sy, scene.panels[i], a) - r, S.panelRoom, r);
    }
    out.cards = 0;
    for (let i = 0; i < scene.cards.length; i++) {
        out.cards += S.cardWeight * shortOf(rectAway(px, sy, scene.cards[i], a) - r, S.cardRoom, r);
    }
    out.trees = 0;
    for (let i = 0; i < scene.trees.length; i++) {
        const tree = scene.trees[i];
        // (A tree is a row of discs: the nearest one is what stands in the way.)
        const gap = Math.hypot(px - tree.x, sy - tree.y) - tree.r - r;
        out.trees = Math.max(out.trees, S.treeWeight * shortOf(gap, S.treeRoom, r));
    }
    const low = S.floor + MOON.radius - Math.asin(Math.max(-1, Math.min(1, seatRay[1])));
    out.floor = low > 0 ? S.floorWeight * (low / MOON.radius) ** 2 : 0;
    out.total = out.edge + out.panels + out.cards + out.trees + out.floor;
    out.away = ((px - scene.homeX) ** 2 + (sy - scene.homeY) ** 2) / (scene.homeR * scene.homeR);
    return out;
}

/**
 * What stands too near the moon at a place (a point of the rest frame), part by part: 0 for a part
 * that leaves it the room it likes. Tests and diagnostics read it.
 * @returns {{ edge: number, panels: number, cards: number, trees: number, floor: number, total: number,
 *             radius: number, away: number }}
 */
export function moonTrespass(aspect, layout, place) {
    const scene = seatScene(aspect, layout);
    scene.tanR *= place.size ?? 1;
    return trespassAt(scene, place.x, place.y, {});
}

/**
 * Where the moon stands: the point of the rest frame (fractions, y down) nearest its home whose
 * disc is in clear sky: inside the frame, off the cards, the stats panel and the settings rail,
 * over the far range and beside the treetops. Where the frame has no such sky (four boards side
 * by side) it is the place that trespasses least. A function of the frame's shape and the layout
 * alone: the same screen always seats it in the same place.
 *
 * @param {number} aspect
 * @param {{ cards?: object[], hud?: object|null, rail?: object|null }|null} layout  screen fractions
 * @returns {{ x: number, y: number, size: number, radius: number, clear: boolean }}  `size` against
 *   MOON.radius; `radius` in frame heights; `clear` when nothing is nearer its limb than the room
 *   it likes
 */
export function moonPlace(aspect, layout, out = {
    x: 0.5, y: 0.2, size: 1, radius: 0.05, clear: true,
}) {
    const scene = seatScene(aspect, layout);
    const { a, left } = scene;
    const full = scene.tanR;
    // On a phone the only sky may be over the queue, a long way from
    // home. Favour a clear, smaller disc there over a large hidden one.
    const narrow = a < 0.8;
    const sizes = narrow ? MOON_SEAT.narrowSizes : MOON_SEAT.sizes;
    const distanceWeight = narrow ? 0.015 : 1;
    const at = {};
    let best = null;
    let size = 1;
    let found = null;
    // A coarse look over the sky it may stand in, then a fine one round the best of it.
    const look = (x0, x1, y0, y1, step) => {
        for (let sy = y0; sy <= y1 + 1e-9; sy += step) {
            for (let sx = x0; sx <= x1 + 1e-9; sx += step / a) {
                trespassAt(scene, sx, sy, at);
                const cost = at.away * distanceWeight + at.total;
                if (!found || cost < found.cost - 1e-9) {
                    found = {
                        cost, total: at.total, radius: at.radius, x: sx, y: sy, size,
                    };
                }
            }
        }
    };
    for (let i = 0; i < sizes.length; i++) {
        size = sizes[i];
        scene.tanR = full * size;
        found = null;
        look(left, 0.99, 0.01, MOON_SEAT.lowest, 0.02);
        const { x: cx, y: cy } = found;
        look(
            Math.max(left, cx - 0.03 / a),
            Math.min(0.99, cx + 0.03 / a),
            Math.max(0.01, cy - 0.03),
            Math.min(MOON_SEAT.lowest, cy + 0.03),
            0.004,
        );
        found.cost += MOON_SEAT.sizeWeight * (1 - size);
        if (!best || found.cost < best.cost - 1e-9) best = found;
        // (At its own size in clear sky: no need to try it smaller.)
        if (found.total < 0.02) break;
    }
    out.x = Math.round(best.x * 2000) / 2000;
    out.y = Math.round(best.y * 2000) / 2000;
    out.size = best.size;
    out.radius = best.radius;
    out.clear = best.total < 0.02;
    return out;
}
