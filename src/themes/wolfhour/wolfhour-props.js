/**
 * Where Wolfhour's wolves, hut and spindrift stand, shared by the theme and the playground.
 *
 * Clear of the central board at 16:9: the pack on the right-hand granite spur's crest (range 2),
 * against the misty foot of the right massif, looking left across the valley at the moon; a lone
 * wolf on the left-hand spur that answers its howl; a cottage on a separate hillside across
 * the valley, behind the intervening mist bank; a scout that walks
 * in along the foreground ridge (range 3) from the right, where the night's other travellers pass
 * from edge to edge. Spindrift streams off the massif's two summits (range 1); a file of far
 * wolves crosses the right-hand one's skyline, and the white wolf stands on the left-hand one.
 */
export const WOLFHOUR_PROPS = Object.freeze({
    pack: Object.freeze({
        range: 2, x: 580, depth: 46, scale: 1.94,
    }),
    answerer: Object.freeze({
        range: 2, x: -733, depth: 34, scale: 1.94,
    }),
    scout: Object.freeze({
        range: 3, x: 612, depth: 68, scale: 2.55,
    }),
    far: Object.freeze({
        range: 1, x: 668, depth: 10, scale: 0.6,
    }),
    // (Behind the summit's crest: the massif's face, at most ~9 units behind it just under the
    // skyline at every tier, hides the white wolf until it comes up over the top.)
    summit: Object.freeze({
        range: 1, x: -712, depth: -18, scale: 0.92,
    }),
    spindrift: Object.freeze({
        range: 1, lift: -7, depth: 20, squeeze: 0.6,
    }),
    hut: Object.freeze({
        range: 1, x: -445, y: -124, z: -1126, scale: 3.33,
    }),
});

/**
 * The ridge under a prop that keeps its proportions: a point `dx` of the prop's own units from its
 * anchor stands `dx * size` world units away, which is `dx * size / stretch` in the stretched
 * terrain's units; the height comes back in the prop's units, relative to its anchor.
 */
function ridgeUnder(landscape, { range, x }, size) {
    const stretch = landscape.group.scale.x || 1;
    const base = landscape.crestPoint(range, x).y;
    return (dx) => (landscape.crestPoint(range, x + (dx * size) / stretch).y - base) / size;
}

/**
 * Stand the wolves, the hut, the spindrift and the spruce on the landscape (any may be missing).
 * Returns `settle()`, which rests each wolf on the ridge under it again and refits the trees; call
 * it after every landscape resize (the terrain stretches with the aspect).
 */
export function standWolfhourProps(landscape, {
    pack = null, hut = null, spindrift = null, forest = null,
} = {}) {
    const {
        pack: at, answerer: across, scout: lookout, hut: home, spindrift: wind, far: skyline, summit: peak,
    } = WOLFHOUR_PROPS;
    for (const plume of spindrift?.plumes ?? []) {
        landscape.addProp(wind.range, plume, {
            x: plume.userData.summitX, lift: wind.lift, depth: wind.depth, squeeze: wind.squeeze,
        });
    }
    if (pack) {
        pack.group.scale.set(at.scale, at.scale, 1);
        landscape.addProp(at.range, pack.group, { x: at.x, depth: at.depth });
        if (pack.answerer) {
            pack.answerer.group.scale.set(across.scale, across.scale, 1);
            landscape.addProp(across.range, pack.answerer.group, { x: across.x, depth: across.depth });
        }
        if (pack.scout) {
            pack.scout.group.scale.set(lookout.scale, lookout.scale, 1);
            landscape.addProp(lookout.range, pack.scout.group, { x: lookout.x, depth: lookout.depth });
        }
        if (pack.far) {
            pack.far.group.scale.set(skyline.scale, skyline.scale, 1);
            landscape.addProp(skyline.range, pack.far.group, { x: skyline.x, depth: skyline.depth });
        }
        if (pack.summit) {
            pack.summit.group.scale.set(peak.scale, peak.scale, 1);
            landscape.addProp(peak.range, pack.summit.group, { x: peak.x, depth: peak.depth });
        }
    }
    if (hut) {
        const rock = landscape.crestPoint(home.range, home.x);
        landscape.addProp(home.range, hut.group, {
            x: home.x, lift: home.y - rock.y, depth: home.z - rock.z,
        });
    }
    forest?.stand(landscape);
    const settle = () => {
        const stretch = landscape.group.scale.x || 1;
        forest?.fit(stretch);
        hut?.fit(stretch, home.scale * Math.min(1, 0.43 + stretch * 0.69), landscape.motion);
        if (!pack) return;
        // A narrow (portrait) screen squeezes the ridges steep: the wolves are a little smaller
        // there, and only the lead and the sitter stand on the pack's ridge (three would crowd
        // into one shape).
        const narrow = Math.min(1, stretch);
        const shrink = Math.max(0.7, 0.49 + 0.51 * narrow);
        const size = at.scale * shrink;
        landscape.setPropScale(pack.group, size);
        const members = stretch < 0.8 ? 4 : pack.wolves.length;
        pack.settle(ridgeUnder(landscape, at, size), {
            spread: 0.82 + 0.18 * narrow, members: stretch < 0.6 ? 2 : members,
        });
        if (pack.answerer) {
            const answerSize = across.scale * shrink;
            landscape.setPropScale(pack.answerer.group, answerSize);
            pack.answerer.settle(ridgeUnder(landscape, across, answerSize));
        }
        if (pack.scout) {
            const scoutSize = lookout.scale * shrink;
            landscape.setPropScale(pack.scout.group, scoutSize);
            // The foreground ridge from edge to edge of the frame, in the scout's own units (the
            // view is 889 world units to either side at 16:9, and stretches with the terrain): a
            // wolf's length and the camera's drift beyond each edge. A narrow screen squeezes the
            // ridge too steep to cross: only the scout visits there.
            const reach = 45 + 60 / scoutSize;
            const ridge = stretch >= 0.75 ? {
                left: ((-889 - lookout.x) * stretch) / scoutSize - reach,
                right: ((889 - lookout.x) * stretch) / scoutSize + reach,
            } : null;
            pack.scout.settle(ridgeUnder(landscape, lookout, scoutSize), ridge);
        }
        if (pack.far) {
            landscape.setPropScale(pack.far.group, skyline.scale);
            pack.far.settle(stretch >= 0.75 ? ridgeUnder(landscape, skyline, skyline.scale) : null);
        }
        if (pack.summit) {
            const peakSize = peak.scale * shrink;
            landscape.setPropScale(pack.summit.group, peakSize);
            pack.summit.settle(ridgeUnder(landscape, peak, peakSize));
        }
    };
    settle();
    return { settle };
}
