/**
 * Directional scattering through the ash clouds. The volume is integrated
 * offline by scripts/pyrestorm/bake-clouds.mjs. Its three light directions
 * are independent of the watch, eruption and lightning, so they can be
 * shaded again every frame. R stores opacity. G, B and A store the square
 * roots of the responses from lower left, lower right and above. Row zero
 * is the foot of the bank.
 */
import * as THREE from 'three/webgpu';
import {
    float, mix, sin, smoothstep, texture, vec2, vec4,
} from 'three/tsl';

const WIDTH = 2048;
const HEIGHT = 384;

export async function loadCloudLight(signal) {
    if (typeof window === 'undefined' || typeof DecompressionStream !== 'function') return null;
    try {
        const response = await fetch(new URL('./assets/cloud-light.bin', import.meta.url), { signal });
        if (!response.ok || !response.body) return null;
        const stream = response.body.pipeThrough(new DecompressionStream('deflate'));
        const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
        return bytes.length === WIDTH * HEIGHT * 4 ? bytes : null;
    } catch (error) {
        if (signal?.aborted) throw error;
        return null;
    }
}

export function cloudTexture(data) {
    if (!data) return null;
    const map = new THREE.DataTexture(data, WIDTH, HEIGHT);
    map.name = 'pyrestorm-cloud-light';
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
}

/**
 * Read the bank in bearing and elevation. The crowns sway above slower
 * feet while smaller curls rise through the folds. All three motions
 * follow the existing wind clock, including its reduced-motion setting.
 */
export function cloudBank(u, t, uv, detail) {
    const wind = u.weather.x;
    // Bound the shear independently of elapsed time, including long games.
    const slide = uv.x.sub(wind.mul(0.72)).toVar();
    const sway = sin(slide.mul(18).add(wind.mul(47))).mul(0.011);
    const q = vec2(slide.add(sway.mul(uv.y)), uv.y).toVar();
    const flow = texture(t.noise, q.mul(vec2(1.34, 0.39))
        .add(vec2(wind.mul(0.51), wind.mul(-0.88)))).level(0).toVar();
    const warp = flow.rg.sub(0.5).mul(vec2(0.012, 0.081)).toVar();
    if (detail > 1) {
        const curl = texture(t.noise, q.mul(vec2(3.2, 0.72))
            .add(flow.gb.mul(0.09)).sub(vec2(wind, wind.mul(2.4)))).level(0);
        warp.addAssign(curl.gr.sub(0.5).mul(vec2(0.0048, 0.025)));
    }
    const at = q.add(warp).toVar();
    if (!t.clouds) {
        // A missing asset still leaves a moving, lit bank over the ridge.
        const f = texture(t.noise, at.mul(vec2(1.45, 0.49))).level(0);
        const mass = smoothstep(0.16, 0.42, f.r.mul(0.64).add(flow.r.mul(0.36)).sub(at.y.mul(0.57)));
        return vec4(mass, mass.mul(flow.g), mass.mul(f.g), mass.mul(f.r));
    }
    // Explicit level inside the sky's elevation branch. A pixel angle
    // covers about one texel at the standard lens, more on small viewports.
    const level = u.pixelAngle.mul(1024).max(1).log2();
    return texture(t.clouds, at).level(level).toVar();
}

/** Resolve the exposure to a light along this bearing, below the cloud. */
export function fromBelow(bank, offset) {
    return mix(bank.b, bank.g, smoothstep(-0.27, 0.27, offset))
        .mul(float(1).sub(offset.abs().mul(0.47).min(0.74)));
}
