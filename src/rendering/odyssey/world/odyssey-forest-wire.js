// @ts-check
/**
 * @fileoverview The zoned forest as arrays, for the two trips it makes whole: from the bake's
 * Worker to the page, and into and out of the copy kept across launches.
 *
 * WHY. The forest's scatter is 23,798 placements on High, each an object of 27 fields with three
 * small arrays. A message and an IndexedDB record are both structured clones, and a clone
 * rebuilds every one of those 95,000 objects on the thread that receives it: 55-76 ms of the
 * page's thread to read the kept copy, where the 42 MB of typed arrays beside them take 15 ms
 * (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md §14, step 6). As columns the placements are a few typed
 * arrays (5.6 MB), which a message hands over and a record's read copies in 8 ms, and the page
 * makes the objects itself in 3.5 ms.
 *
 * THE ROUND TRIP IS EXACT OR IT IS NOT TAKEN. {@link packZonedForest} learns the placements'
 * fields from the placements themselves (their names, their order, which are missing from some),
 * so a field added to the scatter travels without a change here. Numbers ride in Float64Array,
 * which holds every JavaScript number as it is. A value it has no column for (a nested object, a
 * null, a field whose kind changes between placements) makes it return null, and the caller
 * sends the forest as it always was.
 */

const WIRE_VERSION = 1;
/** The longest array of numbers a field may hold and still be a column (a colour is three). */
const MAX_TUPLE = 16;

/** @typedef {'number'|'string'|'boolean'|'numbers'} ColumnKind */
/**
 * @typedef {object} WireColumn
 * @property {string} key
 * @property {ColumnKind} kind
 * @property {number} width numbers a placement holds in this field (1 but for 'numbers')
 * @property {Float64Array|Uint32Array|Uint8Array} data
 * @property {string[]} [table] a string column's distinct values; `data` indexes it
 * @property {Uint8Array} [present] for a field some placements lack: 1 where it is set
 */

/** @param {unknown} value @returns {{kind: ColumnKind, width: number}|null} */
function kindOf(value) {
    if (typeof value === 'number') return { kind: 'number', width: 1 };
    if (typeof value === 'string') return { kind: 'string', width: 1 };
    if (typeof value === 'boolean') return { kind: 'boolean', width: 1 };
    if (Array.isArray(value) && value.length > 0 && value.length <= MAX_TUPLE
        && value.every((entry) => typeof entry === 'number')) return { kind: 'numbers', width: value.length };
    return null;
}

/**
 * The fields of `records`, in the order every record lists them, or null when the records do not
 * agree on one order or hold a value no column takes. A field first met in a later record must
 * follow every field met before it (the scatter's are at the end); one in the middle is refused,
 * not guessed at.
 * @param {object[]} records
 * @returns {{key: string, kind: ColumnKind, width: number, optional: boolean}[]|null}
 */
function learnFields(records) {
    /** @type {{key: string, kind: ColumnKind, width: number, optional: boolean, seen: number}[]} */
    const fields = [];
    const at = new Map();
    for (let i = 0; i < records.length; i += 1) {
        const record = records[i];
        if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
        let last = -1;
        const keys = Object.keys(record);
        for (let k = 0; k < keys.length; k += 1) {
            const key = keys[k];
            const kind = kindOf(record[key]);
            if (!kind) return null;
            let index = at.get(key);
            if (index === undefined) {
                index = fields.length;
                at.set(key, index);
                fields.push({
                    key, ...kind, optional: i > 0, seen: 0,
                });
            }
            const field = fields[index];
            // One order for all, and one kind a field: anything else is not a table.
            if (index <= last || field.kind !== kind.kind || field.width !== kind.width) return null;
            last = index;
            field.seen += 1;
        }
    }
    return fields.map(({ seen, ...field }) => ({ ...field, optional: field.optional || seen !== records.length }));
}

/**
 * @param {object[]} records
 * @returns {WireColumn[]|null}
 */
function packRecords(records) {
    const fields = learnFields(records);
    if (!fields) return null;
    const count = records.length;
    return fields.map(({
        key, kind, width, optional,
    }) => {
        const present = optional ? new Uint8Array(count) : undefined;
        /** @type {WireColumn} */
        const column = {
            key, kind, width, data: new Uint8Array(0),
        };
        if (present) column.present = present;
        if (kind === 'number' || kind === 'numbers') {
            const data = new Float64Array(count * width);
            for (let i = 0; i < count; i += 1) {
                const value = records[i][key];
                if (value === undefined) continue;
                if (present) present[i] = 1;
                if (kind === 'number') data[i] = value;
                else for (let k = 0; k < width; k += 1) data[i * width + k] = value[k];
            }
            column.data = data;
        } else if (kind === 'string') {
            const data = new Uint32Array(count);
            const table = [];
            const indexOf = new Map();
            for (let i = 0; i < count; i += 1) {
                const value = records[i][key];
                if (value === undefined) continue;
                if (present) present[i] = 1;
                let index = indexOf.get(value);
                if (index === undefined) {
                    index = table.length;
                    indexOf.set(value, index);
                    table.push(value);
                }
                data[i] = index;
            }
            column.data = data;
            column.table = table;
        } else {
            const data = new Uint8Array(count);
            for (let i = 0; i < count; i += 1) {
                const value = records[i][key];
                if (value === undefined) continue;
                if (present) present[i] = 1;
                data[i] = value ? 1 : 0;
            }
            column.data = data;
        }
        return column;
    });
}

/**
 * One placement's value in a column.
 * @param {WireColumn} column
 * @param {number} i
 */
function valueAt(column, i) {
    const { data } = column;
    if (column.kind === 'number') return data[i];
    if (column.kind === 'string') return /** @type {string[]} */ (column.table)[data[i]];
    if (column.kind === 'boolean') return data[i] === 1;
    const { width } = column;
    const from = i * width;
    if (width === 3) return [data[from], data[from + 1], data[from + 2]];
    const tuple = new Array(width);
    for (let k = 0; k < width; k += 1) tuple[k] = data[from + k];
    return tuple;
}

/**
 * The fields every placement has, in the order `plant` writes them (odyssey-forest-scatter.js):
 * the shape {@link unpackPlacements} makes in one step. A placement's other fields (`framing`,
 * `fleck`, whatever is added after these) are ones only some trees have, and need no entry here.
 * A change to the fields all trees share does: until then the forest still arrives whole, by the
 * slower loop, and tests/unit/odyssey-forest-wire.test.js fails to say so.
 * @type {ReadonlyArray<readonly [string, ColumnKind]>}
 */
const PLACEMENT_FIELDS = [
    ['x', 'number'], ['y', 'number'], ['z', 'number'], ['specimen', 'number'],
    ['id', 'string'], ['speciesId', 'string'], ['stageId', 'string'], ['role', 'string'], ['wood', 'string'],
    ['lod', 'string'],
    ['dRail', 'number'], ['dEye', 'number'], ['scale', 'number'], ['scaleY', 'number'], ['crownR', 'number'],
    ['height', 'number'], ['skirt', 'number'], ['rot', 'number'], ['leanX', 'number'], ['leanZ', 'number'],
    ['phase', 'number'],
    ['crown', 'numbers'], ['shade', 'numbers'], ['trunk', 'numbers'],
    ['shadeTop', 'number'], ['open', 'number'],
];

/**
 * Whether these columns are a placement's: every shared field of {@link PLACEMENT_FIELDS} first,
 * in its order and of its kind, then only fields some records lack.
 * @param {WireColumn[]} columns
 * @returns {boolean}
 */
function arePlacementColumns(columns) {
    if (columns.length < PLACEMENT_FIELDS.length) return false;
    return columns.every((column, index) => {
        if (index >= PLACEMENT_FIELDS.length) return !!column.present;
        const [key, kind] = PLACEMENT_FIELDS[index];
        return !column.present && column.key === key && column.kind === kind
            && column.width === (kind === 'numbers' ? 3 : 1);
    });
}

/**
 * The placements, each written as one object with all its shared fields. WHY BY NAME. A load
 * unpacks the forest once, before the engine has optimised anything, and what that costs is how
 * the objects are made: 3.5 ms for the 23,798 of High written like this, 22 ms when the same
 * fields are added one at a time to an empty object under names read from the columns (the loop
 * below), 59-85 ms when the browser's clone makes them (measured 2026-12-11, each on a page that
 * had never run it). So the scatter's own fields are spelled out, and the loop keeps everything
 * else exact.
 * @param {WireColumn[]} columns placement columns ({@link arePlacementColumns})
 * @param {number} count
 * @returns {object[]}
 */
function unpackPlacements(columns, count) {
    const [
        x, y, z, specimen, id, speciesId, stageId, role, wood, lod, dRail, dEye, scale, scaleY, crownR, height,
        skirt, rot, leanX, leanZ, phase, crown, shade, trunk, shadeTop, open,
    ] = columns.map((column) => column.data);
    const [ids, speciesIds, stageIds, roles, woods, lods] = /** @type {string[][]} */ (
        columns.slice(4, 10).map((column) => column.table));
    const some = columns.slice(PLACEMENT_FIELDS.length);
    const records = new Array(count);
    for (let i = 0; i < count; i += 1) {
        const c = i * 3;
        /** @type {Record<string, unknown>} */
        const record = {
            x: x[i],
            y: y[i],
            z: z[i],
            specimen: specimen[i],
            id: ids[id[i]],
            speciesId: speciesIds[speciesId[i]],
            stageId: stageIds[stageId[i]],
            role: roles[role[i]],
            wood: woods[wood[i]],
            lod: lods[lod[i]],
            dRail: dRail[i],
            dEye: dEye[i],
            scale: scale[i],
            scaleY: scaleY[i],
            crownR: crownR[i],
            height: height[i],
            skirt: skirt[i],
            rot: rot[i],
            leanX: leanX[i],
            leanZ: leanZ[i],
            phase: phase[i],
            crown: [crown[c], crown[c + 1], crown[c + 2]],
            shade: [shade[c], shade[c + 1], shade[c + 2]],
            trunk: [trunk[c], trunk[c + 1], trunk[c + 2]],
            shadeTop: shadeTop[i],
            open: open[i],
        };
        for (let s = 0; s < some.length; s += 1) {
            const column = some[s];
            if (/** @type {Uint8Array} */ (column.present)[i] === 1) record[column.key] = valueAt(column, i);
        }
        records[i] = record;
    }
    return records;
}

/**
 * The records the columns were made from: a placement's by name, any other table's field by
 * field in the columns' order (which is the order the records listed them in).
 * @param {WireColumn[]} columns
 * @param {number} count
 * @returns {object[]}
 */
function unpackRecords(columns, count) {
    if (arePlacementColumns(columns)) return unpackPlacements(columns, count);
    const records = new Array(count);
    for (let i = 0; i < count; i += 1) {
        /** @type {Record<string, unknown>} */
        const record = {};
        for (let c = 0; c < columns.length; c += 1) {
            const column = columns[c];
            if (column.present && column.present[i] === 0) continue;
            record[column.key] = valueAt(column, i);
        }
        records[i] = record;
    }
    return records;
}

/**
 * The zoned forest as columns, or null when it cannot be carried exactly (the caller then sends
 * the forest itself). The forest's other parts (its floor, its shade, its counts) ride as they
 * are: they are typed arrays and a few small objects already.
 * @param {any} zoned what `scatterZonedForest` returns (with `shade` once it is baked)
 * @returns {object|null}
 */
export function packZonedForest(zoned) {
    if (!zoned || !Array.isArray(zoned.placements) || !(zoned.buckets instanceof Map)) return null;
    const { placements, buckets } = zoned;
    const columns = packRecords(placements);
    if (!columns) return null;
    const indexOf = new Map();
    for (let i = 0; i < placements.length; i += 1) indexOf.set(placements[i], i);
    const packedBuckets = [];
    for (const [mapKey, bucket] of buckets) {
        if (!bucket || !Array.isArray(bucket.items)) return null;
        const items = new Uint32Array(bucket.items.length);
        for (let k = 0; k < items.length; k += 1) {
            const index = indexOf.get(bucket.items[k]);
            if (index === undefined) return null; // a tree no placement is: not ours to carry
            items[k] = index;
        }
        const order = Object.keys(bucket);
        /** @type {Record<string, unknown>} */
        const fields = {};
        order.forEach((key) => { if (key !== 'items') fields[key] = bucket[key]; });
        packedBuckets.push({
            mapKey, fields, order, items,
        });
    }
    /** @type {Record<string, unknown>} */
    const rest = {};
    const order = Object.keys(zoned);
    order.forEach((key) => { if (key !== 'placements' && key !== 'buckets') rest[key] = zoned[key]; });
    return {
        forestWire: WIRE_VERSION, count: placements.length, columns, buckets: packedBuckets, rest, order,
    };
}

/** The array a column of each kind keeps its values in. */
const COLUMN_DATA = {
    number: Float64Array, numbers: Float64Array, string: Uint32Array, boolean: Uint8Array,
};

/** @param {any} column @param {number} count @returns {boolean} whether it can be read back */
function isColumn(column, count) {
    const Data = COLUMN_DATA[/** @type {ColumnKind} */ (column?.kind)];
    return !!Data && typeof column.key === 'string' && Number.isInteger(column.width) && column.width >= 1
        && column.data instanceof Data && column.data.length === count * column.width
        && (column.kind !== 'string' || Array.isArray(column.table))
        && (column.present === undefined
            || (column.present instanceof Uint8Array && column.present.length === count));
}

/**
 * Whether `value` is what {@link packZonedForest} makes, whole enough to unpack: a kept copy
 * that fails this reads as no copy.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isPackedZonedForest(value) {
    const wire = /** @type {any} */ (value);
    return !!wire && wire.forestWire === WIRE_VERSION && Number.isInteger(wire.count) && wire.count >= 0
        && Array.isArray(wire.columns) && Array.isArray(wire.buckets) && Array.isArray(wire.order)
        && !!wire.rest && typeof wire.rest === 'object'
        && wire.columns.every((/** @type {any} */ column) => isColumn(column, wire.count))
        && wire.buckets.every((/** @type {any} */ bucket) => bucket?.items instanceof Uint32Array
            && Array.isArray(bucket.order) && !!bucket.fields && typeof bucket.fields === 'object');
}

/**
 * Whether a packed forest's placements are the shape the unpack writes in one step: what a test
 * asks of the real scatter, so a field added to every tree is noticed here too.
 * @param {any} wire
 * @returns {boolean}
 */
export function unpacksPlacementsByName(wire) {
    return isPackedZonedForest(wire) && arePlacementColumns(wire.columns);
}

/**
 * The forest a packed one was made from: the same placements in the same order with the same
 * fields, and the same buckets holding those very placements.
 * @param {any} wire
 * @returns {any}
 */
export function unpackZonedForest(wire) {
    const placements = unpackRecords(wire.columns, wire.count);
    const buckets = new Map();
    wire.buckets.forEach((/** @type {any} */ packed) => {
        const items = new Array(packed.items.length);
        for (let k = 0; k < items.length; k += 1) items[k] = placements[packed.items[k]];
        /** @type {Record<string, unknown>} */
        const bucket = {};
        packed.order.forEach((/** @type {string} */ key) => {
            bucket[key] = key === 'items' ? items : packed.fields[key];
        });
        buckets.set(packed.mapKey, bucket);
    });
    /** @type {Record<string, unknown>} */
    const zoned = {};
    wire.order.forEach((/** @type {string} */ key) => {
        if (key === 'placements') zoned.placements = placements;
        else if (key === 'buckets') zoned.buckets = buckets;
        else zoned[key] = wire.rest[key];
    });
    return zoned;
}

/**
 * The buffers a message should hand over with a packed forest instead of copying: its columns,
 * its buckets' lists, and the typed arrays its other parts hold one level down (the floor's and
 * the shade's data).
 * @param {any} wire
 * @returns {ArrayBuffer[]}
 */
export function packedForestBuffers(wire) {
    const buffers = new Set();
    const take = (/** @type {unknown} */ view) => {
        if (ArrayBuffer.isView(view) && view.buffer instanceof ArrayBuffer) buffers.add(view.buffer);
    };
    wire.columns.forEach((/** @type {any} */ column) => { take(column.data); take(column.present); });
    wire.buckets.forEach((/** @type {any} */ bucket) => take(bucket.items));
    Object.values(wire.rest).forEach((part) => {
        take(part);
        if (part && typeof part === 'object' && !ArrayBuffer.isView(part)) Object.values(part).forEach(take);
    });
    return [...buffers];
}
