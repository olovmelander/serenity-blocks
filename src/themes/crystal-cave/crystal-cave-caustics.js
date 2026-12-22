/**
 * Patterns of refracted light in the mist beside each bank. A stroke carries its two
 * ends in bank-width units, its offset around the spectrum, its width and its delay.
 * Both banks read the same cuts from their own edge of the board outward.
 */
import * as THREE from 'three/webgpu';
import {
    abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, exp, float, int,
    length, max, mix, positionGeometry, sin, smoothstep, step, uniformArray, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';

const cut = (x, y, endX, endY, hue, width, delay = 0) => [x, y, endX, endY, hue, width, delay];

// Two edges of light bound a hollow needle. The second edge grows from the bright
// shoulder after the first leaves it, so an entire facet never blinks into existence.
function needle(x, y, tipX, tipY, shoulder, hue, delay) {
    const neckX = x + (tipX - x) * 0.44;
    const neckY = y + (tipY - y) * 0.44 + shoulder;
    return [
        cut(x, y, tipX, tipY, hue, 0.76, delay),
        cut(x, y, neckX, neckY, hue + 0.065, 0.43, delay + 0.035),
        cut(neckX, neckY, tipX, tipY, hue + 0.105, 0.54, delay + 0.16),
    ];
}

/** Two translucent cleavages meet along the ridge. Their shoulders sit across the
 * growth axis, which gives even an upright crystal a lit face and a narrow return. */
function prism(x, y, tipX, tipY, width, hue, delay, light) {
    const dx = tipX - x;
    const dy = tipY - y;
    const inv = width / Math.hypot(dx, dy);
    const leftX = x + dx * 0.59 - dy * inv;
    const leftY = y + dy * 0.59 + dx * inv;
    const rightX = x + dx * 0.48 + dy * inv * 0.58;
    const rightY = y + dy * 0.48 - dx * inv * 0.58;
    return [
        [...cut(x, y, tipX, tipY, hue + 0.045, 1, delay + 0.035), leftX, leftY, light],
        [...cut(x, y, tipX, tipY, hue - 0.055, 1, delay + 0.065), rightX, rightY, light * 0.32],
        cut(x, y, tipX, tipY, hue, 0.56, delay),
        cut(x, y, leftX, leftY, hue + 0.065, 0.27, delay + 0.055),
        cut(leftX, leftY, tipX, tipY, hue + 0.09, 0.43, delay + 0.19),
        cut(rightX, rightY, tipX, tipY, hue - 0.045, 0.29, delay + 0.22),
    ];
}

// The flying spear, crossing pair, trident and four-feather wing build out
// from the lock. Stagger the strokes so the eye can follow the construction.
const single = [
    cut(0, 0, 0.81, 0.015, 0, 0.94),
    ...prism(0.52, 0.01, 1, 0.024, 0.078, 0.045, 0.095, 0.86),
];
const double = [
    ...prism(0, 0.09, 0.92, -0.084, -0.075, 0.13, 0, 0.62),
    ...prism(0, -0.07, 0.89, 0.23, 0.084, -0.09, 0.085, 0.7),
    ...needle(0.24, 0.012, 0.71, 0.27, 0.04, -0.14, 0.19),
];
const triple = [
    cut(0, 0, 0.48, 0, 0, 0.81),
    ...prism(0.41, 0, 0.18, 0.43, 0.082, -0.16, 0.11, 0.68),
    ...prism(0.41, 0, 0.54, 0.68, 0.113, 0, 0.03, 0.91),
    ...prism(0.41, 0, 0.98, 0.29, -0.093, 0.16, 0.17, 0.79),
    ...needle(0.42, 0, 0.92, 0.02, -0.08, 0.20, 0.2),
];
const quad = [
    ...prism(0, 0, 0.54, 0.93, 0.083, -0.23, 0.17, 0.67),
    ...prism(0, 0, 0.84, 0.78, 0.108, -0.12, 0.09, 0.87),
    ...prism(0, 0, 1.03, 0.55, 0.097, 0, 0.025, 0.96),
    ...prism(0, 0, 0.97, 0.22, 0.081, 0.11, 0, 0.76),
    ...needle(0.04, 0, 0.69, -0.05, -0.067, 0.19, 0.23),
    ...needle(0.02, 0.02, 0.26, 0.76, 0.08, -0.28, 0.30),
];

// Short and long points meet around a dark jewel at the centre.
function rosette(petals, radius, centreY, stepDelay) {
    const cuts = [];
    for (let i = 0; i < petals; i += 1) {
        const angle = (i / petals) * Math.PI * 2;
        const x = Math.sin(angle);
        const y = Math.cos(angle);
        const reach = i % 2 ? radius * 0.67 : radius;
        const delay = Math.min(i, petals - i) * stepDelay;
        cuts.push(...prism(
            0.5 + x * 0.064,
            centreY + y * 0.064,
            0.5 + x * reach,
            centreY + y * reach,
            reach * 0.178,
            i / petals,
            delay,
            i % 2 ? 0.68 : 1,
        ));
    }
    return cuts;
}
const crown = rosette(12, 0.48, 0.5, 0.056);
const spin = rosette(5, 0.46, 0, 0.035);
const mini = rosette(3, 0.43, 0, 0.02);
const drop = [
    ...prism(0.064, 1, 0.064, 0.015, 0.042, 0, 0, 0.63),
    ...needle(0.064, 0, 0.41, 0.14, 0.047, 0.1, 0.15),
    ...needle(0.064, 0, 0.29, -0.052, -0.046, -0.055, 0.21),
];
const skyfall = [
    ...prism(0.76, 1.05, 0.24, 0.14, 0.052, -0.065, 0, 0.83),
    ...prism(0.95, 0.91, 0.44, 0, 0.064, 0.04, 0.2, 0.96),
    ...needle(0.45, 0.09, 0.83, 0.15, 0.039, 0.12, 0.36),
    ...needle(0.24, 0.14, 0.04, 0.22, 0.046, -0.11, 0.29),
];
const chimes = [];
const farewell = [];
for (let i = 0; i < 5; i += 1) {
    const x = 0.12 + i * 0.19;
    const y = Math.sin(i * 0.83) * 0.43 + 0.15;
    chimes.push(
        ...prism(x, y, x, y + 0.32, 0.071, i / 5, i * 0.21, 0.86),
        cut(x, y - 0.3, x, y, i / 5, 0.39, i * 0.21),
    );
    farewell.push(...prism(x, y + 0.31, x - 0.05, y + 0.1, 0.046, i * 0.027, i * 0.098, 0.42));
}

const CAVE_CAUSTICS = Object.freeze({
    single, double, triple, quad, crown, drop, spin, mini, skyfall, chimes, farewell,
});
// Direction of travel in bank units per second, rotation and pivot height.
const TRAVEL = {
    single: [0.20, 0.012, 0, 0],
    double: [0.095, 0.04, 0, 0],
    quad: [0, 0.09, 0, 0],
    crown: [0, 0.075, 0.48, 0.5],
    spin: [0, 0, 2.45, 0],
    mini: [0, 0, 1.6, 0],
    skyfall: [0, -0.13, 0, 0],
    chimes: [0, 0.23, 0, 0],
    farewell: [0, -0.32, 0, 0],
};
export const CLEAR_CAUSTIC = Object.freeze(['single', 'single', 'double', 'triple', 'quad']);
const CAUSTIC_STROKES = Math.max(...Object.values(CAVE_CAUSTICS).map((strokes) => strokes.length));
const DECAY = 1.48;
const PRIORITY = Object.freeze({
    single: 1,
    double: 1.1,
    triple: 1.2,
    quad: 1.55,
    crown: 5,
    drop: 0.6,
    spin: 1.6,
    mini: 0.9,
    skyfall: 1.8,
    chimes: 2,
    farewell: 1,
});

/** Each copy holds one composition of optical edges. Birth and reach are per composition;
 * only a strike changes the instance data. Between events the strips collapse to zero area. */
export function createCaveCaustics({
    time, motion, flashScale, count, quadGeometry, additive,
}) {
    const place = Array.from({ length: count }, () => new THREE.Vector4(0, 0, 0, -100));
    const look = Array.from({ length: count }, () => new THREE.Vector4());
    const travel = Array.from({ length: count }, () => new THREE.Vector4());
    const priorities = new Float32Array(count);
    const ids = Float32Array.from({ length: count * CAUSTIC_STROKES }, (_, i) => Math.floor(i / CAUSTIC_STROKES));
    const { geometry, attributes } = quadGeometry(ids.length, {
        iFan: { array: ids, size: 1 },
        iCut: { array: new Float32Array(ids.length * 4), size: 4, dynamic: true },
        iEdge: { array: new Float32Array(ids.length * 4), size: 4, dynamic: true },
        iFacet: { array: new Float32Array(ids.length * 3), size: 3, dynamic: true },
    });
    const id = int(attribute('iFan', 'float').add(0.5));
    const birth = uniformArray(place, 'vec4').element(id);
    const style = uniformArray(look, 'vec4').element(id); // signed span, height, strength, hue
    const path = uniformArray(travel, 'vec4').element(id);
    const line = attribute('iCut', 'vec4');
    const edge = attribute('iEdge', 'vec4'); // hue, width, delay, duration
    const facet = attribute('iFacet', 'vec3'); // shoulder in bank coordinates and light carried
    const isFace = step(0.001, facet.z);
    const elapsed = time.sub(birth.w).sub(edge.z);
    const age = clamp(elapsed, 0, 3);
    const live = step(0, elapsed).mul(step(elapsed, edge.w)).mul(step(0.01, edge.y));
    const head = smoothstep(0, 0.31, age).mul(live);
    const tail = smoothstep(edge.w.mul(0.52), max(edge.w, 0.01), age);
    const along = mix(tail, head, positionGeometry.x.add(0.5));
    const scale = style.xy;
    const vector = line.zw.sub(line.xy).mul(scale);
    const normal = vec2(vector.y.negate(), vector.x).div(max(length(vector), 0.001));
    const width = edge.y.mul(0.46).mul(clamp(abs(style.x).mul(0.095), 0.4, 1.4)).mul(live);
    const edgePoint = mix(line.xy, line.zw, along).mul(scale)
        .add(normal.mul(positionGeometry.y.mul(width)));
    const outer = mix(line.zw, facet.xy, uv().y);
    const facePoint = mix(line.xy, outer, along.mul(live)).mul(scale);
    // Move the entire composition on a shared clock, independent of stroke
    // birth. Otherwise the facets tear apart as the rosette turns.
    const pivot = vec2(0.5, path.w).mul(scale);
    const delta = mix(edgePoint, facePoint, isFace).sub(pivot);
    const seconds = clamp(time.sub(birth.w), 0, 3).mul(motion);
    const angle = seconds.mul(path.z);
    const pos = delta.mul(cos(angle)).add(vec2(delta.y.negate(), delta.x).mul(sin(angle)))
        .add(pivot).add(scale.mul(path.xy).mul(seconds));
    const root = cameraViewMatrix.mul(vec4(birth.xyz, 1));
    const material = additive('Crystal Cave — split caustic');
    material.side = THREE.DoubleSide;
    material.vertexNode = cameraProjectionMatrix.mul(vec4(root.xyz.add(vec3(pos, 0)), 1));
    const across = uv().y.sub(0.5).mul(2);
    const fade = varying(style.z.mul(smoothstep(0, 0.11, age)).mul(exp(age.mul(-DECAY)))
        .mul(flashScale.mul(0.62).add(0.38)).mul(live));
    const band = varying(style.w.add(edge.x));
    // A hair of white where light meets the facet, with separated wavelengths outside it.
    const rgb = cos(vec3(0, -0.333, 0.333).add(band).add(across.mul(0.12)).mul(Math.PI * 2)).mul(0.5).add(0.5);
    const taper = uv().x.mul(float(1).sub(uv().x)).mul(2.1).add(0.47);
    const lateral = across.div(taper);
    const core = exp(lateral.pow2().mul(-28));
    const body = exp(lateral.pow2().mul(-3.5));
    const tip = smoothstep(0.81, 0.99, uv().x).mul(float(1).sub(varying(head)).add(0.22));
    const glint = exp(uv().x.sub(varying(age).mul(1.34)).pow2().mul(-103));
    const planeLight = varying(facet.z).mul(uv().x.mul(0.43).add(uv().y.mul(0.15)).add(0.49).add(glint.mul(0.65)));
    // (squared: a plain cosine rainbow is half white, and laid over a lit crystal its planes were milk)
    const pure = rgb.mul(rgb);
    material.colorNode = mix(pure, vec3(1), core.mul(0.2).mul(float(1).sub(varying(isFace)))).mul(2.1);
    material.opacityNode = mix(body.mul(0.46).add(core).mul(tip.add(1)), planeLight.mul(0.76), varying(isFace)).mul(fade);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Crystal Cave — prismatic fans';
    mesh.frustumCulled = false;

    let cursor = 0;
    return {
        mesh,
        fire(origin, side, pattern, span, height, strength, now, hue) {
            const priority = PRIORITY[pattern];
            let weakest = Infinity;
            let slot = cursor;
            for (let offset = 0; offset < count; offset += 1) {
                const index = (offset + cursor) % count;
                const left = priorities[index] * Math.exp(-DECAY * Math.max(0, now - place[index].w));
                if (left < weakest) {
                    slot = index;
                    weakest = left;
                }
            }
            if (weakest > priority) return false;
            cursor = (slot + 1) % count;
            place[slot].set(origin.x, origin.y, origin.z, now);
            look[slot].set(side * span, height, strength, hue);
            const route = TRAVEL[pattern];
            if (route) travel[slot].set(route[0], route[1], route[2] * side, route[3]);
            else travel[slot].set(0, 0, 0, 0);
            priorities[slot] = priority;
            const cuts = CAVE_CAUSTICS[pattern];
            const start = slot * CAUSTIC_STROKES;
            const duration = pattern === 'crown' ? 2.45 : 1.32;
            for (let i = 0; i < CAUSTIC_STROKES; i += 1) {
                const stroke = cuts[i];
                if (stroke) {
                    attributes.iCut.setXYZW(start + i, stroke[0], stroke[1], stroke[2], stroke[3]);
                    attributes.iEdge.setXYZW(start + i, stroke[4], stroke[5], stroke[6], duration);
                    attributes.iFacet.setXYZ(start + i, stroke[7] ?? 0, stroke[8] ?? 0, stroke[9] ?? 0);
                } else {
                    attributes.iEdge.setXYZW(start + i, 0, 0, 0, 1);
                    attributes.iFacet.setXYZ(start + i, 0, 0, 0);
                }
            }
            attributes.iCut.needsUpdate = true;
            attributes.iEdge.needsUpdate = true;
            attributes.iFacet.needsUpdate = true;
            return true;
        },
        reset() {
            cursor = 0;
            priorities.fill(0);
            place.forEach((p) => p.set(0, 0, 0, -100));
        },
    };
}
