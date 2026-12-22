"""The tailor: skeleton, builds and the cloth-and-flesh primitives the pilgrims are made of.

Person frame: x to the figure's left, y up, z forward, metres, soles on y = 0, standing straight
with the arms hanging. Angles round the body start at the front (z+) and run toward the left (x+).
Everything is a grid of points with a colour slot per cell, a shade and up to four bones a point.
"""

import math

TAU = math.pi * 2

# Below 1 the grids are cut coarser and the face's fine pieces are left out (the far figures).
DETAIL = 1.0


def coarse():
    return DETAIL < 0.6


def thin_out(xs):
    """Every other line of a grid, keeping both ends and the lines beside them (trims lie there)."""
    n = len(xs)
    if n <= 5:
        return xs
    return [x for i, x in enumerate(xs) if i in (0, n - 1, n - 2) or i % 2 == 0]


# ── The skeleton ──────────────────────────────────────────────────────────────

CHAINS = 10
BONES = (
    "pelvis", "spine", "chest", "neck", "head",
    "clavL", "armL", "foreL", "handL", "clavR", "armR", "foreR", "handR",
    "thighL", "shinL", "footL", "toeL", "thighR", "shinR", "footR", "toeR",
    "sleeveL", "sleeveR",
    *[f"skirtA{i}" for i in range(CHAINS)], *[f"skirtB{i}" for i in range(CHAINS)],
    "dangle1", "dangle2", "propA", "propB", "back",
)
B = {name: i for i, name in enumerate(BONES)}
assert len(BONES) == 48

SLOTS = ("skin", "hair", "main", "under", "trim", "sash", "shoes", "straw", "wood", "metal",
         "dark", "lip", "paper", "bloom", "white", "accent")
S = {name: i for i, name in enumerate(SLOTS)}


def clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(hi, x))


def smooth(e0, e1, x):
    if e0 == e1:
        return 0.0 if x < e0 else 1.0
    t = clamp((x - e0) / (e1 - e0))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def mix3(a, b, t):
    return tuple(lerp(p, q, t) for p, q in zip(a, b))


def add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def mul(a, k):
    return (a[0] * k, a[1] * k, a[2] * k)


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def norm(a):
    n = math.sqrt(dot(a, a)) or 1.0
    return (a[0] / n, a[1] / n, a[2] / n)


def gauss(x, s):
    return math.exp(-(x / s) ** 2)


def catmull(keys, x):
    """Smooth interpolation through (x, *values) keys (clamped at the ends)."""
    if x <= keys[0][0]:
        return keys[0][1:]
    if x >= keys[-1][0]:
        return keys[-1][1:]
    i = 0
    while not keys[i][0] <= x <= keys[i + 1][0]:
        i += 1
    k0, k1, k2, k3 = keys[max(i - 1, 0)], keys[i], keys[i + 1], keys[min(i + 2, len(keys) - 1)]
    h = k2[0] - k1[0]
    t = (x - k1[0]) / h
    t2, t3 = t * t, t * t * t
    out = []
    for j in range(1, len(k1)):
        m1 = (k2[j] - k0[j]) / (k2[0] - k0[0]) * h if k2[0] != k0[0] else 0.0
        m2 = (k3[j] - k1[j]) / (k3[0] - k1[0]) * h if k3[0] != k1[0] else 0.0
        out.append((2 * t3 - 3 * t2 + 1) * k1[j] + (t3 - 2 * t2 + t) * m1
                   + (-2 * t3 + 3 * t2) * k2[j] + (t3 - t2) * m2)
    return tuple(out)


# ── Builds ────────────────────────────────────────────────────────────────────

class Build:
    """One body: joints, the torso's form and the head's size."""

    def __init__(self, height, pelvis, hip, knee, ankle, spine, chest, neck, head,
                 shoulder, elbow, wrist, girth=1.0, depth=1.0, skull=1.0, bust=0.0, foot=0.25, limb=1.0):
        self.height = height
        self.pelvis, self.hip, self.knee, self.ankle = pelvis, hip, knee, ankle
        self.spine, self.chest, self.neck, self.head = spine, chest, neck, head
        self.shoulder, self.elbow, self.wrist = shoulder, elbow, wrist
        self.girth, self.depth, self.skull, self.bust = girth, depth, skull, bust
        self.foot, self.limb = foot, limb
        self.waist = pelvis + 0.35 * (spine - pelvis)

    def joints(self):
        """Rest joints of the bones that are not the skirt's or a prop's."""
        j = {
            "pelvis": (0, self.pelvis, 0), "spine": (0, self.spine, 0.0), "chest": (0, self.chest, -0.005),
            "neck": (0, self.neck, -0.018), "head": (0, self.head, -0.004),
        }
        for side, sg in (("L", 1), ("R", -1)):
            sx, sy = self.shoulder
            j[f"clav{side}"] = (sg * 0.02, sy + 0.02, 0.0)
            j[f"arm{side}"] = (sg * sx, sy, -0.01)
            j[f"fore{side}"] = (sg * self.elbow[0], self.elbow[1], -0.02)
            j[f"hand{side}"] = (sg * self.wrist[0], self.wrist[1], 0.0)
            j[f"sleeve{side}"] = (sg * lerp(self.elbow[0], self.wrist[0], 0.75), lerp(self.elbow[1], self.wrist[1], 0.75), -0.01)
            j[f"thigh{side}"] = (sg * self.hip[0], self.hip[1], 0.0)
            j[f"shin{side}"] = (sg * (self.hip[0] + 0.004), self.knee, 0.006)
            j[f"foot{side}"] = (sg * (self.hip[0] + 0.006), self.ankle, -0.012)
            j[f"toe{side}"] = (sg * (self.hip[0] + 0.012), self.ankle * 0.32, -0.012 + self.foot * 0.52)
        return j

    # keys: share of the way from the pelvis to the neck, half width, half depth, centre z
    FORM = (
        (-0.30, 0.150, 0.108, -0.006), (-0.12, 0.163, 0.115, -0.010), (0.0, 0.160, 0.112, -0.008),
        (0.20, 0.143, 0.102, 0.000), (0.40, 0.147, 0.107, 0.007), (0.62, 0.166, 0.116, 0.010),
        (0.78, 0.174, 0.108, 0.002), (0.88, 0.154, 0.090, -0.008), (0.95, 0.108, 0.074, -0.016),
        (1.0, 0.070, 0.066, -0.017), (1.07, 0.056, 0.060, -0.010),
    )

    def form(self, y):
        f = (y - self.pelvis) / (self.neck - self.pelvis)
        rx, rz, cz = catmull(self.FORM, f)
        bust = self.bust * gauss(f - 0.60, 0.15)
        return rx * self.girth, rz * self.depth + bust * 0.5, cz + bust * 0.6


def man(**kw):
    a = dict(height=1.74, pelvis=0.95, hip=(0.092, 0.92), knee=0.50, ankle=0.085, spine=1.07, chest=1.22,
             neck=1.49, head=1.575, shoulder=(0.176, 1.408), elbow=(0.206, 1.135), wrist=(0.218, 0.878),
             girth=1.04, depth=1.0, foot=0.262)
    a.update(kw)
    return Build(**a)


def woman(**kw):
    a = dict(height=1.64, pelvis=0.90, hip=(0.088, 0.87), knee=0.475, ankle=0.08, spine=1.01, chest=1.15,
             neck=1.40, head=1.48, shoulder=(0.151, 1.318), elbow=(0.178, 1.066), wrist=(0.190, 0.828),
             girth=0.92, depth=0.92, skull=0.96, bust=0.02, foot=0.235, limb=0.88)
    a.update(kw)
    return Build(**a)


def child(**kw):
    a = dict(height=1.10, pelvis=0.575, hip=(0.062, 0.552), knee=0.305, ankle=0.058, spine=0.65, chest=0.74,
             neck=0.888, head=0.935, shoulder=(0.108, 0.834), elbow=(0.128, 0.675), wrist=(0.136, 0.52),
             girth=0.68, depth=0.76, skull=0.88, foot=0.165, limb=0.66)
    a.update(kw)
    return Build(**a)


def teen(**kw):
    a = dict(height=1.40, pelvis=0.755, hip=(0.076, 0.73), knee=0.40, ankle=0.07, spine=0.85, chest=0.97,
             neck=1.175, head=1.24, shoulder=(0.136, 1.107), elbow=(0.16, 0.895), wrist=(0.17, 0.695),
             girth=0.82, depth=0.84, skull=0.94, foot=0.215, limb=0.8)
    a.update(kw)
    return Build(**a)


# ── A figure under construction ───────────────────────────────────────────────

class Figure:
    def __init__(self, name, build):
        self.name = name
        self.build = build
        self.v, self.n, self.w, self.slot, self.shade = [], [], [], [], []
        self.f = []
        self.joint = build.joints()
        self.tips = None
        self.skirt, self.skirt_hem, self.closed_hem = None, 9.0, 9.0
        self.open = []      # indices left out of the self-shading rays' hits (thin inner faces)

    def vert(self, p, n, w, slot, shade):
        items = sorted(((b, x) for b, x in w.items() if x > 1e-3), key=lambda q: -q[1])[:4]
        total = sum(x for _, x in items) or 1.0
        self.v.append(p)
        self.n.append(n)
        self.w.append([(B[b], x / total) for b, x in items])
        self.slot.append(S[slot])
        self.shade.append(shade)
        return len(self.v) - 1

    def sheet(self, nu, nv, pos, slot, weight, shade=None, closed=True, flip=False, cap0=False, cap1=False,
              us=None, vs=None, double=False):
        """A grid: u round (0..1), v along (0..1). pos(u, v) -> point; slot is a name or
        slot(i, j, u, v) per cell; weight(p, u, v) -> {bone: w}; shade(u, v) multiplies the
        colour. The front of a cell faces out for v running down a tube with u toward the left;
        `double` gives it a back as well (the theme draws front faces only)."""
        first = len(self.f)
        if coarse():
            nu = max(5 if closed else 2, round(nu * DETAIL))
            nv = max(2, round(nv * DETAIL)) if nv > 2 else nv
            us = thin_out(us) if us else None
            vs = thin_out(vs) if vs else None
        elif DETAIL < 1 and nu > 16:
            nu = round(nu * DETAIL)
        us = us or [i / nu for i in range(nu + (0 if closed else 1))]
        vs = vs or [j / nv for j in range(nv + 1)]
        nu = len(us) if closed else len(us) - 1
        nv = len(vs) - 1
        cols = len(us)
        P = [[pos(u, v) for u in us] for v in vs]
        sg = -1.0 if flip else 1.0

        def at(i, j):
            if closed:
                i %= cols
            i = max(0, min(cols - 1, i))
            j = max(0, min(nv, j))
            return P[j][i]

        def normal(i, j):
            du = sub(at(i + 1, j), at(i - 1, j))
            dv = sub(at(i, j + 1), at(i, j - 1))
            c = cross(dv, du)
            if dot(c, c) < 1e-14:
                # A pole: the way the sheet runs there.
                k = 2 if j < nv / 2 else nv - 2
                mid = [0.0, 0.0, 0.0]
                for q in range(cols):
                    mid = add(mid, mul(at(q, k), 1 / cols))
                c = sub(at(i, j), mid)
                return norm(c)
            return norm(mul(c, sg))

        index = {}

        def vid(i, j, name):
            i2 = i % cols if closed else i
            key = (i2, j, name)
            if key not in index:
                u, v = us[i2], vs[j]
                p = P[j][i2]
                index[key] = self.vert(p, normal(i2, j), weight(p, u, v), name, shade(u, v) if shade else 1.0)
            return index[key]

        for j in range(nv):
            for i in range(nu):
                um = (us[i] + (us[(i + 1) % cols] if i + 1 < cols else 1.0)) / 2
                vm = (vs[j] + vs[j + 1]) / 2
                name = slot if isinstance(slot, str) else slot(i, j, um, vm)
                if name is None:
                    continue
                q = [vid(i, j, name), vid(i, j + 1, name), vid(i + 1, j + 1, name), vid(i + 1, j, name)]
                # Drop the corners a pole collapses.
                r = []
                for a in q:
                    if all(dot(sub(self.v[a], self.v[b]), sub(self.v[a], self.v[b])) > 1e-12 for b in r):
                        r.append(a)
                if len(r) >= 3:
                    self.f.append(r[::-1] if flip else r)
        if double:
            back = {}
            for f in self.f[first:]:
                for a in f:
                    if a not in back:
                        back[a] = len(self.v)
                        self.v.append(self.v[a])
                        self.n.append(mul(self.n[a], -1))
                        self.w.append(self.w[a])
                        self.slot.append(self.slot[a])
                        self.shade.append(self.shade[a] * 0.85)
                self.f.append([back[a] for a in f[::-1]])
        for cap, j in ((cap0, 0), (cap1, nv)):
            if not cap or not closed:
                continue
            name = cap if isinstance(cap, str) else (slot if isinstance(slot, str) else slot(0, min(j, nv - 1), 0.0, vs[j]))
            c = (0.0, 0.0, 0.0)
            for i in range(cols):
                c = add(c, mul(P[j][i], 1 / cols))
            other = P[1][0] if j == 0 else P[nv - 1][0]
            axis = norm(sub(c, other))
            n = norm(cross(sub(P[j][cols // 4], c), sub(P[j][0], c)))
            if dot(n, axis) < 0:
                n = mul(n, -1)
            w = weight(c, 0.0, vs[j])
            sh = shade(0.0, vs[j]) if shade else 1.0
            mid = self.vert(c, n, w, name, sh)
            rim = [self.vert(P[j][i], n, weight(P[j][i], us[i], vs[j]), name, sh) for i in range(cols)]
            for i in range(cols):
                a, b = rim[i], rim[(i + 1) % cols]
                tri = [mid, a, b] if (j == nv) != flip else [mid, b, a]
                fn = cross(sub(self.v[tri[1]], self.v[tri[0]]), sub(self.v[tri[2]], self.v[tri[0]]))
                if dot(fn, n) < 0:
                    tri = tri[::-1]
                self.f.append(tri)

    def blob(self, c, r, slot, weight, nu=12, nv=8, shape=None, shade=None, axes=None):
        """An ellipsoid, or whatever `shape(p, u, v)` makes of it; `axes` turns it (x, y, z rows)."""
        def pos(u, v):
            a = u * TAU
            phi = v * math.pi
            q = (r[0] * math.sin(phi) * math.sin(a), r[1] * math.cos(phi), r[2] * math.sin(phi) * math.cos(a))
            if shape:
                q = shape(q, u, v)
            if axes:
                q = tuple(q[0] * axes[0][k] + q[1] * axes[1][k] + q[2] * axes[2][k] for k in range(3))
            return add(c, q)
        self.sheet(nu, nv, pos, slot, weight if callable(weight) else (lambda p, u, v: {weight: 1.0}), shade)

    def rod(self, pts, radius, slot, weight, nu=8, caps=True, shade=None, flat=1.0):
        """A tube along a polyline; radius a number or radius(t); flat squeezes it across."""
        n = len(pts) - 1
        frames = []
        up = (0.0, 0.0, 1.0)
        for i, p in enumerate(pts):
            d = norm(sub(pts[min(n, i + 1)], pts[max(0, i - 1)]))
            ref = up if abs(dot(d, up)) < 0.95 else (1.0, 0.0, 0.0)
            x = norm(cross(ref, d)) if i == 0 else norm(sub(frames[-1][0], mul(d, dot(frames[-1][0], d))))
            frames.append((x, norm(cross(d, x)), d))

        def pos(u, v):
            i = int(round(v * n))
            x, y, _ = frames[i]
            r = radius(v) if callable(radius) else radius
            a = -u * TAU
            return add(pts[i], add(mul(x, r * math.cos(a)), mul(y, r * flat * math.sin(a))))
        self.sheet(nu, n, pos, slot, weight if callable(weight) else (lambda p, u, v: {weight: 1.0}), shade,
                   cap0=caps, cap1=caps)

    def box(self, c, size, slot, bone, axes=((1, 0, 0), (0, 1, 0), (0, 0, 1)), shade=1.0):
        hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
        X, Y, Z = axes
        for k, (n, a, b, h, ha, hb) in enumerate((
                (X, Y, Z, hx, hy, hz), (Y, Z, X, hy, hz, hx), (Z, X, Y, hz, hx, hy))):
            for sg in (1, -1):
                m = add(c, mul(n, h * sg))
                q = [add(m, add(mul(a, ha * s), mul(b, hb * t))) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                ids = [self.vert(p, mul(n, sg), {bone: 1.0}, slot, shade) for p in q]
                self.f.append(ids if sg > 0 else ids[::-1])


# ── The body's weights ────────────────────────────────────────────────────────

def torso_weight(bd):
    def w(p, u=0, v=0):
        y = p[1]
        a = smooth(lerp(bd.pelvis, bd.spine, 0.25), lerp(bd.spine, bd.chest, 0.45), y)
        b = smooth(lerp(bd.spine, bd.chest, 0.4), lerp(bd.chest, bd.neck, 0.28), y)
        c = smooth(lerp(bd.chest, bd.neck, 0.86), bd.neck + 0.05, y)
        out = {"pelvis": 1 - a, "spine": a * (1 - b), "chest": b * (1 - c), "neck": c}
        # The points of the shoulders ride the collar bones.
        sx, sy = bd.shoulder
        e = smooth(sx * 0.45, sx * 1.05, abs(p[0])) * smooth(sy - 0.14, sy - 0.01, y)
        if e > 0:
            side = "L" if p[0] > 0 else "R"
            for k in list(out):
                out[k] *= 1 - 0.85 * e
            out[f"clav{side}"] = 0.6 * e
            out[f"arm{side}"] = 0.25 * e
        return out
    return w


def arm_weight(bd, sg, bag=None):
    side = "L" if sg > 0 else "R"
    sy, ey, wy = bd.shoulder[1], bd.elbow[1], bd.wrist[1]

    def w(p, u=0, v=0):
        y = p[1]
        root = smooth(sy - 0.075, sy + 0.045, y)
        e = smooth(ey + 0.055, ey - 0.055, y)
        h = smooth(wy + 0.02, wy - 0.03, y)
        out = {f"clav{side}": 0.55 * root, "chest": 0.12 * root, f"arm{side}": (1 - 0.67 * root) * (1 - e),
               f"fore{side}": e * (1 - h), f"hand{side}": e * h}
        if bag:
            k = bag(p, u, v)
            for b in list(out):
                out[b] *= 1 - k
            out[f"sleeve{side}"] = k
        return out
    return w


def leg_weight(bd, sg):
    side = "L" if sg > 0 else "R"

    def w(p, u=0, v=0):
        y = p[1]
        root = smooth(bd.hip[1] - 0.06, bd.hip[1] + 0.08, y)
        k = smooth(bd.knee + 0.06, bd.knee - 0.06, y)
        f = smooth(bd.ankle + 0.05, bd.ankle - 0.005, y)
        return {"pelvis": root, f"thigh{side}": (1 - root) * (1 - k), f"shin{side}": k * (1 - f), f"foot{side}": k * f}
    return w


# ── The skirt's own bones ─────────────────────────────────────────────────────

class Skirt:
    """The cloth below the waist: ten chains of two bones round it. `ring(v)` gives the outer
    cloth's half width, half depth and centre z at the share v of the way from waist to hem."""

    def __init__(self, fig, top, mid, hem, keys, anchor="pelvis"):
        self.fig, self.top, self.mid, self.hem = fig, top, mid, hem
        self.anchor = anchor        # the bone the waist of the cloth is tied to
        self.keys = keys
        fig.skirt = self
        nodes = [[], [], []]
        for i in range(CHAINS):
            a = TAU * i / CHAINS
            for lv, y in enumerate((top, mid, hem)):
                rx, rz, cz = self.ring(y)
                nodes[lv].append((rx * math.sin(a), y, cz + rz * math.cos(a)))
        for i in range(CHAINS):
            fig.joint[f"skirtA{i}"] = nodes[0][i]
            fig.joint[f"skirtB{i}"] = nodes[1][i]
        fig.tips = nodes[2]

    def ring(self, y):
        v = (self.top - y) / (self.top - self.hem)
        return catmull(self.keys, v)

    def weight(self, p, u, v=None):
        a = (u % 1.0) * CHAINS
        i = int(math.floor(a)) % CHAINS
        t = a - math.floor(a)
        k = (i + 1) % CHAINS
        y = p[1]
        root = smooth(self.top - 0.09, self.top + 0.015, y)
        low = smooth(self.mid + 0.07, self.mid - 0.07, y)
        out = {self.anchor: root}
        for c, q in ((i, 1 - t), (k, t)):
            out[f"skirtA{c}"] = (1 - root) * (1 - low) * q
            out[f"skirtB{c}"] = (1 - root) * low * q
        return out

    def panel(self, a0=0.0, a1=1.0, ease=0.0, hem=None, top=None, slot="main", trim=None, hem_trim=None,
              folds=9, depth=0.02, nu=40, nv=11, phase=0.0, shade=None, lining=None, edge=0.03, hem_band=0.045, stripes=None):
        """A panel of the skirt from angle share a0 to a1 (0 = the front, toward the left),
        `ease` metres outside the ring; trims along its open edges and its hem."""
        hem = self.hem if hem is None else hem
        top = self.top if top is None else top
        closed = a1 - a0 >= 0.999
        if a1 - a0 > 0.7:
            self.fig.skirt_hem = min(self.fig.skirt_hem, hem)
        if closed:
            self.fig.closed_hem = min(self.fig.closed_hem, hem)
        length = top - hem
        vs = [j / nv for j in range(nv + 1)]
        if hem_trim:
            vs = [v * (1 - hem_band / length) for v in vs[:-1]] + [1 - hem_band / length, 1.0]
        us = None
        if not closed:
            rx, rz, _ = self.ring(hem)
            e = edge / ((rx + rz) / 2 * TAU * (a1 - a0))
            us = [0.0, e] + [e + (1 - 2 * e) * i / (nu - 2) for i in range(1, nu - 2)] + [1 - e, 1.0]

        def pos(u, v):
            y = lerp(top, hem, v)
            a = lerp(a0, a1, u)
            rx, rz, cz = self.ring(y)
            fall = smooth(0.06, 1.0, v)
            th = a * TAU
            wear = ease * (0.3 + 0.7 * smooth(0.0, 0.2, v)) if ease > 0 else ease
            f = depth * fall * (math.cos(folds * th + phase + 0.9 * math.sin(2 * th)) * 0.7
                                + 0.3 * math.cos((folds * 2 - 3) * th + 1.7 * phase))
            x, z = (rx + wear + f) * math.sin(th), (rz + wear + f) * math.cos(th) + cz
            return (x, y + 0.008 * fall * math.cos(folds * th + phase), z)

        def cell(i, j, u, v):
            if hem_trim and v > 1 - hem_band / length:
                return hem_trim
            if trim and not closed and (u < us[1] or u > us[-2]):
                return trim
            if stripes:
                return stripes(u, v)
            return slot

        def tone(u, v):
            # The valleys of the folds lie in their own shade.
            th = lerp(a0, a1, u) * TAU
            f = math.cos(folds * th + phase + 0.9 * math.sin(2 * th)) * smooth(0.06, 1.0, v)
            return (0.86 + 0.14 * f) * (shade(u, v) if shade else 1.0)

        weight = (lambda p, u, v: self.weight(p, lerp(a0, a1, u)))
        self.fig.sheet(nu, nv, pos, cell, weight, tone, closed=closed, us=us, vs=vs)
        if lining:
            # The inside of the cloth, seen where a panel swings open and under the hem.
            inner = [v for v in vs if v >= 0.35] or vs
            self.fig.sheet(nu, 0, lambda u, v: add(pos(u, v), mul(norm((pos(u, v)[0], 0, pos(u, v)[2])), -0.006)),
                           lining, weight, lambda u, v: 0.62, closed=closed, us=us, vs=inner, flip=True)


# ── Flesh ─────────────────────────────────────────────────────────────────────

class Head:
    """The head: a skull with a jaw, a nose, sockets, cheeks and a mouth, and the shells that sit on it."""

    def __init__(self, fig, age=0.0, broad=1.0, jaw=1.0, nose=1.0):
        bd = fig.build
        self.fig = fig
        k = 1.04 * bd.skull
        self.k = k
        self.c = (0.0, bd.head + 0.076 * k, 0.016 * k)
        self.r = (0.077 * k * broad, 0.119 * k, 0.096 * k)
        self.age, self.jaw, self.nose = age, jaw, nose

    def surface(self, a, phi, out=0.0):
        """The skin at angle a (0 front, toward the left) and phi from the crown, `out` metres out."""
        k = self.k
        rx, ry, rz = self.r
        sx, cy, cz = math.sin(phi) * math.sin(a), math.cos(phi), math.sin(phi) * math.cos(a)
        x, y, z = rx * sx, ry * cy, rz * cz
        low = clamp(-cy)
        x *= 1 - 0.30 * low ** 1.35 / self.jaw
        front = clamp(cz * 1.4)
        if z < 0:
            z *= 1 - 0.5 * low ** 1.2
            z *= 1.04
        # The face is flatter than an egg.
        z -= 0.010 * k * front * gauss(y / k - 0.01, 0.07)
        X, Y = x / k, y / k
        f = smooth(0.15, 0.6, cz)
        nose = smooth(0.026, -0.022, Y) * smooth(-0.046, -0.030, Y)
        z += k * f * (
            0.027 * self.nose * nose * gauss(X, 0.0135 + 0.006 * smooth(0.0, -0.03, Y))
            + 0.0055 * gauss(Y - 0.030, 0.011) * gauss(X, 0.055)
            - 0.0095 * gauss(Y - 0.010, 0.013) * (gauss(X - 0.032, 0.016) + gauss(X + 0.032, 0.016))
            + 0.0055 * gauss(Y + 0.020, 0.017) * (gauss(X - 0.044, 0.017) + gauss(X + 0.044, 0.017))
            + 0.0075 * gauss(Y + 0.062, 0.015) * gauss(X, 0.022)
            - 0.0035 * gauss(Y + 0.078, 0.007) * gauss(X, 0.02)
            + 0.0085 * gauss(Y + 0.098, 0.014) * gauss(X, 0.02)
            - 0.005 * self.age * gauss(Y + 0.045, 0.02) * (gauss(X - 0.04, 0.012) + gauss(X + 0.04, 0.012)))
        p = (x, y, z)
        if out:
            d = norm((x / rx ** 2, y / ry ** 2, z / rz ** 2))
            p = add(p, mul(d, out))
        return add(self.c, p)

    def on_face(self, x, y, out=0.0012):
        """The skin in front at face coordinates (x to the left, y up from the head's centre; in skull units)."""
        X, Y = x * self.k, y * self.k
        a, phi = math.atan2(X, self.r[2]), math.acos(clamp(Y / self.r[1], -1, 1))
        for _ in range(12):
            p = self.surface(a, phi)
            ex, ey = X - (p[0] - self.c[0]), Y - (p[1] - self.c[1])
            a += ex / (self.r[2] * max(0.3, math.sin(phi))) * 0.8
            phi -= ey / (self.r[1] * max(0.3, math.sin(phi))) * 0.8
        p = self.surface(a, phi)
        return (p[0], p[1], p[2] + out)

    def build(self, ears=True, eyes="calm", brow="hair"):
        fig = self.fig
        bd = fig.build
        one = lambda p, u, v: {"head": 1.0}

        def round_front(u):
            # Columns gather on the face.
            a = u * TAU
            return a - 0.42 * math.sin(a)

        def blush(u, v):
            a, phi = round_front(u), v * math.pi
            p = sub(self.surface(a, phi), self.c)
            X, Y = p[0] / self.k, p[1] / self.k
            f = smooth(0.0, 0.05, p[2])
            sock = gauss(Y - 0.010, 0.014) * (gauss(X - 0.032, 0.018) + gauss(X + 0.032, 0.018))
            under = smooth(-0.075, -0.115, Y)
            return 1.0 - 0.16 * f * sock - 0.22 * under - 0.10 * f * gauss(Y + 0.043, 0.006) * gauss(X, 0.016)

        fig.sheet(34, 26, lambda u, v: self.surface(round_front(u), v * math.pi), "skin", one, blush)
        # The neck.
        ny, hy = bd.neck, bd.head
        nr = 0.051 * (0.70 + 0.30 * bd.limb) * self.k

        def neck(u, v):
            y = lerp(ny - 0.035, hy + 0.055 * self.k, v)
            r = nr * (1.12 - 0.12 * smooth(0, 0.5, v))
            z = lerp(-0.018, 0.0, v)
            return (r * math.sin(-u * TAU), y, z + r * 1.05 * math.cos(-u * TAU))
        fig.sheet(12, 4, neck, "skin", lambda p, u, v: {"chest": 1 - smooth(0.0, 0.3, v), "neck": smooth(0, 0.3, v) * (1 - smooth(0.4, 1.0, v)),
                                                      "head": smooth(0.4, 1.0, v)}, lambda u, v: 0.84)
        if ears:
            for sg in (1, -1):
                c = self.surface(sg * 1.62, 1.60)
                fig.blob((c[0] + sg * 0.002, c[1] - 0.004, c[2]), (0.010 * self.k, 0.029 * self.k, 0.017 * self.k), "skin", "head", 8, 6,
                         shade=lambda u, v: 0.93)
        if coarse():
            return
        # Eyes, brows and mouth: slim pieces laid on the skin.
        k = self.k

        def lay(points, half, slot, sh=1.0, out=0.0030):
            """A strip along points (x, y) on the face, `half(t)` high either side."""
            n = len(points) - 1

            def pos(u, v):
                i = round(u * n)
                x, y = points[i]
                h = half(u)
                return self.on_face(x, y + (0.5 - v) * 2 * h, out)
            fig.sheet(n, 2, pos, slot, one, lambda u, v: sh, closed=False)
        for sg in (1, -1):
            xs = [0.0175 + 0.0305 * i / 7 for i in range(8)]
            if sg < 0:
                xs = [-x for x in reversed(xs)]
            rise = lambda x: 0.0095 + 0.0018 * smooth(0.02, 0.046, abs(x)) - 0.0022 * gauss(abs(x) - 0.032, 0.013)
            open_ = {"calm": 0.0040, "wide": 0.0056, "low": 0.0026}[eyes]
            tt = lambda t: (t if sg > 0 else 1 - t)
            lay([(x, rise(x)) for x in xs], lambda t: 0.0008 + open_ * math.sin(math.pi * clamp(tt(t) * 0.94 + 0.03)) ** 0.8, "dark", 0.9, 0.0042)
            if brow:
                bx = [0.0135 + 0.038 * i / 6 for i in range(7)]
                if sg < 0:
                    bx = [-x for x in reversed(bx)]
                lay([(x, 0.0350 + 0.0042 * math.sin(math.pi * (abs(x) - 0.0135) / 0.046) - 0.0030 * (abs(x) - 0.0135) / 0.038) for x in bx],
                    lambda t: 0.0034 * (1 - 0.6 * tt(t)), brow, 0.9)
        lay([(-0.019 + 0.038 * i / 8, -0.0615 + 0.0016 * (abs(-1 + 2 * i / 8)) ** 2) for i in range(9)],
            lambda t: 0.0008 + 0.0042 * math.sin(math.pi * t) ** 0.7, "lip", 1.0)

    def cap(self, edge, thick, slot, nu=30, nv=9, bone="head", shade=None, wave=0.0, lining=None, bulge=None):
        """A shell over the skull from the crown to `edge(a)` (phi at angle a), `thick(a, v)` metres off the skin."""
        def pos(u, v):
            a = u * TAU
            phi = max(1e-3, v * edge(a))
            t = thick(a, v) + wave * math.cos(9 * a + 5 * v) * v
            p = self.surface(a, phi, t)
            return bulge(p, a, v) if bulge else p
        w = bone if callable(bone) else (lambda p, u, v: {bone: 1.0})
        self.fig.sheet(nu, nv, pos, slot, w, shade)
        if lining:
            self.fig.sheet(nu, 2, lambda u, v: add(self.surface(u * TAU, edge(u * TAU) * (1 - 0.12 * v), 0.0015 + (1 - v) * thick(u * TAU, 1.0)), (0, 0, 0)),
                           lining, w, lambda u, v: 0.7)

    def hair(self, front=0.92, side=1.62, back=2.25, thick=0.013, slot="hair", part=0.0, strands=1.0):
        """Combed hair: the hairline by its angle down from the crown at the front, side and back."""
        def edge(a):
            c = math.cos(a)
            s = abs(math.sin(a))
            if c >= 0:
                # A rounded forehead, then down in front of the ear.
                return lerp(front, side, smooth(0.45, 1.0, s) ** 1.15)
            return lerp(side, back, smooth(0.0, 0.75, -c))

        def tone(u, v):
            a = u * TAU
            return 1.0 - strands * (0.20 - 0.20 * math.cos(17 * a + 3 * math.sin(3 * a)) * smooth(0.1, 0.6, v) - 0.12 * (1 - v))
        self.cap(edge, lambda a, v: 0.0012 + thick * self.k * (1 - v ** 3) ** 0.6 + part * gauss(math.sin(a), 0.12) * v * (1 - v), slot,
                 nu=34, nv=9, shade=tone)
        return edge


def hand(fig, sg, curl=0.18, slot="skin"):
    """A left (sg = 1) or right hand, hanging: palm to the thigh, thumb forward."""
    bd = fig.build
    side = "L" if sg > 0 else "R"
    k = 0.62 + 0.38 * bd.limb
    wx, wy = bd.wrist
    keys = ((0.0, 0.0165, 0.0225, 0.0), (0.14, 0.0165, 0.026, 0.001), (0.34, 0.0155, 0.040, 0.002), (0.52, 0.0145, 0.0415, 0.0),
            (0.68, 0.0125, 0.0375, -0.002), (0.86, 0.010, 0.031, -0.004), (0.96, 0.0075, 0.022, -0.005), (1.0, 0.002, 0.008, -0.005))
    length = 0.178 * k

    def spine(v):
        # The fingers curl a little toward the palm.
        bend = curl * smooth(0.4, 1.0, v) ** 1.3
        return (sg * wx - sg * bend * 0.06 * k, wy + 0.012 - length * v, 0.004)

    def pos(u, v):
        tx, tz, cz = catmull(keys, v)
        a = u * TAU
        c = spine(v)
        groove = 1.0 - 0.18 * smooth(0.55, 0.8, v) * (0.5 + 0.5 * math.cos(4 * math.pi * (math.cos(a) + 1) + math.pi)) * abs(math.sin(a))
        sq = 0.82
        s, co = math.sin(a), math.cos(a)
        return (c[0] + k * tx * math.copysign(abs(s) ** sq, s) * groove, c[1], c[2] + k * (cz + tz * math.copysign(abs(co) ** sq, co)))
    one = lambda p, u, v: {f"hand{side}": 1.0} if v > 0.08 else {f"hand{side}": 0.6, f"fore{side}": 0.4}
    fig.sheet(12, 9, pos, slot, one, lambda u, v: 1.0 - 0.10 * smooth(0.6, 1.0, v), vs=[q[0] for q in keys[:1]] + [0.1, 0.22, 0.36, 0.5, 0.64, 0.78, 0.9, 0.97, 1.0])
    pts = [(-sg * 0.004, -0.030, 0.020), (-sg * 0.008, -0.052, 0.040), (-sg * 0.010, -0.075, 0.050), (-sg * 0.011, -0.098, 0.050), (-sg * 0.012, -0.108, 0.047)]
    fig.rod([(sg * wx + p[0] * k, wy + p[1] * k, p[2] * k) for p in pts],
            lambda t: k * lerp(0.0125, 0.0078, t) * (1 if t < 0.95 else 0.5), slot, f"hand{side}", nu=8)


def fist(fig, sg, slot="skin"):
    """A hand closed round something: what it holds runs along z through `GRIP`, thumb forward."""
    bd = fig.build
    side = "L" if sg > 0 else "R"
    k = 0.62 + 0.38 * bd.limb
    wx, wy = bd.wrist
    # The hollow the stick fills, from the wrist: inward, down.
    gx, gy, r = 0.024 * k, -0.082 * k, 0.022 * k
    pts, nrm = [], []
    for i in range(5):
        t = i / 4
        pts.append((0.004 * k * t, lerp(0.012, gy, t)))
        nrm.append((1.0, 0.0))
    for i in range(1, 8):
        a = i / 7 * math.radians(235)
        pts.append((gx - (gx - 0.004 * k) * math.cos(a), gy - r * math.sin(a)))
        nrm.append((math.cos(a), math.sin(a)))
    n = len(pts) - 1
    widths = (0.021, 0.029, 0.038, 0.041, 0.041, 0.040, 0.039, 0.037, 0.035, 0.032, 0.028, 0.012)
    thick = (0.0165, 0.0165, 0.0160, 0.0150, 0.0135, 0.0125, 0.0118, 0.0112, 0.0106, 0.0100, 0.0090, 0.004)

    def pos(u, v):
        i = round(v * n)
        a = u * TAU
        s, c = math.sin(a), math.cos(a)
        out = k * thick[i] * math.copysign(abs(s) ** 0.8, s)
        # Knuckles: four fingers side by side.
        groove = 1 - 0.16 * smooth(3.5, 5.0, i) * (0.5 + 0.5 * math.cos(8 * math.pi * (0.5 + 0.5 * c))) * abs(s)
        x = pts[i][0] - nrm[i][0] * out * groove
        y = pts[i][1] - nrm[i][1] * out * groove
        return (sg * (wx - x), wy + y, 0.002 + k * widths[i] * math.copysign(abs(c) ** 0.82, c))
    one = lambda p, u, v: {f"hand{side}": 1.0} if v > 0.05 else {f"hand{side}": 0.6, f"fore{side}": 0.4}
    fig.sheet(14, n, pos, slot, one, lambda u, v: 1.0 - 0.12 * smooth(0.45, 0.9, v), flip=sg < 0, vs=[i / n for i in range(n + 1)] if not coarse() else None)
    th = [(0.004, -0.030, 0.024), (0.010, -0.052, 0.040), (0.026, -0.072, 0.047), (0.044, -0.086, 0.044), (0.054, -0.094, 0.036)]
    fig.rod([(sg * (wx - p[0] * k), wy + p[1] * k, p[2] * k) for p in th],
            lambda t: k * lerp(0.0125, 0.0088, t) * (1 if t < 0.95 else 0.55), slot, f"hand{side}", nu=8)


def shoe(fig, sg, slot="shoes", sole="dark", boot=None, turn=0.012, wide=1.0, sock="white"):
    """A soft shoe with a slightly lifted toe; `boot` (metres up the shin) makes it a boot."""
    bd = fig.build
    side = "L" if sg > 0 else "R"
    cx = sg * (bd.hip[0] + 0.007)
    L = bd.foot
    z0 = -0.012 - L * 0.27
    ball = -0.012 + L * 0.52
    # along the foot: half width, height, lift of the sole
    keys = ((0.0, 0.012, 0.030, 0.006), (0.05, 0.026, 0.055, 0.001), (0.18, 0.038, 0.080, 0.0), (0.34, 0.038, 0.088, 0.0),
            (0.50, 0.037, 0.070, 0.0), (0.68, 0.045, 0.052, 0.0), (0.84, 0.042, 0.043, 0.002), (0.95, 0.028, 0.034, 0.008), (1.0, 0.007, 0.018, 0.016 + turn))
    q = L / 0.26

    def weight(p, u=0, v=0):
        t = smooth(ball - 0.022, ball + 0.022, p[2])
        return {f"foot{side}": 1 - t, f"toe{side}": t}

    def pos(u, v):
        w, h, lift = catmull(keys, v)
        a = u * TAU
        s, c = math.sin(a), math.cos(a)
        y = (0.5 + 0.5 * c) ** 0.8 * h * q
        w2 = w * wide * q * math.copysign(abs(s) ** 0.72, s)
        return (cx + w2 + sg * 0.006 * math.sin(v * math.pi), 0.004 + lift * q + y, z0 + v * L)
    vs = [0.0, 0.04, 0.12, 0.24, 0.36, 0.5, 0.62, 0.74, 0.86, 0.95, 1.0]
    fig.sheet(12, 10, pos, lambda i, j, u, v: sole if 0.33 < u < 0.67 else slot, weight, lambda u, v: 1.0, vs=vs, cap0=slot)
    if not boot:
        # The ankle in its sock, from inside the trouser leg down into the shoe.
        ak = 0.55 + 0.45 * bd.limb

        def ankle(u, v):
            a = u * TAU
            y = lerp(bd.ankle + 0.075, 0.056 * q, v)
            r = ak * lerp(0.036, 0.031, smooth(0.45, 1.0, v))
            return (cx + r * math.sin(a), y, -0.012 + 0.006 * v + r * 1.16 * math.cos(a))
        fig.sheet(10, 4, ankle, sock, leg_weight(bd, sg), lambda u, v: 0.94)
        # The shoe's collar round it.
        def welt(u, v):
            a, b = u * TAU, v * TAU
            r = ak * 0.043
            y = 0.074 * q + 0.010 * math.cos(a + 0.35)
            return (cx + (r + 0.0065 * math.cos(b)) * math.sin(a), y - 0.0085 * math.sin(b), -0.010 + (r + 0.0065 * math.cos(b)) * 1.16 * math.cos(a))
        fig.sheet(12, 5, welt, slot, lambda p, u, v: {f"foot{side}": 1.0}, lambda u, v: 0.94)
    if boot:
        def shaft(u, v):
            a = u * TAU
            y = lerp(bd.ankle + boot, 0.045 * q, v)
            r = lerp(0.056, 0.041, smooth(0.0, 0.7, v)) * (0.6 + 0.4 * bd.limb)
            return (cx + r * math.sin(a), y, -0.014 + r * 1.12 * math.cos(a) + 0.012 * smooth(0.7, 1, v))
        lw = leg_weight(bd, sg)
        fig.sheet(12, 6, shaft, lambda i, j, u, v: "trim" if j == 0 else slot, lw, None)


# ── Garments ──────────────────────────────────────────────────────────────────

class Torso:
    """The upper garment's surface: the body's form with ease; collars and shawls are laid on it."""

    def __init__(self, fig, ease=0.018, blouse=0.012, top=None, bottom=None, cross_y=None):
        self.fig, self.ease, self.blouse = fig, ease, blouse
        bd = fig.build
        self.cross_y = bd.chest + 0.02 if cross_y is None else cross_y
        self.bottom = bd.waist - 0.012 if bottom is None else bottom
        self.top = bd.neck + 0.012 if top is None else top

    def point(self, a, y, out=0.0):
        bd = self.fig.build
        rx, rz, cz = bd.form(y)
        f = clamp((y - bd.waist) / (bd.neck - bd.waist))
        # Cloth bloused over the sash.
        e = (self.ease + self.blouse * gauss(f - 0.16, 0.16)) * lerp(1.0, 0.15, smooth(0.84, 1.0, f)) + out
        s, c = math.sin(a), math.cos(a)
        w = 0.006 * math.cos(5 * a + 9 * f) * gauss(f - 0.12, 0.2)
        return ((rx + e + w) * math.copysign(abs(s) ** 0.92, s), y, cz + (rz + e + w) * math.copysign(abs(c) ** 0.92, c))

    def build(self, slot="main", vee=None, inner="under", skin=0.0, nu=32, nv=14, shade=None):
        """`vee`: how far down the front opens (metres below the neck); inside it shows `inner`,
        and skin in the top `skin` metres."""
        bd = self.fig.build
        w = torso_weight(bd)
        cell = slot
        if vee:
            self.dickey(vee, inner, skin)
            keys = self.lapel(self.cross_y)

            def cell(i, j, u, v):
                a = u if u < 0.5 else u - 1
                y = lerp(self.top, self.bottom, v)
                if y > self.cross_y + 0.012 and abs(a) < catmull(keys, y)[0] - 0.004:
                    return None
                return slot(i, j, u, v) if callable(slot) else slot

        def tone(u, v):
            a = u * TAU
            f = 1 - v
            crease = math.cos(7 * a + 6 * f) * gauss(f - 0.12, 0.2)
            return 1.0 + 0.10 * crease * (0.4 + 0.6 * abs(math.cos(a))) + (shade(u, v) if shade else 0.0)
        self.fig.sheet(nu, nv, lambda u, v: self.point(u * TAU, lerp(self.top, self.bottom, v)), cell, w, tone)

    def lapel(self, cross_y):
        """The crossed collar's own line on one side, from the nape to the crossing: (y, angle) keys."""
        top = self.top - 0.002
        h = top - cross_y
        return ((cross_y - 0.004, 0.0), (cross_y + 0.25 * h, 0.040), (top - 0.22 * h, 0.105), (top - 0.004, 0.215))

    def dickey(self, vee, inner, skin):
        """What the open neck shows: the throat, and under it an inner garment with a round neck."""
        bd = self.fig.build
        w = torso_weight(bd)
        cross_y = self.cross_y
        keys = self.lapel(cross_y)
        top = self.top + 0.004

        def patch(low, high, out):
            def pos(u, v):
                y = lerp(high(u), low(u), v)
                half = max(0.004, catmull(keys, y)[0] + 0.012)
                return self.point(lerp(-half, half, u) * TAU, y, out)
            return pos
        low = lambda u: cross_y + 0.016
        neckline = lambda u: top - skin * (1 - 0.55 * (2 * u - 1) ** 2)
        if skin > 0:
            deep = (lambda u: neckline(u) - 0.016) if skin < vee else low
            self.fig.sheet(12, 7, patch(deep, lambda u: top, 0.0030 if skin < vee else 0.0085), "skin", w, lambda u, v: 0.95, closed=False)
        if skin < vee:
            self.fig.sheet(14, 7, patch(low, neckline, 0.0085), inner, w, lambda u, v: 0.94, closed=False)

    def coat(self, slot, a0, a1, out=0.014, trim=None, edge=0.10, top=0.004, bottom=None, nu=34, nv=12):
        """An open coat over the garment: from angle share a0 (at the neck) .. a1 (at the waist) round the back."""
        w = torso_weight(self.fig.build)
        y0, y1 = self.top + top, self.bottom if bottom is None else bottom

        def pos(u, v):
            e = lerp(a0, a1, smooth(0, 0.34, v))
            a = lerp(e, 1 - e, u)
            return self.point(a * TAU, lerp(y0, y1, v), out + 0.014 * smooth(0.6, 1.0, v) + 0.003 * math.cos(9 * a * TAU) * smooth(0.3, 1, v))
        us = [0.0, edge / 2] + [edge / 2 + (1 - edge) * i / (nu - 2) for i in range(1, nu - 2)] + [1 - edge / 2, 1.0]
        self.fig.sheet(nu, nv, pos, lambda i, j, u, v: trim if trim and (u < edge / 2 or u > 1 - edge / 2) else slot, w,
                       lambda u, v: 0.95 + 0.05 * math.cos(9 * u * TAU) * v, closed=False, us=us)

    def ribbon(self, path, width, slot, out=0.009, n=22, weight=None, thick=0.004, edge=None, shade=None, folds=0, fold_depth=0.0, flare=None, double=False):
        """A band of cloth lying on the garment along path (angle in turns, y) points."""
        keys = [(i / (len(path) - 1), a * TAU, y) for i, (a, y) in enumerate(path)]
        w = weight or torso_weight(self.fig.build)

        def frame(t):
            a, y = catmull(keys, t)
            p = self.point(a, y, out)
            a2, y2 = catmull(keys, min(1.0, t + 0.01))
            a1, y1 = catmull(keys, max(0.0, t - 0.01))
            d = norm(sub(self.point(a2, y2, out), self.point(a1, y1, out)))
            e = 0.02
            nn = norm(cross(sub(self.point(a, y - e, out), self.point(a, y + e, out)), sub(self.point(a + e, y, out), self.point(a - e, y, out))))
            return p, norm(cross(nn, d)), nn

        cache = {}

        def pos(u, v):
            key = round(v, 5)
            if key not in cache:
                cache[key] = frame(v)
            p, side, nn = cache[key]
            half = (width(v) if callable(width) else width) / 2
            c = 2 * u - 1
            lift = thick * (1 - abs(c) ** 4) + (fold_depth * math.cos(folds * math.pi * c + 2.2 * v) if folds else 0.0)
            q = add(p, mul(side, half * c))
            # Bend with the body, not across it.
            a = math.atan2(q[0], q[2])
            on = self.point(a, q[1], out)
            r_on, r_q = math.hypot(on[0], on[2]), math.hypot(q[0], q[2])
            if r_q > 1e-6 and q[1] < self.top - 0.012:
                k = r_on / r_q
                q = (q[0] * k, q[1], q[2] * k)
            return add(q, mul(nn, lift))
        nu = 6 if not folds else max(8, folds * 4)
        cell = slot if not edge else (lambda i, j, u, v: edge if (u < 1.2 / nu or u > 1 - 1.2 / nu) else slot)
        self.fig.sheet(nu, n, pos, cell, w, shade or (lambda u, v: 1.0 - 0.12 * abs(2 * u - 1) ** 3), closed=False, double=double)

    def collar(self, slot="trim", width=0.042, cross_y=None, end=(-0.10, None), out=0.015, under_out=0.011):
        """The crossed collar: the left side over the right, down to the sash."""
        bd = self.fig.build
        top = self.top - 0.002
        yx = self.cross_y if cross_y is None else cross_y
        low = bd.waist + 0.02 if end[1] is None else end[1]
        h = top - yx
        self.ribbon([(-0.5, top + 0.004), (-0.36, top + 0.002), (-0.22, top - 0.004), (-0.105, top - 0.22 * h), (-0.04, yx + 0.25 * h), (-0.002, yx + 0.006)],
                    width, slot, under_out)
        self.ribbon([(0.5, top + 0.004), (0.36, top + 0.002), (0.22, top - 0.004), (0.105, top - 0.22 * h), (0.04, yx + 0.25 * h), (-0.02, yx), (end[0], low)],
                    width, slot, out)


def sleeve(fig, sg, slot="main", wide=0.0, cuff="trim", cuff_band=0.03, long=0.0, lining="under", ease=0.016, nv=15, nu=16, upto=1.0, cape=None):
    """A sleeve over the hanging arm. `wide`: how far the cuff bags out behind the wrist;
    `long`: past the wrist; `upto` < 1 stops it part of the way down (a rolled or half sleeve);
    `cape`: (slot, share) of its upper part that lies under a cape and takes the cape's colour."""
    bd = fig.build
    side = "L" if sg > 0 else "R"
    sh = (sg * (bd.shoulder[0] - 0.012), bd.shoulder[1] + 0.012, -0.01)
    el = (sg * bd.elbow[0], bd.elbow[1], -0.02)
    wr = (sg * bd.wrist[0], bd.wrist[1], 0.0)
    k = bd.limb
    total = (sh[1] - wr[1]) * upto + long
    r0, r1, r2 = 0.062 * k + ease * 0.5, 0.041 * k + ease, 0.029 * k + ease

    def axis(y):
        if y > el[1]:
            t = (sh[1] - y) / (sh[1] - el[1])
            return lerp(sh[0], el[0], t), lerp(sh[2], el[2], t), t * 0.5
        t = (el[1] - y) / (el[1] - wr[1])
        return lerp(el[0], wr[0], t), lerp(el[2], wr[2], t), 0.5 + 0.5 * t

    def pos(u, v):
        y = sh[1] - total * v
        x, z, t = axis(y)
        r = lerp(r0, r1, smooth(0, 0.5, t)) if t < 0.5 else lerp(r1, r2 + 0.10 * wide, smooth(0.5, 1.0, t))
        bag = wide * smooth(0.25, 1.0, v) ** 1.35
        a = u * TAU
        s, c = math.sin(a) * sg, math.cos(a)
        back = clamp(-c)
        w = 0.003 * math.cos(3 * a + 14 * v) * smooth(0.1, 0.3, v)
        # The shoulder's top is rounded into the garment.
        if v < 0.10:
            r *= 0.42 + 0.58 * math.sqrt(max(0.0, 1 - (1 - v / 0.10) ** 2))
        zz = z + (r + w) * c - bag * back ** 0.9
        yy = y - 0.35 * bag * back * smooth(0.5, 1.0, v)
        return (x + (r + w) * s * (1 + 0.35 * bag), yy, zz)

    bagged = None
    if wide > 0.02:
        def bagged(p, u, v):
            c = -math.cos(u * TAU)
            return clamp(smooth(0.35, 0.95, v) * smooth(-0.5, 0.9, c) * 0.95)
    w = arm_weight(bd, sg, bagged)
    vs = [0.0, 0.02, 0.05, 0.10] + [0.10 + 0.90 * i / (nv - 3) for i in range(1, nv - 2)]
    band = cuff_band / total
    vs = [q for q in vs if q < 1 - band - 0.01] + [1 - band, 1.0]

    def tone(u, v):
        a = u * TAU
        return 1.0 + 0.09 * math.cos(3 * a + 14 * v) * smooth(0.1, 0.3, v) - 0.06 * smooth(0.6, 1.0, v) * clamp(math.sin(a) * -1)
    fig.sheet(nu, nv, (lambda u, v: pos(u * sg, v)), lambda i, j, u, v: cuff if v > 1 - band and cuff else cape[0] if cape and v < cape[1] else slot,
              (lambda p, u, v: w(p, u, v)), (lambda u, v: tone(u, v)))
    # Turned in at the cuff: the lining shows.
    def inner(u, v):
        p = pos(u * sg, 1 - 0.30 * v)
        x, z, _ = axis(p[1])
        q = (x, p[1], z - 0.4 * wide * smooth(0.25, 1.0, 1 - 0.30 * v))
        return add(p, mul(norm(sub(q, p)), 0.004 + 0.004 * v))
    fig.sheet(nu, 3, inner, lining, (lambda p, u, v: w(p, u, 1 - 0.30 * v)), lambda u, v: 0.7 - 0.45 * v)


def stand_collar(fig, torso, slot, height=0.034, lining="dark"):
    """A low standing collar, closed round the neck."""
    w = torso_weight(fig.build)
    y0 = torso.top - 0.010

    def pos(u, v, inner=0.0):
        a = u * TAU
        p = torso.point(a, y0, 0.006)
        k = 1 - 0.10 * v - inner
        return (p[0] * k, lerp(y0 + height, y0, 1 - v) + 0.006 * v * math.cos(a + math.pi), p[2] * k)
    fig.sheet(22, 3, lambda u, v: pos(u, 1 - v), slot, w, lambda u, v: 1.0 - 0.1 * v)
    fig.sheet(22, 1, lambda u, v: pos(u, 1 - v, 0.05), lining, w, lambda u, v: 0.6, flip=True)


def forearm(fig, sg, slot="skin", top=0.4):
    """A bare forearm (from `top` of the way between shoulder and wrist down)."""
    bd = fig.build
    k = bd.limb
    sh = (sg * bd.shoulder[0], bd.shoulder[1], -0.01)
    el = (sg * bd.elbow[0], bd.elbow[1], -0.02)
    wr = (sg * bd.wrist[0], bd.wrist[1], 0.0)

    def pos(u, v):
        t = lerp(top, 1.02, v) * 2
        c = mix3(sh, el, t) if t < 1 else mix3(el, wr, t - 1)
        r = k * catmull(((0.0, 0.050), (0.5, 0.044), (0.9, 0.038), (1.0, 0.037), (1.25, 0.039), (1.6, 0.031), (2.0, 0.0235)), t)[0]
        a = u * TAU
        return (c[0] + r * math.sin(a), c[1], c[2] + r * math.cos(a) * 1.05)
    w = arm_weight(bd, sg)
    fig.sheet(12, 9, pos, slot, w)


def trousers(fig, sg, slot="under", wrap=None, loose=0.022, end=0.03):
    """A trouser leg, bound below the knee in `wrap` when given."""
    bd = fig.build
    k = bd.limb ** 0.85
    top = bd.hip[1] + 0.05
    if fig.skirt and fig.closed_hem < bd.knee - 0.12:
        # Under a long robe only the shins are ever seen.
        top = bd.knee + 0.10
    low = bd.ankle + end
    cx = bd.hip[0] + 0.004

    def pos(u, v):
        y = lerp(top, low, v)
        r = catmull(((low, 0.040), (lerp(low, bd.knee, 0.35), 0.050), (lerp(low, bd.knee, 0.8), 0.054), (bd.knee, 0.055), (lerp(bd.knee, top, 0.5), 0.077), (top, 0.092)), y)[0] * k
        e = loose * (smooth(low, low + 0.05, y) if not wrap else smooth(bd.knee - 0.09, bd.knee + 0.02, y) * (1 + 0.6 * gauss(y - bd.knee + 0.01, 0.05)))
        a = u * TAU
        w = 0.004 * math.cos(4 * a + 40 * y) * smooth(low, low + 0.1, y) * (0 if wrap and y < bd.knee - 0.06 else 1)
        ridge = 0.0028 * abs(math.sin((y * 62 + u * 1.0) * math.pi)) if wrap and y < bd.knee - 0.05 else 0.0
        r = r + e + w + ridge
        if fig.skirt:
            # Drawn in where a robe or a jacket hangs over it, so the cloth has room to move.
            r *= 1 - 0.20 * smooth(fig.skirt_hem - 0.02, fig.skirt_hem + 0.07, y)
        x, z = sg * cx + r * math.sin(a) * 0.95, -0.004 + r * math.cos(a) - 0.010 * gauss(y - lerp(low, bd.knee, 0.65), 0.1)
        # The legs keep apart, and inside what is worn over them.
        x = sg * max(0.004, sg * x)
        if fig.skirt and y > fig.skirt_hem - 0.02:
            rx, rz, cz = fig.skirt.ring(y)
            q = math.hypot(x / (rx - 0.022), (z - cz) / (rz - 0.022))
            if q > 1:
                x, z = x / q, cz + (z - cz) / q
        return (x, y, z)
    nv = 26 if wrap else 14
    lw = leg_weight(bd, sg)
    fig.sheet(14, nv, pos, lambda i, j, u, v: (wrap if wrap and lerp(top, low, v) < bd.knee - 0.055 else slot), lw,
              lambda u, v: 1.0 + 0.09 * math.cos(4 * u * TAU + 40 * lerp(top, low, v)))


def sash(fig, torso, slot="sash", width=0.062, out=0.012, knot=True, tails=0.0, skirt=None, y=None, tail_angle=0.045):
    bd = fig.build
    y0 = bd.waist if y is None else y
    w = torso_weight(bd)

    def pos(u, v):
        yy = y0 + width * (0.5 - v)
        rx, rz, cz = bd.form(yy)
        e = torso.ease + out + 0.006 * math.sin(math.pi * v) + 0.0022 * math.cos(3 * math.pi * v * 2 + 2 * u * TAU)
        a = u * TAU
        x, z = (rx + e) * math.sin(a), cz + (rz + e) * math.cos(a)
        under = torso.point(math.atan2(x, z), max(yy, torso.bottom), 0.55 * out)
        k = math.hypot(under[0], under[2]) / math.hypot(x, z)
        if k > 1:
            x, z = x * k, z * k
        return (x, yy + 0.004 * math.sin(a * 2), z)
    fig.sheet(30, 6, pos, slot, w, lambda u, v: 0.88 + 0.12 * math.sin(math.pi * v) + 0.05 * math.cos(3 * math.pi * v * 2 + 2 * u * TAU))
    if knot:
        a = tail_angle * TAU
        rx, rz, cz = bd.form(y0)
        c = ((rx + torso.ease + 0.024) * math.sin(a), y0, cz + (rz + torso.ease + 0.024) * math.cos(a))
        fig.blob(c, (0.026, 0.024, 0.017), slot, lambda p, u, v: w(p), 8, 6)
        if tails and skirt:
            for off, ln in ((-0.012, 1.0), (0.020, 0.82)):
                def tail(u, v, off=off, ln=ln):
                    y = y0 - 0.01 - tails * ln * v
                    rx, rz, cz = skirt.ring(min(skirt.top, y)) if y < skirt.top else bd.form(y)
                    aa = tail_angle + off + (u - 0.5) * (0.032 + 0.016 * v)
                    e = 0.030 + 0.004 * math.sin(9 * v + off * 90) + 0.004 * math.sin(math.pi * u)
                    return ((rx + e) * math.sin(aa * TAU), y, cz + (rz + e) * math.cos(aa * TAU))
                fig.sheet(3, 8, tail, lambda i, j, u, v: "trim" if v > 0.93 else slot, lambda p, u, v: skirt.weight(p, tail_angle), closed=False, double=True,
                          vs=[0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 0.94, 1.0])
