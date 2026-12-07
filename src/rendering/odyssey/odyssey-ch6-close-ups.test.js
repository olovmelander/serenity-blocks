import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CH6_CLOSE_UPS, resolveCh6CloseUp, resolveCh6CloseUpKey } from './odyssey-ch6-close-ups.js';
import { resolveCh6HeroPlaces } from './chapter-environments/cosmic-expanse.js';
import { resolveGreatHolePlace } from './chapter-environments/odyssey-great-hole-place.js';
import { getLevelRegistry } from '../../core/odyssey/LevelRegistry.js';
import { getOdysseyPathCurve } from './path-utils.js';

const layout = getLevelRegistry().getPresentationLayout();
const cp = layout.chapterPositions;
const places = resolveCh6HeroPlaces(cp);
const curve = getOdysseyPathCurve();
const UP = new THREE.Vector3(0, 1, 0);

/** Frame orb `id` as the board does and return the hero's place on screen (ndc) and the orb's. */
function closeUp(id) {
    const p = layout.levelPositions[id - 1];
    const t = (p - cp[5]) / (cp[6] - cp[5]);
    const orb = curve.getPointAt(p);
    const along = curve.getPointAt(Math.min(1, p + 0.004)).sub(curve.getPointAt(Math.max(0, p - 0.004))).normalize();
    // The hole where it stands for the eye parked here (its one place, odyssey-great-hole-place.js),
    // as the board asks for it.
    const omen = resolveGreatHolePlace(cp, new THREE.Vector3());
    const heroes = { planet: places.planet, galaxyDir: places.galaxyDir, omen };
    const view = resolveCh6CloseUp(t, orb, along, UP, heroes);
    if (!view) return { t, view: null };
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100000);
    camera.position.copy(orb).addScaledVector(view, -14).addScaledVector(UP, 2);
    camera.up.copy(UP);
    camera.lookAt(orb);
    camera.updateMatrixWorld(true);
    const key = resolveCh6CloseUpKey(t);
    // (No key: the Earth left behind, a view of its own with no hero to stand beside the orb.)
    if (!key) return { t, view, hero: 'earth' };
    const target = key.hero === 'galaxy'
        ? camera.position.clone().addScaledVector(places.galaxyDir, 5000)
        : (key.hero === 'planet' ? places.planet : omen).clone();
    return {
        t, view, hero: key.hero, ndc: target.project(camera),
    };
}

describe('chapter 6\'s close-ups (the deep chapters audit, S1)', () => {
    it('keeps the rail\'s own view for the planetrise orb, and looks back at the Earth from the next', () => {
        expect(closeUp(35).view).toBeNull();
        // Orbs 35 to 37 park at one place, and 35 and 36 shared the rail's view: one picture twice.
        // Orb 36 looks down at the Earth it has just left (2026-11-25).
        const back = closeUp(36);
        expect(back.hero).toBe('earth');
        expect(back.view.length()).toBeCloseTo(1, 6);
        expect(THREE.MathUtils.radToDeg(Math.asin(-back.view.y))).toBeCloseTo(35, 4);
    });

    it('stands each orb\'s hero beside it, inside the frame and clear of the orb', () => {
        for (let id = 37; id <= 48; id += 1) {
            const { ndc, hero } = closeUp(id);
            // In front, inside the frame...
            expect(ndc.z).toBeLessThan(1);
            expect(Math.abs(ndc.x)).toBeLessThan(0.92);
            expect(Math.abs(ndc.y)).toBeLessThan(0.92);
            // ...and off the middle, where the orb is (never behind the glass).
            expect(Math.hypot(ndc.x, ndc.y), `orb ${id} (${hero})`).toBeGreaterThan(0.3);
        }
    });

    it('is a journey: the giant, then the galaxy, then the hole, and no two neighbours one picture', () => {
        const heroes = [];
        for (let id = 37; id <= 48; id += 1) heroes.push(closeUp(id).hero);
        expect(heroes[0]).toBe('planet');
        expect(heroes.includes('galaxy')).toBe(true);
        expect(heroes[heroes.length - 1]).toBe('omen');
        // The keys are in order.
        CH6_CLOSE_UPS.forEach((k, i) => { if (i) expect(k.t).toBeGreaterThan(CH6_CLOSE_UPS[i - 1].t); });
    });

    it('fits each hero to the free frame beside the card of the orb (the hero frame, 2026-12-07)', () => {
        const heroOf = (id) => closeUp(id).hero;
        // The giant's orbs, then the galaxy's two, then the hole's from orb 43 (it stood behind orb
        // 43 as two wings on the glass while that orb was still the galaxy's).
        expect([37, 38, 39, 40].map(heroOf)).toEqual(['planet', 'planet', 'planet', 'planet']);
        expect([41, 42].map(heroOf)).toEqual(['galaxy', 'galaxy']);
        expect([43, 44, 45, 46, 47, 48].map(heroOf)).toEqual(['omen', 'omen', 'omen', 'omen', 'omen', 'omen']);
        // The giant holds one place beside the orb (it went further out at every orb, and under the
        // card from orb 39).
        const a = closeUp(37).ndc;
        const b = closeUp(40).ndc;
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(0.05);
        // The hole always stands to the orb's RIGHT. It lies almost dead ahead on the rail, so "its
        // own side" was a coin's toss from orb to orb; and never further out than the card leaves
        // room for (the free frame reaches 36 deg to either side of the orb at 1.53:1).
        for (let id = 43; id <= 48; id += 1) {
            const key = resolveCh6CloseUpKey((layout.levelPositions[id - 1] - cp[5]) / (cp[6] - cp[5]));
            expect(key.side, `orb ${id}`).toBe(1);
            expect(key.ax, `orb ${id}`).toBeLessThanOrEqual(24);
        }
        // Every hero within 25 deg of the orb: whole inside that free frame.
        CH6_CLOSE_UPS.forEach((k) => expect(k.ax, `${k.hero} @t=${k.t}`).toBeLessThanOrEqual(25));
    });

    it('names a side for a hero, whichever side of the rail it lies on', () => {
        const orb = new THREE.Vector3(0, 0, 0);
        const along = new THREE.Vector3(0, 0, -1);
        // The hole a hair to the left of the rail's line, and a hair to the right.
        const sideOf = (x) => {
            const view = resolveCh6CloseUp(0.8, orb, along, UP, { omen: new THREE.Vector3(x, 0, -800) });
            // Seen along `view`, which side the hole is on: + right.
            const right = new THREE.Vector3().crossVectors(view, UP).normalize();
            return Math.sign(right.dot(new THREE.Vector3(x, 0, -800).normalize()));
        };
        expect(sideOf(-5)).toBe(1);
        expect(sideOf(5)).toBe(1);
    });
});
