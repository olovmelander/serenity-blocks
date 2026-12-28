const MAX_P2P_PACKET_BODY_BYTES = 64 * 1024;
/** Steam's legacy P2P refuses an unreliable packet larger than this (SendP2PPacket returns false). */
export const MAX_UNRELIABLE_P2P_BYTES = 1200;
const RELIABLE_SEND_TYPE = 2;
const RAW_SNAPSHOT_MAGIC = Uint8Array.of(0x53, 0x42, 0x53, 0x46); // "SBSF"
const utf8Decoder = new TextDecoder('utf-8');

/**
 * Drain a short burst in one IPC reply. Each read is already capped at
 * 64 KiB. Stop after crossing 32 KiB so even one last full-sized packet
 * keeps the reply below 96 KiB of wire data. Never read ahead to test
 * for more, as the next packet belongs to the next call.
 */
export function readP2PBatch(readOne) {
    const first = readOne();
    if (!first) return null;
    const packets = [first];
    let bytes = first.wireBytes;
    while (packets.length < 8 && bytes < 32 * 1024) {
        const packet = readOne();
        if (!packet) return { packets, more: false };
        packets.push(packet);
        bytes += packet.wireBytes;
    }
    return { packets, more: true };
}

/**
 * Convert renderer IPC payloads to the exact bytes passed to Steam P2P.
 * Protocol v1 sends JSON objects; the protocol-v2 snapshot lane sends byte
 * views. Preserve view offsets so a sliced frame never leaks adjacent bytes.
 *
 * @param {unknown} data
 * @returns {Buffer}
 */
export function encodeP2PPacketBody(data) {
    if (Buffer.isBuffer(data)) {
        return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    }
    if (data instanceof ArrayBuffer) {
        return Buffer.from(data);
    }
    if (ArrayBuffer.isView(data)) {
        return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    }
    if (typeof data === 'string') {
        return Buffer.from(data, 'utf8');
    }
    return Buffer.from(JSON.stringify(data), 'utf8');
}

/**
 * The Steam send type for a body of this size. An unreliable send over Steam's limit
 * is refused outright, so a big snapshot delta (a garbage storm, or four or more
 * players) never left this machine: send it reliable instead, which Steam fragments.
 *
 * @param {unknown} sendType 0 unreliable, 1 unreliable no-delay, 2 reliable, 3 buffered reliable
 * @param {number} byteLength
 * @returns {number}
 */
export function resolveP2PSendType(sendType, byteLength) {
    const type = Number.isInteger(sendType) ? Number(sendType) : RELIABLE_SEND_TYPE;
    const unreliable = type === 0 || type === 1;
    return unreliable && byteLength > MAX_UNRELIABLE_P2P_BYTES ? RELIABLE_SEND_TYPE : type;
}

/**
 * Classify bytes received from Steam without parsing the protocol-v2 frame.
 * Raw snapshot frames cross IPC as an owned Uint8Array; protocol-v1 JSON keeps
 * its legacy UTF-8 string shape. The core networking layer owns full frame and
 * JSON validation after sender/session admission.
 *
 * @param {ArrayBuffer|ArrayBufferView} data
 * @returns {Uint8Array|string}
 */
export function decodeP2PPacketBody(data) {
    const bytes = toBoundedByteView(data);
    if (!hasRawSnapshotMagic(bytes)) {
        return utf8Decoder.decode(bytes);
    }

    // Copy the exact view. Returning a Buffer (or its pooled backing store)
    // through IPC could expose bytes outside a sliced packet's bounds.
    const frame = new Uint8Array(bytes.byteLength);
    frame.set(bytes);
    return frame;
}

/**
 * @param {ArrayBuffer|ArrayBufferView} data
 * @returns {Uint8Array}
 */
function toBoundedByteView(data) {
    let bytes;
    if (data instanceof ArrayBuffer) {
        bytes = new Uint8Array(data);
    } else if (ArrayBuffer.isView(data)) {
        bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    } else {
        throw new TypeError('P2P packet body must be an ArrayBuffer or typed-array view');
    }

    if (bytes.byteLength > MAX_P2P_PACKET_BODY_BYTES) {
        throw new RangeError(`P2P packet body exceeds ${MAX_P2P_PACKET_BODY_BYTES} bytes`);
    }
    return bytes;
}

/**
 * @param {Uint8Array} bytes
 * @returns {boolean}
 */
function hasRawSnapshotMagic(bytes) {
    return bytes.byteLength >= RAW_SNAPSHOT_MAGIC.byteLength
        && RAW_SNAPSHOT_MAGIC.every((byte, index) => bytes[index] === byte);
}
