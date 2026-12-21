import {
    abs, color, float, fract, fwidth, mix, saturate, smoothstep, uv, vec3,
} from 'three/tsl';

// Each species keeps the same autumn colours on the tree, in flight and in the litter.
export const MAPLE = [0x64081a, 0xc2190e, 0xe94e09, 0xf6a318];
export const OAK = [0x562013, 0x983808, 0xcf730b, 0xf4af24];
export const BIRCH = [0xb5740b, 0xe3a512, 0xffcf38, 0xe2d54a];

export function ramp(stops, t) {
    const scaled = t.mul(stops.length - 1);
    let result = color(stops[0]);
    for (let i = 1; i < stops.length; i += 1) {
        result = mix(result, color(stops[i]), smoothstep(i - 1, i, scaled));
    }
    return result;
}

// The Blender blades all run from petiole to tip in v. Warm the dry margins
// and draw the midrib and lateral veins only while a pixel can resolve them.
export function leafColour(base, seed) {
    const st = saturate(uv());
    const side = abs(st.x.sub(0.5));
    const veins = st.y.sub(side.mul(0.78)).add(side.mul(side).mul(0.4)).mul(5.2);
    const branches = abs(fract(veins.add(0.5)).sub(0.5));
    const resolved = float(1).sub(smoothstep(0.022, 0.095, fwidth(st.y).add(fwidth(st.x))));
    const ribs = float(1).sub(smoothstep(0.01, 0.09, branches)).mul(0.52)
        .mul(float(1).sub(smoothstep(0.22, 0.48, side)));
    const spine = float(1).sub(smoothstep(0.004, 0.031, side));
    const edge = smoothstep(0.32, 0.55, side.add(st.y.mul(0.17)));
    const body = base.mul(mix(
        vec3(0.66, 0.51, 0.45),
        vec3(1.13, 1.08, 0.93),
        st.y.mul(0.65).add(seed.mul(0.35)),
    ));
    return mix(body, color(0xffbf4a), edge.mul(0.09).add(spine.add(ribs).mul(resolved).mul(0.21)));
}
