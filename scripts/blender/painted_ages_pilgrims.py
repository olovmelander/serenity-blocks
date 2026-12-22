"""Painted Ages' pilgrims: the people who walk to the temple, authored procedurally in Blender.

Run headless (nothing in an open Blender session is touched):

    blender --background --factory-startup --python scripts/blender/painted_ages_pilgrims.py -- \
        --out src/themes/painted-ages/assets/pilgrims.glb [--only monk,girl] [--preview <dir>] [--no-export]

Twelve people in layered clothes (scripts/blender/pilgrims/cast.py), cut and sewn by the tailor
(pilgrims/tailor.py): bodies with faces and hands, crossed collars, sashes, robes and coats in
folds, wide sleeves, hats, and what they carry. Each is skinned to one skeleton of forty-eight
bones: the body, a bone a sleeve, ten chains of two round the skirt (the theme moves them as
cloth), two that dangle, and the things in the hands and on the back. In the person's own frame:
x to the left, y up, z forward, metres, the soles on y = 0, the arms hanging.

The file is a GLB with KHR_mesh_quantization, a mesh a person: POSITION (16 bit), NORMAL (8 bit),
JOINTS_0 and WEIGHTS_0 (four bones), and _PAINT (colour slot, shade, open sky, 0). The rest joints
(48 x 3), the skirt tips (10 x 3), the colourways (slots of sRGB hex) and the person's traits ride
in the mesh node's extras. Open sky is measured here with rays, so brims, sleeves and folds lie in
their own shade.

Deterministic: the same script writes the same file.
"""

import hashlib
import json
import math
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pilgrims import cast as casting  # noqa: E402
from pilgrims import tailor  # noqa: E402
from pilgrims.tailor import BONES, SLOTS  # noqa: E402

TAG = "[painted-ages-pilgrims]"
# How fine the grids are cut: near the eye, and for the figures up the walk.
NEAR, FAR = 0.82, 0.42
GOLDEN = math.pi * (3 - math.sqrt(5))


def triangles(fig):
    out = []
    for f in fig.f:
        for k in range(1, len(f) - 1):
            out.append((f[0], f[k], f[k + 1]))
    return out


def girth(fig, bone, a, b):
    """How thick a leg is in its cloth: the width most of its points stay within, about the line a-b."""
    k = BONES.index(bone)
    p, q = Vector(fig.joint[a]), Vector(fig.joint[b])
    d = q - p
    far = []
    for v, w in zip(fig.v, fig.w):
        if max(w, key=lambda x: x[1])[0] != k:
            continue
        t = (Vector(v) - p).dot(d) / d.dot(d)
        if 0.1 < t < 0.95:
            far.append((Vector(v) - p - d * t).length)
    far.sort()
    return round(far[int(len(far) * 0.9)], 4) if far else 0.055


HELD = {BONES.index(b) for b in ("propA", "propB")}


def held_points(fig):
    """The points of what the hands hold (and of what hangs from that): they move away from the body."""
    held = [any(b in HELD for b, _ in w) for w in fig.w]
    if fig.traits.get("lantern") or fig.traits.get("windmill"):
        held = [h or any(BONES[b] == "dangle1" for b, _ in w) for h, w in zip(held, fig.w)]
    return held


def open_sky(fig, tris, rays=40, reach=0.55):
    """How much of the sky over each point the figure leaves open (0..1), by rays on its normal's
    side. The body does not lie in the shade of what the hands hold, nor that in the body's: they
    only hang together in the binding pose."""
    held = held_points(fig)
    points = [Vector(p) for p in fig.v]
    trees = [BVHTree.FromPolygons(points, [t for t in tris if held[t[0]] == h] or tris[:1], epsilon=0.0) for h in (False, True)]
    dirs = []
    for i in range(rays):
        y = 1 - (i + 0.5) / rays * 1.35
        r = math.sqrt(max(0.0, 1 - y * y))
        dirs.append(Vector((r * math.cos(GOLDEN * i), y, r * math.sin(GOLDEN * i))))
    out = []
    for p, n, h in zip(fig.v, fig.n, held):
        tree = trees[h]
        nn = Vector(n)
        o = Vector(p) + nn * 0.006
        seen = total = 0.0
        for d in dirs:
            c = d.dot(nn)
            if c <= 0.03:
                continue
            w = c * (0.55 + 0.45 * d.y)
            if w <= 0:
                continue
            total += w
            hit = tree.ray_cast(o, d, reach)
            if hit[0] is None:
                seen += w
            else:
                seen += w * 0.35 * min(1.0, hit[3] / reach)
        out.append(seen / total if total > 0 else 0.6)
    # Soften it over the neighbours: a ray more or less does not draw a line across a cheek.
    near = [set() for _ in out]
    for a, b, c in tris:
        near[a].update((b, c))
        near[b].update((a, c))
        near[c].update((a, b))
    for _ in range(2):
        out = [(s + 0.5 * sum(out[k] for k in q)) / (1 + 0.5 * len(q)) for s, q in zip(out, near)]
    return out


# ── The file ──────────────────────────────────────────────────────────────────

class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.views, self.accessors, self.meshes, self.nodes = [], [], [], []

    def view(self, data, target, stride=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data), "target": target}
        if stride:
            v["byteStride"] = stride
        self.bin += data
        self.views.append(v)
        return len(self.views) - 1

    def accessor(self, data, count, kind, component, normalized=False, stride=None, target=34962, **more):
        a = {"bufferView": self.view(data, target, stride), "componentType": component, "count": count, "type": kind, **more}
        if normalized:
            a["normalized"] = True
        self.accessors.append(a)
        return len(self.accessors) - 1

    def person(self, fig, tris, sky, detail):
        n = len(fig.v)
        lo = [min(p[k] for p in fig.v) for k in range(3)]
        hi = [max(p[k] for p in fig.v) for k in range(3)]
        mid = [(a + b) / 2 for a, b in zip(lo, hi)]
        half = max((b - a) / 2 for a, b in zip(lo, hi)) * 1.0001
        pos, nor, joints, weights, paint = bytearray(), bytearray(), bytearray(), bytearray(), bytearray()
        q_lo, q_hi = [32767] * 3, [-32767] * 3
        for i in range(n):
            q = [round((fig.v[i][k] - mid[k]) / half * 32767) for k in range(3)]
            q_lo = [min(a, b) for a, b in zip(q_lo, q)]
            q_hi = [max(a, b) for a, b in zip(q_hi, q)]
            pos += struct.pack("<4h", *q, 0)
            nor += struct.pack("<4b", *[round(c * 127) for c in fig.n[i]], 0)
            w = list(fig.w[i]) + [(0, 0.0)] * (4 - len(fig.w[i]))
            b = [round(x * 255) for _, x in w]
            b[0] += 255 - sum(b)
            joints += struct.pack("<4B", *[j for j, _ in w])
            weights += struct.pack("<4B", *b)
            paint += struct.pack("<4B", fig.slot[i], max(0, min(255, round(fig.shade[i] * 160))), max(0, min(255, round(sky[i] * 255))), 0)
        idx = b"".join(struct.pack("<3H", *t) for t in tris)
        assert n < 65536
        at = {
            "POSITION": self.accessor(bytes(pos), n, "VEC3", 5122, True, 8, min=[v / 32767 for v in q_lo], max=[v / 32767 for v in q_hi]),
            "NORMAL": self.accessor(bytes(nor), n, "VEC3", 5120, True, 4),
            "JOINTS_0": self.accessor(bytes(joints), n, "VEC4", 5121, False, 4),
            "WEIGHTS_0": self.accessor(bytes(weights), n, "VEC4", 5121, True, 4),
            "_PAINT": self.accessor(bytes(paint), n, "VEC4", 5121, True, 4),
        }
        prim = {"attributes": at, "indices": self.accessor(idx, len(tris) * 3, "SCALAR", 5123, target=34963)}
        self.meshes.append({"name": f"{fig.name}.{detail}", "primitives": [prim]})
        r = lambda v: round(v, 5)
        if detail == "far":
            self.nodes.append({"name": f"{fig.name}.far", "mesh": len(self.meshes) - 1, "translation": [r(c) for c in mid], "scale": [half] * 3})
            return
        self.nodes.append({
            "name": f"{fig.name}.near", "mesh": len(self.meshes) - 1,
            "translation": [r(c) for c in mid], "scale": [half] * 3,
            "extras": {
                "joints": [r(c) for b in BONES for c in fig.joint[b]],
                "tips": [r(c) for t in fig.tips for c in t],
                "height": fig.build.height, "foot": fig.build.foot, "ankle": fig.build.ankle,
                "girth": [girth(fig, "thighL", "thighL", "shinL"), girth(fig, "shinL", "shinL", "footL")],
                "anchor": fig.skirt.anchor, "uses": fig.uses, "hangs": fig.hangs, "traits": fig.traits, "palettes": fig.palettes,
            },
        })

    def write(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        doc = {
            "asset": {"version": "2.0", "generator": "Serenity Blocks painted_ages_pilgrims.py"},
            "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
            "scene": 0, "scenes": [{"nodes": list(range(len(self.nodes)))}],
            "nodes": self.nodes, "meshes": self.meshes, "accessors": self.accessors, "bufferViews": self.views,
            "buffers": [{"byteLength": len(self.bin)}],
        }
        text = json.dumps(doc, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        total = 12 + 8 + len(text) + 8 + len(self.bin)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(struct.pack("<3I", 0x46546C67, 2, total) + struct.pack("<2I", len(text), 0x4E4F534A) + text
                         + struct.pack("<2I", len(self.bin), 0x004E4942) + bytes(self.bin))


def write_manifest(path, glb, people):
    data = glb.read_bytes()
    entry = {
        "file": glb.name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "kind": "people",
        "generator": "scripts/blender/painted_ages_pilgrims.py", "triangles": sum(p[k]["triangles"] for p in people for k in ("near", "far")),
        "people": people, "bones": list(BONES), "slots": list(SLOTS),
    }
    manifest = {
        "schemaVersion": 1, "author": "Serenity Blocks original procedural Blender authoring",
        "license": "Proprietary (project-owned)", "glTFUpAxis": "Y", "assets": [entry],
    }
    path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")


# ── Previews ──────────────────────────────────────────────────────────────────

def linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def preview(figs, skies, out_dir, views=("threeq", "back", "face"), size=(520, 900)):
    """Each person in a studio light, dressed in the first colourway."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 24
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.62, 0.78, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.data.color = 3.6, 0.03, (1.0, 0.9, 0.74)
    sun.rotation_euler = (math.radians(48), math.radians(8), math.radians(38))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    scene.collection.objects.link(cam)
    scene.camera = cam
    mat = bpy.data.materials.new("cloth")
    mat.use_nodes = True
    mat.use_backface_culling = False
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.85
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Color"
    nt.links.new(vc.outputs[0], bsdf.inputs["Base Color"])
    objs = []
    for i, (fig, sky) in enumerate(zip(figs, skies)):
        mesh = bpy.data.meshes.new(fig.name)
        mesh.from_pydata([(p[0], -p[2], p[1]) for p in fig.v], [], [tuple(f) for f in fig.f])
        colours = [[linear(int(h[k:k + 2], 16) / 255) for k in (1, 3, 5)] for h in fig.palettes[0]]
        layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        for k, s in enumerate(fig.slot):
            f = fig.shade[k] * (0.45 + 0.55 * sky[k])
            layer.data[k].color = (*[c * f for c in colours[s]], 1.0)
        mesh.shade_smooth()
        mesh.normals_split_custom_set_from_vertices([(n[0], -n[2], n[1]) for n in fig.n])
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(fig.name, mesh)
        scene.collection.objects.link(obj)
        objs.append(obj)
    dirs = {"front": Vector((0.05, -1, 0.18)), "threeq": Vector((0.62, -0.8, 0.22)), "side": Vector((1, 0.05, 0.12)), "back": Vector((-0.55, 0.85, 0.32)), "face": Vector((0.42, -0.9, 0.08))}
    out_dir.mkdir(parents=True, exist_ok=True)
    for fig, obj in zip(figs, objs):
        for o in objs:
            o.hide_render = o is not obj
        for v in views:
            d = dirs[v].normalized()
            close = v == "face"
            h = fig.build.height
            centre = Vector((0, 0, fig.build.head + 0.05 if close else h * 0.53))
            cam.location = centre + d * 6
            cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
            cam.data.ortho_scale = 0.62 if close else max(1.25, h * 1.22)
            scene.render.resolution_x, scene.render.resolution_y = size
            scene.render.filepath = str(out_dir / f"{fig.name}-{v}.png")
            bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts, i = {}, 0
    while i < len(argv):
        key = argv[i][2:]
        if i + 1 < len(argv) and not argv[i + 1].startswith("--"):
            opts[key] = argv[i + 1]
            i += 2
        else:
            opts[key] = True
            i += 1
    bpy.ops.wm.read_factory_settings(use_empty=True)
    names = opts["only"].split(",") if "only" in opts else [c[0] for c in casting.CAST]
    figs, skies, people = [], [], []
    glb = Glb()
    for name in names:
        row = {"name": name}
        for detail, key in ((NEAR, "near"), (FAR, "far")):
            tailor.DETAIL = detail
            fig = casting.build(name)
            tris = triangles(fig)
            sky = open_sky(fig, tris, rays=20 if opts.get("draft") else 40)
            if key == opts.get("show", "near"):
                figs.append(fig)
                skies.append(sky)
            glb.person(fig, tris, sky, key)
            row["height"] = fig.build.height
            row[key] = {"triangles": len(tris), "vertices": len(fig.v)}
        people.append(row)
        print(f"{TAG} {name}: {row['near']['vertices']} vertices, {row['near']['triangles']} triangles; far {row['far']['vertices']}, {row['far']['triangles']}")
    if not opts.get("no-export"):
        out = Path(opts.get("out", "src/themes/painted-ages/assets/pilgrims.glb"))
        glb.write(out)
        if "only" not in opts:
            write_manifest(out.parent / "pilgrims-manifest.json", out, people)
        print(f"{TAG} wrote {out} ({out.stat().st_size} bytes)")
    if opts.get("preview"):
        preview(figs, skies, Path(opts["preview"]), views=tuple(opts.get("views", "threeq,back,face").split(",")))


main()
