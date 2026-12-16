/**
 * Grainfields — cumulus over the pass. March only the interval between the lifting
 * condensation level and the anvil, bounded in distance as well as altitude.
 * The weather field is shared with the shadows. Inside it, advected 3D cells build
 * heads at several scales. Up to two shadow samples follow the light through the same
 * density, so a tower can cast into its own folds and across its neighbours.
 */
import * as THREE from 'three/webgpu';
import {
    Break, Fn, If, Loop, clamp, dot, exp, float, floor, fract, int, length, max, min, mix,
    normalize, screenCoordinate, smoothstep, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { PacedPasses } from '../shared/paced-passes.js';
import { DECK, mulberry32 } from './grainfields-core.js';
import {
    coreCover, deckPoint, gfHash21, weatherAt,
} from './grainfields-tsl.js';

export const CLOUD_RANGE = 29500;
export const MARCH_HZ = 60;
export const CLOUD_DEPTH = Object.freeze({ storm: 4950, broken: 3400 });
export const VOLUME_SIZE = 64;
const TILES = 8;
const STRIDE = VOLUME_SIZE + 2;
const WIDTH = STRIDE * TILES;
let atlas;

/**
 * Periodic cellular distance field. Splat only the neighbourhood of each seed
 * instead of searching 27 neighbours per voxel. One byte per voxel before packing.
 * Reads at different scales and orientations break up the recurrence.
 */
export function bakeCloudCells() {
    const n = VOLUME_SIZE;
    const random = mulberry32(0x6719c);
    const field = new Uint8Array(n ** 3);
    const count = 7;
    const step = n / count;
    for (let i = 0; i < count ** 3; i++) {
        const cx = ((i % count) + random()) * step;
        const cy = ((Math.floor(i / count) % count) + random()) * step;
        const cz = (Math.floor(i / (count * count)) + random()) * step;
        const r = step * (0.78 + random() * 0.32);
        const scale = 255 / (r * r);
        for (let z = Math.ceil(cz - r); z <= cz + r; z++) {
            const dz = (z - cz) ** 2;
            for (let y = Math.ceil(cy - r); y <= cy + r; y++) {
                const yz = dz + (y - cy) ** 2;
                if (yz >= r * r) continue;
                const line = (((z + n) % n) * n + ((y + n) % n)) * n;
                for (let x = Math.ceil(cx - r); x <= cx + r; x++) {
                    const j = line + ((x + n) % n);
                    const value = 255 - ((x - cx) ** 2 + yz) * scale;
                    if (value > field[j]) field[j] = value;
                }
            }
        }
    }
    return field;
}

/**
 * Each tile stores two neighbouring Z planes in RG. Bilinear filtering gives
 * both XY interpolants in one read. Duplicate the wrapped border on every side
 * so even a sample halfway across a tile boundary is independent of its neighbour.
 * The packed pixels survive a theme change. The device texture belongs to the march.
 */
export function packCloudCells(field) {
    const n = VOLUME_SIZE;
    const pixels = new Uint8Array(WIDTH * WIDTH * 2);
    for (let z = 0; z < n; z++) {
        const col = (z % TILES) * STRIDE;
        const row = Math.floor(z / TILES) * STRIDE;
        for (let y = -1; y <= n; y++) {
            const line = ((row + y + 1) * WIDTH + col) * 2;
            const source = ((y + n) % n) * n;
            for (let x = -1; x <= n; x++) {
                const xy = source + ((x + n) % n);
                const offset = line + 2 * (x + 1);
                pixels[offset] = field[z * n * n + xy];
                pixels[offset + 1] = field[((z + 1) % n) * n * n + xy];
            }
        }
    }
    return pixels;
}

function cloudTexture() {
    atlas ??= packCloudCells(bakeCloudCells());
    const tex = new THREE.DataTexture(atlas, WIDTH, WIDTH, THREE.RGFormat);
    tex.name = 'GrainfieldsCloudCells';
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
}

/** Two lobes of scattering for the cosine between the view and the light (1 for no preference). */
function phase(mu) {
    const hg = (g) => {
        const g2 = g * g;
        const denom = float(1 + g2).sub(mu.mul(2 * g)).max(1e-3);
        return float(1 - g2).div(denom.mul(denom.sqrt()));
    };
    const lobe = hg(0.6).mul(0.7).add(hg(-0.2).mul(0.3)).toVar();
    // Light scatters through the thin rim, with headroom for variation even when
    // the sun sits directly behind it. Away from the sun the two lobes are intact.
    return lobe.div(max(lobe.sub(1.0), 0.0).mul(0.16).add(1.0));
}

/**
 * The march: a target at `scale` of the drawing buffer, a quad that fills it, and render(renderer,
 * camera) to be called once a frame before the scene (it draws on the frames its `pace` finds
 * due). `steps` samples along a ray.
 */
export function createCloudMarch(u, t, { steps = 18, scale = 0.5 } = {}) {
    const volume = cloudTexture();
    const target = new THREE.RenderTarget(16, 16, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        stencilBuffer: false,
        samples: 0,
    });
    target.texture.name = 'grainfields-clouds';
    target.texture.minFilter = THREE.LinearFilter;
    target.texture.magFilter = THREE.LinearFilter;
    target.texture.generateMipmaps = false;
    u.cloudSteps.value = steps;
    const invViewProj = uniform(new THREE.Matrix4());
    const texel = uniform(new THREE.Vector2(1 / 640, 1 / 360));
    const material = new THREE.NodeMaterial();
    material.name = 'GrainfieldsCloudMarch';
    material.depthTest = false;
    material.depthWrite = false;
    material.fragmentNode = Fn(() => {
        const st = uv();
        // The quad's v runs down the target, as the screen's does.
        const far = invViewProj.mul(vec4(st.x.mul(2.0).sub(1.0), float(1.0).sub(st.y.mul(2.0)), 1.0, 1.0));
        const dir = normalize(far.xyz.div(far.w).sub(u.eye)).toVar();
        const light = vec3(0.0).toVar();
        const clear = float(1.0).toVar();
        If(dir.y.greaterThan(0.10).and(u.clearSky.lessThan(0.999)), () => {
            const storm = smoothstep(0.58, 0.94, u.cover).toVar();
            const depth = mix(float(CLOUD_DEPTH.broken), float(CLOUD_DEPTH.storm), storm).toVar();
            const near = float(DECK.base - 360).sub(u.eye.y).div(dir.y).max(0.0)
                .toVar();
            const farEdge = min(float(DECK.base).add(depth).sub(u.eye.y).div(dir.y), CLOUD_RANGE);
            const span = max(farEdge.sub(near), 0.0).toVar();
            const stride = span.div(float(u.cloudSteps)).toVar();
            // A stationary, non-lattice offset. Explicit LOD throughout the divergent
            // walk keeps adjacent rays from selecting incompatible mip levels.
            const offset = gfHash21(floor(screenCoordinate.xy).add(81.0)).mul(0.62).add(0.19);
            const reach = near.add(stride.mul(offset)).toVar();
            const L = normalize(mix(
                vec3(u.sunDir.x, max(u.sunDir.y, -0.1), u.sunDir.z),
                u.moon.xyz,
                u.moon.w,
            )).toVar();
            const scatter = phase(clamp(dot(dir, L), -1.0, 1.0)).toVar();
            const air = mix(u.horizon, u.haze, 0.50).toVar();
            const slope = u.windDir.mul(0.135).toVar();
            const coverage = float(0.5).sub(u.deckLo.x).mul(0.41).sub(u.moon.w.mul(0.056))
                .toVar();
            // The broad break over the gate eats into the existing banks. It
            // follows the light and erodes the sides, never a disc on the dome.
            const gate = vec3(-0.355, 0.26, -0.898).normalize();
            const rift = smoothstep(0.922, 0.999, dot(dir, gate)).mul(u.tear.w).mul(0.27).toVar();
            const sunward = smoothstep(0.89, 0.999, dot(dir, L)).mul(u.sunUp).mul(0.075).toVar();
            const detail = smoothstep(230.0, 730.0, stride).oneMinus().toVar();
            // Convert normalized coordinates to voxel centres. Half a texel before
            // the first Z plane blends the last plane smoothly into the first.
            const cellsAt = (coord) => {
                const p = fract(coord.sub(0.5 / VOLUME_SIZE)).mul(VOLUME_SIZE).toVar();
                const z = floor(p.z).toVar();
                const row = floor(z.div(TILES)).toVar();
                const tile = vec2(z.sub(row.mul(TILES)), row);
                const at = p.xy.add(1.5).add(tile.mul(STRIDE)).div(WIDTH);
                const pair = texture(volume, at).level(0).rg.toVar();
                return mix(pair.x, pair.y, fract(p.z));
            };
            const density = (point, fine) => {
                const rise = point.y.sub(DECK.base).toVar();
                const h = rise.div(depth).toVar();
                const xz = point.xz.sub(slope.mul(rise)).toVar();
                const q = deckPoint(u, t.noise, xz).toVar();
                const weather = weatherAt(t.noise, q, 3.2).toVar();
                // Aloft the wettest columns survive as isolated turrets. A thin
                // foreground bank must leave sight lines to their sunlit flanks.
                const front = smoothstep(9500.0, 16300.0, length(xz.sub(u.eye.xz)));
                const mass = weather.sub(0.5).mul(1.16).add(coverage).add(coreCover(u, xz).mul(0.034))
                    .add(front.mul(0.176))
                    .sub(0.257)
                    .sub(sunward)
                    .sub(rift)
                    .toVar();
                const v = vec3(q.x, rise.mul(1.18).sub(u.drift.x.mul(0.32)), q.y).toVar();
                const cell = cellsAt(v.div(20600.0));
                const curl = cellsAt(v.yzx.div(6730.0).add(0.317));
                const lobes = cell.sub(0.67).mul(0.34).add(curl.sub(0.67).mul(0.21)).toVar();
                if (fine && steps > 18) {
                    const tuft = cellsAt(v.zxy.div(2210.0).sub(0.13));
                    lobes.addAssign(tuft.sub(0.67).mul(0.104).mul(detail));
                }
                const floorHeight = h.add(lobes.mul(0.19)).add(mass.mul(0.14));
                const cap = h.sub(0.04).max(0.0);
                const body = mass.add(lobes.mul(0.86)).sub(cap.mul(cap).mul(0.28)).add(smoothstep(0.03, 0.29, h).oneMinus().mul(0.084));
                return smoothstep(-0.02, 0.066, floorHeight).mul(smoothstep(-0.046, 0.080, body))
                    .mul(smoothstep(0.82, 1.0, h).oneMinus()).mul(u.clearSky.oneMinus());
            };
            const sunset = smoothstep(0.04, 0.28, L.y).oneMinus().mul(u.moon.w.oneMinus()).toVar();
            const strength = u.sunUp.mul(0.42).add(0.58).sub(u.moon.w.mul(0.20)).toVar();
            Loop({
                start: int(0), end: u.cloudSteps, type: 'int', condition: '<', name: 'cs',
            }, () => {
                If(clear.lessThan(0.012), () => { Break(); });
                const P = u.eye.add(dir.mul(reach)).toVar();
                const dens = density(P, true).toVar();
                If(dens.greaterThan(0.003), () => {
                    const h = P.y.sub(DECK.base).div(depth).clamp(0, 1).toVar();
                    const close = density(P.add(L.mul(260.0)).toVar(), false).toVar();
                    // Skip the long shadow step on the smallest budgets.
                    const distant = steps > 18 ? density(P.add(L.mul(1320.0)).toVar(), false).toVar() : dens;
                    const od = close.mul(2.25).add(distant.mul(2.1)).add(dens.mul(0.65)).toVar();
                    const direct = exp(od.mul(-1.5)).mul(scatter.mul(0.77).add(0.64))
                        .add(exp(od.mul(-0.42)).mul(0.145));
                    const skyLight = h.mul(0.82).add(0.28).add(od.mul(-0.055)).max(0.02);
                    const diffuse = u.cloudShade.mul(0.78).add(u.zenith.mul(0.24)).add(u.fill.mul(0.28))
                        .mul(skyLight.mul(1.24).add(0.48))
                        .add(u.bounce.mul(0.16));
                    const rim = direct.mul(strength).mul(h.mul(0.91).add(0.68).add(sunset.mul(h.oneMinus()).mul(0.36)));
                    const lit = u.cloudLit.mul(rim).mul(mix(vec3(1.0), vec3(1.16, 0.87, 0.76), sunset.mul(h.oneMinus())));
                    const veil = exp(reach.mul(-0.000006)).mul(smoothstep(22200.0, CLOUD_RANGE, reach).oneMinus());
                    const silver = exp(od.mul(-2.2)).mul(scatter.mul(scatter)).mul(u.sunUp);
                    const lining = mix(u.cloudLit, vec3(2.1, 2.16, 2.38), u.day.mul(0.72)).mul(silver.mul(0.18));
                    const sample = mix(air, diffuse.add(lit).add(lining), veil);
                    const cover = float(1.0).sub(exp(dens.mul(stride).mul(-0.00225)));
                    light.addAssign(sample.mul(cover).mul(clear));
                    clear.mulAssign(cover.oneMinus());
                });
                reach.addAssign(stride);
            });
            const rise = smoothstep(0.11, 0.18, dir.y);
            light.mulAssign(rise);
            clear.assign(mix(float(1.0), clear, rise));
        });
        return vec4(light, clear);
    })();
    const quad = new THREE.QuadMesh(material);
    quad.name = 'GrainfieldsCloudMarchQuad';
    const size = { width: 0, height: 0 };
    const drawing = new THREE.Vector2();
    const pace = new PacedPasses({ hz: MARCH_HZ });

    return {
        target,
        texel,
        material,
        /** The march's pace (`pace.interval = 0` marches on every frame; `pace.draws` counts). */
        pace,
        /** The march's result for a screen position (vec2 0..1, y down): a tent of four taps. */
        sample(screen) {
            const tap = (x, y) => texture(target.texture, screen.add(texel.mul(vec2(x, y))));
            return tap(-0.5, -0.5).add(tap(0.5, -0.5)).add(tap(-0.5, 0.5)).add(tap(0.5, 0.5))
                .mul(0.25);
        },
        setSize(width, height) {
            if (!(width > 0) || !(height > 0)) return;
            // Keep at least 190 samples across a narrow phone when possible. The
            // pixel cost is still capped at half-resolution along either axis.
            const ratio = Math.max(scale, Math.min(0.5, 190 / Math.min(width, height)));
            const w = Math.max(16, Math.round(width * ratio));
            const h = Math.max(16, Math.round(height * ratio));
            if (w === size.width && h === size.height) return;
            size.width = w;
            size.height = h;
            target.setSize(w, h);
            texel.value.set(1 / w, 1 / h);
        },
        render(renderer, camera) {
            if (!renderer || !camera) return;
            if (!pace.begin(camera, renderer)) return;
            this.setSize(...renderer.getDrawingBufferSize(drawing).toArray());
            camera.updateMatrixWorld();
            invViewProj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
            const previous = renderer.getRenderTarget();
            try {
                renderer.setRenderTarget(target);
                quad.render(renderer);
            } finally {
                renderer.setRenderTarget(previous);
            }
        },
        dispose() {
            volume.dispose();
            target.dispose();
            material.dispose();
        },
    };
}
