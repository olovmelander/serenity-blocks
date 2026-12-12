/**
 * Winter — the moon: its face (winter-moon.js), its light and its place in the frame
 * (winter-core.js, winter-moon-seat.js). All of it is CPU arithmetic, read here without a scene.
 *
 * The layouts are the game's own, measured in a 1920 × 1080 run (2026-12): one board with its
 * stats panel and the rail of controls unrolled, two boards, four side by side.
 */

import { readFileSync } from 'node:fs';
import {
    afterEach, describe, expect, it,
} from 'vitest';
import { resetBakeCache, isBaked } from '../../src/themes/shared/bake-cache.js';
import {
    DEG, FRAME_TREES, MOON, REST_RIG, bearingFor, fovForAspect, glowDirection, moonDirection, moonSunInFace,
    restExtent, restPoint, restRay,
} from '../../src/themes/winter/winter-core.js';
import {
    MOON_ALBEDO_RANGE, MOON_FACE_PAD, MOON_SEED, MOON_SLOPE_RANGE, bakeMoonFace, moonFaceKey,
} from '../../src/themes/winter/winter-moon.js';
import { MOON_SEAT, moonPlace, moonTrespass } from '../../src/themes/winter/winter-moon-seat.js';
import { fallbackLayout } from '../../src/themes/winter/winter-composition.js';
import { QUALITY, QUALITY_NAMES } from '../../src/themes/winter/winter-quality.js';

const source = (name) => readFileSync(new URL(`../../src/themes/winter/${name}`, import.meta.url), 'utf8');

const W = 1920;
const H = 1080;
const WIDE = W / H;
const rect = (x0, y0, x1, y1) => ({
    x0: x0 / W, y0: y0 / H, x1: x1 / W, y1: y1 / H,
});
const RAIL_OPEN = rect(1558, 17, 1902, 63);
const RAIL = rect(1814, 17, 1902, 63);
const SOLO = { cards: [rect(766, 116, 1154, 963)], hud: rect(1194, 188, 1434, 463), rail: RAIL_OPEN };
const TWO = { cards: [rect(568, 148, 936, 993), rect(984, 148, 1352, 993)], hud: null, rail: RAIL };
const FOUR = {
    cards: [0, 1, 2, 3].map((i) => rect(152 + i * 416, 148, 520 + i * 416, 993)), hud: null, rail: RAIL,
};

/** How far a disc's limb is from a rect, in pixels of the 1080-line frame (negative: over it). */
function gapTo(place, r) {
    const cx = place.x * W;
    const cy = place.y * H;
    const dx = Math.max(r.x0 * W - cx, 0, cx - r.x1 * W);
    const dy = Math.max(r.y0 * H - cy, 0, cy - r.y1 * H);
    return Math.hypot(dx, dy) - place.radius * H;
}

afterEach(() => resetBakeCache());

describe('winter moon: the rest frame', () => {
    it('sends a point of the frame out along a way and finds it again', () => {
        [WIDE, 16 / 10, 21 / 9, 430 / 932, 1].forEach((aspect) => {
            [[0.5, 0.5], [0.83, 0.16], [0.05, 0.9], [0.97, 0.03]].forEach(([sx, sy]) => {
                const ray = restRay(sx, sy, aspect);
                expect(Math.hypot(...ray)).toBeCloseTo(1, 12);
                const back = restPoint(ray[0], ray[1], ray[2], aspect);
                expect(back.x, `aspect ${aspect}`).toBeCloseTo(sx, 9);
                expect(back.y, `aspect ${aspect}`).toBeCloseTo(sy, 9);
                expect(back.along).toBeGreaterThan(0);
                expect(back.along).toBeLessThanOrEqual(1 + 1e-12);
            });
        });
        // The middle of the frame is the lens's axis: the rig's pitch, straight ahead.
        const axis = restRay(0.5, 0.5, WIDE);
        expect(axis[0]).toBeCloseTo(0, 12);
        expect(Math.asin(axis[1])).toBeCloseTo(REST_RIG.pitch, 12);
        expect(restPoint(axis[0], axis[1], axis[2], WIDE).along).toBeCloseTo(1, 12);
        // Its extents are the rig's own field of view.
        const [across, up] = restExtent(WIDE);
        expect(up).toBeCloseTo(Math.tan((fovForAspect(WIDE) * DEG) / 2), 12);
        expect(across).toBeCloseTo(up * WIDE, 12);
        // What stands behind the eye is not in front of the lens.
        expect(restPoint(0, 0, 1, WIDE).along).toBeLessThan(0);
    });
});

describe('winter moon: its light', () => {
    it('is lit from the lower left, where the sun lies under the horizon, a few days short of full', () => {
        const sun = moonSunInFace();
        expect(Math.hypot(...sun)).toBeCloseTo(1, 12);
        // The share of the disc that is lit is the plan's: (1 + cos phase) / 2.
        expect((1 + sun[2]) / 2).toBeCloseTo(MOON.lit, 12);
        expect(MOON.lit).toBeGreaterThan(0.8);
        expect(MOON.lit).toBeLessThan(0.97);
        // Back on screen (the face turned back by its lean) the light comes from the left and below...
        const c = Math.cos(MOON.tilt);
        const s = Math.sin(MOON.tilt);
        const onScreen = [sun[0] * c - sun[1] * s, sun[1] * c + sun[0] * s];
        expect(onScreen[0]).toBeLessThan(0);
        expect(onScreen[1]).toBeLessThan(0);
        expect(Math.atan2(onScreen[1], onScreen[0])).toBeCloseTo(MOON.sunFrom - 2 * Math.PI, 9);
        // ...which is the side the last light lies on.
        expect(Math.sign(glowDirection(WIDE)[0])).toBe(Math.sign(onScreen[0]));
        const own = [0, 0, 0];
        expect(moonSunInFace(own)).toBe(own);
    });
});

describe('winter moon: its seat', () => {
    it('has a home on the right over the stand, inside every frame it is planned for', () => {
        [WIDE, 16 / 10, 21 / 9, 4 / 3].forEach((aspect) => {
            const home = moonDirection(aspect);
            const at = restPoint(home[0], home[1], home[2], aspect);
            expect(at.x, `aspect ${aspect}`).toBeGreaterThan(0.7);
            expect(at.x, `aspect ${aspect}`).toBeLessThan(0.95);
            expect(at.y, `aspect ${aspect}`).toBeGreaterThan(0.05);
            expect(at.y, `aspect ${aspect}`).toBeLessThan(0.35);
        });
        // Through a place, it is the way through that point of the frame.
        const place = { x: 0.8, y: 0.2 };
        expect(moonDirection(WIDE, [0, 0, 0], place)).toEqual(restRay(0.8, 0.2, WIDE));
    });

    it('seats it in clear sky beside one board: off the card, the stats panel and the open rail', () => {
        const place = moonPlace(WIDE, SOLO);
        expect(place.clear).toBe(true);
        expect(place.size).toBe(1);
        const r = place.radius * H;
        // Its whole disc is in the frame with room round it...
        expect(place.x * W - r).toBeGreaterThan(SOLO.hud.x1 * W);
        expect(place.x * W + r).toBeLessThan(W - r * MOON_SEAT.edgeRoom);
        expect(place.y * H - r).toBeGreaterThan(r * MOON_SEAT.edgeRoom);
        // ...and nothing of the layout is nearer its limb than the room it likes.
        expect(gapTo(place, SOLO.cards[0])).toBeGreaterThan(r * MOON_SEAT.cardRoom - 1e-6);
        expect(gapTo(place, SOLO.hud)).toBeGreaterThan(r * MOON_SEAT.panelRoom - 1e-6);
        expect(gapTo(place, SOLO.rail)).toBeGreaterThan(r * MOON_SEAT.panelRoom - 1e-6);
        // (Where it stood before it was seated, the open rail lay over its upper limb.)
        const old = { x: 1692 / W, y: 104 / H, radius: 64 / H };
        expect(gapTo(old, SOLO.rail)).toBeLessThan(0);
        const parts = moonTrespass(WIDE, SOLO, place);
        expect(parts.edge + parts.panels + parts.cards + parts.floor).toBe(0);
        expect(parts.total).toBeLessThan(0.02);
        // It is near its home: nothing here needs it far from it.
        expect(parts.away).toBeLessThan(0.25);
    });

    it('keeps it over the far range and beside the tall ghost under it', () => {
        const place = moonPlace(WIDE, SOLO);
        const way = moonDirection(WIDE, [0, 0, 0], place);
        expect(Math.asin(way[1]) - MOON.radius).toBeGreaterThan(MOON_SEAT.floor);
        // The tall sentinel of the right-hand stand: its top is under the moon's lower limb or
        // beside it, never inside the disc.
        const [fraction, dist, height] = FRAME_TREES.find(([f, , h]) => f > 0.5 && f < 1 && h > 9);
        const az = bearingFor(fraction, WIDE);
        const top = restPoint(Math.sin(az) * dist, height - 2.35, -Math.cos(az) * dist, WIDE);
        const away = Math.hypot((top.x - place.x) * W, (top.y - place.y) * H);
        expect(away).toBeGreaterThan(place.radius * H * 1.15);
    });

    it('is the same seat for two boards, whose cards leave the same sky', () => {
        const solo = moonPlace(WIDE, SOLO);
        const two = moonPlace(WIDE, TWO);
        expect(two.clear).toBe(true);
        expect(two.size).toBe(1);
        expect(Math.hypot((two.x - solo.x) * W, (two.y - solo.y) * H)).toBeLessThan(30);
    });

    it('draws it smaller in the strip over four boards rather than behind a card', () => {
        const place = moonPlace(WIDE, FOUR);
        expect(place.size).toBeLessThan(1);
        expect(MOON_SEAT.sizes).toContain(place.size);
        expect(place.clear).toBe(true);
        const r = place.radius * H;
        expect(place.y * H + r).toBeLessThan(FOUR.cards[0].y0 * H);
        expect(place.y * H - r).toBeGreaterThan(0);
        // (The strip is barely tall enough: it has all but a pixel of the room it likes.)
        FOUR.cards.forEach((card) => expect(gapTo(place, card)).toBeGreaterThan(r * MOON_SEAT.cardRoom * 0.9));
        expect(gapTo(place, FOUR.rail)).toBeGreaterThan(r * MOON_SEAT.panelRoom - 1e-6);
        // At its own size no place in that frame is clear: that is why it is smaller.
        const full = moonTrespass(WIDE, FOUR, { x: place.x, y: place.y, size: 1 });
        expect(full.total).toBeGreaterThan(0.02);
    });

    it('keeps the moon above a narrow solo card with the rail across most of the sky', () => {
        const aspect = 430 / 932;
        const layout = {
            cards: [{
                x0: 0.11, y0: 0.1074, x1: 0.89, y1: 0.89,
            }],
            hud: {
                x0: 0.969, x1: 1, y0: 0.174, y1: 0.429,
            },
            rail: {
                x0: 0.158, x1: 0.96, y0: 0.018, y1: 0.069,
            },
        };
        const place = moonPlace(aspect, layout);
        expect(place.y + place.radius).toBeLessThan(layout.cards[0].y0);
        expect(place.x - place.radius / aspect).toBeGreaterThan(0);
        expect(moonTrespass(aspect, layout, place).panels).toBe(0);
    });

    it('seats it in every shape of frame, with or without a layout, and always the same way', () => {
        [WIDE, 16 / 10, 21 / 9, 4 / 3, 1, 430 / 932].forEach((aspect) => {
            [null, fallbackLayout(aspect * 1000, 1000)].forEach((layout) => {
                const place = moonPlace(aspect, layout);
                expect(moonPlace(aspect, layout), `aspect ${aspect}`).toEqual(place);
                const r = place.radius;
                // (Radius in frame heights; across the frame it is that over the aspect.)
                expect(place.x - r / aspect, `aspect ${aspect}`).toBeGreaterThan(0);
                expect(place.x + r / aspect, `aspect ${aspect}`).toBeLessThan(1);
                expect(place.y - r, `aspect ${aspect}`).toBeGreaterThan(0);
                expect(place.y + r, `aspect ${aspect}`).toBeLessThan(MOON_SEAT.lowest + 0.1);
                const way = moonDirection(aspect, [0, 0, 0], place);
                expect(way[1]).toBeGreaterThan(0);
                expect(way[2]).toBeLessThan(0);
            });
        });
        // On a wide screen it stays to the right of the board.
        expect(moonPlace(WIDE, null).x).toBeGreaterThan(MOON_SEAT.leftmost);
        expect(moonPlace(21 / 9, SOLO).x).toBeGreaterThan(MOON_SEAT.leftmost);
        // A layout's own object can be handed in to be filled.
        const own = {};
        expect(moonPlace(WIDE, SOLO, own)).toBe(own);
    });

    it('is CPU only: it reads the plan and nothing else', () => {
        const seat = source('winter-moon-seat.js');
        expect(seat).not.toMatch(/from 'three/);
        expect(seat.match(/^import .* from '(.*)';$/gm) ?? []).toHaveLength(0);
        expect(seat).toMatch(/\} from '\.\/winter-core\.js';/);
    });
});

describe('winter moon: its face', () => {
    const size = 128;
    /** A texel of the map at a place on the disc (east and north of its middle, in radii). */
    const at = (map, x, y) => {
        const i = Math.floor(((x / MOON_FACE_PAD) * 0.5 + 0.5) * size);
        const j = Math.floor(((y / MOON_FACE_PAD) * 0.5 + 0.5) * size);
        const o = (j * size + i) * 4;
        return {
            ground: (map[o] / 255) * MOON_ALBEDO_RANGE,
            east: (map[o + 1] / 255 - 0.5) * 2 * MOON_SLOPE_RANGE,
            north: (map[o + 2] / 255 - 0.5) * 2 * MOON_SLOPE_RANGE,
            sea: map[o + 3] / 255,
        };
    };

    it('draws the same map for the same seed, kept in the bake cache under its key', () => {
        expect(isBaked(moonFaceKey(MOON_SEED, size))).toBe(false);
        const a = bakeMoonFace(MOON_SEED, size);
        expect(isBaked(moonFaceKey(MOON_SEED, size))).toBe(true);
        expect(bakeMoonFace(MOON_SEED, size)).toBe(a);
        expect(a).toBeInstanceOf(Uint8Array);
        expect(a.length).toBe(size * size * 4);
        resetBakeCache();
        const b = bakeMoonFace(MOON_SEED, size);
        expect(b).not.toBe(a);
        expect(Buffer.compare(Buffer.from(a), Buffer.from(b))).toBe(0);
        // Another seed deals other craters on the same seas.
        const other = bakeMoonFace(MOON_SEED + 1, size);
        expect(Buffer.compare(Buffer.from(a), Buffer.from(other))).not.toBe(0);
        expect(at(other, -0.25, 0.55).sea).toBeGreaterThan(0.9);
    });

    it('lays the seas where they lie: dark plains in the north and west, pale highlands in the south', () => {
        const map = bakeMoonFace(MOON_SEED, size);
        // The sea of rains, the sea of serenity, the ocean in the west, the sea of clouds.
        const seas = [[-0.25, 0.55], [0.27, 0.46], [-0.62, 0.3], [-0.24, -0.36], [0.5, 0.14]];
        // The southern highlands and the bright land between the eastern seas and the limb.
        const lands = [[0.2, -0.55], [0.45, -0.6], [-0.3, -0.75], [0.15, -0.3], [0.62, 0.62]];
        seas.forEach(([x, y]) => {
            const texel = at(map, x, y);
            expect(texel.sea, `sea at ${x}, ${y}`).toBeGreaterThan(0.85);
            expect(texel.ground, `sea at ${x}, ${y}`).toBeLessThan(0.62);
        });
        lands.forEach(([x, y]) => {
            const texel = at(map, x, y);
            expect(texel.sea, `land at ${x}, ${y}`).toBeLessThan(0.15);
            expect(texel.ground, `land at ${x}, ${y}`).toBeGreaterThan(0.68);
        });
        // Between a third and a half of the face is sea, as it is.
        let wet = 0;
        let inside = 0;
        for (let j = 0; j < size; j++) {
            for (let i = 0; i < size; i++) {
                const x = (((i + 0.5) / size) * 2 - 1) * MOON_FACE_PAD;
                const y = (((j + 0.5) / size) * 2 - 1) * MOON_FACE_PAD;
                if (x * x + y * y > 0.96) continue;
                inside += 1;
                wet += map[(j * size + i) * 4 + 3] / 255;
            }
        }
        expect(wet / inside).toBeGreaterThan(0.22);
        expect(wet / inside).toBeLessThan(0.5);
        // The young crater in the south is the brightest ground on the face.
        expect(at(map, -0.1, -0.68).ground).toBeGreaterThan(0.95);
    });

    it('holds the ground\'s slopes about level: craters tip it both ways, and no more than it can hold', () => {
        const map = bakeMoonFace(MOON_SEED, size);
        let east = 0;
        let north = 0;
        let steep = 0;
        let clipped = 0;
        const texels = size * size;
        for (let o = 0; o < map.length; o += 4) {
            east += map[o + 1] - 127.5;
            north += map[o + 2] - 127.5;
            if (Math.abs(map[o + 1] - 127.5) > 12 || Math.abs(map[o + 2] - 127.5) > 12) steep += 1;
            if (map[o + 1] === 0 || map[o + 1] === 255 || map[o + 2] === 0 || map[o + 2] === 255) clipped += 1;
        }
        expect(Math.abs(east / texels)).toBeLessThan(1.5);
        expect(Math.abs(north / texels)).toBeLessThan(1.5);
        // There is relief (the light finds something along the edge of the lit part)...
        expect(steep / texels).toBeGreaterThan(0.03);
        // ...and next to none of it is steeper than the map holds.
        expect(clipped / texels).toBeLessThan(0.002);
        // Past the limb the map repeats the limb's ground, level: nothing filters in an edge.
        const corner = at(map, -1.02, -1.02);
        expect(corner.east).toBeCloseTo(0, 1);
        expect(corner.north).toBeCloseTo(0, 1);
        expect(corner.ground).toBeGreaterThan(0.3);
    });

    it('is drawn at a size every tier names, in a module that imports no three', () => {
        QUALITY_NAMES.forEach((name) => {
            const side = QUALITY[name].moon;
            expect(Number.isInteger(Math.log2(side)), name).toBe(true);
            expect(side, name).toBeGreaterThanOrEqual(128);
        });
        expect(source('winter-moon.js')).not.toMatch(/from 'three/);
    });
});
