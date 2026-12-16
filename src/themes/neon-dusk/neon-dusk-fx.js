/**
 * Neon Dusk — gameplay and atmosphere FX: drifting neon pixel dust, burst pixels, the hologram
 * of each locked tetromino standing up out of the glass, and the pillar of light a hard drop
 * strikes out of it.
 *
 * Particle motion is analytic in the vertex stage. The two lock echoes share
 * eight changing vec4s with the same response on both
 * WebGPURenderer backends. Dust and burst pixels are instanced Sprites (THREE.Points would be one
 * pixel wide on WebGPU whatever the size node says); the piece holograms are an InstancedMesh
 * lying on the floor and riding its scroll.
 *
 * Additive materials write premultiplied colour with alpha 1 (AdditiveBlending is SrcAlpha, One).
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraPosition,
    clamp,
    exp,
    float,
    floor,
    fwidth,
    fract,
    length,
    max,
    min,
    mix,
    mod,
    normalLocal,
    positionGeometry,
    positionLocal,
    pow,
    sin,
    smoothstep,
    step,
    uv,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { GRID_SPACING, RIG } from './neon-dusk-tsl.js';

/**
 * Layer for objects the main camera sees but the floor's reflector does not: the fx (tiles lie on
 * the glass, and bright pixels blur into smudges in a rough mirror).
 */
export const DIRECT_ONLY_LAYER = 1;

function instanced(count, itemSize) {
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(count * itemSize), itemSize);
    attr.setUsage(THREE.DynamicDrawUsage);
    return attr;
}

/** Mark one instance dirty (ranged upload; ranges merge per frame in three). */
function touch(attr, index) {
    attr.addUpdateRange(index * attr.itemSize, attr.itemSize);
    attr.needsUpdate = true;
}

/**
 * A neon pixel in sprite space: a crisp square core inside a soft square halo, with a faint
 * cross flare — the retro pixel the old theme was known for, now properly glowing.
 */
const neonPixel = (local, flare) => {
    const ax = abs(local.x);
    const ay = abs(local.y);
    const box = max(ax, ay);
    const core = float(1.0).sub(smoothstep(0.07, 0.38, ax.add(ay)));
    const halo = exp(box.mul(-5.0)).mul(0.45);
    const cross = exp(ax.mul(-24.0)).mul(exp(ay.mul(-3.0)))
        .add(exp(ay.mul(-24.0)).mul(exp(ax.mul(-3.0))));
    return core.add(halo).add(cross.mul(flare)).mul(float(1.0).sub(smoothstep(0.85, 1.0, box)));
};

/**
 * A rising mote in sprite space: a short upright dash of light in a soft glow. Upright, so it
 * reads as something climbing off the glass and never as one more star in the sky.
 */
const neonMote = (local) => {
    const ax = abs(local.x);
    const ay = abs(local.y);
    const core = float(1.0).sub(smoothstep(0.1, 0.2, ax)).mul(float(1.0).sub(smoothstep(0.42, 0.8, ay)));
    const halo = exp(ax.mul(-7.0)).mul(exp(ay.mul(-2.6))).mul(0.4);
    return core.add(halo).mul(float(1.0).sub(smoothstep(0.85, 1.0, max(ax, ay))));
};

/** The motes cross this column in both directions and fade at the ends. */
export const DUST_COLUMN = 22;

const DUST_PALETTE = [0xff4fd8, 0x39f0ff, 0xb46bff, 0xff7aa8, 0x8fe9ff];

function createDust(u, count, rand) {
    const material = new THREE.PointsNodeMaterial();
    material.name = 'NeonDuskDust';
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.sizeAttenuation = false;
    material.fog = false;

    const mote = attribute('iMote', 'vec4'); // x, y0, z, phase
    const look = attribute('iMoteLook', 'vec4'); // r, g, b, size px
    const t = u.drift;
    const ph = mote.w;
    // Some long rain trails fall, smaller sparks float back up off the
    // floor. Smooth the whole life, including the wrap and the twinkle.
    const fall = step(3.92, ph);
    const cycle = fract(u.dustRun.mul(ph.mul(0.005).add(0.014)).add(ph.mul(0.159)));
    const rise = mix(cycle, float(1).sub(cycle), fall).mul(DUST_COLUMN);
    const eddy = sin(t.mul(0.31).add(ph.mul(7))).mul(0.86);
    const pos = vec3(
        mote.x.add(sin(t.mul(0.11).add(ph)).mul(3.2)).add(eddy),
        mote.y.add(rise),
        mote.z.add(sin(t.mul(0.08).add(ph.mul(1.3))).mul(3.0)),
    );
    const dist = length(pos.sub(cameraPosition));
    material.positionNode = pos;
    material.sizeNode = look.w.mul(clamp(float(80.0).div(dist), 0.6, 1.6));
    material.colorNode = Fn(() => {
        const local = uv().sub(0.5).mul(2.0);
        const twinkle = sin(t.mul(float(1.3).add(ph.mul(0.11))).add(ph.mul(5.0))).mul(0.3).add(0.7);
        const riseT = rise.div(DUST_COLUMN);
        const wrapFade = smoothstep(0.0, 0.12, riseT).mul(float(1.0).sub(smoothstep(0.55, 1.0, riseT)));
        const fog = exp(dist.mul(-0.006));
        const dash = neonMote(vec2(local.x.add(local.y.mul(0.18)), local.y));
        const moteLight = mix(neonPixel(local, 0.54).mul(0.78), dash, fall);
        return look.xyz.mul(moteLight.mul(twinkle).mul(wrapFade)
            .mul(fog)
            .mul(u.dustGain));
    })();
    material.opacityNode = float(1.0);

    const sprite = new THREE.Sprite(material);
    sprite.name = 'NeonDuskDust';
    sprite.geometry = sprite.geometry.clone();
    const iMote = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    const iMoteLook = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    const palette = DUST_PALETTE.map((h) => new THREE.Color(h));
    for (let i = 0; i < count; i += 1) {
        const phi = (rand() * 2 - 1) * 1.45;
        const d = 22 + rand() * 190;
        const x = RIG.x + Math.sin(phi) * d;
        const z = RIG.z - Math.cos(phi) * d;
        iMote.array.set([x, 0.3 + rand() * 3, z, rand() * 6.28], i * 4);
        const c = palette[Math.floor(rand() * palette.length)];
        iMoteLook.array.set([c.r, c.g, c.b, 5 + rand() * 5], i * 4);
    }
    sprite.geometry.setAttribute('iMote', iMote);
    sprite.geometry.setAttribute('iMoteLook', iMoteLook);
    sprite.count = count;
    sprite.frustumCulled = false;
    sprite.renderOrder = 40;
    // The mirror would blur these bright specks into smudges; the glass shows the scene only.
    sprite.layers.set(DIRECT_ONLY_LAYER);
    return sprite;
}

function createBurstPixels(u, count) {
    const material = new THREE.PointsNodeMaterial();
    material.name = 'NeonDuskBurst';
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.sizeAttenuation = false;
    material.fog = false;

    const spawn = attribute('iSpawn', 'vec4'); // x, y, z, t0
    const vel = attribute('iVel', 'vec4'); // vx, vy, vz, life
    const look = attribute('iLook', 'vec4'); // r, g, b, size px
    const motion = attribute('iMotion', 'vec4'); // drag, lift, flicker rate, phase
    const age = u.time.sub(spawn.w);
    const life = max(vel.w, 1e-3);
    const alive = step(0.0, age).mul(step(age, life));
    const lifeT = clamp(age.div(life), 0.0, 1.0);
    const drag = max(motion.x, 1e-3);
    const travel = float(1.0).sub(exp(age.mul(drag).negate())).div(drag);
    material.positionNode = spawn.xyz.add(vel.xyz.mul(travel)).add(vec3(0.0, motion.y.mul(age).mul(age).mul(0.5), 0.0));
    const fadeIn = smoothstep(0.0, 0.06, lifeT);
    const fadeOut = pow(float(1.0).sub(lifeT), 0.8);
    material.sizeNode = look.w.mul(mix(float(1.25), float(0.75), lifeT)).mul(alive);
    material.colorNode = Fn(() => {
        const local = uv().sub(0.5).mul(2.0);
        const flicker = sin(age.mul(motion.z).add(motion.w)).mul(0.5).add(0.5);
        return look.xyz.mul(neonPixel(local, flicker.mul(0.8).add(0.2)).mul(fadeIn.mul(fadeOut))
            .mul(flicker.mul(0.26).add(0.68)).mul(2.0));
    })();
    material.opacityNode = float(1.0);

    const sprite = new THREE.Sprite(material);
    sprite.name = 'NeonDuskBurst';
    sprite.geometry = sprite.geometry.clone();
    const iSpawn = instanced(count, 4);
    const iVel = instanced(count, 4);
    const iLook = instanced(count, 4);
    const iMotion = instanced(count, 4);
    for (let i = 0; i < count; i += 1) iSpawn.array[i * 4 + 3] = -1e6;
    sprite.geometry.setAttribute('iSpawn', iSpawn);
    sprite.geometry.setAttribute('iVel', iVel);
    sprite.geometry.setAttribute('iLook', iLook);
    sprite.geometry.setAttribute('iMotion', iMotion);
    sprite.count = count;
    sprite.frustumCulled = false;
    sprite.renderOrder = 41;
    sprite.layers.set(DIRECT_ONLY_LAYER);
    return {
        sprite, iSpawn, iVel, iLook, iMotion,
    };
}

/** How far ahead of the cursor a burst pixel looks for a spent slot. */
const BURST_PROBE = 12;

/**
 * Where a cell of a piece's hologram meets the rest of the piece, as bits of one integer (world
 * axes: +z is toward the camera). A side that JOINS another cell draws no wall and no edge, so
 * the cells read as one solid piece with ONE outline round it; a CORNER bit marks an inner
 * corner of the outline (both sides joined, the cell between them not the piece's); an END bit
 * says a wall's upright edge stands at that end (where the outline turns, out or in).
 */
export const OUTLINE_BITS = Object.freeze({
    joinPX: 1,
    joinNX: 2,
    joinPZ: 4,
    joinNZ: 8,
    cornerPXPZ: 16,
    cornerNXPZ: 32,
    cornerPXNZ: 64,
    cornerNXNZ: 128,
    /** The +x wall's ends: toward +z, toward −z; then the −x, +z and −z walls'. */
    endPXtoPZ: 256,
    endPXtoNZ: 512,
    endNXtoPZ: 1024,
    endNXtoNZ: 2048,
    endPZtoPX: 4096,
    endPZtoNX: 8192,
    endNZtoPX: 16384,
    endNZtoNX: 32768,
});

/**
 * The outline bits for each cell of a piece, from its cells in the piece's own grid (x right,
 * y AWAY from the camera, so +z in the world is −y here).
 * @param {Array<[number, number]>} cells
 * @returns {number[]}
 */
export function pieceOutlineBits(cells) {
    const B = OUTLINE_BITS;
    const has = (x, y) => cells.some(([cx, cy]) => cx === x && cy === y);
    return cells.map(([x, y]) => {
        const px = has(x + 1, y);
        const nx = has(x - 1, y);
        const pz = has(x, y - 1);
        const nz = has(x, y + 1);
        const dPP = has(x + 1, y - 1);
        const dNP = has(x - 1, y - 1);
        const dPN = has(x + 1, y + 1);
        const dNN = has(x - 1, y + 1);
        // A wall's end carries an upright edge where the wall turns: out (nothing beside it
        // along the wall) or in (the cell past the corner is the piece's own).
        const turns = (along, past) => !along || past;
        let bits = 0;
        if (px) bits |= B.joinPX;
        if (nx) bits |= B.joinNX;
        if (pz) bits |= B.joinPZ;
        if (nz) bits |= B.joinNZ;
        if (px && pz && !dPP) bits |= B.cornerPXPZ;
        if (nx && pz && !dNP) bits |= B.cornerNXPZ;
        if (px && nz && !dPN) bits |= B.cornerPXNZ;
        if (nx && nz && !dNN) bits |= B.cornerNXNZ;
        if (turns(pz, dPP)) bits |= B.endPXtoPZ;
        if (turns(nz, dPN)) bits |= B.endPXtoNZ;
        if (turns(pz, dNP)) bits |= B.endNXtoPZ;
        if (turns(nz, dNN)) bits |= B.endNXtoNZ;
        if (turns(px, dPP)) bits |= B.endPZtoPX;
        if (turns(nx, dNP)) bits |= B.endPZtoNX;
        if (turns(px, dPN)) bits |= B.endNZtoPX;
        if (turns(nx, dNN)) bits |= B.endNZtoNX;
        return bits;
    });
}

/** Two fused pieces of neon glass. Faces occlude the grid, with light at the bevels and foot. */
function createTiles(u, count) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'NeonDuskTiles';
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.NormalBlending;
    material.premultipliedAlpha = true;
    material.fog = false;

    const cell = attribute('iCell', 'vec4'); // x, z at launch, t0, scale
    const tint = attribute('iTint', 'vec4'); // r, g, b, outline bits
    const flow = attribute('iFlow', 'vec4'); // drift x/z, height, opacity
    const local = positionLocal.mul(step(0.0001, flow.w));
    material.positionNode = vec3(local.x.mul(cell.w), local.y.mul(flow.z), local.z.mul(cell.w))
        .add(vec3(cell.x.add(flow.x), 0.045, cell.y.add(flow.y)));
    material.outputNode = Fn(() => {
        // The box before it is stretched: x, z ±half a cell, y 0 (foot) … 1 (lid).
        const g = positionGeometry;
        const a = g.x.div(GRID_SPACING * 0.5).toVar();
        const b = g.z.div(GRID_SPACING * 0.5).toVar();
        const h = clamp(g.y, 0.0, 1.0).toVar();
        const n = normalLocal;
        const isTop = step(0.5, n.y);
        const isBase = step(0.5, n.y.negate()).toVar();
        const isSide = float(1.0).sub(isTop).sub(isBase).toVar();
        const facePX = step(0.5, n.x);
        const faceNX = step(0.5, n.x.negate());
        const facePZ = step(0.5, n.z);
        const faceNZ = step(0.5, n.z.negate());
        // Constant per instance, but interpolated: round before reading bits.
        const bits = floor(tint.w.add(0.5)).toVar();
        const bit = (value) => mod(floor(bits.div(value)), 2.0);
        const B = OUTLINE_BITS;
        const jPX = bit(B.joinPX);
        const jNX = bit(B.joinNX);
        const jPZ = bit(B.joinPZ);
        const jNZ = bit(B.joinNZ);
        const FAR = float(9.0);
        // Foot and lid: distance to the piece's outline (half cells), its open sides and the
        // inner corners only, so it runs on unbroken from one cell into the next.
        const open = (joined, d) => mix(d, FAR, joined);
        const corner = (value, dx, dz) => mix(FAR, length(vec2(dx, dz)), bit(value));
        const ia = float(1.0).sub(a);
        const oa = float(1.0).add(a);
        const ib = float(1.0).sub(b);
        const ob = float(1.0).add(b);
        const dLid = min(min(open(jPX, ia), open(jNX, oa)), min(open(jPZ, ib), open(jNZ, ob)))
            .min(min(corner(B.cornerPXPZ, ia, ib), corner(B.cornerNXPZ, oa, ib)))
            .min(min(corner(B.cornerPXNZ, ia, ob), corner(B.cornerNXNZ, oa, ob)))
            .toVar();
        // Walls: the foot and the lid line, and an upright edge only where the outline turns.
        const lat = facePX.add(faceNX).mul(b).add(facePZ.add(faceNZ).mul(a));
        const endP = facePX.mul(bit(B.endPXtoPZ)).add(faceNX.mul(bit(B.endNXtoPZ)))
            .add(facePZ.mul(bit(B.endPZtoPX))).add(faceNZ.mul(bit(B.endNZtoPX)));
        const endN = facePX.mul(bit(B.endPXtoNZ)).add(faceNX.mul(bit(B.endNXtoNZ)))
            .add(facePZ.mul(bit(B.endPZtoNX))).add(faceNZ.mul(bit(B.endNZtoNX)));
        const dFootLid = min(h.mul(2.0), float(1.0).sub(h).mul(2.0));
        const dEnds = min(mix(FAR, float(1.0).sub(lat), endP), mix(FAR, float(1.0).add(lat), endN));
        const dWall = min(dFootLid, dEnds);
        // A wall between two cells of the piece is not drawn at all.
        const inner = facePX.mul(jPX).add(faceNX.mul(jNX)).add(facePZ.mul(jPZ)).add(faceNZ.mul(jNZ));
        const shown = float(1.0).sub(isSide.mul(inner));
        const d = max(mix(dLid, dWall, isSide), 0.0).toVar();
        const aa = clamp(fwidth(d), 0.015, 0.21);
        const edge = float(1).sub(smoothstep(0.028, aa.mul(1.2).add(0.065), d));
        const bevel = exp(d.mul(-8)).toVar();
        const foot = exp(h.mul(-5)).mul(isSide);
        const wall = h.mul(0.17).add(0.045).mul(float(1).sub(abs(n.x).mul(0.48)));
        const scan = sin(h.mul(20).sub(u.time.mul(4))).mul(0.015);
        const body = mix(wall.add(scan), float(0.51), isTop).add(foot.mul(0.65));
        const entry = exp(max(u.time.sub(cell.z), 0).mul(-5));
        const rim = edge.mul(1.08).add(bevel.mul(0.36)).mul(entry.add(1.0));
        const light = tint.xyz.mul(body.add(rim)).add(vec3(0.009, 0.003, 0.028))
            .add(vec3(0.42, 0.52, 0.62).mul(edge).mul(h.mul(h)));
        const opacity = shown.mul(flow.w).mul(0.96);
        return vec4(light.mul(opacity), opacity);
    })();

    const geometry = new THREE.BoxGeometry(GRID_SPACING, 1, GRID_SPACING);
    geometry.translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = 'NeonDuskTiles';
    const iCell = instanced(count, 4);
    const iTint = instanced(count, 4);
    const iFlow = instanced(count, 4);
    for (let i = 0; i < count; i += 1) iCell.array.set([0, 0, -1e6, 0], i * 4);
    geometry.setAttribute('iCell', iCell);
    geometry.setAttribute('iTint', iTint);
    geometry.setAttribute('iFlow', iFlow);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    // Lying on the glass, a tile would meet its own reflection; the rippled, blurred copy only
    // reads as a ghost, so tiles stay out of the reflector's view (the world binds the layer).
    mesh.layers.set(DIRECT_ONLY_LAYER);
    return {
        mesh, iCell, iTint, iFlow,
    };
}

/** How many hard drops' pillars stand at once, how tall and wide they are (units) and how long they last (s). */
export const PILLAR = Object.freeze({
    slots: 3, height: 38, width: 3.2, life: 0.63,
});

/**
 * A hard drop's pillar: a thin shaft of light that shoots up out of the glass where the piece
 * struck and fades from its top down. One quad a pillar, turned to the lens about its own
 * upright (u.camRight), riding the floor's scroll; a dead slot has no size.
 */
function createPillars(u, count) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'NeonDuskPillars';
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.side = THREE.DoubleSide;
    material.fog = false;

    const post = attribute('iPillar', 'vec4'); // x, z at a scroll run of 0, t0, light
    const tint = attribute('iPillarTint', 'vec4'); // r, g, b, unused
    const age = u.time.sub(post.z);
    const alive = step(0.0, age).mul(step(age, PILLAR.life));
    // It shoots up in a tenth of a second.
    const grown = smoothstep(0.0, 0.1, age);
    const g = positionGeometry;
    const wide = g.x.mul(PILLAR.width).mul(alive);
    material.positionNode = vec3(
        post.x.add(u.camRight.x.mul(wide)),
        g.y.mul(PILLAR.height).mul(grown).mul(alive),
        post.y.add(u.scrollRun).add(u.camRight.z.mul(wide)),
    );
    material.colorNode = Fn(() => {
        const across = abs(g.x.mul(2.0)).toVar();
        const k = across.div(0.13);
        const core = exp(k.mul(k).negate());
        const glow = exp(across.mul(-3.4)).mul(0.3);
        const up = clamp(g.y, 0.0, 1.0);
        // Bright at the foot, thinning upward; it lets go from the top down.
        const reach = float(1.0).sub(smoothstep(0.2, 0.95, age.div(PILLAR.life))).toVar();
        const column = exp(up.mul(-2.4)).mul(float(1.0).sub(smoothstep(reach.sub(0.25), reach.add(0.05), up.mul(0.8))));
        const edge = float(1.0).sub(smoothstep(0.8, 1.0, across));
        return mix(tint.xyz, vec3(1.0), core.mul(0.5)).mul(core.add(glow).mul(column).mul(edge).mul(post.w)
            .mul(alive)
            .mul(float(1).sub(smoothstep(0.32, PILLAR.life, age)))
            .mul(2.25));
    })();
    material.opacityNode = float(1.0);

    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = 'NeonDuskPillars';
    const iPillar = instanced(count, 4);
    const iPillarTint = instanced(count, 4);
    for (let i = 0; i < count; i += 1) iPillar.array.set([0, 0, -1e6, 0], i * 4);
    geometry.setAttribute('iPillar', iPillar);
    geometry.setAttribute('iPillarTint', iPillarTint);
    mesh.frustumCulled = false;
    mesh.renderOrder = 42;
    mesh.layers.set(DIRECT_ONLY_LAYER);
    return { mesh, iPillar, iPillarTint };
}

export class NeonDuskFx {
    /**
     * @param {object} u  shared world uniforms
     * @param {object} opts
     * @param {number} opts.dust
     * @param {number} opts.burst
     * @param {() => number} opts.rand
     */
    constructor(u, {
        dust, burst, rand,
    }) {
        this.group = new THREE.Group();
        this.group.name = 'NeonDuskFx';
        this.dust = dust > 0 ? createDust(u, dust, rand) : null;
        this.burst = createBurstPixels(u, Math.max(1, burst));
        this.burstCursor = 0;
        /** When each burst slot's pixel goes out (t0 + life): a new pixel takes a spent slot. */
        this.burstEnd = new Float64Array(this.burst.iSpawn.count).fill(-Infinity);
        this.tiles = createTiles(u, 8);
        this.pillars = createPillars(u, PILLAR.slots);
        this.pillarCursor = 0;
        if (this.dust) this.group.add(this.dust);
        this.group.add(this.burst.sprite);
        this.group.add(this.tiles.mesh);
        this.group.add(this.pillars.mesh);
    }

    /**
     * Strike a pillar of light out of the glass at (x, z) at `t0`: `run` is the floor's scroll
     * then (it rides it), `light` its strength.
     */
    spawnPillar(t0, x, z, run, color, light = 1) {
        const { iPillar, iPillarTint } = this.pillars;
        const i = this.pillarCursor;
        this.pillarCursor = (i + 1) % iPillar.count;
        iPillar.array.set([x, z - run, t0, light], i * 4);
        iPillarTint.array.set([color.r, color.g, color.b, 0], i * 4);
        touch(iPillar, i);
        touch(iPillarTint, i);
    }

    get burstCapacity() {
        return this.burst.iSpawn.count;
    }

    /**
     * Emit one burst pixel: world position/velocity, life (s), THREE.Color, size (px), and its
     * motion (`drag` 1/s, `lift` units/s² upward, `flicker` rate rad/s, `phase`).
     */
    spawnPixel(t0, px, py, pz, vx, vy, vz, life, color, sizePx, motion = {}) {
        const {
            iSpawn, iVel, iLook, iMotion,
        } = this.burst;
        const i = this.takeBurstSlot(t0);
        this.burstEnd[i] = t0 + life;
        iSpawn.array.set([px, py, pz, t0], i * 4);
        iVel.array.set([vx, vy, vz, life], i * 4);
        iLook.array.set([color.r, color.g, color.b, sizePx], i * 4);
        iMotion.array.set([motion.drag ?? 1.2, motion.lift ?? 0, motion.flicker ?? 14, motion.phase ?? 0], i * 4);
        touch(iSpawn, i);
        touch(iVel, i);
        touch(iLook, i);
        touch(iMotion, i);
    }

    /**
     * The slot for a pixel spawned at `t0`: the next spent one a few slots ahead of the cursor,
     * else, with every one of those still flying (a quad, a cascade and a level-up at once),
     * the one closest to going out — never a pixel that has only just left the sun.
     */
    takeBurstSlot(t0) {
        const n = this.burstEnd.length;
        let best = this.burstCursor;
        for (let k = 0; k < BURST_PROBE && k < n; k += 1) {
            const i = (this.burstCursor + k) % n;
            if (this.burstEnd[i] <= t0) {
                best = i;
                break;
            }
            if (this.burstEnd[i] < this.burstEnd[best]) best = i;
        }
        this.burstCursor = (best + 1) % n;
        return best;
    }

    spawnPiece(slot, cells, color) {
        const { iCell, iTint } = this.tiles;
        for (let k = 0; k < cells.length; k += 1) {
            const cell = cells[k];
            const i = slot.side * 4 + k;
            const size = slot.scale * GRID_SPACING;
            iCell.setXYZW(i, slot.x + cell.x * size, slot.z + cell.z * size, slot.t0, slot.scale);
            iTint.setXYZW(i, color.r, color.g, color.b, cell.bits);
            touch(iCell, i);
            touch(iTint, i);
        }
    }

    /**
     * Kill every live pixel and tile. The whole buffer is queued as one update range: spawns in
     * the same frame add their own ranges, and with ranges present only ranges are uploaded —
     * a bare needsUpdate would leave the killed instances alive on the GPU.
     */
    clear() {
        const { iSpawn } = this.burst;
        for (let i = 0; i < iSpawn.count; i += 1) iSpawn.array[i * 4 + 3] = -1e6;
        this.burstEnd.fill(-Infinity);
        iSpawn.clearUpdateRanges();
        iSpawn.addUpdateRange(0, iSpawn.array.length);
        iSpawn.needsUpdate = true;
        this.burstCursor = 0;
        this.pillarCursor = 0;
        const { iCell, iFlow } = this.tiles;
        iFlow.array.fill(0);
        iFlow.needsUpdate = true;
        for (let i = 0; i < iCell.count; i += 1) iCell.array[i * 4 + 2] = -1e6;
        iCell.clearUpdateRanges();
        iCell.addUpdateRange(0, iCell.array.length);
        iCell.needsUpdate = true;
        const { iPillar } = this.pillars;
        for (let i = 0; i < iPillar.count; i += 1) iPillar.array[i * 4 + 2] = -1e6;
        iPillar.clearUpdateRanges();
        iPillar.addUpdateRange(0, iPillar.array.length);
        iPillar.needsUpdate = true;
    }

    dispose() {
        this.group.removeFromParent();
        this.group.traverse((obj) => {
            obj.geometry?.dispose();
            obj.material?.dispose();
        });
    }
}
