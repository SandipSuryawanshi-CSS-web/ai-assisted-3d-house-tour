"""Build the apartment shell in Blender from plan_model.json and export a GLB.

Run:
  blender --background --factory-startup --python tools/blender/build_apartment.py -- <plan_model.json> <out.glb> [out.blend]

Geometry rules (see docs/MODEL_PREPARATION.md):
  * X/Y come only from the CAD-derived plan_model.json (metres, origin = plan min corner).
  * Heights come from plan_model.json["heights_mm"]; they are ASSUMED until the designer confirms them, and the
    GLB carries that status in its extras.
  * Each room gets its own <Room>_Wall / <Room>_Floor / <Room>_Ceiling objects, so a paint or floor change in the
    web app only touches that room. Wall faces are assigned to a room by which room they face.
  * Loose furniture is NOT modelled here: the web app owns it (the CAD layout is exported as data only).
"""
import json
import math
import sys

import bpy
from mathutils import Vector, geometry

argv = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT = argv[0], argv[1]
BLEND = argv[2] if len(argv) > 2 else None
M = json.load(open(SRC, encoding="utf-8"))
HMM = M["heights_mm"]
H = HMM["floor_to_ceiling"] / 1000.0


# ---------------------------------------------------------------- scene reset (keep add-ons loaded)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.collections):
    for d in list(coll):
        coll.remove(d)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0


# ---------------------------------------------------------------- materials (slot names are read by the web app)
def material(name, rgb, rough=0.8, metal=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*[c ** 2.2 for c in rgb], 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
            try:
                setattr(m, attr, val)
            except (AttributeError, TypeError):
                pass
    m["apt_slot"] = name
    return m


MAT = {
    "wall": material("Wall_Paint", (0.93, 0.91, 0.87), 0.9),
    "exterior": material("Exterior_Wall", (0.80, 0.78, 0.74), 0.95),
    "floor": material("Floor_Tile", (0.86, 0.83, 0.78), 0.45),
    "balcony_floor": material("Balcony_Floor", (0.72, 0.68, 0.62), 0.7),
    "wet_floor": material("Washroom_Floor", (0.80, 0.80, 0.80), 0.5),
    "ceiling": material("Ceiling_Paint", (0.97, 0.97, 0.95), 0.95),
    "threshold": material("Threshold_Stone", (0.30, 0.29, 0.28), 0.35),
    "glass": material("Glass", (0.75, 0.85, 0.90), 0.05, alpha=0.22),
    "frame": material("Frame_Aluminium", (0.55, 0.56, 0.58), 0.35, 0.8),
    "door": material("Door_Wood", (0.55, 0.38, 0.24), 0.55),
    "cabinet": material("Cabinet_Laminate", (0.82, 0.78, 0.72), 0.5),
    "wardrobe": material("Wardrobe_Laminate", (0.66, 0.55, 0.45), 0.5),
    "counter": material("Countertop_Granite", (0.16, 0.16, 0.17), 0.25),
}


# ---------------------------------------------------------------- geometry helpers
def signed_area(r):
    return 0.5 * sum(r[i][0] * r[(i + 1) % len(r)][1] - r[(i + 1) % len(r)][0] * r[i][1] for i in range(len(r)))


def oriented(r, ccw=True):
    r = [tuple(p) for p in r]
    return r if (signed_area(r) > 0) == ccw else r[::-1]


def point_in_ring(p, r):
    x, y = p
    inside = False
    for i in range(len(r)):
        (x1, y1), (x2, y2) = r[i], r[(i + 1) % len(r)]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def point_in_poly(p, poly):
    return point_in_ring(p, poly["outer"]) and not any(point_in_ring(p, h) for h in poly["holes"])


def seg_dist(p, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = 0 if dx == dy == 0 else max(0, min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy)


def poly_dist(p, poly):
    if point_in_poly(p, poly):
        return 0.0
    rings = [poly["outer"], *poly["holes"]]
    return min(seg_dist(p, r[i], r[(i + 1) % len(r)]) for r in rings for i in range(len(r)))


def rect_poly(rect):
    (x0, y0), (x1, y1) = rect["min"], rect["max"]
    return {"outer": [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], "holes": []}


class Acc:
    """Collects triangles/quads for one output object, with planar-world UVs (1 UV unit = 1 m)."""

    def __init__(self):
        self.v, self.f, self.uv = [], [], []

    def face(self, pts, uvs):
        i = len(self.v)
        self.v += [tuple(p) for p in pts]
        self.f.append(tuple(range(i, i + len(pts))))
        self.uv.append(uvs)

    def build(self, name, mat, props, parent=None):
        if not self.f:
            return None
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        uvl = me.uv_layers.new(name="UVMap")
        k = 0
        for poly, uvs in zip(me.polygons, self.uv):
            for li, uv in zip(poly.loop_indices, uvs):
                uvl.data[li].uv = uv
            k += 1
        me.validate()
        me.update()
        ob = bpy.data.objects.new(name, me)
        ob.data.materials.append(mat)
        for key, val in props.items():
            ob[key] = val
        target = parent or bpy.context.scene.collection
        target.objects.link(ob)
        return ob


def cap(acc, poly, z, up=True):
    outer = oriented(poly["outer"], True)
    holes = [oriented(h, False) for h in poly["holes"]]
    rings = [outer, *holes]
    flat = [p for r in rings for p in r]
    tris = geometry.tessellate_polygon([[Vector((x, y, 0)) for x, y in r] for r in rings])
    for t in tris:
        pts = [flat[i] for i in t]
        a = (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[1][1] - pts[0][1]) * (pts[2][0] - pts[0][0])
        if (a > 0) != up:
            pts = pts[::-1]
        acc.face([(x, y, z) for x, y in pts], [(x, y) for x, y in pts])


def sides(poly, z0, z1, sink):
    """Emit outward-facing side quads; sink(face_pts, uvs, mid2d, normal2d) decides where each goes."""
    for r in [oriented(poly["outer"], True), *[oriented(h, False) for h in poly["holes"]]]:
        u = 0.0
        for i in range(len(r)):
            a, b = r[i], r[(i + 1) % len(r)]
            dx, dy = b[0] - a[0], b[1] - a[1]
            ln = math.hypot(dx, dy)
            if ln < 1e-4:
                continue
            n = (dy / ln, -dx / ln)
            pts = [(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)]
            uvs = [(u, z0), (u + ln, z0), (u + ln, z1), (u, z1)]
            sink(pts, uvs, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), n)
            u += ln


def collection(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(c)
    return c


def obj_name(room_id):
    return "_".join(w.capitalize() for w in room_id.split("_"))


# ---------------------------------------------------------------- rooms
ROOMS = M["rooms"]
room_by_id = {r["id"]: r for r in ROOMS}
wall_acc = {r["id"]: Acc() for r in ROOMS}
wall_acc["exterior"] = Acc()
openings_poly = [o["rect"] for o in M["openings"]]


def classify(mid, n):
    p = (mid[0] + n[0] * 0.06, mid[1] + n[1] * 0.06)
    for r in ROOMS:
        if point_in_poly(p, r["polygon"]):
            return r["id"]
    # jamb faces look into an opening gap, not into a room: give them to the nearest room
    if any(point_in_poly(p, op) for op in openings_poly):
        best = min(ROOMS, key=lambda r: poly_dist(p, r["polygon"]))
        if poly_dist(p, best["polygon"]) < 0.35:
            return best["id"]
    return "exterior"


def wall_sink(pts, uvs, mid, n):
    wall_acc[classify(mid, n)].face(pts, uvs)


tops = Acc()


def solid(poly, z0, z1, top=True):
    sides(poly, z0, z1, wall_sink)
    if top:
        cap(tops, poly, z1, True)
    if z0 > 0.001:
        cap(tops, poly, z0, False)


# structural walls, wall stubs and low ledges (ledge height ASSUMED)
for w in M["walls"] + M["stub_walls"]:
    solid(w, 0.0, H)
for led in M["ledges"]:
    solid(led["poly"], 0.0, led["height_mm"] / 1000.0)

root = collection("Apartment")
c_rooms = collection("Rooms", root)
c_open = collection("Openings", root)
c_fix = collection("Fixtures", root)

FLOOR_MAT = lambda rid: MAT["balcony_floor"] if "balcony" in rid else MAT["wet_floor"] if "washroom" in rid else MAT["floor"]
for r in ROOMS:
    rc = collection(obj_name(r["id"]), c_rooms)
    base = {"apt_room_id": r["id"], "apt_room_name": r["name"], "apt_editable": True}
    fa, ca = Acc(), Acc()
    cap(fa, r["polygon"], 0.0, True)
    cap(ca, r["polygon"], H, False)
    fa.build(f"{obj_name(r['id'])}_Floor", FLOOR_MAT(r["id"]), {**base, "apt_kind": "floor", "apt_surface": "floor"}, rc)
    ca.build(f"{obj_name(r['id'])}_Ceiling", MAT["ceiling"], {**base, "apt_kind": "ceiling", "apt_surface": "ceiling"}, rc)

# ---------------------------------------------------------------- openings
thr = Acc()


def box_parts(acc, rect_poly_, z0, z1):
    sides(rect_poly_, z0, z1, lambda pts, uvs, mid, n: acc.face(pts, uvs))
    cap(acc, rect_poly_, z1, True)
    cap(acc, rect_poly_, z0, False)


def axis_rect(poly):
    xs = [p[0] for p in poly["outer"]]
    ys = [p[1] for p in poly["outer"]]
    return min(xs), min(ys), max(xs), max(ys)


def centre_panel(o, z0, z1, thick, inset=0.0):
    """A thin panel along the long axis of the opening rect, centred in the wall thickness."""
    x0, y0, x1, y1 = axis_rect(o["rect"])
    if x1 - x0 >= y1 - y0:
        cy = (y0 + y1) / 2
        return {"outer": [(x0 + inset, cy - thick / 2), (x1 - inset, cy - thick / 2), (x1 - inset, cy + thick / 2), (x0 + inset, cy + thick / 2)], "holes": []}
    cx = (x0 + x1) / 2
    return {"outer": [(cx - thick / 2, y0 + inset), (cx + thick / 2, y0 + inset), (cx + thick / 2, y1 - inset), (cx - thick / 2, y1 - inset)], "holes": []}


def frame_and_glass(o, z0, z1, mullions=0):
    oid = o["id"].replace("win_", "Window_").replace("door_", "Door_")
    props = {"apt_kind": "opening", "apt_opening_type": o["type"], "apt_opening_id": o["id"],
             "apt_between": ", ".join(o.get("between", [])), "apt_width_mm": o["width_mm"]}
    g, fr = Acc(), Acc()
    box_parts(g, centre_panel(o, z0 + 0.04, z1 - 0.04, 0.012, 0.04), z0 + 0.04, z1 - 0.04)
    full = centre_panel(o, z0, z1, 0.06)
    x0, y0, x1, y1 = axis_rect(full)
    horiz = x1 - x0 >= y1 - y0
    jamb = 0.04
    if horiz:
        bars = [(x0, x0 + jamb), (x1 - jamb, x1)] + [(x0 + (x1 - x0) * k / (mullions + 1) - 0.02, x0 + (x1 - x0) * k / (mullions + 1) + 0.02) for k in range(1, mullions + 1)]
        for a, b in bars:
            box_parts(fr, {"outer": [(a, y0), (b, y0), (b, y1), (a, y1)], "holes": []}, z0, z1)
    else:
        bars = [(y0, y0 + jamb), (y1 - jamb, y1)] + [(y0 + (y1 - y0) * k / (mullions + 1) - 0.02, y0 + (y1 - y0) * k / (mullions + 1) + 0.02) for k in range(1, mullions + 1)]
        for a, b in bars:
            box_parts(fr, {"outer": [(x0, a), (x1, a), (x1, b), (x0, b)], "holes": []}, z0, z1)
    box_parts(fr, full, z0, z0 + jamb)
    box_parts(fr, full, z1 - jamb, z1)
    g.build(f"{oid}_Glass", MAT["glass"], {**props, "apt_part": "glass"}, c_open)
    fr.build(f"{oid}_Frame", MAT["frame"], {**props, "apt_part": "frame"}, c_open)


def sliding_door(o, head):
    """Fixed outer frame and two equal glass panels on two tracks, built closed. Panel A is at the low x / low y end.
    That the doors slide was confirmed by the client; two equal panels is an assumption (not in the drawing)."""
    oid = o["id"].replace("win_", "Window_")
    props = {"apt_kind": "opening", "apt_opening_type": o["type"], "apt_opening_id": o["id"],
             "apt_between": ", ".join(o.get("between", [])), "apt_width_mm": o["width_mm"]}
    x0, y0, x1, y1 = axis_rect(o["rect"])
    horiz = x1 - x0 >= y1 - y0
    a0, a1, mid = (x0, x1, (y0 + y1) / 2) if horiz else (y0, y1, (x0 + x1) / 2)
    jamb, stile, lap = 0.04, 0.05, 0.05

    def bar(acc, a, b, off, thick, z0, z1):
        c0, c1 = mid + off - thick / 2, mid + off + thick / 2
        p = [(a, c0), (b, c0), (b, c1), (a, c1)] if horiz else [(c0, a), (c1, a), (c1, b), (c0, b)]
        box_parts(acc, {"outer": p, "holes": []}, z0, z1)

    fixed = Acc()
    bar(fixed, a0, a0 + jamb, 0, 0.1, 0.0, head)
    bar(fixed, a1 - jamb, a1, 0, 0.1, 0.0, head)
    bar(fixed, a0 + jamb, a1 - jamb, 0, 0.1, head - jamb, head)
    bar(fixed, a0 + jamb, a1 - jamb, 0, 0.1, 0.0, 0.015)  # bottom track
    fixed.build(f"{oid}_Frame", MAT["frame"], {**props, "apt_part": "frame"}, c_open)
    half = (a0 + a1) / 2
    for panel, p0, p1, off in (("A", a0 + jamb, half + lap / 2, 0.022), ("B", half - lap / 2, a1 - jamb, -0.022)):
        fr, gl = Acc(), Acc()
        z0, z1 = 0.018, head - jamb - 0.003
        bar(fr, p0, p0 + stile, off, 0.035, z0, z1)
        bar(fr, p1 - stile, p1, off, 0.035, z0, z1)
        bar(fr, p0 + stile, p1 - stile, off, 0.035, z0, z0 + stile)
        bar(fr, p0 + stile, p1 - stile, off, 0.035, z1 - stile, z1)
        bar(gl, p0 + stile, p1 - stile, off, 0.01, z0 + stile, z1 - stile)
        fr.build(f"{oid}_Panel{panel}_Frame", MAT["frame"], {**props, "apt_part": "panel", "apt_panel": panel}, c_open)
        gl.build(f"{oid}_Panel{panel}_Glass", MAT["glass"], {**props, "apt_part": "panel", "apt_panel": panel}, c_open)


for o in M["openings"]:
    t = o["type"]
    sill, head = o["sill_mm"] / 1000.0, o["head_mm"] / 1000.0
    if t == "balcony_edge":
        # balcony front drawn as triple glass lines: glass railing to the assumed parapet height, open above
        frame_and_glass(o, 0.0, HMM["balcony_parapet"] / 1000.0, mullions=max(1, int(o["width_mm"] / 1200)))
        cap(thr, o["rect"], 0.0, True)
        continue
    if head < H - 0.001:
        solid(o["rect"], head, H)  # lintel, faces assigned to the rooms they face
    if sill > 0.001:
        solid(o["rect"], 0.0, sill)  # sill wall
    if t == "door":
        cap(thr, o["rect"], 0.0, True)
        leaf = Acc()
        box_parts(leaf, o["leaf"], 0.0, head - 0.005)
        leaf.build(o["id"].replace("door_", "Door_") + "_Leaf", MAT["door"],
                   {"apt_kind": "opening", "apt_opening_type": "door", "apt_opening_id": o["id"], "apt_part": "leaf",
                    "apt_between": ", ".join(o.get("between", [])), "apt_note": "leaf shown in the open position drawn in CAD"}, c_open)
    elif t == "passage":
        cap(thr, o["rect"], 0.0, True)  # open passage: lintel only
    elif t == "glazed_door":
        cap(thr, o["rect"], 0.0, True)
        sliding_door(o, head)
    else:
        frame_and_glass(o, sill, head, mullions=1 if o["width_mm"] > 1200 else 0)

thr.build("Door_Thresholds", MAT["threshold"], {"apt_kind": "threshold"}, c_open)

# ---------------------------------------------------------------- per-room wall objects
for rid, acc in wall_acc.items():
    if rid == "exterior":
        acc.build("Exterior_Wall", MAT["exterior"], {"apt_kind": "wall", "apt_room_id": "exterior", "apt_editable": False}, root)
        continue
    r = room_by_id[rid]
    rc = bpy.data.collections[obj_name(rid)]
    acc.build(f"{obj_name(rid)}_Wall", MAT["wall"], {"apt_kind": "wall", "apt_surface": "wall", "apt_room_id": rid,
                                                    "apt_room_name": r["name"], "apt_editable": True}, rc)
tops.build("Wall_Tops", MAT["exterior"], {"apt_kind": "structure"}, root)

# ---------------------------------------------------------------- fixed joinery (heights ASSUMED)
FIX_H = {"wardrobe": HMM["wardrobe"], "pantry_unit": HMM["wardrobe"], "linen_storage": HMM["wardrobe"], "storage": 900,
         "shoe_rack": HMM["shoe_rack"], "base_unit": HMM["base_unit"], "kitchen_counter": HMM["kitchen_counter"],
         "shower_glass": HMM["shower_glass"], "vanity": HMM.get("vanity", 820), "bench": HMM["shoe_rack"],
         "deoghar": HMM["wardrobe"], "screen": HMM["wardrobe"]}
counts = {}
for f in M["fixtures"]:
    k = f["kind"]
    counts[k] = counts.get(k, 0) + 1
    name = f"Fixture_{obj_name(f['room'])}_{obj_name(k)}_{counts[k]}"
    h = FIX_H.get(k, 900) / 1000.0
    rp = rect_poly(f["rect"])
    props = {"apt_kind": "fixture", "apt_fixture": k, "apt_room_id": f["room"], "apt_label": f.get("label") or "",
             "apt_height_status": "ASSUMED", "apt_source": f.get("source", "")}
    if k == "kitchen_counter":
        body, top = Acc(), Acc()
        box_parts(body, rp, 0.1, h - 0.04)
        box_parts(top, rp, h - 0.04, h)
        x0, y0, x1, y1 = axis_rect(rp)
        plinth = {"outer": [(x0 + 0.05, y0 + 0.05), (x1 - 0.05, y0 + 0.05), (x1 - 0.05, y1 - 0.05), (x0 + 0.05, y1 - 0.05)], "holes": []}
        box_parts(body, plinth, 0.0, 0.1)
        body.build(name + "_Cabinet", MAT["cabinet"], {**props, "apt_part": "cabinet"}, c_fix)
        top.build(name + "_Top", MAT["counter"], {**props, "apt_part": "countertop"}, c_fix)
    elif k == "shower_glass":
        a = Acc()
        box_parts(a, rp, 0.0, h)
        a.build(name, MAT["glass"], props, c_fix)
    else:
        a = Acc()
        box_parts(a, rp, 0.0, h)
        a.build(name, MAT["wardrobe"] if k in ("wardrobe", "pantry_unit", "linen_storage", "deoghar", "screen") else MAT["cabinet"], props, c_fix)

# ---------------------------------------------------------------- scene metadata for the app (glTF scene extras)
meta = {
    "project": M["project"],
    "is_demo": bool(M.get("is_demo", False)),
    "source": M["source"],
    "heights_mm": HMM,
    "heights_status": M["heights_status"],
    "overall_mm": M["overall_mm"],
    "rooms": [{k: r[k] for k in ("id", "name", "polygon", "area_m2", "centroid", "bounds_m", "confidence")} for r in ROOMS],
    "openings": [{**{k: o.get(k) for k in ("id", "type", "width_mm", "sill_mm", "head_mm", "between")},
                  **({k: o[k] for k in ("rect", "hinge", "leaf") if k in o} if o["type"] in ("door", "glazed_door") else {})} for o in M["openings"]],
    "cad_furniture_layout": M.get("cad_furniture_layout", []),
    "layout_version": M.get("layout_version", 1),
    "coordinate_note": "plan metres, x east, y north, origin at plan min corner; glTF/three.js: x = x, z = -y, y up",
}
scene["apt_plan"] = json.dumps(meta)

# sanity report
import collections as _c
names = [o.name for o in bpy.data.objects]
print("objects:", len(names))
print("walls per room:", {o.name: len(o.data.polygons) for o in bpy.data.objects if o.get("apt_kind") == "wall"})
dims = [round(v, 3) for v in (max(v.co.x for o in bpy.data.objects for v in o.data.vertices),
                              max(v.co.y for o in bpy.data.objects for v in o.data.vertices),
                              max(v.co.z for o in bpy.data.objects for v in o.data.vertices))]
print("extents (m):", dims)

if BLEND:
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_extras=True, export_yup=True, export_apply=True,
                          export_materials="EXPORT", export_cameras=False, export_lights=False)
print("exported", OUT)
