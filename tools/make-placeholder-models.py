#!/usr/bin/env python3
"""Procedural placeholder GLB generator.

Creates valid glTF 2.0 binaries whose NODE NAMES match what src/engine/presets.ts declares in
metadata.sampleNodes / detectedJoints, so the engine's own joint-detection rules (wheel_fl,
Wheels_mid, PropClockwise*, steering_wheel, ...) find real targets instead of hitting a 404.
"""
import json, math, struct, os, sys

# ---------------------------------------------------------------- primitives
def box(dx=1, dy=1, dz=1):
    hx, hy, hz = dx / 2, dy / 2, dz / 2
    faces = [
        ((hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz), (-hx, -hy, -hz), (0, 0, -1)),
        ((-hx, -hy, hz), (-hx, hy, hz), (hx, hy, hz), (hx, -hy, hz), (0, 0, 1)),
        ((-hx, hy, -hz), (-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (0, 1, 0)),
        ((hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz), (-hx, -hy, -hz), (0, -1, 0)),
        ((hx, -hy, hz), (hx, hy, hz), (hx, hy, -hz), (hx, -hy, -hz), (1, 0, 0)),
        ((-hx, hy, -hz), (-hx, hy, hz), (-hx, -hy, hz), (-hx, -hy, -hz), (-1, 0, 0)),
    ]
    pos, nrm, uv, idx = [], [], [], []
    for i, (a, b, c, d, n) in enumerate(faces):
        base = i * 4
        for v in (a, b, c, d):
            pos += list(v)
            nrm += list(n)
        uv += [0, 0, 1, 0, 1, 1, 0, 1]
        idx += [base, base + 1, base + 2, base, base + 2, base + 3]
    return pos, nrm, uv, idx

def cylinder(r=0.5, h=0.4, seg=18):
    pos, nrm, uv, idx = [], [], [], []
    top, bot = h / 2, -h / 2
    for i in range(seg):
        a0, a1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
        for a in (a0, a1):
            x, z = math.cos(a) * r, math.sin(a) * r
            pos += [x, bot, z]; nrm += [math.cos(a), 0, math.sin(a)]; uv += [i / seg, 0]
            pos += [x, top, z]; nrm += [math.cos(a), 0, math.sin(a)]; uv += [i / seg, 1]
    for i in range(seg):
        b = i * 4
        idx += [b, b + 1, b + 3, b, b + 3, b + 2]
    # caps
    for y, ny in ((top, 1), (bot, -1)):
        c = len(pos) // 3
        pos += [0, y, 0]; nrm += [0, ny, 0]; uv += [0.5, 0.5]
        for i in range(seg + 1):
            a = 2 * math.pi * i / seg
            pos += [math.cos(a) * r, y, math.sin(a) * r]; nrm += [0, ny, 0]
            uv += [0.5 + math.cos(a) * 0.5, 0.5 + math.sin(a) * 0.5]
        for i in range(seg):
            idx += [c, c + 1 + i, c + 2 + i]
    return pos, nrm, uv, idx

def sphere(r=0.5, rings=10, seg=14):
    pos, nrm, uv, idx = [], [], [], []
    for i in range(rings + 1):
        phi = math.pi * i / rings
        for j in range(seg + 1):
            th = 2 * math.pi * j / seg
            x, y, z = math.sin(phi) * math.cos(th), math.cos(phi), math.sin(phi) * math.sin(th)
            pos += [x * r, y * r, z * r]; nrm += [x, y, z]; uv += [j / seg, i / rings]
    for i in range(rings):
        for j in range(seg):
            a = i * (seg + 1) + j; b = a + seg + 1
            idx += [a, b, a + 1, b, b + 1, a + 1]
    return pos, nrm, uv, idx

SHAPES = {
    "box": box(),
    "cyl": cylinder(0.5, 0.35),
    "sph": sphere(0.5),
    "blade": box(1.0, 0.02, 0.09),
    "plate": box(1.0, 0.06, 0.6),
    "slab": box(1.0, 0.18, 1.0),
}

# ---------------------------------------------------------------- glb writer
def build_glb(parts, path):
    """parts: list of dicts(name, shape, t, s, rot?, color?, alpha?)"""
    blob, views, accessors, meshes, nodes, materials, mcache = b"", [], [], [], [], [], {}

    def add_bin(data, align=4):
        nonlocal blob
        pad = (-len(blob)) % align
        blob += b"\x00" * pad
        off = len(blob)
        blob += data
        return off

    def add_view(data, target):
        off = add_bin(data)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(views) - 1

    def shape_accessors(shape):
        pos, nrm, uv, idx = SHAPES[shape]
        iv = add_view(struct.pack(f"<{len(idx)}H", *idx), 34963)
        accessors.append({"bufferView": iv, "componentType": 5123, "count": len(idx), "type": "SCALAR"})
        ia = len(accessors) - 1
        out = {"indices": ia}
        for arr, attr, comps, vtype in (
            (pos, "POSITION", 3, "VEC3"),
            (nrm, "NORMAL", 3, "VEC3"),
            (uv, "TEXCOORD_0", 2, "VEC2"),
        ):
            vv = add_view(struct.pack(f"<{len(arr)}f", *arr), 34962)
            acc = {"bufferView": vv, "componentType": 5126, "count": len(arr) // comps, "type": vtype}
            if attr == "POSITION":  # glTF 2.0 requires min/max on POSITION
                acc["min"] = [min(arr[i::3]) for i in range(3)]
                acc["max"] = [max(arr[i::3]) for i in range(3)]
            accessors.append(acc)
            out[attr] = len(accessors) - 1
        return out

    cache = {}
    for i, p in enumerate(parts):
        if p["shape"] not in cache:
            cache[p["shape"]] = shape_accessors(p["shape"])
        attrs = dict(cache[p["shape"]])
        key = (tuple(p.get("color", (0.5, 0.5, 0.5))), p.get("alpha"))
        if key not in mcache:
            mat = {"name": f"mat_{len(mcache)}",
                   "pbrMetallicRoughness": {"baseColorFactor": list(key[0]) + [key[1] or 1.0],
                                            "metallicFactor": 0.15, "roughnessFactor": 0.6}}
            if key[1] is not None:
                mat["alphaMode"] = "BLEND"
            materials.append(mat)
            mcache[key] = len(materials) - 1
        meshes.append({"name": f"{p['name']}_mesh",
                       "primitives": [{"attributes": attrs, "indices": attrs["indices"],
                                       "material": mcache[key], "mode": 4}]})
        node = {"name": p["name"], "mesh": len(meshes) - 1, "translation": list(p["t"])}
        if p.get("s"): node["scale"] = list(p["s"])
        if p.get("rot"): node["rotation"] = list(p["rot"])
        nodes.append(node)

    root_children = list(range(len(nodes)))
    nodes.append({"name": "root", "children": root_children})

    gltf = {
        "asset": {"version": "2.0", "generator": "ufuq-procedural-placeholder"},
        "scene": 0,
        "scenes": [{"nodes": [len(nodes) - 1]}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(blob)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b"\x20" * ((-len(js)) % 4)
    bb = blob + b"\x00" * ((-len(blob)) % 4)
    total = 12 + 8 + len(js) + 8 + len(bb)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(bb), 0x004E4942)); f.write(bb)

# ---------------------------------------------------------------- part layout
def rot_x(): return (math.sqrt(0.5), 0.0, 0.0, math.sqrt(0.5))  # 90 deg about X
def rot_z(): return (0.0, 0.0, math.sqrt(0.5), math.sqrt(0.5))  # 90 deg about Z

COL = {
    "body": (0.42, 0.45, 0.50), "glass": (0.35, 0.75, 0.90, 0.45), "dark": (0.10, 0.11, 0.13),
    "accent": (0.96, 0.62, 0.04), "cyan": (0.13, 0.83, 0.93), "skin": (0.65, 0.52, 0.42),
}

def parts_for(asset):
    S = asset["sizeM"]
    names = asset["names"]
    cat = asset["category"]
    out = []
    placed_wheels = 0

    def color_for(n):
        l = n.lower()
        if any(k in l for k in ("glass", "lens", "visor")): return COL["glass"], 0.45
        if "wheel" in l or l.startswith("wheels"): return COL["dark"], None
        if "prop" in l: return COL["cyan"], None
        if any(k in l for k in ("head", "hand", "palm", "eye", "helmet")): return COL["skin"], None
        if "steering" in l or "brake" in l: return COL["accent"], None
        if any(k in l for k in ("torso", "hips", "shoulder", "arm")): return COL["body"], None
        return (COL["body"] if cat in ("vehicle", "aircraft", "robot") else COL["accent"]), None

    for idx, n in enumerate(names):
        l = n.lower()
        col, alpha = color_for(n)
        col = tuple(list(col)[:3])
        if "wheel" in l or l.startswith("wheels"):
            r = 0.16 * S if cat == "vehicle" else 0.1 * S
            corner = placed_wheels % 4
            x = (0.32 if corner in (0, 1) else -0.32) * S
            z = (0.33 if corner < 2 else -0.33) * S
            out.append(dict(name=n, shape="cyl", t=(x, r, z), s=(r * 2, r * 0.55, r * 2),
                            rot=rot_z(), color=col, alpha=alpha))
            placed_wheels += 1
        elif "prop" in l or l.startswith("prop"):
            arm = (0.22 if idx % 2 == 0 else -0.22) * S
            fore = (0.26 if idx < 3 else -0.26) * S
            out.append(dict(name=n, shape="blade", t=(arm, 0.42 * S, fore),
                            s=(0.55 * S, 1, 0.55 * S), rot=(0, math.sin(math.pi / 8), 0, math.cos(math.pi / 8)),
                            color=col, alpha=alpha))
        elif any(k in l for k in ("head", "helmet", "eye")):
            out.append(dict(name=n, shape="sph", t=(0, 0.80 * S, 0), s=(0.26 * S, 0.26 * S, 0.26 * S),
                            color=col, alpha=alpha))
        elif any(k in l for k in ("glass", "lens", "visor")):
            out.append(dict(name=n, shape="plate", t=(0, 0.55 * S, 0.30 * S), s=(0.4 * S, 0.18 * S, 0.05 * S),
                            color=col, alpha=alpha))
        elif "steering" in l:
            out.append(dict(name=n, shape="cyl", t=(0.12 * S, 0.5 * S, 0.1 * S), s=(0.12 * S, 0.02 * S, 0.12 * S),
                            rot=rot_x(), color=col, alpha=alpha))
        elif any(k in l for k in ("hand", "palm", "shoulder", "arm", "mixamorig")):
            side = 0.22 * S if (".l" in l or "left" in l) else -0.22 * S
            out.append(dict(name=n, shape="box", t=(side, 0.45 * S, 0), s=(0.1 * S, 0.45 * S, 0.1 * S),
                            color=col, alpha=alpha))
        elif any(k in l for k in ("torso", "body", "hips", "vehicle", "truck", "air", "root", "armature")):
            h = (0.55 if cat in ("character", "robot") else 0.35) * S
            w = (0.42 if cat in ("character", "robot") else 0.62) * S
            d = (0.28 if cat in ("character", "robot") else 0.30) * S
            out.append(dict(name=n, shape="box", t=(0, h / 2 if cat in ("character", "robot") else h / 2, 0),
                            s=(w, h, d), color=col, alpha=alpha))
        else:
            out.append(dict(name=n, shape="slab", t=(0, 0.08 * S, 0), s=(0.7 * S, 0.16 * S, 0.7 * S),
                            color=col, alpha=alpha))
    return out

assets = json.load(open("/tmp/assets.json"))
os.makedirs("public/models", exist_ok=True)
for a in assets:
    fname = os.path.basename(a["modelUrl"])
    build_glb(parts_for(a), os.path.join("public/models", fname))
    print(f"  wrote public/models/{fname:22s} nodes={len(parts_for(a))} size={os.path.getsize(os.path.join('public/models', fname))}B")
print("done:", len(assets), "models")
