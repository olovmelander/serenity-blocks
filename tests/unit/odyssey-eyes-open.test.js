/**
 * THE EYES OPEN (2026-12-06, odyssey-eyes-open.js). Olov, on chapter 6's galaxy: it "just pops up
 * in front of the eyes from nowhere". The galaxy, the Milky Way's band and the far stars each faded
 * up whole, a see-through copy of the finished thing at every stage. Each now comes out brightest
 * first on its arrival: the rule and its three users are pinned here, and played on the real
 * chapter 6 under the game's own camera.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

import {
    EYES_OPEN_LAST_START, eyesOpenShown, lightRank,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-eyes-open.js';
import {
    SPIRAL_GALAXY,
    SPIRAL_GALAXY_ARRIVAL,
    createSpiralGalaxySteps,
    spiralGalaxyBulgeShownAt,
    spiralGalaxyDiscShownAt,
    spiralGalaxySunShownAt,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-spiral-galaxy.tsl.js';
import {
    SPIRAL_GALAXY_SUNS, planSpiralGalaxySuns,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-spiral-galaxy-suns.js';
import { GALAXY_NOVA, createGalaxyNova } from '../../src/rendering/odyssey/chapter-environments/odyssey-galaxy-nova.js';
import {
    VOID_SKY_ARRIVAL, createBakedVoidSkyTSL,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-cosmic-backdrop.js';
import {
    CH6_AMBIENT_ALL,
    DEEP_SPACE_BEATS,
    FAR_STARS_ARRIVAL,
    createCosmicExpanseEnvironment,
    updateCosmicExpanseEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import { getChapterPathRange } from '../../src/rendering/odyssey/path-utils.js';
import { runChapterSteps } from '../../src/rendering/odyssey/chapter-environments/shared/chapter-build-steps.js';
import { createOdysseyCameraRig } from './helpers/odyssey-camera-rig.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

const BACKENDS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
const cleanBuild = (mesh, label) => BACKENDS.map(([backend, Builder]) => {
    const out = build(Builder, mesh);
    expect(out.thrown, `${label} ${backend} ${out.thrown?.stack ?? ''}`).toBeUndefined();
    expect(out.heard, `${label} ${backend}`).toEqual([]);
    expect(out.fragment, `${label} ${backend}`).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
    expect(out.vertex, `${label} ${backend}`).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
    if (backend === 'WGSL') expect(unassignedReads(out.fragment), label).toEqual([]);
    return out;
});

describe('the rule: brightest first, each light in its own time', () => {
    const ranks = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
    const softs = [
        VOID_SKY_ARRIVAL.soft,
        SPIRAL_GALAXY_ARRIVAL.bulge.soft,
        SPIRAL_GALAXY_ARRIVAL.disc.soft,
        SPIRAL_GALAXY_ARRIVAL.suns.soft,
        FAR_STARS_ARRIVAL.soft,
    ];

    it('shows nothing at 0 and every light whole at 1, exactly', () => {
        softs.forEach((soft) => ranks.forEach((rank) => {
            expect(eyesOpenShown(rank, 0, soft), `rank ${rank} soft ${soft}`).toBe(0);
            expect(eyesOpenShown(rank, 1, soft), `rank ${rank} soft ${soft}`).toBe(1);
            // With room to spare: the shader's own arithmetic lands on 1 too.
            expect((1 - ((1 - rank) * (1 - soft) * EYES_OPEN_LAST_START)) / soft).toBeGreaterThan(1.01);
        }));
    });

    it('never goes back, never lets a fainter light lead a brighter one, and switches nothing on', () => {
        softs.forEach((soft) => {
            for (let i = 0; i < ranks.length; i += 1) {
                let before = 0;
                for (let out = 0; out <= 1.0001; out += 0.01) {
                    const shown = eyesOpenShown(ranks[i], out, soft);
                    expect(shown).toBeGreaterThanOrEqual(before);
                    // A hundredth of the arrival never brings up more than a twentieth of a light.
                    expect(shown - before).toBeLessThan(0.06);
                    if (i > 0) expect(shown).toBeGreaterThanOrEqual(eyesOpenShown(ranks[i - 1], out, soft));
                    before = shown;
                }
            }
        });
    });

    it('ranks a light by stops between the faintest and the brightest of its kind', () => {
        expect(lightRank(0, 0.01, 1)).toBe(0);
        expect(lightRank(0.01, 0.01, 1)).toBe(0);
        expect(lightRank(1, 0.01, 1)).toBe(1);
        expect(lightRank(50, 0.01, 1)).toBe(1);
        expect(lightRank(0.1, 0.01, 1)).toBeCloseTo(0.5, 9);
    });
});

describe('the galaxy comes out core first, then its suns, then its light, and does not swell', () => {
    const R = SPIRAL_GALAXY.radius;
    const A = SPIRAL_GALAXY_ARRIVAL;
    // The disc's light where it is seen (scene-linear, read off the shader's terms): the bar, an
    // inner arm's ridge and the glow between two arms there, an outer arm, the rim.
    const bar = [1, 3];
    const innerRidge = [0.22, R * 0.3];
    const innerGlow = [0.03, R * 0.3];
    const outerArm = [0.06, R * 0.7];
    const rim = [0.01, R * 0.97];
    const parts = [bar, innerRidge, innerGlow, outerArm, rim];
    const disc = ([luminance, radius], out) => spiralGalaxyDiscShownAt(luminance, radius, out);
    // Where on the arrival a light first shows, and where it has come to `share` of itself.
    const reaches = (shownAt, share = 0) => {
        for (let out = 0; out <= 1.0005; out += 0.001) if (shownAt(out) > share) return out;
        return Number.NaN;
    };

    it('is a star first: the core alone, the bulge round it by its own light', () => {
        expect(spiralGalaxyBulgeShownAt(3.5, 0.1)).toBeGreaterThan(0.1);
        expect(spiralGalaxyBulgeShownAt(0.3, 0.1)).toBe(0);
        parts.forEach((part) => expect(disc(part, 0.1)).toBe(0));
        expect(spiralGalaxySunShownAt(1, 0.1)).toBeLessThan(0.1);
        expect(spiralGalaxySunShownAt(0.9, 0.1)).toBe(0);
        // A third of the way: the core whole, the bulge blooming round it, still none of the arms.
        expect(spiralGalaxyBulgeShownAt(3.5, 0.34)).toBeGreaterThan(0.9);
        expect(spiralGalaxyBulgeShownAt(0.3, 0.34)).toBeGreaterThan(0.1);
        expect(disc(innerRidge, 0.33)).toBe(0);
    });

    it('shows how large it is with its brightest suns, across the whole disc, before the disc lights up', () => {
        const armsStart = reaches((out) => disc(innerRidge, out));
        expect(armsStart).toBeGreaterThan(0.3);
        expect(spiralGalaxySunShownAt(1, armsStart)).toBe(1);
        expect(spiralGalaxySunShownAt(0.8, armsStart)).toBeGreaterThan(0.6);
        // The many faint ones are not there yet: a sprinkle, not a field.
        expect(spiralGalaxySunShownAt(0.3, armsStart)).toBe(0);
        // A sun's turn is its magnitude's alone, and the bright ones stand in every third of the
        // disc, on both quality tiers: the sprinkle reaches the rim.
        Object.values(SPIRAL_GALAXY_SUNS.count).forEach((count) => {
            const plan = planSpiralGalaxySuns(count);
            const thirds = [0, 0, 0];
            for (let i = 0; i < plan.count; i += 1) {
                const radius = plan.orbit[i * 4];
                if (plan.look[(i * 4) + 1] >= 0.75 && radius < R) thirds[Math.floor((radius / R) * 3)] += 1;
            }
            thirds.forEach((n, third) => expect(n, `${count} suns, third ${third}`).toBeGreaterThanOrEqual(6));
        });
    });

    it('then brings the disc\'s light up together: no stage is a finished small galaxy', () => {
        const starts = parts.map((part) => reaches((out) => disc(part, out)));
        // After the bulge and the first suns; from the bar to the rim within a sixth of the arrival
        // (a second), where each place takes half of it (three): no outline travels outward.
        expect(Math.min(...starts)).toBeGreaterThan(0.25);
        expect(Math.max(...starts) - Math.min(...starts)).toBeLessThan(0.18);
        expect(A.disc.soft).toBeGreaterThanOrEqual(0.5);
        // The first version's fault, measured: when the inner arms were nine tenths up, the outer
        // arms and the rim had not begun. Now they are well on their way.
        const innerNearlyUp = reaches((out) => disc(innerRidge, out), 0.9);
        expect(disc(outerArm, innerNearlyUp)).toBeGreaterThan(0.6);
        expect(disc(rim, innerNearlyUp)).toBeGreaterThan(0.5);
        // In order all the same: inside before outside, and the rim last.
        expect(starts[1]).toBeLessThan(starts[3]);
        expect(starts[3]).toBeLessThan(starts[4]);
        parts.forEach((part) => {
            expect(disc(part, 0)).toBe(0);
            expect(disc(part, 1)).toBe(1);
        });
    });

    it('is no see-through copy on the way, and no wire drawing', () => {
        // A fade shows every part at one strength. Here, a third of the way, the core is whole and
        // the disc is not there at all.
        expect(spiralGalaxyBulgeShownAt(3.5, 0.33) - disc(outerArm, 0.33)).toBeGreaterThan(0.9);
        // An arm's ridge leads the glow between the arms beside it by a tenth of what either takes
        // to come up (by its own light alone the ridge ran ahead to the rim, in thin lines).
        const lead = reaches((out) => disc(innerGlow, out)) - reaches((out) => disc(innerRidge, out));
        expect(lead).toBeGreaterThan(0);
        expect(lead).toBeLessThan(A.disc.soft * 0.15);
        expect(A.disc.own).toBeLessThanOrEqual(0.3);
    });

    it('is whole without an arrival, carries its own, and builds on both backends', () => {
        const whole = runChapterSteps(createSpiralGalaxySteps({ quality: 'low' }));
        expect(whole.mesh.userData.uOut.value).toBe(1);
        const uOut = uniform(0.4);
        const staged = runChapterSteps(createSpiralGalaxySteps({ quality: 'low', uOut }));
        expect(staged.mesh.userData.uOut).toBe(uOut);
        cleanBuild(staged.mesh, 'disc');
        cleanBuild(staged.mesh.children[0], 'suns');
        whole.dispose();
        staged.dispose();
    });

    it('holds its nova back until it has come out', () => {
        const nova = createGalaxyNova(100);
        const height = GALAXY_NOVA.rise + (GALAXY_NOVA.hold / 2);
        nova.update(height);
        expect(nova.mesh.userData.level).toBeCloseTo(1, 6);
        nova.update(height, GALAXY_NOVA.afterGalaxy);
        expect(nova.mesh.userData.level).toBe(0);
        nova.update(height, 0.5);
        expect(nova.mesh.userData.level).toBe(0);
        nova.update(height, 1);
        expect(nova.mesh.userData.level).toBeCloseTo(1, 6);
        nova.dispose();
    });
});

describe('the Milky Way comes out core clouds first', () => {
    it('brings the band\'s core up ahead of its faint reaches, all of it whole at 1', () => {
        const A = VOID_SKY_ARRIVAL;
        const shown = (excess, glow) => eyesOpenShown(lightRank(excess, A.faintest, A.brightest), glow, A.soft);
        // The bake's light over the floor: its core clouds ~0.12, its middle ~0.015, its reaches ~0.004.
        expect(shown(0.12, 0.3)).toBeGreaterThan(0.4);
        expect(shown(0.004, 0.3)).toBe(0);
        expect(shown(0.12, 0.7)).toBe(1);
        expect(shown(0.015, 0.7)).toBeGreaterThan(0.8);
        expect(shown(0.004, 0.7)).toBeGreaterThan(0.3);
        expect(shown(0.004, 0.7)).toBeLessThan(0.9);
        [0.12, 0.015, 0.004, 0].forEach((excess) => {
            expect(shown(excess, 0)).toBe(0);
            expect(shown(excess, 1)).toBe(1);
        });
    });

    it('costs a whole sky nothing: chapter 7\'s dome has no arrival in its shader', () => {
        const whole = createBakedVoidSkyTSL(uniform(0), uniform(0.3), uniform(1));
        const staged = createBakedVoidSkyTSL(uniform(0), uniform(0.3), uniform(1), {}, uniform(0.5));
        const [wholeWgsl] = cleanBuild(whole.mesh, 'whole dome');
        const [stagedWgsl] = cleanBuild(staged.mesh, 'staged dome');
        expect(stagedWgsl.fragment).toMatch(/log2|smoothstep/);
        expect(wholeWgsl.fragment).not.toMatch(/log2|smoothstep/);
        expect(wholeWgsl.fragment.length).toBeLessThan(stagedWgsl.fragment.length);
    });
});

describe('chapter 6 plays the arrivals', () => {
    const rig = createOdysseyCameraRig();
    const { cp } = rig;
    const at = (f) => cp[5] + ((cp[6] - cp[5]) * f);
    const env = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });
    const range = getChapterPathRange(6, { raw: true });
    env.position.set(range.center.x, range.center.y, range.center.z);
    env.userData.yStart = range.start.y;
    env.userData.yEnd = range.end.y;
    env.userData.chapterOpacity = 1;
    const u = env.userData;
    const play = (p, hold = null) => {
        const cam = rig.poseAt(p);
        if (hold) cam.userData.deepSpaceHold = hold; else delete cam.userData.deepSpaceHold;
        updateCosmicExpanseEnvironment(env, 0.016, GALAXY_NOVA.rise + 1, cam, p);
        delete cam.userData.deepSpaceHold;
        return u;
    };
    const opacity = (o) => (o?.visible ? o.material.opacity : 0);

    it('draws no galaxy before its beat, and all of it from its first light, staged by its arrival', () => {
        play(rig.parkOf(37));
        expect(u.galaxy.visible).toBe(false);
        expect(u.galaxy.userData.uOut.value).toBe(0);
        const mid = at((DEEP_SPACE_BEATS.galaxy[0] + DEEP_SPACE_BEATS.galaxy[1]) / 2);
        play(mid);
        const out = u.deepSpaceBeats.galaxy;
        expect(out).toBeGreaterThan(0.2);
        expect(out).toBeLessThan(0.8);
        expect(u.galaxy.userData.uOut.value).toBe(out);
        // Its opacity is no longer the fade: the same as when it is whole.
        const there = opacity(u.galaxy);
        expect(there).toBeGreaterThan(0);
        const suns = u.galaxy.getObjectByName('spiral-galaxy-suns');
        const nova = u.galaxy.getObjectByName('spiral-galaxy-nova');
        expect(suns.material.opacity).toBe(there);
        expect(nova.userData.level).toBe(0);
        play(rig.parkOf(38));
        expect(u.galaxy.userData.uOut.value).toBe(1);
        expect(opacity(u.galaxy)).toBeCloseTo(there, 6);
        expect(nova.userData.level).toBeGreaterThan(0.9);
        // A capture can hold any moment of it.
        play(rig.parkOf(38), { galaxy: 0.3 });
        expect(u.galaxy.userData.uOut.value).toBe(0.3);
        expect(opacity(u.galaxy)).toBeCloseTo(there, 6);
    });

    it('brings the far stars out on the Milky Way\'s beat, the near tier left as it was', () => {
        expect(u.starsNear.userData.uOut).toBeUndefined();
        const starsOut = u.starsFar.userData.uOut;
        play(at(DEEP_SPACE_BEATS.milkyWay[0]) - 0.001);
        expect(u.starsFar.visible).toBe(false);
        expect(starsOut.value).toBe(0);
        play(rig.parkOf(41));
        const whole = opacity(u.starsFar);
        expect(starsOut.value).toBe(1);
        expect(whole).toBeGreaterThan(0.9);
        play(rig.parkOf(41), { milkyWay: 0.25 });
        expect(starsOut.value).toBe(0.25);
        expect(u.uniforms.uVoidSkyGlow.value).toBe(0.25);
        // There in full from the first of the beat: which stars show is the shader's.
        expect(opacity(u.starsFar)).toBeCloseTo(whole, 6);
        cleanBuild(u.starsFar, 'far stars');
        cleanBuild(u.starsNear, 'near stars');
    });

    it('comes out as at dusk: a few stars, then many', () => {
        const { skew, soft } = FAR_STARS_ARRIVAL;
        // The share of the tier that has begun to show, by the stars' even draw.
        const begun = (out) => {
            let n = 0;
            for (let i = 0; i < 1000; i += 1) n += eyesOpenShown(((i + 0.5) / 1000) ** skew, out, soft) > 0 ? 1 : 0;
            return n / 1000;
        };
        expect(begun(0.1)).toBeGreaterThan(0.02);
        expect(begun(0.1)).toBeLessThan(0.12);
        expect(begun(0.35)).toBeLessThan(0.35);
        expect(begun(0.65)).toBeGreaterThan(0.75);
        // The brightest star leads the faintest by most of the arrival.
        expect(eyesOpenShown(1, soft, soft)).toBe(1);
        expect(eyesOpenShown(0, 0.6, soft)).toBe(0);
    });
});
