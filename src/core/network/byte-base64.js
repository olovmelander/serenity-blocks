// @ts-check

// Protocol v1, resync chunks and compressed Cloud records use standard padded
// Base64. Recent Chromium can convert the bytes without an intermediate
// binary string. Keep the same format in older browsers.
/** @param {Uint8Array} bytes @returns {string} */
export function encodeBytes(bytes) {
    if ('toBase64' in bytes && typeof bytes.toBase64 === 'function') return bytes.toBase64();
    const chunk = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}

/** @param {string} text @returns {Uint8Array<ArrayBuffer>} */
export function decodeBytes(text) {
    if ('fromBase64' in Uint8Array && typeof Uint8Array.fromBase64 === 'function') {
        return Uint8Array.fromBase64(text);
    }
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}
