"""Generate a FICTIONAL demo 3BHK plan (plan_model.json schema) for the public demo build.

Every dimension here is invented for demonstration, and the output is flagged with
"is_demo": true so the app always shows a DEMO banner for it.

Run: .venv\\Scripts\\python.exe -I tools\\cad\\make_demo_plan.py public/models/demo_plan_model.json
"""
import json
import sys

from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

T = 0.15  # wall thickness (m)
HT = T / 2

ROOMS = {
    "balcony": ("Balcony", box(0, -1.5, 4, 0)),
    "living_dining": ("Living / Dining", unary_union([box(0, 0, 6.5, 4.6), box(4, 4.6, 12, 5.8)])),
    "kitchen": ("Kitchen", box(6.5, 0, 9.5, 4.6)),
    "utility": ("Utility", box(9.5, 0, 12, 2.4)),
    "common_bath": ("Common Bathroom", box(9.5, 2.4, 12, 4.6)),
    "bedroom_1": ("Bedroom 1", box(0, 4.6, 4, 9)),
    "bedroom_2": ("Bedroom 2", box(4, 5.8, 8, 9)),
    "master_bedroom": ("Master Bedroom", box(8, 5.8, 12, 9).difference(box(10.4, 7.2, 12, 9))),
    "ensuite": ("Ensuite Bathroom", box(10.4, 7.2, 12, 9)),
}

# (id, type, orientation, line coordinate, centre along line, width, swing side (+1/-1) for doors)
OPENINGS = [
    ("door_1", "door", "v", 12.0, 5.2, 1.0, -1),
    ("door_2", "door", "h", 4.6, 3.0, 0.9, +1),
    ("door_3", "door", "h", 5.8, 5.0, 0.9, +1),
    ("door_4", "door", "h", 5.8, 9.0, 0.9, +1),
    ("door_5", "door", "h", 4.6, 10.8, 0.8, -1),
    ("door_6", "door", "v", 9.5, 1.2, 0.8, +1),
    ("door_7", "door", "v", 10.4, 7.7, 0.8, +1),
    ("pass_1", "passage", "v", 6.5, 2.8, 1.2, 0),
    ("win_1", "glazed_door", "h", 0.0, 2.0, 2.0, 0),
    ("win_2", "balcony_edge", "h", -1.5, 2.0, 3.85, 0),
    ("win_3", "window", "h", 0.0, 5.0, 1.5, 0),
    ("win_4", "window", "h", 0.0, 8.0, 1.2, 0),
    ("win_5", "window", "v", 0.0, 6.8, 1.5, 0),
    ("win_6", "window", "h", 9.0, 6.0, 1.5, 0),
    ("win_7", "window", "h", 9.0, 9.2, 1.5, 0),
    ("win_8", "window", "v", 12.0, 6.5, 1.0, 0),
    ("win_9", "window", "h", 0.0, 10.7, 0.9, 0),
    ("win_10", "ventilator", "v", 12.0, 3.5, 0.6, 0),
    ("win_11", "ventilator", "h", 9.0, 11.2, 0.6, 0),
]
HEIGHTS = {"floor_to_ceiling": 2850, "door_head": 2100, "window_sill": 900, "window_head": 2100, "ventilator_sill": 1500,
           "ventilator_head": 2100, "glazed_door_head": 2100, "balcony_parapet": 1050, "wardrobe": 2100,
           "kitchen_counter": 850, "base_unit": 850, "shoe_rack": 450, "vanity": 820, "shower_glass": 2000, "ledge": 1000}
SILL_HEAD = {"door": (0, 2100), "passage": (0, 2100), "glazed_door": (0, 2100), "balcony_edge": (0, 1050),
             "window": (900, 2100), "ventilator": (1500, 2100)}


def poly_out(p):
    r = lambda cs: [[round(x, 4), round(y, 4)] for x, y in list(cs)[:-1]]
    return {"outer": r(p.exterior.coords), "holes": [r(i.coords) for i in p.interiors]}


def rect_out(p):
    x0, y0, x1, y1 = p.bounds
    return {"min": [round(x0, 4), round(y0, 4)], "max": [round(x1, 4), round(y1, 4)]}


lines = unary_union([poly.boundary for _, poly in ROOMS.values()])
walls_full = lines.buffer(HT, cap_style=2, join_style=2)

openings, cut = [], []
for oid, typ, ori, c, mid, w, swing in OPENINGS:
    a, b = mid - w / 2, mid + w / 2
    rect = box(a, c - HT, b, c + HT) if ori == "h" else box(c - HT, a, c + HT, b)
    cut.append(rect)
    sill, head = SILL_HEAD[typ]
    o = {"id": oid, "type": typ, "rect": poly_out(rect), "width_mm": round(w * 1000), "sill_mm": sill, "head_mm": head,
         "source": "DEMO - invented"}
    if typ == "door":
        e = c + swing * HT
        leaf = box(a, min(e, e + swing * w), a + 0.04, max(e, e + swing * w)) if ori == "h" else box(min(e, e + swing * w), a, max(e, e + swing * w), a + 0.04)
        o["leaf"] = poly_out(leaf)
        o["hinge"] = [a, c] if ori == "h" else [c, a]
    openings.append(o)

walls = walls_full.difference(unary_union(cut))
room_polys = {rid: poly.buffer(-HT, join_style=2) for rid, (_, poly) in ROOMS.items()}
for o in openings:
    r = Polygon(o["rect"]["outer"])
    o["between"] = [rid for rid, p in room_polys.items() if p.distance(r) < 0.05] or ["exterior"]
    if len(o["between"]) == 1:
        o["between"].append("exterior")

FIXTURES = [
    ("kitchen_counter", "kitchen", box(6.5 + HT, HT, 9.5 - HT, 0.6 + HT)),
    ("kitchen_counter", "kitchen", box(9.5 - HT - 0.6, 0.6 + HT, 9.5 - HT, 3.2)),
    ("wardrobe", "bedroom_1", box(HT, 9 - HT - 0.6, 2.0, 9 - HT)),
    ("wardrobe", "bedroom_2", box(4 + HT, 9 - HT - 0.6, 6.0, 9 - HT)),
    ("wardrobe", "master_bedroom", box(8 + HT, 9 - HT - 0.6, 10.2, 9 - HT)),
    ("shower_glass", "ensuite", box(11.0, 7.2 + HT, 11.012, 8.2)),
    ("shower_glass", "common_bath", box(10.9, 2.4 + HT, 10.912, 3.4)),
]
LAYOUT = [
    ("sofa_set_l", box(0.8, 2.2, 3.6, 4.2), 0), ("dining_set_6", box(3.6, 0.8, 5.6, 1.9), 0),
    ("bed_king", box(8.4, 6.4, 10.4, 8.4), 0), ("bed_queen", box(0.6, 5.6, 2.2, 7.6), 0),
    ("bed_queen", box(5.6, 6.2, 7.2, 8.2), 0),
]

model = {
    "project": "Demo Apartment (fictional - not the client's flat)",
    "is_demo": True,
    "source": {"file": "generated by tools/cad/make_demo_plan.py", "format": "synthetic demo", "units": "metres"},
    "origin_mm": [0, 0],
    "heights_mm": HEIGHTS,
    "heights_status": "DEMO - invented values",
    "walls": [poly_out(g) for g in getattr(walls, "geoms", [walls])],
    "stub_walls": [],
    "ledges": [],
    "excluded_wall_hatch": [],
    "virtual_dividers": [],
    "openings": openings,
    "rooms": [{"id": rid, "name": ROOMS[rid][0], "polygon": poly_out(p), "area_m2": round(p.area, 2),
               "centroid": [round(p.centroid.x, 3), round(p.centroid.y, 3)], "bounds_m": rect_out(p), "cad_labels": [],
               "confidence": "DEMO - invented"} for rid, p in room_polys.items()],
    "fixtures": [{"kind": k, "label": None, "room": r, "rect": rect_out(p), "source": "DEMO - invented"} for k, r, p in FIXTURES],
    "cad_furniture_layout": [{"item": i, "block": "demo", "rect": rect_out(p), "cad_rotation_deg": rot} for i, p, rot in LAYOUT],
    "overall_mm": [round((walls.bounds[2] - walls.bounds[0]) * 1000), round((walls.bounds[3] - walls.bounds[1]) * 1000)],
}
# shift so the plan min corner is the origin, like the CAD pipeline
ox, oy = walls.bounds[0], walls.bounds[1]


def shift(o):
    if isinstance(o, dict):
        return {k: (shift(v) if k not in ("width_mm", "sill_mm", "head_mm", "area_m2", "overall_mm", "heights_mm", "origin_mm", "cad_rotation_deg") else v) for k, v in o.items()}
    if isinstance(o, list):
        if len(o) == 2 and all(isinstance(v, (int, float)) for v in o):
            return [round(o[0] - ox, 4), round(o[1] - oy, 4)]
        return [shift(v) for v in o]
    return o


model = shift(model)
with open(sys.argv[1], "w", encoding="utf-8") as fh:
    json.dump(model, fh, indent=1)
print("demo rooms:", [(r["id"], r["area_m2"]) for r in model["rooms"]], "overall", model["overall_mm"])
