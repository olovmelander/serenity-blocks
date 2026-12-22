"""The cast: twelve people who walk to the temple, each cut for a silhouette of their own.

`CAST` lists (name, builder, traits, palettes). A palette gives every colour slot an sRGB colour;
the theme dresses a person in one of them. Traits travel to the theme as glTF extras.
"""

import math

from . import tailor
from .tailor import (
    B, S, SLOTS, TAU, Figure, Head, Skirt, Torso, add, arm_weight, child, clamp, fist, forearm, gauss, hand, leg_weight, lerp, man,
    mul, norm, shoe, sleeve, smooth, sash, stand_collar, teen, torso_weight, trousers, woman,
)


def skirt_keys(bd, torso, top, rows):
    rx, rz, cz = bd.form(top)
    e = torso.ease + 0.004
    return ((0.0, rx + e, rz + e, cz), *rows)


def grip(fig, sg, up=0.0):
    """The hollow of a closed hand."""
    wx, wy = fig.build.wrist
    k = 0.62 + 0.38 * fig.build.limb
    return (sg * (wx - 0.024 * k), wy - 0.082 * k + up, 0.004)


def hang(fig, bone, parent, kind):
    """Tell the theme what a dangling bone hangs from, and what it is."""
    fig.hangs[bone] = [parent, kind]


def hold(fig, sg, closed):
    """The hand that holds something is closed round it."""
    if closed:
        fist(fig, sg)
    else:
        hand(fig, sg)


def staff(fig, height, radius=0.0125, knob=True, slot="wood"):
    x, y, z = grip(fig, -1)
    fig.joint["propA"] = (x, y, z)
    n = 9
    pts = [(x + 0.004 * math.sin(i * 1.7), 0.0 + height * i / n, z + 0.004 * math.cos(i * 2.3)) for i in range(n + 1)]
    fig.rod(pts, lambda t: radius * (0.86 + 0.25 * t + 0.10 * math.cos(t * 23)), slot, "propA", nu=7)
    if knob:
        fig.blob((x, height + 0.012, z), (0.024, 0.030, 0.024), slot, "propA", 8, 6)
    # Bound where the hand holds it on the road.
    fig.rod([(x, height * 0.70, z), (x, height * 0.80, z)], radius * 1.32, "sash", "propA", nu=7)


def flowers(fig, sg=1):
    """A bunch of flowers carried in the crook of a hand (propB)."""
    x, y, z = grip(fig, sg)
    fig.joint["propB"] = (x, y, z)
    for i in range(5):
        a = i * 2.4
        d = (0.045 * math.cos(a), 0.15 + 0.02 * math.sin(i * 3), 0.045 * math.sin(a))
        fig.rod([(x - d[0] * 0.5, y - 0.09, z - d[2] * 0.5), (x, y, z), (x + d[0], y + d[1], z + d[2])], 0.0045, "accent", "propB", nu=5)
    for i in range(9):
        a = i * 2.39996
        r = 0.022 * math.sqrt(i)
        c = (x + r * math.cos(a), y + 0.175 - 0.012 * (i % 3) - r * 0.35, z + r * math.sin(a))
        fig.blob(c, (0.026, 0.021, 0.026), "bloom", "propB", 7, 5, shade=lambda u, v: 1.05 - 0.35 * v)


def incense(fig):
    x, y, z = grip(fig, 1)
    fig.joint["propB"] = (x, y, z)
    for i, dx in enumerate((-0.007, 0.0, 0.007)):
        fig.rod([(x + dx, y - 0.06, z), (x + dx * 1.9, y + 0.23, z + 0.002 * i)], 0.0034, "accent", "propB", nu=5)
        fig.blob((x + dx * 1.95, y + 0.233, z + 0.002 * i), (0.0055, 0.0075, 0.0055), "bloom", "propB", 5, 4)


# ── The people ────────────────────────────────────────────────────────────────

def monk(fig):
    """An elder monk: a long robe, a folded shawl over the left shoulder, beads."""
    bd = fig.build
    t = Torso(fig, 0.020, 0.010)
    t.build("main", vee=0.13, inner="under", skin=0.055)
    hem, mid = 0.075, bd.knee + 0.03
    sk = Skirt(fig, bd.waist, mid, hem, skirt_keys(bd, t, bd.waist, ((0.25, 0.205, 0.165, -0.004), (0.55, 0.222, 0.195, 0.0), (1.0, 0.250, 0.232, 0.004))))
    sk.panel(slot="main", hem_trim="trim", hem_band=0.028, folds=10, depth=0.019, nu=48, lining="under")
    for sg in (1, -1):
        sleeve(fig, sg, "under", wide=0.03, cuff="under", lining="under", ease=0.013)
        hand(fig, sg)
        shoe(fig, sg, "shoes", sock="skin")
        trousers(fig, sg, "main", loose=0.012)
    # The shawl's fold over the left arm, down to the elbow.
    sleeve(fig, 1, "main", wide=0.02, cuff="trim", lining="under", ease=0.032, upto=0.52, cuff_band=0.014, nv=11)
    sash(fig, t, "sash", 0.05, knot=False)
    t.collar("under", 0.034, end=(-0.03, t.cross_y - 0.03))
    # The shawl: from the right hip up over the left shoulder and down the back, in long folds.
    w0 = torso_weight(bd)
    path = [(-0.30, bd.waist - 0.01), (-0.17, bd.waist + 0.10), (-0.05, bd.chest + 0.02), (0.055, bd.chest + 0.13), (0.135, bd.shoulder[1] - 0.035),
            (0.235, bd.shoulder[1] + 0.040), (0.36, bd.shoulder[1] - 0.030), (0.46, bd.chest + 0.05), (0.58, bd.spine + 0.05), (0.68, bd.waist + 0.01)]
    t.ribbon(path, lambda v: 0.165 + 0.050 * math.sin(math.pi * v), "main", 0.022, n=30, weight=w0, thick=0.006, folds=5, fold_depth=0.0065,
             shade=lambda u, v: 0.88 + 0.12 * math.cos(5 * math.pi * (2 * u - 1) + 2.2 * v), edge="trim", double=True)
    # Its end hangs behind the left shoulder.
    def fall(u, v):
        a = (0.30 + 0.115 * (u - 0.5) * (1 + 0.5 * v)) * TAU
        y = bd.shoulder[1] - 0.01 - 0.56 * v
        p = t.point(a, max(y, bd.waist), 0.030 + 0.006 * math.cos(5 * math.pi * u))
        return (p[0] * 1.0, y, p[2] - 0.03 * v)
    fig.sheet(12, 10, fall, lambda i, j, u, v: "trim" if v > 0.94 else "main", lambda p, u, v: w0((p[0], max(p[1], bd.chest - 0.05), p[2])),
              lambda u, v: 0.88 + 0.12 * math.cos(5 * math.pi * u), closed=False, vs=[0, .1, .2, .3, .4, .5, .6, .7, .8, .95, 1], double=True)
    h = Head(fig, age=0.8, nose=1.05)
    h.build(eyes="low", brow="hair")
    # A shaved head keeps its shadow of hair.
    h.hair(0.94, 1.52, 2.15, 0.0045, "accent", strands=0.0)
    # Beads: a string from the left hand.
    x, y, z = grip(fig, 1, 0.012)
    fig.joint["dangle1"] = (x, y, z)
    hang(fig, "dangle1", "handL", "beads")
    for i in range(14 if not tailor.coarse() else 0):
        a = TAU * i / 14
        fig.blob((x + 0.020 * math.sin(a), y - 0.085 + 0.085 * math.cos(a), z + 0.010 * math.sin(a)), (0.0088, 0.0088, 0.0088), "wood", "dangle1", 6, 4)
    fig.blob((x, y - 0.182, z), (0.010, 0.018, 0.010), "sash", "dangle1", 6, 4)


def novice(fig):
    """A young novice: the same robe cut short, a yellow sash, an offering bowl in both hands."""
    bd = fig.build
    t = Torso(fig, 0.017, 0.010)
    t.build("main", vee=0.12, inner="under", skin=0.036)
    sk = Skirt(fig, bd.waist, bd.knee + 0.02, 0.15, skirt_keys(bd, t, bd.waist, ((0.25, 0.168, 0.142, 0), (0.6, 0.188, 0.170, 0), (1.0, 0.212, 0.200, 0))))
    sk.panel(slot="main", hem_trim="sash", hem_band=0.024, folds=9, depth=0.016, nu=42, lining="under")
    for sg in (1, -1):
        sleeve(fig, sg, "main", wide=0.045, cuff="sash", lining="under", ease=0.013)
        hand(fig, sg)
        shoe(fig, sg, "shoes")
        trousers(fig, sg, "main", wrap="white", loose=0.018)
    t.collar("sash", 0.034)
    sash(fig, t, "sash", 0.055, tails=0.30, skirt=sk)
    h = Head(fig, jaw=1.1, nose=0.8)
    h.build(eyes="wide", brow="hair")
    h.hair(0.94, 1.52, 2.15, 0.0045, "accent", strands=0.0)
    x, y, z = grip(fig, 1)
    fig.joint["propB"] = (x, y, z)

    def bowl(u, v):
        a = u * TAU
        r = 0.066 * math.sin(math.pi * (0.5 - 0.42 * v)) if v < 1 else 0.02
        return (x + r * math.sin(a), y + 0.03 - 0.055 * v, z + r * math.cos(a))
    fig.sheet(14, 5, bowl, "wood", lambda p, u, v: {"propB": 1.0}, cap1=True, double=True)
    for i in range(6):
        a = i * TAU / 5
        r = 0.032 if i < 5 else 0.0
        fig.blob((x + r * math.cos(a), y + 0.036 + (0.018 if i == 5 else 0), z + r * math.sin(a)), (0.024, 0.021, 0.024), "bloom", "propB", 8, 5)


def grandmother(fig):
    """An old woman: a quilted jacket, a striped apron, a head scarf, a staff."""
    bd = fig.build
    t = Torso(fig, 0.026, 0.014)
    t.build("main", vee=0.10, inner="white", skin=0.045)
    sk = Skirt(fig, bd.waist, bd.knee + 0.02, 0.10, skirt_keys(bd, t, bd.waist, ((0.25, 0.212, 0.176, -0.006), (0.6, 0.235, 0.212, 0), (1.0, 0.262, 0.246, 0))))
    sk.panel(slot="under", hem_trim="trim", folds=11, depth=0.022, nu=46, lining="dark")
    # The jacket's skirts, open in front, over it.
    sk.panel(0.045, 0.955, ease=0.016, hem=bd.waist - 0.24, slot="main", trim="trim", hem_trim="trim", folds=7, depth=0.010, nu=34, nv=6, hem_band=0.03, lining="under")
    # The apron: a rainbow of woven stripes.
    bands = ("accent", "bloom", "white", "trim", "sash", "accent", "metal", "white", "bloom", "trim", "accent", "sash", "white", "bloom")
    sk.panel(-0.115, 0.115, ease=0.030, hem=bd.knee - 0.10, slot="white", folds=6, depth=0.007, nu=14, nv=len(bands) * 2,
             stripes=lambda u, v: bands[min(len(bands) - 1, int(v * len(bands)))])
    for sg in (1, -1):
        sleeve(fig, sg, "main", wide=0.02, cuff="trim", lining="white", ease=0.021)
        hold(fig, sg, sg < 0)
        shoe(fig, sg, "shoes", boot=0.07)
        trousers(fig, sg, "under", loose=0.012)
    t.collar("trim", 0.032)
    sash(fig, t, "sash", 0.055, knot=True, tails=0.34, skirt=sk, tail_angle=0.16)
    h = Head(fig, age=1.4, nose=1.0)
    h.build(eyes="low", brow="hair", ears=False)
    h.hair(0.80, 1.60, 2.3, 0.010)
    # The head scarf, tied at the nape, its corner down the back.
    def edge(a):
        c = math.cos(a)
        return lerp(0.72, 1.75, smooth(1.0, -0.15, c)) + (0.75 * smooth(-0.2, -1.0, c))
    h.cap(edge, lambda a, v: 0.018 + 0.008 * math.sin(math.pi * v), "white", nu=34, nv=9, lining="white",
          shade=lambda u, v: 0.90 + 0.10 * math.cos(6 * u * TAU + 5 * v))
    nape = h.surface(math.pi, 2.2, 0.020)

    def corner(u, v):
        half = (1 - v ** 1.4) * 0.074 + 0.004
        x = (u - 0.5) * 2 * half
        y = lerp(nape[1] + 0.03, bd.chest + 0.05, v)
        back = t.point(0.5 * TAU, min(y, t.top - 0.02), 0.034)[2]
        z = min(lerp(nape[2], back, smooth(0.0, 0.32, v)), back if y < t.top + 0.012 else 9.0) + 1.8 * x * x
        return (x, y, z - 0.004 * math.cos(6 * u * math.pi) * v)
    fig.sheet(8, 7, lambda u, v: corner(1 - u, v), "white", lambda p, u, v: {"head": 1 - smooth(0.1, 0.6, v), "chest": smooth(0.1, 0.6, v)},
              lambda u, v: 0.92 + 0.08 * math.cos(6 * u * math.pi), closed=False)
    staff(fig, 1.36)


def wayfarer(fig):
    """A woman in a layered travelling coat, a wide conical straw hat and a shoulder cape."""
    bd = fig.build
    t = Torso(fig, 0.017, 0.012)
    t.build("main", vee=0.15, inner="white", skin=0.05)
    sk = Skirt(fig, bd.waist, bd.knee + 0.03, 0.085, skirt_keys(bd, t, bd.waist, ((0.22, 0.188, 0.158, -0.004), (0.55, 0.222, 0.200, 0), (1.0, 0.278, 0.262, -0.006))))
    sk.panel(slot="under", ease=-0.020, hem=0.07, depth=0.016, folds=9, hem_trim="white", hem_band=0.022, nu=38, nv=9)
    sk.panel(0.055, 0.945, slot="main", trim="trim", hem_trim="trim", folds=9, depth=0.021, nu=44, lining="under", edge=0.028)
    for sg in (1, -1):
        sleeve(fig, sg, "main", wide=0.105, cuff="trim", lining="white", ease=0.012, long=0.012, cape=("accent", 0.34))
        hold(fig, sg, sg > 0)
        shoe(fig, sg, "shoes")
        trousers(fig, sg, "under", loose=0.01)
    t.collar("trim", 0.036)
    sash(fig, t, "sash", 0.078, tails=0.44, skirt=sk)
    h = Head(fig, jaw=1.0, nose=0.92, broad=0.97)
    h.build(eyes="calm")
    h.hair(0.86, 1.62, 2.35, 0.014)
    tail(fig, h, 0.36, 0.030)
    capelet(fig, t, "accent", "trim", 0.20)
    conical_hat(fig, h, 0.245, 0.135)
    flowers(fig, 1)


def porter(fig):
    """A porter: a short jacket, bound legs, and a tall basket of persimmons on his back."""
    bd = fig.build
    t = Torso(fig, 0.020, 0.014, cross_y=bd.chest - 0.03)
    t.build("main", vee=0.17, inner="skin", skin=0.2)
    sk = Skirt(fig, bd.waist, bd.hip[1] - 0.18, bd.knee - 0.02, skirt_keys(bd, t, bd.waist, ((0.35, 0.212, 0.170, -0.004), (1.0, 0.245, 0.215, -0.004))))
    sk.panel(0.02, 0.98, hem=bd.hip[1] - 0.17, slot="main", trim="trim", hem_trim="trim", folds=7, depth=0.013, nu=34, nv=7, hem_band=0.022, lining="under")
    for sg in (1, -1):
        forearm(fig, sg, top=0.34)
        sleeve(fig, sg, "main", wide=0.0, cuff="trim", lining="under", ease=0.022, upto=0.62, cuff_band=0.022)
        fist(fig, sg)
        shoe(fig, sg, "shoes", sole="straw")
        trousers(fig, sg, "under", wrap="white", loose=0.034)
    t.collar("trim", 0.034)
    sash(fig, t, "sash", 0.075, tails=0.22, skirt=sk)
    h = Head(fig, jaw=1.12, nose=1.12, broad=1.04)
    h.build(eyes="calm")
    h.hair(0.82, 1.55, 2.2, 0.015)
    fig.blob(add(h.c, (0, 0.108 * h.k, -0.055 * h.k)), (0.034, 0.030, 0.034), "hair", "head", 10, 7)
    # A twisted head band.
    band_round_head(fig, h, "sash")
    # The basket, on two straps.
    top, low = bd.shoulder[1] + 0.13, bd.waist - 0.02
    cz = -0.262
    fig.joint["back"] = (0.0, bd.chest + 0.06, -0.12)
    one = lambda p, u, v: {"back": 1.0}

    def wall(u, v, out=0.0):
        a = u * TAU
        rx, rz = lerp(0.178, 0.128, v) + out, lerp(0.128, 0.100, v) + out
        weave = 0.0036 * math.cos(v * 11 * TAU) + 0.0016 * math.cos(12 * a)
        return ((rx + weave) * math.copysign(abs(math.sin(a)) ** 0.8, math.sin(a)), lerp(top, low, v), cz + (rz + weave) * math.copysign(abs(math.cos(a)) ** 0.8, math.cos(a)))
    fig.sheet(24, 33, wall, "straw", one, lambda u, v: 0.80 + 0.17 * math.cos(v * 11 * TAU) + 0.05 * math.cos(12 * u * TAU), cap1=True)
    fig.sheet(24, 2, lambda u, v: wall(u, 0.10 * v, -0.010), "straw", one, lambda u, v: 0.55, flip=True)
    for y0 in (0.0, 0.45, 0.93):
        fig.sheet(24, 3, lambda u, v: wall(u, y0 + 0.035 * v, 0.004 + 0.008 * math.sin(math.pi * v)), "wood", one)
    fig.joint["propB"] = (0.0, top, cz)
    n = 0
    for ring, r in ((1, 0.0), (6, 0.066), (10, 0.118)):
        for i in range(ring):
            a = TAU * i / ring + ring
            c = (r * 1.12 * math.sin(a), top + 0.030 - r * 0.32 + 0.006 * math.sin(n * 5), cz + r * 0.78 * math.cos(a))
            fig.blob(c, (0.040, 0.033, 0.040), "bloom", "propB", 8, 6, shade=lambda u, v: 1.06 - 0.3 * v)
            fig.blob(add(c, (0, 0.031, 0)), (0.013, 0.005, 0.013), "accent", "propB", 6, 3)
            n += 1
    for sg in (1, -1):
        t.ribbon([(sg * 0.40, bd.shoulder[1] - 0.03), (sg * 0.27, bd.shoulder[1] + 0.024), (sg * 0.155, bd.shoulder[1] - 0.045), (sg * 0.135, bd.chest + 0.02), (sg * 0.20, bd.spine + 0.02), (sg * 0.32, bd.waist + 0.06)],
                 0.034, "wood", 0.014, n=16)


def scholar(fig):
    """A scholar: a long pale robe, a dark open coat, a top knot and a thin beard; incense in hand."""
    bd = fig.build
    t = Torso(fig, 0.020, 0.012)
    t.build("main", vee=0.14, inner="white", skin=0.045)
    sk = Skirt(fig, bd.waist, bd.knee + 0.03, 0.07, skirt_keys(bd, t, bd.waist, ((0.22, 0.196, 0.160, -0.003), (0.55, 0.212, 0.186, 0), (1.0, 0.240, 0.222, 0))))
    sk.panel(slot="main", ease=-0.012, hem_trim="trim", depth=0.017, folds=8, nu=42, hem=0.062, lining="white")
    sk.panel(0.125, 0.875, ease=0.012, hem=0.095, slot="under", trim="trim", folds=9, depth=0.017, nu=40, lining="main", edge=0.036, hem_trim="trim")
    for sg in (1, -1):
        sleeve(fig, sg, "under", wide=0.155, cuff="trim", lining="main", ease=0.017, long=0.035, cuff_band=0.036)
        hold(fig, sg, sg > 0)
        shoe(fig, sg, "shoes", turn=0.03)
        trousers(fig, sg, "main", loose=0.012)
    t.collar("white", 0.030)
    # The coat, open from the neck to the hem.
    t.coat("under", 0.205, 0.118, 0.024, trim="trim", bottom=bd.waist - 0.035)
    sash(fig, t, "sash", 0.045, tails=0.5, skirt=sk, out=0.010)
    h = Head(fig, age=0.4, nose=1.0, broad=0.95)
    h.build(eyes="calm")
    h.hair(0.80, 1.58, 2.3, 0.014)
    top_knot(fig, h, "sash")
    beard(fig, h, 0.075, "hair")
    incense(fig)


def herder(fig):
    """A herder woman: a heavy fur-edged gown with one sleeve let down, long braids, a rainbow apron."""
    bd = fig.build
    t = Torso(fig, 0.022, 0.024)
    w = torso_weight(bd)
    # The gown crosses from the left shoulder to the right hip, before and behind; the blouse shows over it.
    low, reach = bd.waist + 0.055, 0.36

    def gown_edge(a):
        """The gown's upper edge at angle share a (0.11 at the neck's left .. -0.61, the same behind)."""
        return lerp(low, t.top + 0.004, min(1.0, abs(a + 0.25) / reach) ** 1.25)

    def cloth(i, j, u, v):
        a = u if u < 0.25 + 0.5 - reach + 0.0 else u - 1
        return "under" if -0.25 - reach < a < -0.25 + reach and lerp(t.top, t.bottom, v) > gown_edge(a) else "main"
    t.build(cloth, nu=44, nv=20)
    stand_collar(fig, t, "trim")
    t.ribbon([(lerp(-0.25 + reach - 0.004, -0.25 - reach + 0.004, i / 14), gown_edge(lerp(-0.25 + reach - 0.004, -0.25 - reach + 0.004, i / 14))) for i in range(15)],
             0.056, "white", 0.010, n=40, thick=0.010, shade=lambda u, v: 0.93 + 0.07 * math.cos(37 * v * math.pi))
    sk = Skirt(fig, bd.waist, bd.knee + 0.02, 0.13, skirt_keys(bd, t, bd.waist, ((0.22, 0.220, 0.188, -0.004), (0.6, 0.232, 0.210, 0), (1.0, 0.258, 0.242, 0))))
    sk.panel(slot="main", hem_trim="white", hem_band=0.05, folds=8, depth=0.018, nu=44, lining="dark")
    bands = ("bloom", "metal", "accent", "white", "trim", "sash", "metal", "accent", "bloom", "white", "sash", "trim", "metal", "accent", "white", "bloom")
    sk.panel(-0.12, 0.12, ease=0.016, hem=0.24, slot="white", folds=6, depth=0.007, nu=14, nv=len(bands) * 2,
             stripes=lambda u, v: bands[min(len(bands) - 1, int(v * len(bands)))])
    sleeve(fig, 1, "main", wide=0.03, cuff="white", cuff_band=0.055, lining="white", ease=0.027, long=0.01)
    sleeve(fig, -1, "under", wide=0.02, cuff="trim", lining="white", ease=0.016)
    for sg in (1, -1):
        hold(fig, sg, sg > 0)
        shoe(fig, sg, "shoes", boot=0.14, wide=1.08, turn=0.02)
        trousers(fig, sg, "main", loose=0.01)
    sash(fig, t, "sash", 0.085, out=0.018, tails=0.36, skirt=sk, tail_angle=-0.17)
    h = Head(fig, jaw=1.06, nose=0.95, broad=1.02)
    h.build(eyes="calm")
    h.hair(0.84, 1.60, 2.35, 0.012, part=-0.010)
    # Two long braids down the front with coral and silver.
    for k, sg in enumerate((1, -1)):
        name = f"dangle{k + 1}"
        hang(fig, name, "head", "braid")
        c = h.surface(sg * 1.85, 1.95, 0.008)
        fig.joint[name] = (c[0], c[1], c[2])
        front = t.point(sg * 0.120 * TAU, bd.chest + 0.02, 0.052)
        end = (front[0] + sg * 0.012, bd.waist - 0.03, front[2] + 0.030)
        pts = []
        for i in range(17):
            s = i / 16
            p = (lerp(c[0], front[0], smooth(0, 0.5, s)) + (end[0] - front[0]) * smooth(0.5, 1, s), lerp(c[1], end[1], s),
                 lerp(c[2], front[2], smooth(0.05, 0.42, s)) + (end[2] - front[2]) * smooth(0.5, 1, s))
            pts.append(p)
        fig.rod(pts, lambda s: 0.0165 * (1 - 0.35 * s) * (0.84 + 0.22 * abs(math.sin(s * 11 * math.pi))), "hair",
                lambda p, u, v, name=name: {"head": 1 - smooth(0.0, 0.18, v), name: smooth(0.0, 0.18, v)}, nu=8)
        for s, slot in ((0.30, "bloom"), (0.62, "metal"), (0.96, "accent")):
            p = pts[round(s * 16)]
            fig.blob(p, (0.019, 0.013, 0.019), slot, name, 8, 5)
    fur_hat(fig, h)
    for i in range(9):
        a = lerp(-0.13, 0.13, i / 8) * TAU
        y = t.top - 0.030 - 0.062 * math.cos(a * 1.55)
        fig.blob(t.point(a, y, 0.022), (0.010, 0.010, 0.010) if i != 4 else (0.017, 0.019, 0.012), "bloom" if i % 2 else "accent", lambda p, u, v: w(p), 7, 5)
    # A white scarf of greeting, folded over the left hand.
    x, y, z = grip(fig, 1)
    fig.joint["propB"] = (x, y, z)
    for sg, ln in ((1, 0.40), (-1, 0.34)):
        def scarf(u, v, sg=sg, ln=ln):
            a = min(1.0, v * 5) * math.pi / 2
            zz = z + (u - 0.5) * 0.085 + 0.004 * math.sin(v * 9)
            out = 0.030 * math.sin(a) + 0.010 * math.sin(v * 7 + sg)
            return (x + sg * out, y + 0.030 * math.cos(a) - ln * max(0.0, v - 0.2) / 0.8, zz + 0.006 * math.cos(5 * math.pi * u) * v)
        fig.sheet(7, 12, (lambda u, v: scarf(1 - u, v)) if sg > 0 else scarf, "white", lambda p, u, v: {"propB": 1.0}, lambda u, v: 0.90 + 0.10 * math.cos(5 * math.pi * u), closed=False, double=True)


def grandfather(fig):
    """An old man: a long brown coat, a felt hat, a white beard, a lantern on a short pole."""
    bd = fig.build
    t = Torso(fig, 0.024, 0.014)
    t.build("main", vee=0.12, inner="white", skin=0.045)
    sk = Skirt(fig, bd.waist, bd.knee + 0.03, 0.20, skirt_keys(bd, t, bd.waist, ((0.25, 0.212, 0.180, -0.004), (0.6, 0.228, 0.205, 0), (1.0, 0.256, 0.240, 0))))
    sk.panel(0.03, 0.97, slot="main", trim="trim", hem_trim="trim", folds=8, depth=0.017, nu=42, lining="under")
    for sg in (1, -1):
        sleeve(fig, sg, "main", wide=0.03, cuff="trim", lining="white", ease=0.020)
        hold(fig, sg, sg < 0)
        shoe(fig, sg, "shoes", boot=0.12)
        trousers(fig, sg, "under", loose=0.024)
    t.collar("trim", 0.034)
    sash(fig, t, "sash", 0.055, tails=0.26, skirt=sk, tail_angle=0.14)
    h = Head(fig, age=1.3, nose=1.18)
    h.build(eyes="low", brow="white")
    h.hair(0.95, 1.60, 2.3, 0.010, "white")
    beard(fig, h, 0.155, "white", full=True)
    felt_hat(fig, h)
    # The pole over the hand, the lantern swinging from its end.
    x, y, z = grip(fig, -1)
    fig.joint["propA"] = (x, y, z)
    tip = (x - 0.01, y + 0.34, z + 0.52)
    fig.rod([(x, y - 0.17, z - 0.26), (x, y, z), (x, y + 0.20, z + 0.31), tip], lambda s: 0.0125 - 0.005 * s, "wood", "propA", nu=7)
    fig.joint["dangle1"] = tip
    hang(fig, "dangle1", "propA", "lantern")
    lantern(fig, tip, "dangle1")


def mother(fig):
    """A mother: a rose gown and jacket, a baby bound on her back, flowers for the altar."""
    bd = fig.build
    t = Torso(fig, 0.018, 0.012)
    t.build("main", vee=0.12, inner="white", skin=0.045)
    sk = Skirt(fig, bd.waist, bd.knee + 0.03, 0.08, skirt_keys(bd, t, bd.waist, ((0.22, 0.192, 0.162, -0.004), (0.55, 0.224, 0.202, 0), (1.0, 0.272, 0.256, 0))))
    sk.panel(slot="under", hem_trim="trim", folds=11, depth=0.024, nu=48, lining="white")
    sk.panel(0.03, 0.97, ease=0.014, hem=bd.waist - 0.22, slot="main", trim="trim", hem_trim="trim", folds=7, depth=0.011, nu=34, nv=6, hem_band=0.026, lining="white")
    for sg in (1, -1):
        sleeve(fig, sg, "main", wide=0.05, cuff="trim", lining="white", ease=0.015)
        hold(fig, sg, sg > 0)
        shoe(fig, sg, "shoes")
        trousers(fig, sg, "under", loose=0.01)
    t.collar("trim", 0.034)
    sash(fig, t, "sash", 0.060, tails=0.36, skirt=sk)
    h = Head(fig, nose=0.92, broad=0.98)
    h.build(eyes="calm")
    h.hair(0.86, 1.62, 2.35, 0.015, part=-0.008)
    fig.blob(add(h.c, (0, 0.010, -0.112 * h.k)), (0.046, 0.042, 0.040), "hair", "head", 12, 8, shade=lambda u, v: 0.85 + 0.15 * math.cos(9 * v))
    fig.rod([add(h.c, (-0.060, 0.030, -0.112 * h.k)), add(h.c, (0.060, -0.004, -0.112 * h.k))], 0.0045, "metal", "head", nu=6)
    # The carrying cloth crosses her chest; the baby's round back and capped head behind.
    for sg in (1, -1):
        t.ribbon([(sg * 0.38, bd.shoulder[1] - 0.03), (sg * 0.25, bd.shoulder[1] + 0.024), (sg * 0.14, bd.shoulder[1] - 0.05), (sg * 0.02, bd.chest + 0.01), (sg * -0.12, bd.spine + 0.02), (sg * -0.30, bd.waist + 0.05)],
                 0.066, "accent", 0.013 + 0.003 * (sg > 0), n=20, folds=2, fold_depth=0.002)
    c = (0.0, bd.chest + 0.015, -0.175)
    fig.joint["back"] = (0.0, bd.chest + 0.08, -0.10)
    fig.blob(c, (0.130, 0.165, 0.112), "accent", "back", 18, 12,
             shape=lambda q, u, v: (q[0], q[1], q[2] + 0.006 * math.cos(7 * v * math.pi)), shade=lambda u, v: 0.90 + 0.10 * math.cos(7 * v * math.pi))
    baby(fig, add(c, (0.026, 0.196, 0.004)), bd)
    flowers(fig, 1)


def girl(fig):
    """A girl: a red padded jacket, two buns, a paper windmill on a stick."""
    bd = fig.build
    t = Torso(fig, 0.020, 0.010)
    t.build("main", vee=0.05, inner="white", skin=0.026)
    sk = Skirt(fig, bd.waist, bd.hip[1] - 0.10, bd.knee - 0.01, skirt_keys(bd, t, bd.waist, ((0.3, 0.160, 0.142, 0), (1.0, 0.196, 0.182, 0))))
    sk.panel(0.02, 0.98, hem=bd.hip[1] - 0.125, slot="main", trim="trim", hem_trim="white", folds=6, depth=0.010, nu=32, nv=6, hem_band=0.022, lining="white")
    for sg in (1, -1):
        sleeve(fig, sg, "main", wide=0.02, cuff="white", lining="white", ease=0.018, cuff_band=0.024, nv=12, nu=14)
        hold(fig, sg, sg < 0)
        shoe(fig, sg, "shoes", wide=1.12, turn=0.012)
        trousers(fig, sg, "under", loose=0.016, end=0.022)
    t.collar("trim", 0.026)
    sash(fig, t, "sash", 0.036, tails=0.16, skirt=sk)
    h = Head(fig, jaw=1.22, nose=0.62, broad=1.08)
    h.build(eyes="wide")
    h.hair(0.94, 1.62, 2.25, 0.015, part=-0.007)
    for sg in (1, -1):
        c = h.surface(sg * 1.72, 0.66, 0.022)
        fig.blob(c, (0.036, 0.034, 0.036), "hair", "head", 12, 8)
        d = norm((c[0] - h.c[0], c[1] - h.c[1], c[2] - h.c[2]))
        ring_at(fig, add(c, mul(d, -0.022)), d, 0.027, 0.007, "sash", "head")
        for k in (-1, 1):
            fig.rod([add(c, mul(d, -0.018)), add(add(c, mul(d, -0.020)), (sg * 0.034, -0.030, 0.016 * k)), add(add(c, mul(d, -0.020)), (sg * 0.044, -0.080, 0.022 * k))], 0.0060, "sash", "head", nu=5, flat=0.4)
    x, y, z = grip(fig, -1)
    fig.joint["propA"] = (x, y, z)
    top = (x, y + 0.30, z + 0.06)
    fig.rod([(x, y - 0.09, z - 0.018), (x, y, z), top], 0.0065, "wood", "propA", nu=6)
    hub = add(top, (0, 0, 0.018))
    fig.joint["dangle1"] = hub
    hang(fig, "dangle1", "propA", "windmill")
    for i in range(6):
        a = i * TAU / 6
        e, f = (math.cos(a), math.sin(a), 0.0), (-math.sin(a), math.cos(a), 0.0)

        def blade(u, v, e=e, f=f):
            r = 0.095 * v
            wide = 0.052 * math.sin(math.pi * min(1.0, v * 0.86 + 0.08)) * u
            return add(hub, add(add(mul(e, r), mul(f, wide)), (0, 0, 0.018 * u * v)))
        fig.sheet(2, 4, lambda u, v: blade(1 - u, v), ("bloom", "white", "accent")[i % 3], lambda p, u, v: {"dangle1": 1.0}, lambda u, v: 0.85 + 0.2 * u, closed=False, double=True)
    fig.blob(add(hub, (0, 0, 0.010)), (0.011, 0.011, 0.009), "metal", "dangle1", 8, 5)


def lady(fig):
    """A lady under an oil-paper parasol: a high-waisted flowing gown with long sleeves and a scarf."""
    bd = fig.build
    high = bd.chest - 0.035
    t = Torso(fig, 0.014, 0.004, cross_y=bd.chest + 0.05)
    t.build("under", vee=0.14, inner="skin", skin=0.14)
    # The gown hangs from under the bust.
    sk = Skirt(fig, high, bd.knee + 0.10, 0.045, skirt_keys(bd, t, high, ((0.18, 0.176, 0.146, 0.004), (0.40, 0.205, 0.178, 0), (0.7, 0.252, 0.232, -0.006), (1.0, 0.330, 0.318, -0.020))), anchor="spine")
    sk.panel(slot="main", hem_trim="trim", hem_band=0.05, folds=13, depth=0.026, nu=60, nv=13, lining="white",
             shade=lambda u, v: 1.10 - 0.22 * smooth(0.2, 1.0, v))
    for sg in (1, -1):
        sleeve(fig, sg, "under", wide=0.20, cuff="trim", lining="white", ease=0.014, long=0.05, cuff_band=0.032)
        hold(fig, sg, sg < 0)
        shoe(fig, sg, "shoes", turn=0.03)
        trousers(fig, sg, "main", loose=0.008)
    t.collar("white", 0.052, end=(-0.10, high + 0.01), out=0.009, under_out=0.006)
    t.collar("trim", 0.026, end=(-0.075, high + 0.01), out=0.013, under_out=0.010)
    sash(fig, t, "sash", 0.050, tails=0.62, skirt=sk, y=high, tail_angle=0.02)
    h = Head(fig, jaw=0.96, nose=0.88, broad=0.95)
    h.build(eyes="calm")
    h.hair(0.86, 1.62, 2.3, 0.017)
    for c, r in (((0, 0.142, -0.020), (0.044, 0.046, 0.042)), ((0.034, 0.118, -0.044), (0.036, 0.034, 0.034)), ((-0.034, 0.118, -0.044), (0.036, 0.034, 0.034))):
        fig.blob(add(h.c, mul(c, h.k)), r, "hair", "head", 12, 8)
    for sg in (1, -1):
        fig.rod([add(h.c, (sg * 0.02, 0.118, -0.015)), add(h.c, (sg * 0.100, 0.138, 0.0))], 0.0038, "metal", "head", nu=5)
        fig.blob(add(h.c, (sg * 0.104, 0.139, 0.0)), (0.012, 0.012, 0.012), "bloom", "head", 7, 5)
    fig.blob(add(h.c, (0.0, 0.105 * h.k, 0.062)), (0.017, 0.015, 0.009), "bloom", "head", 8, 5)
    tail(fig, h, 0.52, 0.036)
    # The parasol: a stick through the right hand, its paper cone over the shoulder.
    x, y, z = grip(fig, -1)
    fig.joint["propA"] = (x, y, z)
    fig.rod([(x, y - 0.13, z), (x, y + 0.76, z)], 0.0085, "wood", "propA", nu=6)
    topy = y + 0.80
    ribs = 16

    def paper(u, v, dy=0.0):
        a = u * TAU
        r = 0.50 * v
        sag = 0.012 * (0.5 - 0.5 * math.cos(ribs * a)) * v
        return (x + r * math.sin(a), topy - 0.19 * v ** 1.45 - sag + dy, z + r * math.cos(a))
    one = lambda p, u, v: {"propA": 1.0}
    fig.sheet(ribs * 3, 7, paper, lambda i, j, u, v: "trim" if v > 0.95 or 0.34 < v < 0.40 else "paper", one, lambda u, v: 0.86 + 0.14 * math.cos(ribs * u * TAU),
              vs=[0.0, 0.10, 0.34, 0.40, 0.65, 0.85, 0.95, 1.0])
    fig.sheet(ribs * 3, 3, lambda u, v: paper(u, v, -0.006), "paper", one, lambda u, v: 0.62 + 0.16 * math.cos(ribs * u * TAU), flip=True)
    fig.blob((x, topy + 0.012, z), (0.017, 0.028, 0.017), "wood", "propA", 8, 6)


def pathfinder(fig):
    """A young traveller: a short cloak, a broad flat hat, a bedroll across the back, a walking stick."""
    bd = fig.build
    t = Torso(fig, 0.020, 0.014)
    t.build("main", vee=0.15, inner="white", skin=0.06)
    sk = Skirt(fig, bd.waist, bd.hip[1] - 0.12, bd.knee + 0.02, skirt_keys(bd, t, bd.waist, ((0.35, 0.205, 0.170, -0.004), (1.0, 0.250, 0.228, -0.006))))
    sk.panel(0.03, 0.97, hem=bd.knee + 0.10, slot="main", trim="trim", hem_trim="trim", folds=8, depth=0.017, nu=38, nv=8, hem_band=0.026, lining="under")
    for sg in (1, -1):
        sleeve(fig, sg, "main", wide=0.0, cuff="wood", lining="under", ease=0.010, cuff_band=0.075, cape=("accent", 0.52))
        hold(fig, sg, sg < 0)
        shoe(fig, sg, "shoes", boot=0.20)
        trousers(fig, sg, "under", loose=0.030, end=0.10)
    t.collar("trim", 0.034)
    sash(fig, t, "sash", 0.060, tails=0.24, skirt=sk, tail_angle=0.15)
    h = Head(fig, jaw=1.08, nose=1.02)
    h.build(eyes="calm")
    h.hair(0.86, 1.60, 2.35, 0.015)
    tail(fig, h, 0.24, 0.024)
    capelet(fig, t, "accent", "trim", 0.31)
    brim_hat(fig, h, 0.215)
    # The bedroll, tied to the sash in the small of the back.
    fig.joint["back"] = (0.0, bd.waist, -0.12)
    c = (0.0, bd.waist + 0.028, -0.212)
    pts = [add(c, (lerp(-0.20, 0.20, i / 8), 0.004 * math.cos(i), 0.0)) for i in range(9)]
    fig.rod(pts, lambda s: 0.064 * (1 - 0.10 * gauss(s - 0.25, 0.05) - 0.10 * gauss(s - 0.75, 0.05)), "straw", "back", nu=12,
            shade=lambda u, v: 0.90 + 0.10 * math.cos(3 * u * TAU))
    for s in (0.25, 0.75):
        ring_at(fig, add(c, (lerp(-0.20, 0.20, s), 0, 0)), (1.0, 0.0, 0.0), 0.060, 0.008, "wood", "back")
    fig.blob(add(t.point(0.0, t.top - 0.050, 0.016), (0.0, 0.0, 0.010)), (0.020, 0.020, 0.009), "metal", "chest", 10, 6)
    staff(fig, 1.52, 0.0135)


# ── Hats, hair and gear ───────────────────────────────────────────────────────

def ring_at(fig, c, axis, r, thick, slot, bone, nu=14):
    ref = (0.0, 1.0, 0.0) if abs(axis[1]) < 0.9 else (1.0, 0.0, 0.0)
    from .tailor import cross
    x = norm(cross(ref, axis))
    y = norm(cross(axis, x))

    def pos(u, v):
        a, b = u * TAU, -v * TAU
        e = add(mul(x, math.cos(a)), mul(y, math.sin(a)))
        return add(c, add(mul(e, r + thick * math.cos(b)), mul(axis, thick * math.sin(b))))
    fig.sheet(nu, 6, pos, slot, lambda p, u, v: {bone: 1.0})


def tail(fig, h, length, radius):
    """A tail of hair tied low at the back (dangle1)."""
    c = h.surface(math.pi, 1.75, 0.006)
    fig.joint["dangle1"] = c
    hang(fig, "dangle1", "head", "tail")
    pts = [(0.0, c[1] - length * s, c[2] - 0.018 * math.sin(math.pi * min(1, s * 1.6)) + 0.012 * s) for s in [i / 9 for i in range(10)]]
    fig.rod(pts, lambda s: radius * (0.55 + 0.75 * math.sin(math.pi * min(1.0, 0.18 + s * 0.62)) - 0.75 * s ** 3), "hair",
            lambda p, u, v: {"head": 1 - smooth(0.0, 0.15, v), "dangle1": smooth(0.0, 0.15, v)}, nu=10, flat=0.7, shade=lambda u, v: 0.86 + 0.14 * math.cos(5 * u * TAU))
    ring_at(fig, pts[1], (0, 1, 0), radius * 0.72, 0.007, "sash", "head", 10)


def capelet(fig, t, slot, trim, drop):
    """A short cape over both shoulders."""
    bd = fig.build
    top = t.top + 0.004
    sx, sy = bd.shoulder
    low = sy - drop

    def pos(u, v):
        a = lerp(0.045, 0.955, u) * TAU
        y = lerp(top, low, v ** 1.1)
        s, c = math.sin(a), math.cos(a)
        spread = smooth(0.0, 0.38, v)
        rx = lerp(0.074, sx + 0.082, spread) + 0.035 * v
        rz = lerp(0.074, 0.128, spread) + 0.040 * v
        f = 0.013 * v * math.cos(11 * a)
        p = ((rx + f) * s, y - 0.025 * v * c * 0.2, -0.014 + (rz + f) * c)
        # Never inside the garment and the collar under it.
        on = t.point(math.atan2(p[0], p[2]), max(p[1], bd.waist), 0.032)
        k = math.hypot(on[0], on[2]) / max(1e-6, math.hypot(p[0], p[2]))
        return (p[0] * k, p[1], p[2] * k) if k > 1 else p

    def weight(p, u, v):
        side = "L" if p[0] > 0 else "R"
        e = smooth(sx * 0.55, sx * 1.25, abs(p[0])) * smooth(0.12, 0.6, v)
        return {"chest": 1 - e, f"clav{side}": 0.45 * e, f"arm{side}": 0.55 * e}
    edge = 0.02
    us = [0, edge] + [edge + (1 - 2 * edge) * i / 34 for i in range(1, 34)] + [1 - edge, 1]
    vs = [0, 0.07, 0.15, 0.25, 0.36, 0.5, 0.64, 0.78, 0.92, 1.0]
    fig.sheet(36, 9, pos, lambda i, j, u, v: trim if v > 0.92 or u < edge or u > 1 - edge or v < 0.07 else slot, weight,
              lambda u, v: 0.90 + 0.10 * math.cos(11 * lerp(0.045, 0.955, u) * TAU) * v, closed=False, us=us, vs=vs)
    fig.sheet(36, 9, lambda u, v: add(pos(u, v), mul(norm((pos(u, v)[0], 0, pos(u, v)[2])), -0.006)), slot, weight, lambda u, v: 0.55, closed=False, us=us, vs=vs[3:], flip=True)


def baby(fig, c, bd):
    """The baby on her back: its cheek on her shoulder and its sleeping face to the left, in a warm cap; two small feet."""
    from .tailor import cross
    d = norm((0.80, -0.06, -0.60))          # where the face looks
    y = norm(add((0.0, 1.0, 0.0), mul(d, -d[1])))
    x = cross(y, d)
    at = lambda px, py, pz: add(c, add(mul(x, px), add(mul(y, py), mul(d, pz))))
    fig.blob(c, (0.066, 0.068, 0.066), "skin", "back", 16, 11, axes=(x, y, d),
             shape=lambda q, u, v: (q[0], q[1], q[2] + 0.010 * gauss(math.hypot(q[0], q[1] + 0.006), 0.012) * (q[2] > 0)))
    if not tailor.coarse():
        for sg in (1, -1):
            fig.rod([at(sg * px, py, pz) for px, py, pz in ((0.012, 0.004, 0.0665), (0.020, -0.001, 0.0645), (0.029, 0.002, 0.0605))], 0.0024, "dark", "back", nu=5)
        fig.rod([at(px, py, pz) for px, py, pz in ((-0.008, -0.026, 0.0625), (0.0, -0.028, 0.0632), (0.008, -0.026, 0.0625))], 0.0030, "lip", "back", nu=5)

    def cap(u, v):
        # From the back of the head round to the rim of the face.
        a, phi = u * TAU, max(1e-3, v * (1.96 + 0.20 * math.cos(u * TAU + math.pi)))
        r = 0.0765
        return at(r * math.sin(phi) * math.sin(-a), r * math.sin(phi) * math.cos(-a) * 1.02, -r * math.cos(phi) - 0.004)
    fig.sheet(20, 9, cap, lambda i, j, u, v: "white" if v > 0.88 else "sash", lambda p, u, v: {"back": 1.0}, None, vs=[0, .12, .25, .38, .5, .62, .75, .88, .95, 1.0], flip=True)
    fig.blob(at(0.0, 0.085, -0.020), (0.018, 0.018, 0.018), "white", "back", 8, 6)
    for sg in (1, -1):
        fig.rod([(sg * 0.085, bd.spine + 0.055, -0.165), (sg * 0.118, bd.spine + 0.012, -0.150), (sg * 0.122, bd.spine - 0.030, -0.140)], lambda s: 0.026 - 0.004 * s, "white", "back", nu=8)
        fig.blob((sg * 0.124, bd.spine - 0.044, -0.124), (0.020, 0.021, 0.034), "bloom", "back", 8, 6)


def conical_hat(fig, h, radius, height):
    k = h.k
    c = add(h.c, (0.0, 0.055 * k, -0.010))
    tip = height + 0.052

    def pos(u, v, dy=0.0):
        a = u * TAU
        r = radius * v
        y = tip * (1 - v) ** 1.12 - 0.012 * v ** 3
        ridge = 0.0018 * math.cos(v * 15 * TAU)
        # Worn tipped a little back.
        p = (r * math.sin(a), y + ridge + dy, r * math.cos(a))
        return add(c, (p[0], p[1] + 0.10 * p[2], p[2]))
    one = lambda p, u, v: {"head": 1.0}
    fig.sheet(28, 15, pos, lambda i, j, u, v: "wood" if v > 0.955 else "straw", one, lambda u, v: 0.90 + 0.10 * math.cos(v * 15 * TAU) + 0.03 * math.cos(28 * u * TAU),
              vs=[0.001] + [i / 15 for i in range(1, 14)] + [0.955, 1.0])
    fig.sheet(28, 4, lambda u, v: pos(u, lerp(1.0, 0.25, v), -0.007 * min(1.0, 5 * v)), "straw", one, lambda u, v: 0.55)
    for sg in (1, -1):
        a = h.surface(sg * 1.35, 1.0, 0.004)
        b = h.surface(sg * 0.95, 2.35, 0.004)
        d = h.surface(0.0, 2.72, 0.004)
        fig.rod([a, b, d], 0.0042, "sash", "head", nu=5)


def brim_hat(fig, h, radius):
    k = h.k
    c = add(h.c, (0.0, 0.050 * k, -0.006))
    one = lambda p, u, v: {"head": 1.0}

    def prof(v):
        # crown, side, brim: (radius, height)
        return catmull_pts(((0.0, 0.0005, 0.112), (0.18, 0.060, 0.110), (0.32, 0.088, 0.088), (0.48, 0.099, 0.020), (0.56, 0.112, 0.006), (0.78, radius * 0.80, -0.006), (1.0, radius, 0.004)), v)

    def pos(u, v, dy=0.0):
        a = u * TAU
        r, y = prof(v)
        dip = 0.018 * smooth(0.5, 1.0, v) * math.cos(2 * a)
        return add(c, (r * math.sin(a), (y + dy) * 1.0 - dip, r * 1.04 * math.cos(a)))
    vs = [0.0, 0.1, 0.2, 0.3, 0.4, 0.47, 0.54, 0.64, 0.78, 0.95, 1.0]
    fig.sheet(26, 10, pos, lambda i, j, u, v: "trim" if v > 0.95 else ("sash" if 0.36 < v < 0.50 else "straw"), one, lambda u, v: 1.0 - 0.1 * smooth(0.45, 0.55, v) * (1 - smooth(0.55, 0.7, v)), vs=vs)
    fig.sheet(26, 3, lambda u, v: pos(u, lerp(1.0, 0.52, v), -0.006 * min(1.0, 5 * v)), "straw", one, lambda u, v: 0.55)


def catmull_pts(keys, v):
    from .tailor import catmull
    return catmull(keys, v)


def felt_hat(fig, h):
    k = h.k
    c = add(h.c, (0.0, 0.048 * k, -0.004))
    one = lambda p, u, v: {"head": 1.0}

    def pos(u, v, dy=0.0):
        a = u * TAU
        r, y = catmull_pts(((0.0, 0.0005, 0.128), (0.2, 0.052, 0.122), (0.42, 0.094, 0.070), (0.62, 0.104, 0.010), (0.72, 0.124, 0.004), (1.0, 0.172, 0.030)), v)
        crease = 0.022 * gauss(math.sin(a), 0.5) * smooth(0.30, 0.0, v)
        return add(c, (r * math.sin(a), y + dy - crease - 0.022 * smooth(0.7, 1.0, v) * math.cos(a) ** 2, r * 1.06 * math.cos(a)))
    fig.sheet(24, 9, pos, lambda i, j, u, v: "sash" if 0.46 < v < 0.62 else "accent", one, None, vs=[0, 0.1, 0.2, 0.33, 0.46, 0.54, 0.62, 0.74, 0.88, 1.0])
    fig.sheet(24, 2, lambda u, v: pos(u, lerp(1.0, 0.66, v), -0.006 * min(1.0, 5 * v)), "accent", one, lambda u, v: 0.55)


def fur_hat(fig, h):
    """A round crown of red felt in a deep fold of fur."""
    k = h.k
    h.cap(lambda a: 0.98, lambda a, v: 0.028 + 0.030 * math.cos(v * 1.4), "bloom", nu=24, nv=6)
    fig.blob(add(h.c, (0, 0.119 * k + 0.060, 0)), (0.014, 0.018, 0.014), "metal", "head", 8, 5)

    def fur(u, v):
        a = u * TAU
        b = v * TAU
        p = h.surface(a, 0.98 + 0.16 * smooth(0.2, -0.9, math.cos(a)), 0.020)
        d = norm((p[0], 0.0, p[2]))
        rough = 1 + 0.10 * math.cos(17 * a + 3 * math.sin(b)) + 0.05 * math.cos(31 * a + 5 * b)
        return add(p, add(mul(d, 0.030 * rough * math.cos(b)), (0, -0.036 * rough * math.sin(b) + 0.006, 0)))
    fig.sheet(40, 10, fur, "wood", lambda p, u, v: {"head": 1.0}, lambda u, v: 0.92 + 0.10 * math.cos(17 * u * TAU + 3 * math.sin(v * TAU)))


def band_round_head(fig, h, slot):
    def pos(u, v):
        a, b = u * TAU, v * TAU
        p = h.surface(a, 1.10 + 0.14 * smooth(0.3, -1.0, math.cos(a)), 0.013)
        d = norm((p[0] - h.c[0], 0.0, p[2] - h.c[2]))
        tw = 1 + 0.16 * math.cos(13 * a + 2 * b)
        return add(p, add(mul(d, 0.010 * tw * math.cos(b)), (0, -0.016 * tw * math.sin(b), 0)))
    fig.sheet(36, 7, pos, slot, lambda p, u, v: {"head": 1.0}, lambda u, v: 0.88 + 0.12 * math.cos(13 * u * TAU + 2 * v * TAU))
    c = h.surface(math.pi, 1.24, 0.02)
    for dx in (-0.022, 0.018):
        fig.rod([c, add(c, (dx, -0.05, -0.022)), add(c, (dx * 1.6, -0.125, -0.020))], lambda s: 0.010 + 0.005 * s, slot, "head", nu=6, flat=0.35)


def top_knot(fig, h, slot):
    c = add(h.c, (0, 0.128 * h.k, -0.030))
    fig.blob(c, (0.027, 0.036, 0.027), "hair", "head", 10, 7)
    ring_at(fig, add(c, (0, -0.022, 0.002)), (0, 1, 0), 0.026, 0.009, slot, "head", 12)
    fig.rod([add(c, (-0.066, -0.010, 0)), add(c, (0.066, -0.002, 0))], 0.0045, "metal", "head", nu=5)


def beard(fig, h, length, slot, full=False):
    """A beard from the chin (and the cheeks when full), and a moustache."""
    w = lambda p, u, v: {"head": 1.0}
    span = 1.35 if full else 0.55

    def pos(u, v):
        a = (u - 0.5) * 2 * span
        phi = lerp(1.98 if full else 2.22, 2.62, min(1.0, v * 2.2))
        if full:
            phi = lerp(lerp(2.10, 1.62, abs(u - 0.5) * 2), 2.60, min(1.0, v * 2.2))
        p = h.surface(a, phi, 0.004 + 0.016 * math.sin(math.pi * min(1.0, 0.15 + v)) * (1.0 if full else 0.7))
        drop = max(0.0, v - 0.45) / 0.55
        taper = 1 - 0.93 * drop ** 1.5
        x = p[0] * taper
        return (x, p[1] - length * drop, lerp(p[2], h.c[2] + 0.080 * h.k, min(1.0, drop * 1.6)) + 0.012 * drop + 0.004 * math.cos(14 * u * math.pi) * v)
    fig.sheet(16, 10, pos, slot, w, lambda u, v: 0.90 + 0.10 * math.cos(14 * u * math.pi), closed=False)
    for sg in (1, -1):
        pts = [h.on_face(sg * x, y, 0.006) for x, y in ((0.003, -0.049), (0.016, -0.052), (0.030, -0.064), (0.036, -0.084))]
        fig.rod(pts, lambda s: 0.0058 * (1 - 0.65 * s), slot, "head", nu=6)


def lantern(fig, tip, bone):
    """A paper lantern hanging from `tip`, with a tassel."""
    x, y, z = tip
    fig.rod([(x, y, z), (x, y - 0.07, z)], 0.0032, "dark", bone, nu=4)
    c = (x, y - 0.165, z)

    def pos(u, v):
        a = u * TAU
        r = 0.030 + 0.052 * math.sin(math.pi * v) ** 0.7
        r *= 1 - 0.035 * math.cos(v * 9 * TAU)
        return (c[0] + r * math.sin(a), c[1] + 0.085 * (1 - 2 * v), c[2] + r * math.cos(a))
    fig.sheet(14, 14, pos, "paper", lambda p, u, v: {bone: 1.0}, lambda u, v: 0.90 + 0.10 * math.cos(v * 9 * TAU))
    for dy in (0.088, -0.088):
        fig.rod([(x, c[1] + dy - 0.008, z), (x, c[1] + dy + 0.008, z)], 0.034, "wood", bone, nu=10)
    fig.rod([(x, c[1] - 0.095, z), (x, c[1] - 0.17, z)], lambda s: 0.007 + 0.006 * s, "sash", bone, nu=6)


# ── The list ──────────────────────────────────────────────────────────────────

def pal(**kw):
    base = dict(skin="#C98F68", hair="#1B1512", main="#7A2A22", under="#D8A03C", trim="#E8D3A2", sash="#C8562B", shoes="#3A2A22", straw="#D9B46A",
                wood="#6B4426", metal="#D9A93C", dark="#17110F", lip="#8E4238", paper="#F3D9A4", bloom="#F08A24", white="#F1E8D6", accent="#5E7F4A")
    base.update(kw)
    return [base[s] for s in SLOTS]


CAST = [
    ("monk", monk, man(height=1.72), dict(kind="monk", age=0.75), [
        pal(skin="#B57C55", hair="#4A3C34", main="#7E1F1C", under="#E0A02E", trim="#A8322A", sash="#E0A02E", shoes="#5A3A26", accent="#9C6A48", wood="#5E2F1C"),
        pal(skin="#C99470", hair="#5A4A40", main="#C8741C", under="#8C2420", trim="#E39A34", sash="#8C2420", shoes="#5A3A26", accent="#AD7F60", wood="#3E2216"),
    ]),
    ("novice", novice, teen(), dict(kind="novice", age=0.0), [
        pal(skin="#CF9A72", hair="#3A2A22", main="#96281F", under="#D98A22", sash="#EDB73A", shoes="#4A3020", accent="#B2835F", bloom="#F4E3C0"),
        pal(skin="#B98260", hair="#2A1F1A", main="#B8651A", under="#7E1F1C", sash="#8C2420", shoes="#4A3020", accent="#9E6E50", bloom="#EE7A33"),
    ]),
    ("grandmother", grandmother, woman(height=1.54, girth=1.0, depth=1.0, limb=0.9, bust=0.022), dict(kind="elder", age=1.0, staff=1.36), [
        pal(skin="#C28C68", hair="#B9B2AA", main="#27406B", under="#3B2C3E", trim="#D9B24A", sash="#A83228", shoes="#2A2230", white="#EFE6D2", accent="#2F8F86", bloom="#D9532C"),
        pal(skin="#CF9C78", hair="#CFC8BE", main="#6A2B45", under="#2E3A4A", trim="#E8D3A2", sash="#3E8078", shoes="#2A2230", white="#E9D8C0", accent="#D08A2C", bloom="#C24A3A"),
    ]),
    ("wayfarer", wayfarer, woman(), dict(kind="woman", age=0.2), [
        pal(skin="#D8A680", main="#1F7F7C", under="#F0E2C4", trim="#F0C45A", sash="#D9622B", shoes="#4A2F28", white="#F6EEDC", accent="#B8432E", bloom="#F2A21E"),
        pal(skin="#C08B66", main="#4C5A9E", under="#E9D5C4", trim="#F3E3C0", sash="#C9943A", shoes="#3A2A34", white="#F6EEDC", accent="#2E3A66", bloom="#E8667A"),
    ]),
    ("porter", porter, man(height=1.70, girth=1.10, depth=1.08, limb=1.12), dict(kind="porter", age=0.35, load=1), [
        pal(skin="#A56F4A", main="#2F5F6E", under="#6B5138", trim="#C9A25A", sash="#B23A2A", shoes="#8A6A3E", white="#D9C8A4", bloom="#F07A1E", accent="#54702E"),
        pal(skin="#B78058", main="#A0522A", under="#3E4A58", trim="#E8D3A2", sash="#2E6E6A", shoes="#8A6A3E", white="#CDBB98", bloom="#E8C23A", accent="#54702E"),
    ]),
    ("scholar", scholar, man(height=1.78, girth=0.94, depth=0.94), dict(kind="scholar", age=0.5), [
        pal(skin="#D3A27E", main="#EADFC8", under="#3E5570", trim="#26324A", sash="#8E3A34", shoes="#26222A", white="#FBF5E8", accent="#7A4A2A", bloom="#FF6A28"),
        pal(skin="#C8946E", main="#D9E0D4", under="#5E3A50", trim="#F0E2C4", sash="#C08A32", shoes="#26222A", white="#FBF5E8", accent="#7A4A2A", bloom="#FF6A28"),
    ]),
    ("herder", herder, woman(height=1.67, girth=0.99, depth=0.99), dict(kind="woman", age=0.25, scarf=1), [
        pal(skin="#B57A54", main="#7C1F2C", under="#E8D3A2", trim="#2E6EA6", sash="#E0912A", shoes="#5A2A20", wood="#5C3A26", metal="#E6C15A", bloom="#DB4A2C", white="#F5EDDD", accent="#1FA095"),
        pal(skin="#A86E4A", main="#22365E", under="#E9B3A0", trim="#C0392B", sash="#C8447A", shoes="#5A2A20", wood="#E6DCCB", metal="#E6C15A", bloom="#E2672A", white="#F5EDDD", accent="#2FA67E"),
    ]),
    ("grandfather", grandfather, man(height=1.66, girth=1.02, depth=1.06), dict(kind="elder", age=0.9, lantern=1), [
        pal(skin="#C08A66", main="#6E4A2E", under="#3A4652", trim="#C89A52", sash="#8E2E26", shoes="#33261E", white="#EFEAE0", accent="#8A6A44", paper="#FFD08A"),
        pal(skin="#CC9874", main="#4E5A44", under="#4A3428", trim="#D8B870", sash="#B0552A", shoes="#33261E", white="#E8E2D6", accent="#3E3A36", paper="#FF9A6A"),
    ]),
    ("mother", mother, woman(height=1.62, bust=0.026), dict(kind="woman", age=0.2, baby=1), [
        pal(skin="#D3A07A", main="#D8687A", under="#5E3F72", trim="#F6E2B4", sash="#E8B23E", shoes="#4A2F3A", white="#F8F0E2", accent="#2F7F8C", bloom="#F6C63A"),
        pal(skin="#BC8660", main="#E0963A", under="#7E2A2A", trim="#F6EEDC", sash="#2E6E6A", shoes="#4A2F28", white="#F8F0E2", accent="#A03A50", bloom="#F3EAD8"),
    ]),
    ("girl", girl, child(), dict(kind="child", age=0.0, windmill=1), [
        pal(skin="#DBA981", main="#D23A2A", under="#2E5F86", trim="#F2C14A", sash="#F2C14A", shoes="#2A2230", bloom="#F2B32E", white="#FBF5E8", accent="#2FA095"),
        pal(skin="#C8946C", main="#2F8F9A", under="#7A2E48", trim="#F6E2B4", sash="#E8566A", shoes="#3A2A22", bloom="#E8566A", white="#FBF5E8", accent="#F2B32E"),
    ]),
    ("lady", lady, woman(height=1.66, girth=0.88, depth=0.88), dict(kind="woman", age=0.15, parasol=1), [
        pal(skin="#E2B592", main="#E58A5E", under="#F6D9C0", trim="#C03A3A", sash="#C03A3A", shoes="#8E2E36", white="#FBF3E6", paper="#D9402E", bloom="#F6B8B0", accent="#7FA88A"),
        pal(skin="#D3A07A", main="#7FB2A6", under="#EDE3C8", trim="#2F6470", sash="#E2A23C", shoes="#2F4A56", white="#FBF3E6", paper="#F0C050", bloom="#F6EAD0", accent="#7FA88A"),
    ]),
    ("pathfinder", pathfinder, man(height=1.76, girth=0.98), dict(kind="man", age=0.1, staff=1.52), [
        pal(skin="#C48E66", main="#B58A3E", under="#3E4438", trim="#4A2F22", sash="#7E2A22", shoes="#4A3020", straw="#C89A56", accent="#2E5C58", wood="#5E3B22"),
        pal(skin="#A9734C", main="#8A3A2C", under="#54483C", trim="#E8D3A2", sash="#2F5F6E", shoes="#33261E", straw="#B9905A", accent="#3A3F5C", wood="#5E3B22"),
    ]),
]


def build(name):
    for n, make, body, traits, palettes in CAST:
        if n == name:
            fig = Figure(n, body)
            fig.hangs = {}
            fig.traits, fig.palettes = traits, palettes
            make(fig)
            finish(fig)
            return fig
    raise KeyError(name)


def finish(fig):
    """Rest joints for the bones a figure has no use for (they keep still with their parents)."""
    bd = fig.build
    gx, gy, gz = grip(fig, -1)
    for name, p in (("dangle1", (0, bd.chest, 0)), ("dangle2", (0, bd.chest, 0)), ("propA", (gx, gy, gz)), ("propB", (-gx, gy, gz)), ("back", (0, bd.chest + 0.06, -0.12))):
        fig.joint.setdefault(name, p)
    assert fig.tips, f"{fig.name}: no skirt"
    used = {b for w in fig.w for b, _ in w}
    fig.uses = [name for name in ("dangle1", "dangle2", "propA", "propB", "back") if B[name] in used]
