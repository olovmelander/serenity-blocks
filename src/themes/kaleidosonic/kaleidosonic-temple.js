/**
 * Kaleidosonic — the temple: ONE full-screen material that marches every view ray through the
 * strung net (pearls on threads, and the net's bent image round every knot) and shades what it
 * meets.
 *
 * The lens first folds the ray through the kaleidoscope's mirrors (a chain opens them), then the
 * march walks the field in the temple's own coordinates (the dive offsets them, so the stone
 * flows past the eye while the core and every strike stay put). What it shades:
 *
 *   jewels    Indra's net: the core's image hangs in the same place in every cell of the
 *             lattice, so the halls recede through glowing jewels, each lighting its own hall and
 *             twinkling on its own phase; a short walk through the cells the ray crosses draws
 *             them (hidden behind stone)
 *   pearl     dark jewel-toned stone, two poles turning from each string's hole round the pearl
 *             and from level to level of the net, lit by the nearest jewel and by the core (point
 *             lights with a wide wrap, shadowed by the light map and brighter where a beam
 *             lands), filled faintly by the air, occluded by the march's own step count and one
 *             tap along the normal
 *   nacre     the pearl's gloss: a soft lustre toward each light, the core and the nearest
 *             jewels mirrored in it, all tinted by a thin film whose thickness changes pearl by
 *             pearl and round each pearl from its strings' holes (an oil-slick of the mood's
 *             light)
 *   veins     the nodal shells of the nearest source's standing wave cut by the stone: rings
 *             round every jewel and round the core on the pearls, dashes along the threads,
 *             flowing outward with the breath, broken into twelve petals
 *   strings   the resonant light the threads carry: beads of it running along every string from
 *             its knot, in the string's own measure (so every arc of every image carries them)
 *   mandala   two families of crossing wires envelop the great knot pearls; their polished
 *             engraving rises in a mandala. The small pearls between knots keep the source's rings.
 *   strikes   each lock's wavefront: a band of the piece's light where the shell crosses the
 *             stone, ripples at the note's wavelength behind it, a faint shell in the air
 *   harmonic  each clear's spherical standing wave about the core: nodal shells cut the stone in
 *             concentric lines, as many as the clear's lines ask
 *   core      a cut twelve-faced crystal with a coloured pavilion seen through its table, a
 *             twelve-petal corona that turns with the pulse, and sound rings running out of it
 *   beams     the gem's twelve facets each throw a narrow beam, and the gem turns: the core and
 *             every jewel (its image) light the air in shafts, integrated along the ray in closed
 *             form and cut by the light map where pearls stand in them; a dim even glow round
 *             each light; a strike's flash in the mist
 *   air       fog toward the mood's haze
 *
 * Every pixel is opaque (alpha 1); the post tone-maps once.
 *
 * The light map (kaleidosonic-light.js): how far the light reaches in every direction from the
 * jewels' place in the lattice (one map serves the core and every jewel), marched again only
 * when the temple's shape or the core's place changes.
 *
 * The scout: before the frame, a small pass marches one ray per SCOUT_TILE × SCOUT_TILE block of
 * pixels, only for as long as a cone wide enough to hold every ray of the block stays clear of
 * stone (cone marching). Up to where it stops every ray of the block is in open air, so each
 * pixel's march starts there with the scout's step count (the stone's occlusion reads the march's
 * steps): the same picture, about a third of the steps.
 */
import * as THREE from 'three/webgpu';
import {
    Break, Fn, If, Loop, abs, acos, atan, clamp, cos, cross, dot, exp, float, floor, fwidth, int, length, max, min, mix,
    mod, normalize, positionGeometry, screenCoordinate, screenSize, select, sign, sin, smoothstep, sqrt, tan, texture,
    uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { MarchFields } from './kaleidosonic-fields.js';
import {
    BEAM_AXES, CHIME, HARMONIC_ROWS, MOOD_COLOURS, NET, STRIKE_ROWS, TAU, TEMPLE, createTempleField, createTempleTrap,
    ksHash31, ksLensFold, moodColour,
} from './kaleidosonic-tsl.js';
import {
    createLightMap, ksBeamLobe, ksBeams, ksGemFrame, lightVis,
} from './kaleidosonic-light.js';
/** A source's standing wave: radians per unit of distance (nodal shells every π / RING_K). */
const RING_K = 26;
/**
 * The veins' glow away from every light (they glow mostly where a light, a beam or an event
 * excites them, as under black light).
 */
const VEIN_REST = 0.17;
/**
 * A knot pearl's nodal figure: its circles' wavenumber (radians per radian from a string's hole) and
 * how far from its source a pearl still shows it (1/e, units).
 */
const FIGURE_K = 15;
const FIGURE_REACH = 1.1;
/** The beads of light on a string: radians per unit of its length (five beads from knot to mid-thread). */
const STRING_K = TAU * 5;
/**
 * A bead's half width (to half its light): about 0.68 rad of the string's measure (its profile is
 * ((1 + cos) / 2)^6), but never more than BEAD_HALF_PX pixels. A thread close to the eye is many
 * pixels wide, and a bead its own length would fill it as one block of flat neon; held to a few
 * pixels it is a thin ring of light running round the thread, as the far beads are dots.
 */
const BEAD_HALF_RAD = 0.68;
const BEAD_HALF_PX = 2;
/**
 * The stone's occlusion, from the field a step off the stone along its normal: the step (units)
 * and the share of light an open face keeps (the stone is lit as under black light: its faces stay
 * dark and its gloss, veins and rims carry the light).
 */
const AO_TAP = 0.04;
const AO_OPEN = 0.42;
/**
 * How fast a strike's flood of the stone round it falls off (per unit of distance, squared): a note
 * is struck in the open air beside the card, about half a unit from the nearest pearls.
 */
const STRIKE_FLOOD = 4;
/** The march's far limit: the fog has taken everything by then. */
const FAR = 10;
const P = TEMPLE.period;
/** Cells of the lattice a ray's jewel walk visits. */
const JEWEL_CELLS = 10;
/**
 * A cell's jewel hangs at its centre, within half the cell's diagonal of any point of it: once the
 * walk enters a cell this far beyond the stone, that jewel and every later one are hidden.
 */
const JEWEL_HIDDEN = (P * Math.sqrt(3)) / 2 + 0.01;
/** Pixels a side of the block one scout ray stands for. */
export const SCOUT_TILE = 4;
/**
 * The scout's cone, in pixel footprints: the block's farthest pixel centre from its own, the
 * march's hit threshold (1.1) and one footprint of margin. (The kaleidoscope's folds never move
 * two rays further apart, so the block's rays stay inside it after the lens.)
 */
const SCOUT_CONE = ((SCOUT_TILE - 1) / 2) * Math.SQRT2 + 1.1 + 1.0;
/**
 * The light in the air: each light's in-scatter along a view ray, 1 / (r² + r0²) per unit of
 * path (r0 softens the peak at the light) times exp(−(r / reach)²) (the air is dark: the light
 * pools round its source and is gone beyond it; a slower tail, exp(−r / reach), lifted every dark
 * pixel of the frame a little, and after sRGB a little is a veil), times the air's density. The
 * core's and a jewel's strengths are their surface falloffs' numerators (1.3 / 9 and 2.2 / 3)
 * times these.
 */
/**
 * The air in front of the lens is clear for this far (units), as the fog's first half unit is: a
 * beam that points at the eye would otherwise light every ray's first stretch of air, a veil over
 * the whole frame each time the turning gem swept one past the lens.
 */
const AIR_CLEAR = 0.45;
const AIR = Object.freeze({
    coreR02: 0.01,
    jewelR02: 0.02,
    coreReach: 1.25,
    jewelReach: 0.55,
    core: 0.06,
    jewel: 0.0048,
});
/**
 * The gem's beams (kaleidosonic-light.js): how much of a light leaves in every direction (base)
 * and how much more along a facet's beam (gain), on the stone and in the air. The air takes the
 * beams far more than the stone: dark air crossed by shafts, stone lit all round.
 */
const BEAM = Object.freeze({
    stoneBase: 0.6,
    stoneGain: 1.5,
    airBase: 0.028,
    airGain: 5.0,
});

/**
 * A strike's light in the mist: its softening (r0², units²), how far round the struck point it
 * pools (units, across the ray), how fast it fades (per second), a hard drop's extra, its gain and
 * how hard several at once are capped.
 */
const STRIKE_AIR = Object.freeze({
    r02: 0.004,
    reach: 0.22,
    decay: 3.2,
    hard: 0.3,
    gain: 0.014,
    cap: 1.4,
});

/**
 * The stone's gloss (nacre): its reflectance face on (f0), the soft lustre highlight's gain (a
 * broad Blinn lobe toward each light), its roughness (ρ², radians²), the core's and a jewel's highlight
 * peaks, the core's broad sheen (width ρ² and gain), a jewel glow's size (units), the thin film's
 * share of the tint and its glow at the turning edges. (The tier sets how many cells the reflected
 * ray's walk visits for the jewels it mirrors.)
 */
const GLOSS = Object.freeze({
    f0: 0.04,
    lustre: 1.6,
    rough2: 0.004,
    core: 3.0,
    sheen: 0.1,
    sheenW: 0.06,
    jewel: 2.4,
    jewelSize: 0.03,
    film: 0.6,
    edge: 0.06,
});

/** A view ray through a point of the frame (NDC), folded through the kaleidoscope: { lensed, rd }. */
function viewRay(u, ndc) {
    const vh = u.projInv.mul(vec4(ndc, 1.0, 1.0));
    const lensed = ksLensFold(normalize(vh.xyz.div(vh.w)), u.lens, u.lensS).toVar();
    const rd = normalize(u.camWorld.mul(vec4(lensed.xyz, 0.0)).xyz).toVar();
    return { lensed, rd };
}

/** The frame's pixel coordinates (top-left origin, buffer pixels) of a full-screen quad's NDC. */
const framePixel = (ndc, size) => vec2(ndc.x.mul(0.5).add(0.5), float(0.5).sub(ndc.y.mul(0.5))).mul(size);

/**
 * The scout pass (see the header): a target of one texel per block holding where the block's
 * march may start, as a 1/64 grid value and its remainder (each exact in a half float, so the
 * start is not rounded: a start pulled back by rounding would take a step more and darken the
 * occlusion), and the steps the scout took to get there. A distance beyond FAR: the whole block
 * runs out into the fog. A target that holds zeros (not drawn yet) starts every march at the eye.
 */
function createScout(u, field, steps) {
    const target = new THREE.RenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        depthBuffer: false,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        generateMipmaps: false,
    });
    target.texture.name = 'Kaleidosonic — scout';
    const material = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    material.name = 'Kaleidosonic — scout';
    material.fog = false;
    const vNdc = varying(positionGeometry.xy);
    material.vertexNode = vec4(positionGeometry.xy, 0.0, 1.0);
    material.fragmentNode = Fn(() => {
        // the block this texel stands for, and the ray through its centre
        const block = floor(framePixel(vNdc, u.scout.zw));
        const centre = block.add(0.5).mul(SCOUT_TILE).div(u.scout.xy);
        const { rd } = viewRay(u, vec2(centre.x.mul(2.0).sub(1.0), float(1.0).sub(centre.y.mul(2.0))));
        const roT = u.camWorld.mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz.add(u.dive).toVar();
        const t = float(0.02).toVar();
        const used = float(0).toVar();
        const tSafe = float(0.02).toVar();
        const nSafe = float(0).toVar();
        Loop(steps, () => {
            const h = field(roT.add(rd.mul(t)), u.shape).toVar();
            If(h.lessThan(t.mul(u.pixelAngle).mul(SCOUT_CONE).add(1e-5)), () => {
                Break();
            });
            // the whole block is in open air here
            tSafe.assign(t);
            nSafe.assign(used);
            t.addAssign(h.mul(0.9));
            used.addAssign(1);
            If(t.greaterThan(FAR), () => {
                tSafe.assign(t);
                nSafe.assign(used);
                Break();
            });
        });
        const hi = floor(tSafe.mul(64.0)).div(64.0);
        return vec4(hi, tSafe.sub(hi), nSafe, 1.0);
    })();
    const quad = new THREE.QuadMesh(material);
    quad.name = 'KaleidosonicScout';
    return {
        target,
        material,
        quad,
        setSize(width, height) {
            target.setSize(Math.max(1, Math.ceil(width / SCOUT_TILE)), Math.max(1, Math.ceil(height / SCOUT_TILE)));
        },
        render(renderer) {
            const previous = renderer.getRenderTarget();
            renderer.setRenderTarget(target);
            quad.render(renderer);
            renderer.setRenderTarget(previous);
        },
        // (QuadMesh's geometry is three's own, shared by every QuadMesh: never disposed here)
        dispose() {
            target.dispose();
            material.dispose();
        },
    };
}

/**
 * The fields' mask (kaleidosonic-fields.js): a quad in front of the temple's that writes only the
 * depth buffer, and only over the 2 × 2 blocks of the field that rests this frame. The temple's
 * quad stands behind it and is tested against it, so a resting block's march never starts.
 * `field` (0 or 1) is the field the frame marches; `flip` is 1 on the WebGL2 backend.
 */
function createFieldMask(geometry, field, flip) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'Kaleidosonic — field mask';
    material.colorWrite = false;
    // (Tested, so that it is written on the WebGL2 backend too; and it always passes.)
    material.depthTest = true;
    material.depthFunc = THREE.AlwaysDepth;
    material.depthWrite = true;
    material.fog = false;
    material.vertexNode = vec4(positionGeometry.xy, 0.0, 1.0);
    material.fragmentNode = Fn(() => {
        // The rasteriser's quads start at the buffer's own first row. three counts the WebGL2
        // backend's rows from the other end, which shifts them by one row when the height is odd.
        const row = screenCoordinate.y.add(mod(screenSize.y, 2.0).mul(flip));
        const block = floor(vec2(screenCoordinate.x, row).mul(0.5));
        // the marching field's blocks are left open
        mod(block.x.add(block.y).add(field), 2.0).lessThan(0.5).discard();
        return vec4(0.0, 0.0, 0.0, 1.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'KaleidosonicFieldMask';
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    mesh.visible = false;
    return mesh;
}

/**
 * @param {object} u uniforms from createUniforms()
 * @param {object} tier the quality tier (kaleidosonic-quality.js)
 * @param {object} [options]
 * @param {boolean} [options.scout=true] march from the scout pass's start (render() it before each frame)
 */
export function createTemple(u, tier, { scout: useScout = true } = {}) {
    const field = createTempleField(tier.folds);
    const trapField = createTempleTrap(tier.folds);
    const steps = Math.max(16, Math.round(tier.steps));
    const scout = useScout ? createScout(u, field, steps) : null;
    const jewelCells = Math.max(3, Math.round(tier.jewelCells ?? JEWEL_CELLS));
    const veinTier = Math.max(0.2, Math.min(1, tier.veins ?? 1));
    const lightMap = createLightMap(u, field, tier);
    const map = lightMap.target.texture;
    const airBeamCells = Math.max(0, Math.round(tier.airBeamCells ?? 5));
    const airCells = Math.min(airBeamCells, Math.max(0, Math.round(tier.airCells ?? 3)));
    const glossCells = Math.max(0, Math.round(tier.glossCells ?? 2));
    const beamAxes = Math.max(1, Math.min(BEAM_AXES.length, Math.round(tier.beamAxes ?? BEAM_AXES.length)));
    const stoneBeams = tier.stoneBeams !== false;

    const geometry = new THREE.PlaneGeometry(2, 2);
    // Tested against the depth buffer, where only the fields' mask ever writes: half-way into the
    // depth range, behind the mask at its front.
    const material = new THREE.MeshBasicNodeMaterial({ depthTest: true, depthWrite: false });
    material.name = 'Kaleidosonic — temple';
    material.fog = false;
    const vNdc = varying(positionGeometry.xy);
    material.vertexNode = vec4(positionGeometry.xy, 0.5, 1.0);
    const fields = new MarchFields();
    const uField = uniform(0);
    const uFlip = uniform(0);
    const mask = createFieldMask(geometry, uField, uFlip);

    const at = (p) => field(p.add(u.dive), u.shape);
    // Equivalent cells across the diagonal travel seam share a lantern. Include the
    // floor and the transverse aisle in its identity so adjacent lanterns differ.
    const lanternSeed = (c) => ksHash31(vec3(c.x.sub(c.z).add(32), c.y.add(32), 19));

    material.fragmentNode = Fn(() => {
        const mk = u.moodMix;
        const stoneA = moodColour(u, 'stoneA', mk).toVar();
        const stoneB = moodColour(u, 'stoneB', mk).toVar();
        // the moods' three neon colours, mood A and mood B (the shader stages the change by region)
        const row = (key, second) => {
            const index = MOOD_COLOURS.indexOf(key) + (second ? MOOD_COLOURS.length : 0);
            return u.moods.element(int(index)).xyz;
        };
        const neonA1 = row('neonA', false).toVar();
        const neonB1 = row('neonB', false).toVar();
        const neonC1 = row('neonC', false).toVar();
        const neonA2 = row('neonA', true).toVar();
        const neonB2 = row('neonB', true).toVar();
        const neonC2 = row('neonC', true).toVar();
        const heartCol = moodColour(u, 'heart', mk).toVar();
        const haze = moodColour(u, 'haze', mk).toVar();
        const glowCol = moodColour(u, 'glow', mk).toVar();
        const trance = u.state.x.toVar();
        const resonance = u.state.y.toVar();
        const mandala = u.state.z.toVar();
        const sink = u.heartState.z.toVar();
        const lightK = u.heartState.x.mul(float(1).sub(sink.mul(0.6))).toVar();
        // the core itself also takes the events' flare (the stone does not: a lock must not pulse the frame)
        const coreK = u.heartState.x.add(u.heartState.w.mul(1.6)).mul(float(1).sub(sink.mul(0.6))).toVar();
        const { breath } = u;
        // the gem's turn (its facets throw the beams)
        const gemRot = u.gem.xy.toVar();

        // ── the ray, folded through the kaleidoscope ──
        const { lensed, rd } = viewRay(u, vNdc);
        // the kaleidoscope's alternate sectors light their jewels in the mood's other colour
        const other = lensed.w;
        const neonNow = mix(neonA1, neonA2, mk);
        const jewelCol = mix(heartCol, neonNow.mul(1.6), other.mul(0.85)).toVar();
        const ro = u.camWorld.mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz.toVar();

        // ── the march (in the temple's own coordinates: the dive's offset added once), from where
        // the scout found the block still in open air ──
        const roT = ro.add(u.dive).toVar();
        const t = float(0.02).toVar();
        const hit = float(0).toVar();
        const used = float(0).toVar();
        let first = int(0);
        if (scout) {
            const block = floor(framePixel(vNdc, u.scout.xy).div(SCOUT_TILE));
            const start = texture(scout.target.texture, block.add(0.5).div(u.scout.zw)).level(0).toVar();
            t.assign(max(start.x.add(start.y), 0.02));
            used.assign(start.z);
            // a block that runs out into the fog marches no further
            first = int(select(t.greaterThan(FAR), float(steps), used));
        }
        Loop({
            start: first, end: int(steps), type: 'int', condition: '<', name: 'mk',
        }, () => {
            const h = field(roT.add(rd.mul(t)), u.shape).toVar();
            If(h.lessThan(t.mul(u.pixelAngle).mul(1.1).add(1e-5)), () => {
                hit.assign(1);
                Break();
            });
            t.addAssign(h.mul(0.9));
            used.addAssign(1);
            If(t.greaterThan(FAR), () => {
                Break();
            });
        });
        const tEnd = mix(float(FAR), t, hit).toVar();

        // The core (camera-fixed) and the jewels (fixed in the temple: the core's place at rest,
        // repeated in every cell; in the eye's frame they flow with the dive).
        const heartPos = u.heart.xyz.toVar();
        const jewelBase = heartPos.sub(u.dive).toVar();
        const col = vec3(0).toVar();
        const fogK = u.air.x;
        // far air is lit by the countless jewels beyond sight: a faint glow in the haze
        // Broad bands of coloured air give the far arches depth. Their elevation
        // bends across the hall and through the folded lens. Fog distance already
        // keeps this out of the near pearls' blacks.
        const vault = rd.y.add(rd.x.mul(rd.z).mul(0.75)).add(sin(breath.mul(0.125)).mul(0.13));
        const seam = vault.add(0.11).mul(4.3).toVar();
        const afterglow = float(1).div(seam.mul(seam).add(1)).toVar();
        const coolAir = mix(neonC1, neonC2, mk).mul(0.011);
        const farColour = haze.mul(1.45).add(mix(coolAir, glowCol.mul(0.083), afterglow));
        const airGlow = mix(farColour, vec3(0.005, 0.007, 0.024), sink).toVar();
        If(hit.greaterThan(0.5), () => {
            const p = ro.add(rd.mul(t)).toVar();
            const e = max(t.mul(u.pixelAngle).mul(0.6), 2e-5);
            const k = vec2(1, -1);
            const n = normalize(
                k.xyy.mul(at(p.add(k.xyy.mul(e))))
                    .add(k.yyx.mul(at(p.add(k.yyx.mul(e)))))
                    .add(k.yxy.mul(at(p.add(k.yxy.mul(e)))))
                    .add(k.xxx.mul(at(p.add(k.xxx.mul(e))))),
            ).toVar();
            const occ = float(1).sub(used.div(steps)).toVar();
            const tap = at(p.add(n.mul(AO_TAP)));
            const ao = clamp(tap.div(AO_TAP), 0.0, 1.0).mul(occ).mul(occ).mul(AO_OPEN)
                .toVar();
            // what of the net the hit belongs to: (pearl 1 or thread 0, inversions down, the place
            // along the string, the turn round it)
            const trap = trapField(p.add(u.dive), u.shape).toVar();
            const part = trap.x;
            const depth = trap.y;
            const along = trap.z;
            const turn = trap.w;
            /** A triangle wave of period 1 (1 at whole numbers, 0 half-way): a band with no seam. */
            const ridge = (x) => abs(x.sub(floor(x)).mul(2.0).sub(1.0));

            // pearl: two poles, turning from each string's hole round the pearl and along every
            // thread, each level of the net its own way round (wide ramps, never stripes)
            const pole = smoothstep(0.2, 0.8, ridge(depth.mul(0.5).add(part.mul(0.25)).add(along.mul(0.9))));
            const albedo = mix(stoneA, stoneB, pole).toVar();
            // the stone's neon: one of the mood's three colours per level of the net, a pearl's
            // threads in the colour before its own; the next mood's colours arrive piece by piece
            // (never a straight mix of complements)
            const bandN = depth.add(part).div(3.0).add(1 / 6).fract();
            const m1 = smoothstep(0.28, 0.38, bandN);
            const m2 = smoothstep(0.61, 0.71, bandN);
            const neon1 = mix(mix(neonA1, neonB1, m1), neonC1, m2);
            const neon2 = mix(mix(neonA2, neonB2, m1), neonC2, m2);
            const when = ridge(depth.mul(0.37).add(part.mul(0.19)).add(along.mul(0.4))).mul(0.7);
            const neon = mix(neon1, neon2, smoothstep(when, when.add(0.3), mk)).toVar();

            // the core's light
            const toH = heartPos.sub(p).toVar();
            const dH = length(toH).toVar();
            const L = toH.div(max(dH, 1e-4)).toVar();
            const fall = float(1.3).div(dH.mul(dH).mul(9.0).add(1.0)).toVar();
            // shadows from the light map, read a hair off the stone (its own face must not shade it)
            const lifted = p.add(n.mul(t.mul(u.pixelAngle).mul(3.0).add(0.004))).toVar();
            const ready = u.light.x;
            const visC = lightVis(map, lifted.sub(heartPos), dH.mul(0.02).add(0.008)).toVar();
            // how far the core's light reaches this point (0 in shadow): its glints follow it too
            const shC = mix(float(1), visC, ready.mul(u.light.y)).toVar();
            fall.mulAssign(shC.mul(0.82).add(0.18));
            // the gem's facets throw part of its light as beams: brighter where one lands
            const beamOn = (toLight) => ksBeams(ksGemFrame(toLight.negate(), gemRot))
                .mul(BEAM.stoneGain)
                .add(BEAM.stoneBase);
            if (stoneBeams) fall.mulAssign(beamOn(L));
            const lit = clamp(dot(n, L).mul(0.75).add(0.25), 0.0, 1.0).mul(fall).toVar();
            // the nearest jewel's light (it gives way where it stands on the core itself)
            const cellJ = floor(p.sub(jewelBase).div(P).add(0.5)).toVar();
            const J = jewelBase.add(cellJ.mul(P)).toVar();
            const toJ = J.sub(p).toVar();
            const dJ = length(toJ).toVar();
            const LJ = toJ.div(max(dJ, 1e-4)).toVar();
            const away = smoothstep(0.04, 0.4, length(J.sub(heartPos)));
            const twinkle = sin(u.pulse.mul(0.7).add(lanternSeed(cellJ).mul(TAU))).mul(0.25).add(0.75);
            const visJ = lightVis(map, lifted.sub(J), dJ.mul(0.02).add(0.008));
            // every jewel is the core's image: its facets throw the same beams
            const beamJ = stoneBeams ? beamOn(LJ) : float(1);
            const fallJ = float(2.2).div(dJ.mul(dJ).mul(3.0).add(1.0)).mul(away).mul(twinkle)
                .mul(mix(float(1), visJ.mul(0.82).add(0.18), ready))
                .mul(beamJ)
                .toVar();
            const litJ = clamp(dot(n, LJ).mul(0.75).add(0.25), 0.0, 1.0).mul(fallJ);

            const f1 = clamp(float(1).add(dot(n, rd)), 0.0, 1.0);
            const rim = f1.mul(f1).mul(f1);
            const sky = haze.mul(n.y.mul(0.35).add(0.65));
            col.assign(albedo.mul(heartCol.mul(lit.add(litJ).mul(lightK)).add(sky.mul(0.8))).mul(ao));
            // lustre: the pearl's soft broad highlight toward the core and the nearest jewel, in the
            // film's colours (below)
            const hv = normalize(L.sub(rd));
            const g = clamp(dot(n, hv), 0.0, 1.0);
            const g2 = g.mul(g);
            const g8 = g2.mul(g2).mul(g2).mul(g2);
            const hvJ = normalize(LJ.sub(rd));
            const gJ = clamp(dot(n, hvJ), 0.0, 1.0);
            const gJ2 = gJ.mul(gJ);
            const gJ8 = gJ2.mul(gJ2).mul(gJ2).mul(gJ2);
            const lustre = heartCol.mul(g8.mul(g8).mul(g8).mul(fall))
                .add(jewelCol.mul(gJ8.mul(gJ8).mul(gJ8).mul(fallJ)))
                .mul(GLOSS.lustre)
                .toVar();
            // fluorescence: as under black light, the pearl's turning edges glow in their own neon
            col.addAssign(neon.mul(rim.mul(0.3).mul(fall.add(fallJ).mul(0.8).add(0.3))).mul(ao.mul(0.6).add(0.4)));

            // ── nacre: the stone's gloss mirrors the core and the nearest jewels, tinted by a
            // thin film whose thickness changes level by level of the net and round each pearl
            // from its strings' holes, and drifts with the breath: each pearl an oil-slick of the
            // mood's light (Indra's net: every jewel seen in every pearl) ──
            const cosV = clamp(dot(n, rd.negate()), 0.0, 1.0).toVar();
            const grazing = float(1).sub(cosV);
            const grazing2 = grazing.mul(grazing);
            const fres = grazing2.mul(grazing2).mul(grazing).mul(1.0 - GLOSS.f0).add(GLOSS.f0)
                .toVar();
            const refl = rd.sub(n.mul(dot(rd, n).mul(2.0))).toVar();
            // the film's path: thickness × the cosine inside it (index 1.3), in waves
            const cosT = sqrt(max(float(1).sub(float(1).sub(cosV.mul(cosV)).div(1.69)), 0.0));
            const thick = ridge(depth.mul(0.31).add(part.mul(0.17)).add(along.mul(1.3))).mul(1.4)
                .add(0.8);
            const filmPhase = thick.mul(cosT).mul(TAU * 1.5).add(breath.mul(0.3)).toVar();
            const film = cos(vec3(filmPhase, filmPhase.add(2.094), filmPhase.add(4.189))).mul(0.5).add(0.5);
            const tint = mix(vec3(1.0), film.mul(1.7), GLOSS.film).toVar();
            // the core: a highlight the size of its glow, spread by the gloss's roughness (the
            // peak falls as the spread grows), where its light reaches the stone
            const aC = u.heart.w.mul(3.5).div(max(dH, 0.02));
            const aC2 = aC.mul(aC);
            const wC = aC2.add(GLOSS.rough2).toVar();
            const angC = float(1).sub(dot(refl, L)).mul(2.0);
            const specC = exp(angC.div(wC).negate()).mul(aC2.div(wC)).mul(GLOSS.core)
                .add(exp(angC.div(GLOSS.sheenW).negate()).mul(GLOSS.sheen))
                .mul(shC)
                .mul(coreK);
            const gloss = heartCol.mul(specC).toVar();
            // the jewels: the first cells the reflected ray crosses (a short walk), each jewel a
            // point of its colour
            const g0r = p.sub(jewelBase).div(P).add(0.5).toVar();
            const cellR = floor(g0r).toVar();
            const stepR = sign(refl).toVar();
            const tDR = vec3(P).div(max(abs(refl), vec3(1e-4))).toVar();
            const tMR = cellR.add(max(stepR, vec3(0.0))).sub(g0r).mul(stepR).mul(tDR)
                .toVar();
            if (glossCells > 0) {
                Loop(glossCells, () => {
                    const Jr = jewelBase.add(cellR.mul(P)).toVar();
                    const oj = Jr.sub(p).toVar();
                    const tj = dot(oj, refl).toVar();
                    const dJr = max(length(oj), 0.02).toVar();
                    const onJr = smoothstep(0.02, 0.12, length(Jr.sub(heartPos)));
                    If(tj.greaterThan(0.0).and(onJr.greaterThan(0.001)), () => {
                        const angJ = max(dot(oj, oj).sub(tj.mul(tj)), 0.0).div(dJr.mul(dJr));
                        const aJ = float(GLOSS.jewelSize).div(dJr);
                        const aJ2 = aJ.mul(aJ);
                        const wJ = aJ2.add(GLOSS.rough2);
                        const twR = sin(u.pulse.mul(0.7).add(lanternSeed(cellR).mul(TAU))).mul(0.25).add(0.75);
                        gloss.addAssign(jewelCol.mul(exp(angJ.div(wJ).negate()).mul(aJ2.div(wJ)).mul(GLOSS.jewel)
                            .mul(twR)
                            .mul(onJr)
                            .mul(exp(tj.mul(fogK).negate()))));
                    });
                    If(tMR.x.lessThan(tMR.y).and(tMR.x.lessThan(tMR.z)), () => {
                        cellR.x.addAssign(stepR.x);
                        tMR.x.addAssign(tDR.x);
                    }).ElseIf(tMR.y.lessThan(tMR.z), () => {
                        cellR.y.addAssign(stepR.y);
                        tMR.y.addAssign(tDR.y);
                    }).Else(() => {
                        cellR.z.addAssign(stepR.z);
                        tMR.z.addAssign(tDR.z);
                    });
                });
            }
            // A wide reflection of the lit vault gives the pearls a curved shoulder, including
            // the ones in the long dark gaps between lights. Its hue follows the nacre.
            const band = dot(refl, vec3(0.31, 0.83, -0.46)).sub(0.32).toVar();
            const shoulder = exp(band.mul(band).mul(-10.0)).toVar();
            const foil = mix(mix(neonC1, neonC2, mk), glowCol, smoothstep(-0.17, 0.16, band));
            const crest = shoulder.mul(shoulder).mul(shoulder).mul(shoulder);
            const lacquer = foil.mul(shoulder.mul(0.26)).mul(tint)
                .add(glowCol.mul(crest.mul(0.14))).add(albedo.mul(0.85));
            col.addAssign(lacquer.mul(part).mul(ao.add(0.35)).mul(lightK));
            gloss.addAssign(glowCol.mul(film).mul(GLOSS.edge));
            // (occluded as the old glint was: the net's deep crevices stay dark)
            col.addAssign(gloss.mul(fres).add(lustre).mul(tint).mul(ao)
                .mul(lightK));

            // ── veins: a mandala of standing waves round every jewel, cut by the stone ──
            // Rings: the nodal shells of the nearest source's sound, flowing outward with the
            // breath (inward as the light sinks). Petals: twelve round the source's vertical axis.
            const srcIsCore = dH.lessThan(dJ);
            const src = mix(J, heartPos, float(srcIsCore)).toVar();
            const dSrc = min(dH, dJ).toVar();
            const vs = p.sub(src);
            const petals = cos(atan(vs.z, vs.x.add(1e-7)).mul(12.0).add(breath.mul(0.5)));
            const petal = smoothstep(-0.35, 0.65, petals);
            const wr = cos(dSrc.mul(RING_K).sub(breath.mul(2.0))).toVar();
            const aa = max(fwidth(wr), 0.02).toVar();
            // where the rings crowd under a pixel they fade instead of tangling
            const legible = float(1).sub(smoothstep(0.35, 1.1, aa));
            const vein = exp(abs(wr).div(aa).mul(-1.8)).mul(petal.mul(0.55).add(0.45)).mul(legible).toVar();
            const droneRings = exp(dH.mul(-2.5)).mul(u.heartState.y).mul(sin(u.pulse.mul(2.0)).mul(0.3).add(0.9));
            const veinGain = float(VEIN_REST).add(fall.mul(3.2)).add(fallJ.mul(2.0)).add(resonance.mul(1.2))
                .add(trance.mul(0.7))
                .add(droneRings.mul(2.5))
                .mul(float(1).sub(sink.mul(0.85)))
                .toVar();

            // ── on the threads: the resonant light, beads of it running along every string from
            // its knot (in the string's own measure, so every arc of every image carries them,
            // smaller as the arc is smaller; inward as the light sinks); where they crowd under a
            // pixel they fade, and on a thread close to the eye each is a thin ring (BEAD_HALF_PX) ──
            const run = along.mul(STRING_K).sub(breath.mul(2.0)).add(depth.mul(2.1)).toVar();
            const fwRun = fwidth(run).toVar();
            // the place on the nearest bead (-π..π), narrowed where the bead would be wider than
            // BEAD_HALF_PX (far beads keep their own width: the squeeze is 1)
            const off = run.sub(floor(run.div(TAU).add(0.5)).mul(TAU));
            const squeeze = max(float(1), float(BEAD_HALF_RAD / BEAD_HALF_PX).div(max(fwRun, 1e-4)));
            const swell = cos(clamp(off.mul(squeeze), -Math.PI, Math.PI)).mul(0.5).add(0.5).toVar();
            const swell2 = swell.mul(swell);
            const bead = swell2.mul(swell2).mul(swell2).mul(float(1).sub(smoothstep(0.5, 1.6, fwRun)));
            // Two twisted strands are visible in the nearby strings. Their broad polish and
            // the bright travelling bead have different scales; fine wire resolves as one strand.
            const twist = cos(turn.mul(4.0)).mul(cos(run.mul(0.5))).mul(0.5).add(0.5);
            const braid = twist.mul(twist).mul(0.14).mul(float(1).sub(smoothstep(0.18, 0.8, fwRun)));
            vein.assign(mix(max(vein, bead.mul(0.85).add(braid)), vein, part));

            // ── on the knots' pearls: each pearl's own nodal figure ──
            // Each great pearl is set in a double basket of curved wire. The two families of
            // lines cross where their cosines coincide; eight turns close across the cell mirrors.
            // Rolled into each setting is a moving highlight, stronger as the light reaches it.
            const polar = acos(clamp(along.div(NET.pearl), 0.0, 1.0)).toVar();
            const latitude = polar.mul(FIGURE_K).add(cos(breath.mul(0.25)).mul(0.52)).toVar();
            const longitude = turn.mul(8.0);
            const tracks = vec2(latitude.add(longitude), latitude.sub(longitude)).mul(0.5).toVar();
            const widths = max(fwidth(tracks), vec2(0.012)).toVar();
            const strands = vec2(1).sub(smoothstep(vec2(0.0), widths.mul(0.86).add(0.012), abs(sin(tracks))))
                .mul(vec2(1).sub(smoothstep(vec2(0.45), vec2(1.3), widths))).toVar();
            const wire = max(strands.x, strands.y);
            const running = cos(latitude.sub(breath)).mul(0.25).add(0.75);
            const figure = wire.mul(running).mul(exp(dSrc.div(-FIGURE_REACH)).mul(0.77).add(0.33))
                .mul(float(1.15).add(mandala.mul(2.0)));
            const bearer = part.mul(float(1).sub(clamp(depth, 0.0, 1.0))).toVar();
            vein.assign(mix(vein, figure.add(vein.mul(0.15)), bearer));
            veinGain.addAssign(bearer.mul(0.25));
            col.addAssign(neon.mul(vein).mul(veinGain).mul(ao.mul(0.55).add(0.45)).mul(veinTier));

            // ── strikes: each lock's wavefront crossing the stone (their light gathered, then
            // capped softly: many at once must not wash the frame white) ──
            const evCol = vec3(0).toVar();
            Loop({
                start: int(0), end: int(u.counts.x), type: 'int', condition: '<', name: 'sk',
            }, ({ sk }) => {
                const A = u.strikes.element(sk.mul(STRIKE_ROWS));
                const B = u.strikes.element(sk.mul(STRIKE_ROWS).add(1));
                const C = u.strikes.element(sk.mul(STRIKE_ROWS).add(2));
                const age = A.w;
                const r = age.mul(C.y);
                const dist = length(p.sub(A.xyz));
                const x = dist.sub(r);
                const width = float(0.035).add(C.z.mul(0.025));
                const front = exp(x.div(width).mul(x.div(width)).negate());
                // the note rings on where the front has passed: concentric ripples at its own
                // wavelength round the struck point, breathing outward and dying away (its cymatic
                // signature, longer than the front)
                const behind = smoothstep(0.0, 0.03, x.negate());
                const ripple = sin(dist.div(C.x).sub(age.mul(3.0)).mul(TAU)).mul(0.5).add(0.5);
                const r3 = ripple.mul(ripple).mul(ripple);
                const rings = r3.mul(exp(dist.mul(-3.0))).mul(exp(age.mul(-0.8))).mul(behind).mul(B.w);
                const fade = exp(age.mul(-1.05)).mul(B.w);
                const near = float(1).div(dist.mul(dist).mul(1.5).add(1.0));
                const light = front.mul(2.4).add(vein.mul(front).mul(3.0)).mul(fade).mul(near.mul(0.7).add(0.3))
                    .add(rings.mul(1.6));
                evCol.addAssign(B.xyz.mul(light).mul(ao.mul(0.5).add(0.5)));
                // the struck point floods the pearls and threads round it with the piece's light for
                // an instant (a note struck in the open air of a hall reaches the stone about it)
                const toS = A.xyz.sub(p);
                const ds2 = max(dot(toS, toS), 1e-6);
                const Ls = toS.div(sqrt(ds2));
                const fallS = float(1).div(ds2.mul(STRIKE_FLOOD).add(0.25));
                const flood = clamp(dot(n, Ls).mul(0.75).add(0.25), 0.0, 1.0).mul(fallS).mul(exp(age.mul(-3.0)))
                    .mul(B.w);
                const takes = albedo.mul(8.0).add(rim.mul(0.5)).add(0.02);
                evCol.addAssign(B.xyz.mul(flood).mul(takes).mul(ao.mul(0.6).add(0.4)));
            });

            // ── harmonics: a clear's spherical standing wave about the core ──
            Loop({
                start: int(0), end: int(u.counts.y), type: 'int', condition: '<', name: 'hm',
            }, ({ hm }) => {
                const H0 = u.harmonics.element(hm.mul(HARMONIC_ROWS));
                const H1 = u.harmonics.element(hm.mul(HARMONIC_ROWS).add(1));
                const reach = H0.x;
                const mode = H0.z;
                const strength = H0.w;
                const inside = smoothstep(reach, reach.sub(0.35), dH);
                const phase = dH.mul(mode.mul(5.5).add(4.0)).sub(H0.y.mul(2.0));
                const node = abs(cos(phase.mul(Math.PI)));
                const shell = exp(node.div(max(fwidth(phase).mul(Math.PI), 0.03)).mul(-1.0));
                // the chord's front crosses every hall's stone, lighting its veins as it passes
                const xf = dH.sub(reach).div(0.06);
                const front = exp(xf.mul(xf).negate());
                const wave = shell.mul(inside).add(vein.mul(inside).mul(0.6)).add(front.mul(vein.mul(3.0).add(0.6)));
                evCol.addAssign(H1.xyz.mul(wave).mul(strength).mul(ao.mul(0.5).add(0.5)));
            });

            // fog thickens with distance (the first half unit is clear)
            const evPeak = max(evCol.x, max(evCol.y, evCol.z));
            col.addAssign(evCol.div(evPeak.mul(0.35).add(1.0)));
            const transmission = exp(max(t.sub(0.5), 0.0).mul(fogK).negate());
            // On short marches, distant threads can reach the final step before
            // the ray converges. Ease their contrast into the same air a miss sees.
            const detail = steps <= 46 ? smoothstep(0.0, 0.28, occ) : float(1);
            col.assign(mix(airGlow, col, transmission.mul(detail)));
        }).Else(() => {
            col.assign(airGlow);
        });

        // ── the jewels the ray passes on its way (a walk through the lattice's cells) ──
        const g0 = ro.sub(jewelBase).div(P).add(0.5).toVar();
        const cell = floor(g0).toVar();
        const stepDir = sign(rd).toVar();
        const inv = vec3(1.0).div(max(abs(rd), vec3(1e-4))).toVar();
        const tDelta = inv.mul(P).toVar();
        const firstEdge = cell.add(max(stepDir, vec3(0.0))).sub(g0).mul(stepDir).toVar();
        const tMax = firstEdge.mul(tDelta).toVar();
        const jewels = vec3(0).toVar();
        // the light in the air reaches as far as the stone (or the fog's end)
        const tAir = min(tEnd, FAR).toVar();
        const airLight = vec3(0).toVar();
        const airGain = u.light.z.mul(lightK).toVar();
        // the ray in the gem's own (turned) frame: the beams' axes are fixed in it
        const rdG = ksGemFrame(rd, gemRot).toVar();
        const lanternRight = u.camWorld.mul(vec4(1, 0, 0, 0)).xyz.toVar();
        const lanternUp = u.camWorld.mul(vec4(0, 1, 0, 0)).xyz.toVar();
        const lanternGlass = mix(neonC1, neonC2, mk).toVar();
        /**
         * A light's beams along the ray between a and b (ksBeamLobe: each facet's beam in closed
         * form), per unit of the light's strength over h. `oc` and `tc` place the light (from the
         * eye; where the ray passes closest); `shadowK` how far the light map shadows them (0: not
         * at all, and no lookup), looked up once where each beam crosses.
         */
        const beamsAlong = (oc, tc, a, b, reach, shadowK) => {
            const q = rd.mul(tc).sub(oc).toVar();
            const hr = max(length(q), 1e-4).toVar();
            const eG = ksGemFrame(q.div(hr), gemRot).toVar();
            const thA = atan(a.sub(tc).div(hr)).toVar();
            const thB = atan(b.sub(tc).div(hr)).toVar();
            const sum = float(0).toVar();
            // one loop over the facets' axes (a table: unrolled, six beams at two sites were 15 KB)
            Loop({
                start: int(0), end: int(beamAxes), type: 'int', condition: '<', name: 'bx',
            }, ({ bx }) => {
                const ax = u.beamAxes.element(bx).xyz;
                const lobe = ksBeamLobe(dot(eG, ax), dot(rdG, ax), thA, thB).toVar();
                If(lobe.x.greaterThan(1e-4), () => {
                    const ts = tc.add(hr.mul(tan(lobe.y))).toVar();
                    const v = rd.mul(ts).sub(oc).toVar();
                    const r = length(v).toVar();
                    const rr = r.div(reach);
                    const carried = exp(rr.mul(rr).add(max(ts.sub(0.5), 0.0).mul(fogK)).negate());
                    const vis = float(1).toVar();
                    If(shadowK.greaterThan(0.0), () => {
                        vis.assign(mix(float(1), lightVis(map, v, ts.mul(0.01).add(0.015)), shadowK));
                    });
                    sum.addAssign(lobe.x.mul(vis).mul(carried));
                });
            });
            return sum;
        };
        // where the walk entered the current cell
        const tEnter = float(0).toVar();
        Loop(jewelCells, ({ i: walked }) => {
            If(tEnter.greaterThan(tEnd.add(JEWEL_HIDDEN)), () => {
                Break();
            });
            const image = jewelBase.add(cell.mul(P)).toVar();
            const oc = image.sub(ro).toVar();
            const tc = dot(oc, rd).toVar();
            const d2 = max(dot(oc, oc).sub(tc.mul(tc)), 0.0).toVar();
            const onCore = smoothstep(0.02, 0.12, length(image.sub(heartPos))).toVar();
            const seen = smoothstep(0.0, 0.04, tEnd.sub(tc)).mul(smoothstep(0.0, 0.04, tc)).mul(onCore);
            const seed = lanternSeed(cell).toVar();
            const tw = sin(u.pulse.mul(0.7).add(seed.mul(TAU))).mul(0.25).add(0.75).toVar();

            // ── this cell's jewel lights the air the ray crosses inside the cell (the cells are
            // centred on their jewels, so where one jewel's air ends the next one's matches it):
            // its dim even glow and its beams, both in closed form; the near cells' beams are
            // shadowed by the light map where each crosses the ray, the furthest cells keep only
            // the glow ──
            const tExit = min(tMax.x, min(tMax.y, tMax.z));
            const a = max(tEnter, AIR_CLEAR).toVar();
            const b = min(tExit, tAir).toVar();
            If(b.greaterThan(a).and(onCore.greaterThan(0.001)), () => {
                const hj = sqrt(d2.add(AIR.jewelR02)).toVar();
                const span = atan(b.sub(tc).div(hj)).sub(atan(a.sub(tc).div(hj)));
                // the glow is carried through the dark air and the fog as at the ray's nearest point
                const tn = clamp(tc, a, b);
                const along = tn.sub(tc);
                const carried = exp(along.mul(along).add(d2).div(-(AIR.jewelReach ** 2))
                    .sub(max(tn.sub(0.5), 0.0).mul(fogK)));
                const beams = float(0).toVar();
                if (airBeamCells > 0) {
                    If(walked.lessThan(int(airBeamCells)), () => {
                        const shadowJ = select(walked.lessThan(int(airCells)), u.light.x, float(0)).toVar();
                        beams.assign(beamsAlong(oc, tc, a, b, AIR.jewelReach, shadowJ));
                    });
                }
                const light = span.mul(carried).mul(BEAM.airBase).add(beams.mul(BEAM.airGain)).div(hj);
                airLight.addAssign(jewelCol.mul(light.mul(tw).mul(onCore).mul((2.2 / 3) * AIR.jewel)));
            });
            // The beams above account for long-range scatter. Only rays close to the
            // light need the glass sphere, its inclined orbit, or an event's colour.
            If(d2.lessThan(0.09).and(seen.greaterThan(0.001)), () => {
                const size = seed.mul(0.014).add(0.021).toVar();
                const q = rd.mul(tc).sub(oc).div(size).toVar();
                const px = dot(q, lanternRight).toVar();
                const py = dot(q, lanternUp).toVar();
                const r = sqrt(d2).div(size).toVar();
                const aa = max(tc.mul(u.pixelAngle).div(size), 0.045).toVar();
                const disc = float(1).sub(smoothstep(float(1).sub(aa), float(1).add(aa), r));
                const shell = float(1).sub(smoothstep(0.055, aa.add(0.21), abs(r.sub(0.85))));
                const slope = seed.sub(0.5).mul(1.3);
                const ey = py.sub(px.mul(slope)).mul(2.6);
                const ellipse = length(vec2(px, ey));
                const orbit = float(1).sub(smoothstep(0.035, aa.mul(1.8).add(0.11), abs(ellipse.sub(1.8))))
                    .mul(smoothstep(-1.2, 0.5, ey).mul(0.7).add(0.3));
                const foil = mix(jewelCol.mul(0.5), lanternGlass, seed.mul(0.55).add(0.35));
                const light = foil.mul(disc.mul(0.58).add(orbit.mul(1.1)))
                    .add(jewelCol.mul(exp(r.mul(r).mul(-2.4)).mul(2.5).add(shell.mul(disc).mul(0.9))))
                    .add(foil.mul(exp(r.mul(-0.82)).mul(0.63))).toVar();
                const xs = length(image.sub(u.pingStrike.xyz)).sub(u.pingStrike.w).div(0.14);
                const xh = length(image.sub(heartPos)).sub(u.pingHarm.x).div(0.16);
                const response = u.pingStrikeCol.xyz.mul(exp(xs.mul(xs).negate()).mul(u.pingStrikeCol.w))
                    .add(u.pingHarmCol.xyz.mul(exp(xh.mul(xh).negate()).mul(u.pingHarm.y)));
                light.addAssign(response.mul(disc.add(orbit).mul(3.2)));
                jewels.addAssign(light.mul(seen).mul(tw).mul(exp(tc.mul(fogK).mul(-0.85))));
            });
            // the next cell: across whichever wall the ray reaches first
            If(tMax.x.lessThan(tMax.y).and(tMax.x.lessThan(tMax.z)), () => {
                tEnter.assign(tMax.x);
                cell.x.addAssign(stepDir.x);
                tMax.x.addAssign(tDelta.x);
            }).ElseIf(tMax.y.lessThan(tMax.z), () => {
                tEnter.assign(tMax.y);
                cell.y.addAssign(stepDir.y);
                tMax.y.addAssign(tDelta.y);
            }).Else(() => {
                tEnter.assign(tMax.z);
                cell.z.addAssign(stepDir.z);
                tMax.z.addAssign(tDelta.z);
            });
        });
        col.addAssign(jewels.mul(lightK.mul(0.55)));

        // ── the core lights the air: its dim even glow and its beams, both in closed form, the
        // beams shadowed by the light map where each crosses the ray (the pearls round the core
        // cut them into shafts) ──
        const ocC = heartPos.sub(ro).toVar();
        const tcC = dot(ocC, rd).toVar();
        const d2C = max(dot(ocC, ocC).sub(tcC.mul(tcC)), 0.0).toVar();
        const hC = sqrt(d2C.add(AIR.coreR02)).toVar();
        const spanC = max(atan(tAir.sub(tcC).div(hC)).sub(atan(float(AIR_CLEAR).sub(tcC).div(hC))), 0.0);
        const tnC = clamp(tcC, AIR_CLEAR, max(tAir, AIR_CLEAR));
        const alongC = tnC.sub(tcC);
        const carriedC = exp(alongC.mul(alongC).add(d2C).div(-(AIR.coreReach ** 2))
            .sub(max(tnC.sub(0.5), 0.0).mul(fogK)));
        const shadowC = u.light.x.mul(u.light.y).toVar();
        const beamsC = beamsAlong(ocC, tcC, float(AIR_CLEAR), max(tAir, AIR_CLEAR), AIR.coreReach, shadowC);
        const lightC = spanC.mul(carriedC).mul(BEAM.airBase).add(beamsC.mul(BEAM.airGain)).div(hC);
        airLight.addAssign(heartCol.mul(lightC.mul((1.3 / 9) * AIR.core)));
        col.addAssign(airLight.mul(airGain));

        // ── the air: the strikes' shells, faintly, where the ray passes through them ──
        const strikeAir = vec3(0).toVar();
        Loop({
            start: int(0), end: int(u.counts.x), type: 'int', condition: '<', name: 'sa',
        }, ({ sa }) => {
            const A = u.strikes.element(sa.mul(STRIKE_ROWS));
            const B = u.strikes.element(sa.mul(STRIKE_ROWS).add(1));
            const C = u.strikes.element(sa.mul(STRIKE_ROWS).add(2));
            const r = A.w.mul(C.y);
            const oc = A.xyz.sub(ro);
            const tc = dot(oc, rd);
            const dc2 = max(dot(oc, oc).sub(tc.mul(tc)), 0.0);
            const inside = r.mul(r).sub(dc2);
            const reach = sqrt(max(inside, 0.0));
            // the near crossing of the shell, if the ray meets it at all and before the stone
            const tn = tc.sub(reach);
            const seen = smoothstep(0.0, 0.05, tEnd.sub(tn)).mul(smoothstep(0.0, 0.05, tn))
                .mul(smoothstep(0.0, 0.0004, inside));
            // only the thinnest rim of the wavefront shows in the air, and only while it is young
            const graze = exp(reach.div(max(r, 0.05)).mul(-28.0));
            const fade = exp(A.w.mul(-2.6)).mul(B.w).mul(exp(r.mul(-2.0)));
            col.addAssign(B.xyz.mul(graze.mul(seen).mul(fade).mul(0.7)));
            // the strike lights the mist round it for an instant (in closed form, up to the stone:
            // the stone in front of it hides it, the stone behind it stands out against it), the
            // light pooling close round the struck point
            const hS = sqrt(dc2.add(STRIKE_AIR.r02));
            const glowS = atan(tEnd.sub(tc).div(hS)).sub(atan(tc.negate().div(hS))).div(hS)
                .mul(exp(sqrt(dc2).div(-STRIKE_AIR.reach)));
            const flashS = exp(A.w.mul(-STRIKE_AIR.decay)).mul(B.w).mul(C.z.mul(STRIKE_AIR.hard).add(1.0));
            strikeAir.addAssign(B.xyz.mul(glowS.mul(flashS).mul(exp(max(tc.sub(0.5), 0.0).mul(fogK).negate()))));
            // A soft note opens its own petal count. A hard drop cleaves the air above impact
            // with two tapering rails; their separation grows upward to the ends of the trails.
            const age = A.w;
            const pc = ro.add(rd.mul(tc)).sub(A.xyz);
            const dS = sqrt(dc2);
            const right = u.camWorld.mul(vec4(1.0, 0.0, 0.0, 0.0)).xyz;
            const up = u.camWorld.mul(vec4(0.0, 1.0, 0.0, 0.0)).xyz;
            const px = dot(pc, right).toVar();
            const py = dot(pc, up).toVar();
            const bloomR = float(0.009).add(age.mul(0.025)).toVar();
            const xs = dS.div(bloomR).toVar();
            const mark = float(0).toVar();
            If(C.z.greaterThan(0.5), () => {
                const trail = float(0.045).add(C.w.mul(0.27)).mul(exp(age.mul(-1.7)));
                const v = clamp(py.div(max(trail, 0.003)), 0, 1).toVar();
                const taper = float(1).sub(v);
                const rail = abs(abs(px).sub(v.mul(0.028))).div(taper.mul(0.004).add(0.0015));
                const streak = exp(rail.negate()).mul(taper).mul(smoothstep(0, 0.006, py));
                const cut = abs(px).mul(0.52).add(abs(py).mul(2.3)).div(bloomR);
                mark.assign(streak.mul(3.1).add(exp(cut.negate()).mul(2.7)));
            }).Else(() => {
                const ang = atan(py, px.add(1e-7));
                const lobe = cos(ang.mul(C.w).add(age.mul(2.5))).mul(0.5).add(0.5);
                const xr = xs.div(lobe.mul(1.1).add(0.7));
                mark.assign(exp(xr.mul(xr).negate()).mul(2.2));
            });
            const sparkSeen = smoothstep(0.0, 0.03, tEnd.sub(tc)).mul(smoothstep(0.0, 0.03, tc));
            const hot = exp(xs.mul(xs).mul(-5.0).sub(age.mul(10))).mul(3.5);
            col.addAssign(B.xyz.mul(mark.mul(exp(age.mul(-2.8)))).add(vec3(hot)).mul(sparkSeen).mul(B.w));
        });

        // the strikes' light in the mist, gathered and capped softly (several at once must not
        // wash the frame white)
        strikeAir.mulAssign(STRIKE_AIR.gain);
        col.addAssign(strikeAir.div(max(strikeAir.x, max(strikeAir.y, strikeAir.z)).mul(STRIKE_AIR.cap).add(1.0)));

        // The gem etches the standing wave in the air. A single clear leaves a clean halo;
        // larger intervals resolve into paired arcs, a trefoil and a four-petal cross. The
        // negative orders curl into spirals and a broken chain contracts toward the gem.
        // Only the small disc around each visible jewel image evaluates these curves.
        If(u.counts.y.greaterThan(0).and(d2C.lessThan(0.105)).and(tEnd.greaterThan(tcC)), () => {
            const q = rd.mul(tcC).sub(ocC).toVar();
            const horizontal = u.camWorld.mul(vec4(1, 0, 0, 0)).xyz;
            const vertical = u.camWorld.mul(vec4(0, 1, 0, 0)).xyz;
            const thetaH = atan(dot(q, vertical), dot(q, horizontal).add(1e-7)).toVar();
            const radiusH = sqrt(d2C).toVar();
            const ink = vec3(0).toVar();
            Loop({
                start: int(0), end: int(u.counts.y), type: 'int', condition: '<', name: 'ha',
            }, ({ ha }) => {
                const H0 = u.harmonics.element(ha.mul(HARMONIC_ROWS)).toVar();
                const H1 = u.harmonics.element(ha.mul(HARMONIC_ROWS).add(1)).toVar();
                const k = min(H0.y, 1.55).toVar();
                const outward = float(0.038).add(k.mul(0.103));
                const outer = select(H1.w.equal(CHIME.release), float(0.19).sub(k.mul(0.093)), outward).toVar();
                const rr = radiusH.div(outer).toVar();
                const order = abs(H1.w);
                const winding = select(H1.w.lessThan(0), rr.mul(3.9), H0.y.mul(-0.65));
                const lobe = cos(thetaH.mul(order).add(winding).add(H0.y.mul(1.35)));
                const contour = lobe.mul(smoothstep(1, 2, order).mul(0.30)).add(1);
                const width = max(tcC.mul(u.pixelAngle).mul(1.2).div(outer), 0.026);
                const line = exp(abs(rr.sub(contour)).div(width).negate());
                const lace = exp(abs(rr.mul(1.42).sub(float(2).sub(contour))).div(width).negate());
                ink.addAssign(H1.xyz.mul(line.add(lace.mul(0.55))).mul(H0.w));
            });
            const crest = max(ink.x, max(ink.y, ink.z));
            col.addAssign(ink.div(crest.mul(0.65).add(0.64)));
        });

        // The heart hangs in a corona of alternating long and short rose petals.
        const tcH = max(tcC, 0.0).toVar();
        const off = rd.mul(tcH).sub(ocC).toVar();
        const dcH = length(off).toVar();
        const visible = smoothstep(0.0, 0.03, tEnd.sub(tcH)).toVar();
        // At the end of a run the petals close around the last ember. Starting
        // again opens them on the same envelope as the light returning to the hall.
        const radius = u.heart.w.mul(float(1).sub(sink.mul(0.46))).toVar();
        const x = dcH.div(radius).toVar();
        const pixel = max(u.pixelAngle.mul(tcH).div(radius), 0.005).toVar();
        const halo = exp(dcH.mul(-16.0)).mul(0.055).mul(u.heartState.y.mul(1.5).add(1.0));
        col.addAssign(jewelCol.mul(halo).mul(visible).mul(coreK));
        If(x.lessThan(12.0).and(visible.greaterThan(0.001)), () => {
            const right = u.camWorld.mul(vec4(1, 0, 0, 0)).xyz;
            const up = u.camWorld.mul(vec4(0, 1, 0, 0)).xyz;
            const angle = atan(dot(off, up), dot(off, right).add(1e-7));
            const petalPhase = angle.mul(6.0).add(u.pulse.mul(0.25)).toVar();
            const blade = cos(petalPhase.mul(2.0)).mul(0.5).add(0.5).toVar();
            const petal = blade.mul(blade).mul(cos(petalPhase).mul(0.5).add(1.55)).add(2.8).toVar();
            const s = x.div(petal);
            const veil = exp(s.mul(s).mul(-1.65)).mul(blade.mul(0.3).add(0.14));
            const lip = abs(x.sub(petal)).div(pixel.mul(0.65).add(0.065));
            const filigree = exp(lip.mul(lip).negate()).mul(blade.mul(0.25).add(0.11));
            const ring = cos(x.mul(1.4).sub(u.pulse.mul(1.6))).mul(0.5).add(0.5).toVar();
            const sound = ring.mul(ring).mul(ring).mul(exp(x.mul(-0.48))).mul(0.24);
            col.addAssign(jewelCol.mul(veil.add(filigree).add(sound)).mul(visible).mul(coreK));
            // A held back-to-back note hangs two concentric arcs outside the
            // petals; the small gaps turn slowly in opposite directions.
            If(u.heartState.y.greaterThan(0.025), () => {
                const drone = u.heartState.y;
                const clock = u.pulse.mul(0.25);
                const cantor = abs(x.sub(5.3).sub(drone.mul(0.6)))
                    .add(float(1).sub(smoothstep(-0.7, -0.3, cos(angle.mul(3).add(clock)))).mul(2));
                const echo = abs(x.sub(6.45))
                    .add(float(1).sub(smoothstep(-0.45, 0.1, cos(angle.mul(3).sub(clock)))).mul(2));
                const setting = exp(min(cantor, echo).div(pixel.add(0.07)).negate());
                col.addAssign(mix(lanternGlass, jewelCol, 0.38).mul(setting).mul(drone).mul(visible));
            });
        });

        // Intersect six pairs of facet planes. The entry and exit faces make different
        // polygons in the eye, so the stone has a cut silhouette and a pavilion visible through
        // the table. Only rays in its tiny circumscribed disc pay for the cut.
        const cutRadius = 2.25;
        If(x.lessThan(cutRadius).and(visible.greaterThan(0.001)), () => {
            const gemR = radius.mul(cutRadius);
            const local = ksGemFrame(off.div(gemR), gemRot).toVar();
            const enter = float(-100.0).toVar();
            const leave = float(100.0).toVar();
            const frontN = vec3(0, 1, 0).toVar();
            const backN = vec3(0, -1, 0).toVar();
            Loop(BEAM_AXES.length, ({ i }) => {
                const axis = u.beamAxes.element(i).xyz.toVar();
                const across = dot(rdG, axis).toVar();
                const side = select(across.greaterThanEqual(0.0), 1.0, -1.0).toVar();
                const invSlope = float(1).div(max(abs(across), 1e-6)).toVar();
                const origin = dot(local, axis).mul(side).toVar();
                // The dodecahedron's inradius / circumradius.
                const near = float(-0.794654).sub(origin).mul(invSlope).toVar();
                const far = float(0.794654).sub(origin).mul(invSlope).toVar();
                If(near.greaterThan(enter), () => {
                    enter.assign(near);
                    frontN.assign(axis.mul(side.negate()));
                });
                If(far.lessThan(leave), () => {
                    leave.assign(far);
                    backN.assign(axis.mul(side));
                });
            });
            const footprint = max(pixel.div(cutRadius), 0.002).toVar();
            const coverage = smoothstep(0.0, footprint.mul(1.6), leave.sub(enter));
            // Each pentagonal face is itself rose-cut. Its adjacent planes pick out five
            // wedge directions exactly, including where the crystal turns through a silhouette.
            const tangent = local.add(rdG.mul(enter)).sub(frontN.mul(0.794654)).toVar();
            const extent = float(-1.0).toVar();
            const sideN = vec3(1, 0, 0).toVar();
            Loop(BEAM_AXES.length, ({ i }) => {
                const candidate = u.beamAxes.element(i).xyz.toVar();
                const alignment = dot(candidate, frontN).toVar();
                const neighbour = candidate.mul(sign(alignment)).toVar();
                const outwards = dot(tangent, neighbour).toVar();
                If(abs(alignment).lessThan(0.9).and(outwards.greaterThan(extent)), () => {
                    extent.assign(outwards);
                    sideN.assign(neighbour);
                });
            });
            const acrossFace = clamp(extent.div(0.43927), 0.0, 1.0).toVar();
            const shoulderN = sideN.sub(frontN.mul(0.447214)).mul(1.118034).toVar();
            const alongEdge = dot(tangent, cross(frontN, shoulderN)).toVar();
            const star = smoothstep(0.58, 0.58 + 0.055, acrossFace.add(abs(alongEdge).mul(2.5)));
            const table = smoothstep(0.19, 0.28, acrossFace);
            const cutN = normalize(frontN.add(shoulderN.mul(mix(-0.73, 0.64, star).mul(table)))).toVar();
            const mirror = rdG.sub(cutN.mul(dot(rdG, cutN).mul(2.0))).toVar();
            const key = ksGemFrame(vec3(-0.46, 0.79, 0.40), gemRot).toVar();
            const returnLight = dot(mirror, key).toVar();
            const flame = smoothstep(0.42, 0.91, returnLight);
            const violet = smoothstep(0.56, 0.94, dot(mirror, ksGemFrame(vec3(0.92, 0.33, -0.20), gemRot)));
            // Light returned through the far facets forms a dark ruby and a second, smaller
            // bright star inside the table. Sloping crown facets catch champagne and violet.
            const pavilion = dot(shoulderN, key).negate().mul(0.8).add(dot(backN, key).mul(-0.35));
            const fire = smoothstep(0.25, 0.9, pavilion).mul(float(1).sub(star).mul(0.72).add(0.22));
            const ruby = jewelCol.mul(float(0.05).add(smoothstep(-0.68, 0.50, returnLight).mul(0.30)));
            const champagne = vec3(1.0, 0.64, 0.28).mul(flame.mul(1.5).add(fire.mul(0.95)));
            const cool = vec3(0.19, 0.055, 0.82).mul(violet.mul(0.85));
            const ridgeLight = smoothstep(float(1).sub(footprint.mul(1.6)), 1.0, acrossFace)
                .mul(smoothstep(-0.15, 0.8, returnLight)).mul(0.42);
            const gem = ruby.add(champagne).add(cool).add(vec3(1.0, 0.78, 0.85).mul(ridgeLight))
                .mul(min(coreK, 1.65));
            col.assign(mix(col, gem, coverage.mul(visible)));
        });
        // a four-line or perfect flash, coloured by the core
        col.addAssign(heartCol.mul(u.state.w.mul(0.08)));
        return vec4(max(col, vec3(0.0)).mul(u.exposure), 1.0);
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'KaleidosonicTemple';
    mesh.frustumCulled = false;
    mesh.renderOrder = 0;
    // (The mask is the temple's child: hidden with it, and drawn before it by its own order.)
    mesh.add(mask);
    return {
        mesh,
        material,
        geometry,
        scout,
        lightMap,
        /** Which pixels a frame marches (kaleidosonic-fields.js); the post chain switches it on. */
        fields,
        mask,
        /** The drawing buffer's size (pixels): the scout's blocks are laid over it. */
        setViewport(width, height) {
            const w = Math.max(1, Math.round(width));
            const h = Math.max(1, Math.round(height));
            scout?.setSize(w, h);
            u.scout.value.set(w, h, Math.ceil(w / SCOUT_TILE), Math.ceil(h / SCOUT_TILE));
        },
        /**
         * Before each frame (only while the temple is drawn): the field this frame marches, the
         * light map when it is stale, the scout.
         */
        prerender(renderer) {
            if (!mesh.visible) {
                fields.reset();
                return;
            }
            fields.begin();
            mask.visible = !fields.whole;
            uField.value = fields.field;
            uFlip.value = renderer?.backend?.isWebGPUBackend ? 0 : 1;
            lightMap.render(renderer);
            if (scout) scout.render(renderer);
        },
        dispose() {
            geometry.dispose();
            material.dispose();
            mask.material.dispose();
            scout?.dispose();
            lightMap.dispose();
        },
    };
}
