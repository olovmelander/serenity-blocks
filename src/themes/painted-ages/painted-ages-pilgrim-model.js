/**
 * Painted Ages — the pilgrims' models: reading `assets/pilgrims.glb` and laying the people a
 * tier draws out in one set of vertex arrays.
 *
 * The file is written by scripts/blender/painted_ages_pilgrims.py: twelve people, each modelled
 * and dressed in Blender, near (about 7,500 vertices) and far (about 2,000), quantised, with the
 * rig's measures and the colourways beside the near mesh. It is the theme's own layout on glTF's
 * container, so this module reads it itself. No three.js: plain arrays.
 */
import { Rig } from './painted-ages-pilgrim-body.js';
import { hexToLinear } from './painted-ages-core.js';

export const PILGRIMS_URL = new URL('./assets/pilgrims.glb', import.meta.url).href;

/** The box every figure's positions are laid out in: its middle and half its edge (metres). */
export const FIGURE_BOX = Object.freeze({
    x: 0, y: 1.05, z: 0, half: 1.5,
});
/** The palette slot of oiled paper: a parasol the sun shows through, or a lantern that burns after dark. */
export const PAPER_SLOT = 12;
/** What a paper vertex says it is (its normal's fourth byte; 0: not paper). */
const PAPER = Object.freeze({ parasol: 64, lantern: 127 });
/** What a vertex's shade is stored against (so a lit fold can be brighter than its cloth). */
const SHADE_ONE = 160;

/** The people in a pilgrims file: name → { rig, palettes, near, far }. */
export function readPilgrims(buffer) {
    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb file');
    const size = view.getUint32(12, true);
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
    const start = 28 + size;
    const people = new Map();
    const read = (index, Type, items) => {
        const accessor = doc.accessors[index];
        const span = doc.bufferViews[accessor.bufferView];
        return new Type(buffer, start + (span.byteOffset || 0), accessor.count * items);
    };
    for (const node of doc.nodes) {
        if (node.mesh === undefined) continue;
        const [name, detail] = node.name.split('.');
        const primitive = doc.meshes[node.mesh].primitives[0];
        const at = primitive.attributes;
        const part = {
            vertices: doc.accessors[at.POSITION].count,
            scale: node.scale,
            move: node.translation,
            position: read(at.POSITION, Int16Array, 4),
            normal: read(at.NORMAL, Int8Array, 4),
            joints: read(at.JOINTS_0, Uint8Array, 4),
            weights: read(at.WEIGHTS_0, Uint8Array, 4),
            // Palette slot, shade, how much sky the point sees.
            paint: read(at._PAINT, Uint8Array, 4),
            index: read(primitive.indices, Uint16Array, 1),
        };
        if (!people.has(name)) people.set(name, {});
        const person = people.get(name);
        person[detail] = part;
        if (node.extras) {
            person.rig = new Rig(name, node.extras);
            person.palettes = node.extras.palettes;
        }
    }
    return people;
}

/**
 * Read the file. Never rejects (an abort does): without it the walk is simply empty.
 * @returns {Promise<Map | null>}
 */
export async function loadPilgrims({ signal, url = PILGRIMS_URL } = {}) {
    if (typeof fetch !== 'function' || typeof document === 'undefined') return null;
    try {
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error(`pilgrims request failed: ${response.status}`);
        return readPilgrims(await response.arrayBuffer());
    } catch (error) {
        if (signal?.aborted) throw error;
        console.warn('[Painted Ages] the pilgrims are unavailable, the walk stays empty:', error?.message || error);
        return null;
    }
}

/**
 * The people of `rows` ({ name, colour }) in one set of arrays, as steps (a person's detail a
 * step). A row's number rides in its positions' fourth component; its colours are baked in from
 * its colourway: the square root of the linear colour, the fold's shade in it, and in alpha how
 * much of the sky the point sees. `pieces[row]` are its two index lists, near and far.
 */
export function* layPilgrimsSteps(people, rows) {
    let total = 0;
    for (const row of rows) {
        const person = people.get(row.name);
        total += person.near.vertices + person.far.vertices;
    }
    const position = new Int16Array(total * 4);
    const normal = new Int8Array(total * 4);
    const joints = new Uint8Array(total * 4);
    const weights = new Uint8Array(total * 4);
    const colour = new Uint8Array(total * 4);
    const pieces = [];
    const box = [FIGURE_BOX.x, FIGURE_BOX.y, FIGURE_BOX.z];
    let base = 0;
    for (let r = 0; r < rows.length; r++) {
        const person = people.get(rows[r].name);
        const palette = person.palettes[rows[r].colour % person.palettes.length].map((c) => hexToLinear(c));
        const paper = person.rig.traits.lantern ? PAPER.lantern : PAPER.parasol;
        const piece = {};
        for (const detail of ['near', 'far']) {
            const part = person[detail];
            const { paint } = part;
            for (let i = 0; i < part.vertices; i++) {
                const o = i * 4;
                const to = (base + i) * 4;
                for (let c = 0; c < 3; c++) {
                    const metres = (part.position[o + c] / 32767) * part.scale[c] + part.move[c];
                    position[to + c] = Math.round(((metres - box[c]) / FIGURE_BOX.half) * 32767);
                    normal[to + c] = part.normal[o + c];
                }
                position[to + 3] = r;
                const slot = paint[o];
                normal[to + 3] = slot === PAPER_SLOT ? paper : 0;
                const ink = palette[slot] || palette[0];
                const shade = paint[o + 1] / SHADE_ONE;
                for (let c = 0; c < 3; c++) colour[to + c] = Math.round(Math.sqrt(Math.min(1, ink[c] * shade)) * 255);
                colour[to + 3] = paint[o + 2];
            }
            joints.set(part.joints, base * 4);
            weights.set(part.weights, base * 4);
            const index = new Uint32Array(part.index.length);
            for (let i = 0; i < index.length; i++) index[i] = part.index[i] + base;
            piece[detail] = index;
            base += part.vertices;
            yield rows[r].name;
        }
        pieces.push(piece);
    }
    return {
        rows, vertices: total, position, normal, joints, weights, colour, pieces,
    };
}
