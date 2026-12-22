import { describe, expect, it } from 'vitest';
import { shapeOutline } from '../../src/ui/stillfall/stillfall-piece-glyphs.js';
import { chapterRoute } from '../../src/ui/main-menu/chapter-route.js';
import { MENU_POSITIONS, landingIllustration } from '../../src/ui/main-menu/landing.js';

function cells(view) {
    return view.piece.flatMap((row, i) => [...row].flatMap((color, column) => (
        color === '.' ? [] : [[view.x + column, view.y + i]]
    )));
}

// The drawing uses 20 SVG units per cell. Measure its filled silhouettes,
// including the ones that straddle a line about to be cleared.
function area(points) {
    const corners = points.split(' ').map((point) => point.split(',').map(Number));
    const twiceArea = corners.reduce((sum, [x, y], i) => {
        const [u, v] = corners[(i + 1) % corners.length];
        return sum + x * v - y * u;
    }, 0);
    return Math.abs(twiceArea) / (2 * 20 * 20);
}

describe('menu landing illustrations', () => {
    it.each(Object.keys(MENU_POSITIONS))('draws one continuous silhouette per body in %s', (mode) => {
        const svg = landingIllustration(mode);
        const outlines = (part) => [...part.matchAll(/<polygon [^>]*points="([^"]+)"/g)].map((m) => m[1]);
        const stones = [...svg.matchAll(/<g class="landing__stone"[^>]*>([\s\S]*?)<\/g>/g)];
        const shadows = [...svg.matchAll(/<g class="landing__trace"[^>]*>([\s\S]*?)<\/g>/g)];
        const views = MENU_POSITIONS[mode];
        expect(stones).toHaveLength(views.length);
        expect(shadows).toHaveLength(views.length);
        views.forEach(({ piece }, i) => {
            const shape = shapeOutline(piece.map((row) => row.replace(/[A-Z]/g, '#')));
            const points = shape.map(([x, y]) => `${x * 20},${y * 20}`).join(' ');
            expect(outlines(stones[i][1])).toEqual([points]);
            expect(outlines(shadows[i][1])).toEqual([points]);
        });
        const areas = outlines(svg).map(area).sort((a, b) => a - b);
        if (mode === 'stillfall') {
            // The puzzle has three fixed platforms plus the I and its shadow.
            expect(areas).toEqual([2, 3, 4, 4, 6]);
        } else {
            const count = views.reduce((sum, view) => sum + view.rows.join('').replaceAll('.', '').length / 4, 0);
            expect(areas).toEqual(Array(count + 2 * views.length).fill(4));
        }
    });

    it.each(Object.keys(MENU_POSITIONS))('shows a reachable landing in %s', (mode) => {
        const svg = landingIllustration(mode);
        expect(svg).toContain('aria-hidden="true"');
        expect(svg).not.toContain('undefined');
        expect(svg.match(/class="landing__stone"/g)).toHaveLength(MENU_POSITIONS[mode].length);
        for (const view of MENU_POSITIONS[mode]) {
            for (const row of view.rows) {
                expect(row).toHaveLength(10);
                expect(row).toContain('.');
            }
            const occupied = (x, y) => y >= 16 || (view.rows[15 - y]?.[x] ?? '.') !== '.';
            const piece = cells(view);
            expect(piece).toHaveLength(4);
            for (const [x, y] of piece) {
                expect(x).toBeGreaterThanOrEqual(0);
                expect(x).toBeLessThan(10);
                for (let h = y; h >= 2; h--) expect(occupied(x, h)).toBe(false);
            }
            expect(piece.some(([x, y]) => occupied(x, y + 1))).toBe(true);
        }
    });

    it('clears two lines and completes a third when the two sides fall', () => {
        const [view] = MENU_POSITIONS.single;
        const rows = view.rows.map((row) => [...row]);
        for (const [x, y] of cells(view)) rows[15 - y][x] = '*';
        expect(rows.filter((row) => !row.includes('.'))).toEqual([rows[1], rows[2]]);
        rows[0].forEach((cell, x) => expect(rows[3][x] === '.').toBe(cell !== '.'));
    });

    it.each(['odyssey', 'serenity', 'sukha', 'unknown'])('leaves %s free of a well', (mode) => {
        expect(landingIllustration(mode)).toBe('');
    });
});

describe('Odyssey route', () => {
    it('marks the active chapter and counts only saved orbs still in the registry', () => {
        const chapters = [{ id: 1, levels: [1, 2] }, { id: 2, levels: [3] }];
        const svg = chapterRoute(chapters, 2, { currentLevel: 3, completedIds: new Set([1, 2, 99]) });
        expect(svg).toContain('Chapter 2 of 2. 2 of 3 orbs cleared.');
        expect(svg.match(/<circle cx=/g)).toHaveLength(3);
        expect(svg.match(/r="4.2"/g)).toHaveLength(1);
        expect(svg.match(/fill="#87f1de" stroke-width/g)).toHaveLength(2);
    });
});
