import { expect, it } from 'vitest';
import { borderlessBounds, listDisplays } from '../../electron/display-geometry.js';

const primary = {
    id: 44,
    workArea: { x: 70, y: 32, width: 1850, height: 1048 },
    displayFrequency: 144,
    scaleFactor: 2,
};
const other = { id: 48, workArea: { x: -1366, y: 0, width: 1366, height: 768 } };
const desktop = {
    getPrimaryDisplay: () => ({ ...primary }),
    getAllDisplays: () => [other, primary],
};

it('resolves the primary by id regardless of enumeration order', () => {
    const displays = listDisplays(desktop);
    expect(displays.map(({ id }) => id)).toEqual([44, 48]);
    expect(displays[0]).toMatchObject(primary);
    expect(displays[1]).toMatchObject(other);
});

it('uses the work area origin at native and custom sizes without doubling high DPI coordinates', () => {
    expect(borderlessBounds(desktop)).toEqual(primary.workArea);
    expect(borderlessBounds(desktop, { width: 1024, height: 768 })).toEqual({
        x: 70, y: 32, width: 1024, height: 768,
    });
    expect(borderlessBounds({ getPrimaryDisplay: () => other })).toEqual(other.workArea);
});
