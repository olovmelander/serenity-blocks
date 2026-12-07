/**
 * The great hole's camera lock, as plain numbers (no TSL), so the camera's aim
 * (OdysseyCameraController.js, CHAPTER_6_HERO_AIM) and the hole's hanging place
 * (odyssey-great-hole-place.js) can read it without the chapter's shaders.
 */

/**
 * Where the great hole hangs relative to the eye (world units), shared by ch7's camera lock and
 * ch6's omen handoff so the two land on the same spot at the 6->7 seam.
 */
export const GREAT_HOLE_LOCK = Object.freeze({
    lockDepth: 900,
    // Screen-anchor bias: where the rail runs into the hole. Olov (2026-10-22): "does the path go
    // in to the center of the black hole now?" At 150 up / 26 right (the upper-centre third) the
    // rail's drawn end met the shadow 0.8-1.1 shadow radii below its centre, at the rim, all
    // through chapter 6. Measured on the real path camera, this places the centre on that end
    // (within ~0.26 radii from p 0.78 to chapter 6's last node), so the rail climbs into the
    // middle of the hole; chapter 6's seat (OMEN_SPINE_ANCHOR) is solved from it.
    upBias: 29,
    rightBias: 4,
    shadowRadius: 132,
});
