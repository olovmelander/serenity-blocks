/**
 * Every theme icon is a 512 px disc on transparent ground (the Hub, the picker and the Odyssey's
 * passage palettes all assume it). Chromadelic Highway's came in as an opaque square (UI audit
 * 2026-11-30). Read straight from the PNG: its header, then the first row's corners.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const THEMES = path.resolve(__dirname, '../../src/themes');

/** Width, height, colour type and the first scanline (unfiltered: row 0 has no row above). */
function firstRow(file) {
    const png = readFileSync(file);
    let offset = 8;
    let header = null;
    const data = [];
    while (offset < png.length) {
        const length = png.readUInt32BE(offset);
        const type = png.toString('latin1', offset + 4, offset + 8);
        const body = png.subarray(offset + 8, offset + 8 + length);
        if (type === 'IHDR') {
            header = {
                width: body.readUInt32BE(0),
                height: body.readUInt32BE(4),
                depth: body[8],
                colorType: body[9],
                interlace: body[12],
            };
        } else if (type === 'IDAT') data.push(body);
        offset += 12 + length;
    }
    const channels = { 2: 3, 6: 4 }[header.colorType] || 0;
    const stride = header.width * channels;
    const raw = inflateSync(Buffer.concat(data)).subarray(0, stride + 1);
    const filter = raw[0];
    const row = Buffer.from(raw.subarray(1));
    for (let x = 0; x < stride; x++) {
        const left = x >= channels ? row[x - channels] : 0;
        // Up and Paeth see a zero row above; Average halves the left neighbour.
        if (filter === 1 || filter === 4) row[x] = (row[x] + left) & 0xff;
        else if (filter === 3) row[x] = (row[x] + (left >> 1)) & 0xff;
    }
    return { ...header, channels, row };
}

const icons = readdirSync(THEMES)
    .map((id) => [id, path.join(THEMES, id, `${id}-theme-icon.png`)])
    .filter(([, file]) => existsSync(file));

describe('theme icons', () => {
    it('finds every theme\'s icon', () => {
        expect(icons.length).toBeGreaterThanOrEqual(63);
    });

    it.each(icons)('%s is a 512 px disc on transparent ground', (id, file) => {
        const icon = firstRow(file);
        expect(icon.width, id).toBe(512);
        expect(icon.height, id).toBe(512);
        expect(icon.depth, id).toBe(8);
        expect(icon.interlace, id).toBe(0);
        expect(icon.colorType, `${id}: RGBA`).toBe(6);
        const alpha = (x) => icon.row[x * 4 + 3];
        expect(alpha(0), `${id}: top-left corner`).toBe(0);
        expect(alpha(511), `${id}: top-right corner`).toBe(0);
        expect(alpha(40), `${id}: off the disc`).toBe(0);
    });
});
