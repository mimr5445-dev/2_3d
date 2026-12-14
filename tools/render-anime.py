#!/usr/bin/env python3
"""CPU proof-renderer that mirrors src/engine/animeLook.ts rule-for-rule.

The sandbox has no browser/GL, so this is how I look at the import. It is deliberately a
*port* of the engine path, not an independent artistic take, so what you see here matches
what the live preview will draw:
  · same cel ramp formula as createCelGradientMap()
  · same skeletal zone rules as zoneFromBone()/zoneFromHeight()
  · same ANIME_PALETTE_DEFAULT colours
  · same root-motion cancellation as animation.rootMotion === "inPlace"
  · silhouette + crease lineart (the engine gets this from the inverted ink hull)

Usage: python3 tools/render-anime.py <model.glb> <outprefix> [frames] [w] [h] [gif]
"""
import json
import math
import struct
import sys
import zlib
import os

# ── palette mirrored from src/engine/animeLook.ts ANIME_PALETTE_DEFAULT ──────────
PALETTE = {
    "hair": (0x2B, 0x2F, 0x45),
    "skin": (0xF3, 0xC9, 0xA4),
    "garment": (0xEE, 0xF3, 0xFB),
    "garmentShade": (0x8E, 0xA3, 0xC4),
    "gear": (0x27, 0x2F, 0x44),
    "accent": (0x5F, 0xD8, 0xF0),
    "line": (0x10, 0x14, 0x1F),
}
CELBANDS = 3
RIM = (0x7F, 0xB2, 0xFF)       # createAnimeLightRig rim colour
KEY = (0xFF, 0xF4, 0xE0)       # key light colour
SKY_TOP = (0x1D, 0x2A, 0x4F)   # twilight grade
SKY_BOT = (0xE8, 0x9A, 0x7A)
PETAL = (0xFF, 0xC7, 0xDD)


def read_glb(path):
    data = open(path, "rb").read()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2, "not a GLB v2"
    off, js, blob = 12, None, None
    while off < len(data):
        clen, ctype = struct.unpack_from("<II", data, off)
        off += 8
        chunk = data[off:off + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk.rstrip(b"\x20").decode("utf-8"))
        elif ctype == 0x004E4942:
            blob = chunk
        off += clen
    return js, blob


COMP = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
FMT = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def acc(doc, blob, i):
    a = doc["accessors"][i]
    bv = doc["bufferViews"][a["bufferView"]]
    n = NC[a["type"]]
    esize = COMP[a["componentType"]] * n
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    step = bv.get("byteStride") or esize
    fmt = f"<{n}{FMT[a['componentType']]}"
    return [list(struct.unpack_from(fmt, blob, start + k * step)) for k in range(a["count"])], a


# ── mat4 (column-major, same convention as glTF/three) ──────────────────────────
def ident():
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]


def mul(a, b):
    r = [0.0] * 16
    for c in range(4):
        for w in range(4):
            r[c * 4 + w] = sum(a[k * 4 + w] * b[c * 4 + k] for k in range(4))
    return r


def compose(t, r, s):
    x, y, z, w = r
    xx, yy, zz, xy, xz, yz = x * x, y * y, z * z, x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    sx, sy, sz = s
    return [
        (1 - 2 * (yy + zz)) * sx, (2 * (xy + wz)) * sx, (2 * (xz - wy)) * sx, 0,
        (2 * (xy - wz)) * sy, (1 - 2 * (xx + zz)) * sy, (2 * (yz + wx)) * sy, 0,
        (2 * (xz + wy)) * sz, (2 * (yz - wx)) * sz, (1 - 2 * (xx + yy)) * sz, 0,
        t[0], t[1], t[2], 1,
    ]


def xf(m, v):
    return [m[0]*v[0] + m[4]*v[1] + m[8]*v[2] + m[12],
            m[1]*v[0] + m[5]*v[1] + m[9]*v[2] + m[13],
            m[2]*v[0] + m[6]*v[1] + m[10]*v[2] + m[14]]


def xf_dir(m, v):
    return [m[0]*v[0] + m[4]*v[1] + m[8]*v[2],
            m[1]*v[0] + m[5]*v[1] + m[9]*v[2],
            m[2]*v[0] + m[6]*v[1] + m[10]*v[2]]


def inv_affine(m):
    """Inverse of an affine matrix (R^T, -R^T t) — enough for bone frames."""
    r = [[m[0], m[4], m[8]], [m[1], m[5], m[9]], [m[2], m[6], m[10]]]
    t = [m[12], m[13], m[14]]
    out = [0.0] * 16
    for c in range(3):
        for rr in range(3):
            out[c * 4 + rr] = r[rr][c]
    for rr in range(3):
        out[12 + rr] = -sum(r[cc][rr] * t[cc] for cc in range(3))
    out[15] = 1.0
    return out


def nlerp(a, b, f):
    if sum(x * y for x, y in zip(a, b)) < 0:
        b = [-x for x in b]
    r = [a[i] + (b[i] - a[i]) * f for i in range(4)]
    n = math.sqrt(sum(x * x for x in r)) or 1.0
    return [x / n for x in r]


# ── zone rules ported from animeLook.ts ─────────────────────────────────────────
def zone_from_bone(name, rel):
    n = name.lower()
    if any(k in n for k in ("hand", "finger", "wrist")):
        return "gear"
    if any(k in n for k in ("foot", "toe", "ankle")):
        return "gear"
    if any(k in n for k in ("head", "skull", "jaw")):
        return "hair" if rel > 0.88 else "skin"
    if n == "top":
        return "hair"
    if any(k in n for k in ("neck", "collar")):
        return "skin"
    if "shoulder" in n:
        return "garment"
    if any(k in n for k in ("thigh", "calf", "knee", "leg")):
        return "garmentShade"
    if any(k in n for k in ("arm", "elbow", "twist")):
        return "garmentShade"
    if any(k in n for k in ("chest", "waist", "spine", "hip", "pelvis", "torso", "breast")):
        return "garment"
    return None


def zone_from_height(rel):
    if rel > 0.9:
        return "hair"
    if rel > 0.78:
        return "skin"
    if rel > 0.46:
        return "garment"
    if rel > 0.24:
        return "garmentShade"
    return "gear"


def cel_ramp(bands):
    """Same ramp values as createCelGradientMap()."""
    return [0.42 + 0.58 * math.pow(i / (bands - 1), 0.85) for i in range(bands)]


def main():
    src = sys.argv[1]
    prefix = sys.argv[2]
    frames = int(sys.argv[3]) if len(sys.argv) > 3 else 8
    W = int(sys.argv[4]) if len(sys.argv) > 4 else 360
    H = int(sys.argv[5]) if len(sys.argv) > 5 else 450
    want_gif = (sys.argv[6] == "gif") if len(sys.argv) > 6 else True

    doc, blob = read_glb(src)
    prim = doc["meshes"][0]["primitives"][0]
    pos, _ = acc(doc, blob, prim["attributes"]["POSITION"])
    nrm, _ = acc(doc, blob, prim["attributes"]["NORMAL"])
    jn, _ = acc(doc, blob, prim["attributes"]["JOINTS_0"])
    wt, _ = acc(doc, blob, prim["attributes"]["WEIGHTS_0"])
    raw, _ = acc(doc, blob, prim["indices"])
    tris = [int(v[0]) for v in raw]

    nodes = doc["nodes"]
    skin = doc["skins"][0]
    jnodes = skin["joints"]
    jnames = [nodes[j].get("name", "") for j in jnodes]
    ibm, _ = acc(doc, blob, skin["inverseBindMatrices"])
    parents = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}

    anim = doc["animations"][0]
    cache = {}
    for s in anim["samplers"]:
        cache[s["input"]] = acc(doc, blob, s["input"])[0]
        cache[s["output"]] = acc(doc, blob, s["output"])[0]

    def depth(i):
        d, guard = 0, 0
        while i in parents and guard < 64:
            i = parents[i]
            d += 1
            guard += 1
        return d

    order = sorted(range(len(nodes)), key=depth)
    mesh_node = next(i for i, n in enumerate(nodes) if "mesh" in n)
    hip_local = jnames.index("hip") if "hip" in jnames else 0

    # bind-pose bbox for the zone thresholds (engine uses the geometry box, not the scene box)
    ys = [p[1] for p in pos]
    min_y, max_y = min(ys), max(ys)
    span_y = max(0.0001, max_y - min_y)
    ramp = cel_ramp(CELBANDS)

    # static colours: computed once from the bind pose, exactly like the engine's
    # BufferAttribute that is authored at import and never recomputed.
    vcol = []
    counts = {}
    for i in range(len(pos)):
        rel = min(1.0, max(0.0, (pos[i][1] - min_y) / span_y))
        z = None
        bw, bn = -1.0, ""
        for k in range(4):
            w = wt[i][k]
            if w > bw:
                bw, bn = w, jnames[int(jn[i][k])]
        if bw > 0.25:
            z = zone_from_bone(bn, rel)
        if z is None:
            z = zone_from_height(rel)
        if rel > 0.94:
            z = "hair"
        if rel < 0.06:
            z = "gear"
        vcol.append(z)
        counts[z] = counts.get(z, 0) + 1
    print("zones:", counts)

    edge_faces = {}
    for f in range(0, len(tris), 3):
        for e in ((tris[f], tris[f+1]), (tris[f+1], tris[f+2]), (tris[f+2], tris[f])):
            edge_faces.setdefault((min(e), max(e)), []).append(f)

    kd = (-0.42, 0.70, 0.58)
    kn = math.sqrt(sum(x * x for x in kd))
    kd = [x / kn for x in kd]
    rd = (0.35, 0.30, -0.88)
    rn = math.sqrt(sum(x * x for x in rd))
    rd = [x / rn for x in rd]

    def pose(t):
        over = {}
        for ch in anim["channels"]:
            ni, path = ch["target"]["node"], ch["target"]["path"]
            s = anim["samplers"][ch["sampler"]]
            times, vals = cache[s["input"]], cache[s["output"]]
            if t <= times[0][0]:
                v = vals[0]
            elif t >= times[-1][0]:
                v = vals[-1]
            else:
                lo, hi = 0, len(times) - 1
                while hi - lo > 1:
                    mid = (lo + hi) // 2
                    if times[mid][0] <= t:
                        lo = mid
                    else:
                        hi = mid
                t0, t1 = times[lo][0], times[hi][0]
                f = (t - t0) / (t1 - t0) if t1 > t0 else 0
                if path == "rotation":
                    v = nlerp(vals[lo], vals[hi], f)
                else:
                    v = [vals[lo][i] + (vals[hi][i] - vals[lo][i]) * f
                         for i in range(len(vals[lo]))]
            over.setdefault(ni, {})[path] = v
        world = {}
        for i in order:
            n = nodes[i]
            o = over.get(i, {})
            loc = compose(o.get("translation", n.get("translation", [0, 0, 0])),
                          o.get("rotation", n.get("rotation", [0, 0, 0, 1])),
                          o.get("scale", n.get("scale", [1, 1, 1])))
            world[i] = loc if i not in parents else mul(world[parents[i]], loc)
        return [mul(world[jnodes[k]], ibm[k]) for k in range(len(jnodes))], world

    def skin_raw(t):
        """Skinned world-space verts (before any normalisation), plus the hip's world offset."""
        bm, world = pose(t)
        mw = world[mesh_node]
        hip = world[jnodes[hip_local]]
        out = []
        for i in range(len(pos)):
            v = pos[i]
            n = nrm[i]
            x = y = z = 0.0
            nx = ny = nz = 0.0
            for k in range(4):
                w = wt[i][k]
                if w <= 0:
                    continue
                m = bm[int(jn[i][k])]
                p = xf(m, v)
                d = xf_dir(m, n)
                x, y, z = x + p[0]*w, y + p[1]*w, z + p[2]*w
                nx, ny, nz = nx + d[0]*w, ny + d[1]*w, nz + d[2]*w
            pw = xf(mw, [x, y, z])
            ln = math.sqrt(nx*nx + ny*ny + nz*nz) or 1.0
            out.append((pw[0], pw[1], pw[2], nx/ln, ny/ln, nz/ln))
        # hip world position, taken through the mesh node like every other vertex
        hw = xf(mw, [hip[12], hip[13], hip[14]])
        return out, (hw[0], hw[2]), bm

    # Mirror spawnEntity exactly: re-centre on the *first animation frame's* bounds (that is
    # what Box3.setFromObject sees once the clip has been evaluated), remember the hip there,
    # then subtract the hip's horizontal travel so the actor stays parked at the origin.
    V0, HIP0_RAW, _W0 = skin_raw(0.0)
    _xs = [v[0] for v in V0]
    _ys = [v[1] for v in V0]
    _zs = [v[2] for v in V0]
    NORM = (-(min(_xs) + max(_xs)) / 2, -min(_ys), -(min(_zs) + max(_zs)) / 2)
    HIP0 = (HIP0_RAW[0] + NORM[0], HIP0_RAW[1] + NORM[2])
    print(f"normalisation offset (bind-frame): {NORM[0]:.2f}, {NORM[1]:.2f}, {NORM[2]:.2f}  hip0=({HIP0[0]:.2f}, {HIP0[1]:.2f})")

    def skin(t, in_place=True):
        raw, hip, bm = skin_raw(t)
        # engine inPlace: cancel the hip bone's horizontal travel, keep the vertical bob
        hx, hz = (hip[0] - HIP0[0], hip[1] - HIP0[1]) if in_place else (0.0, 0.0)
        head = bm[FACE["bone"]] if FACE else None
        return ([(v[0] + NORM[0] - hx, v[1] + NORM[1], v[2] + NORM[2] - hz, v[3], v[4], v[5]) for v in raw],
                head, (hx, hz))

    def blend(base, tint, amt):
        return tuple(int(round(b + (t - b) * amt)) for b, t in zip(base, tint))

    # ── anime eyes: derived once from the rig, then welded to the head bone ──────────
    # The file carries zero textures, so the face would render as one blank patch.
    # Everything needed is already here: which vertices are skin (face) vs hair, and the
    # head bone's frame. face - hair gives the viewing direction; the head bone's animated
    # matrix then carries the eyes through the whole performance.
    def build_face():
        head_i = None
        for k, nm in enumerate(jnames):
            if nm.lower() in ("head", "skull"):
                head_i = k
                break
        if head_i is None:
            return None
        # Group vertices by their dominant bone. Left/right limb centroids give the
        # shoulder line; head-minus-hip gives the body axis. Their cross product is the
        # true facing direction — unlike a hair-vs-skin centroid trick, it cannot be fooled
        # by a heavy fringe covering the forehead (which is exactly what this model has).
        groups = {}
        for i in range(len(pos)):
            bw, bn = -1.0, ""
            for k in range(4):
                if wt[i][k] > bw:
                    bw, bn = wt[i][k], jnames[int(jn[i][k])]
            if bw < 0.4:
                continue
            groups.setdefault(bn.lower(), []).append(pos[i])

        def centroid(prefixes):
            pts = []
            for key, v in groups.items():
                if any(key.startswith(p) or p in key for p in prefixes):
                    pts += v
            if len(pts) < 30:
                return None
            return [sum(p[a] for p in pts) / len(pts) for a in range(3)]

        leftC = centroid(["leftshoulder", "leftupperarm", "leftforearm", "lefthand"])
        rightC = centroid(["rightshoulder", "rightupperarm", "rightforearm", "righthand"])
        headPts = centroid(["head", "top", "neck"])
        hipPts = centroid(["hip", "waist"])
        if not (leftC and rightC and headPts and hipPts):
            return None
        centre = headPts
        side = [leftC[a] - rightC[a] for a in range(3)]
        sl0 = math.sqrt(sum(x * x for x in side)) or 1.0
        side = [x / sl0 for x in side]
        upv = [headPts[a] - hipPts[a] for a in range(3)]
        ul = math.sqrt(sum(x * x for x in upv)) or 1.0
        upv = [x / ul for x in upv]
        fwdv = [side[1] * upv[2] - side[2] * upv[1],
                side[2] * upv[0] - side[0] * upv[2],
                side[0] * upv[1] - side[1] * upv[0]]
        fl = math.sqrt(sum(x * x for x in fwdv))
        if fl < 1e-4:
            return None
        fwdv = [x / fl for x in fwdv]
        fpts = groups.get("head", []) + groups.get("top", []) + groups.get("neck", [])
        hpts = fpts
        side = [fwdv[1] * upv[2] - fwdv[2] * upv[1], fwdv[2] * upv[0] - fwdv[0] * upv[2], fwdv[0] * upv[1] - fwdv[1] * upv[0]]
        sl = math.sqrt(sum(x * x for x in side)) or 1.0
        side = [x / sl for x in side]
        # how far the face surface sits along the viewing axis → put the eyes just in front
        proj = [sum((fpts[i][a] - centre[a]) * fwdv[a] for a in range(3)) for i in range(len(fpts))]
        depth = max(proj)
        vspan = [sum((fpts[i][a] - centre[a]) * side[a] for a in range(3)) for i in range(len(fpts))]
        half_width = (max(vspan) - min(vspan)) / 2
        head_h = max(p[1] for p in fpts + hpts) - min(p[1] for p in fpts + hpts)
        # proportions for a 1.75 m anime head (~0.31 m tall): big but not goggle-sized
        eye_w = head_h * 0.105
        eye_h = head_h * 0.15
        spacing = half_width * 0.34
        drop = head_h * 0.205
        # NOTE: keep these in mesh space. The vertices are moved by the skin matrix
        # (worldNode * inverseBindMatrix), so the eyes must ride the same matrix —
        # using the raw node frame instead offsets them by the clip's 17 m root motion.
        # Sample the actual surface depth in a window around each eye: the face is not a
        # sphere, so one shared depth leaves the discs floating in front of the cheek.
        band = head_h * 0.12

        def eye_depth(sgn):
            tgt = spacing * sgn
            best, seen = -1e9, 0
            for q in fpts:
                dv = [q[a] - centre[a] for a in range(3)]
                lat = sum(dv[a] * side[a] for a in range(3))
                if abs(lat - tgt) > band:
                    continue
                vert = sum(dv[a] * upv[a] for a in range(3))
                if vert > band or vert < -head_h * 0.55:
                    continue
                best = max(best, sum(dv[a] * fwdv[a] for a in range(3)))
                seen += 1
            return best + head_h * 0.012 if seen else depth * 0.6

        eyes = []
        for sgn in (-1, 1):
            d_eye = eye_depth(sgn)
            c = [centre[a] + fwdv[a] * d_eye + side[a] * spacing * sgn - upv[a] * drop
                 for a in range(3)]
            eyes.append({
                "c": c,
                "u": [side[a] * eye_w for a in range(3)],
                "v": [-upv[a] * eye_h for a in range(3)],
                "n": fwdv,
                "side": side,
                "sgn": sgn,
            })
        return {"bone": head_i, "eyes": eyes, "head": centre, "head_h": head_h,
                "diag": {"faceN": len(fpts), "hairN": len(hpts), "fwd": [round(x, 2) for x in fwdv],
                         "depth": round(depth, 3), "halfW": round(half_width, 3), "headH": round(head_h, 3)}}

    def bind_world():
        w = {}
        for i in order:
            n = nodes[i]
            loc = compose(n.get("translation", [0, 0, 0]), n.get("rotation", [0, 0, 0, 1]),
                          n.get("scale", [1, 1, 1]))
            w[i] = loc if i not in parents else mul(w[parents[i]], loc)
        return w

    FACE = build_face()
    if FACE:
        print("face rig:", json.dumps(FACE["diag"]))

    def render(t, shot=None):
        verts, head, (mx, mz) = skin(t)
        xs = [v[0] for v in verts]
        ysv = [v[1] for v in verts]
        zs = [v[2] for v in verts]
        cx = (min(xs) + max(xs)) / 2
        cy = (min(ysv) + max(ysv)) / 2
        cz = (min(zs) + max(zs)) / 2
        span = max(max(xs) - min(xs), max(ysv) - min(ysv), max(zs) - min(zs))
        if shot:
            # the scenario's authored camera, straight out of output/shots.json
            eye = [float(v) for v in shot["position"]]
            cx, cy, cz = [float(v) for v in shot["target"]]
            fov = math.radians(float(shot["fov"]))
        else:
            # frame the whole body with margin: visible height at depth z is 2*z*tan(fov/2),
            # so dist must exceed span / (2*tan(fov/2)) or the crown gets cropped.
            fov = math.radians(34)
            dist = span * 2.15
            az, el = math.radians(30), math.radians(7)
            eye = [cx + dist * math.cos(el) * math.sin(az), cy + span * 0.04, cz + dist * math.cos(el) * math.cos(az)]
        fwd = [cx - eye[0], cy - eye[1], cz - eye[2]]
        fn = math.sqrt(sum(x * x for x in fwd))
        fwd = [x / fn for x in fwd]
        up = [0, 1, 0]
        rt = [fwd[1]*up[2] - fwd[2]*up[1], fwd[2]*up[0] - fwd[0]*up[2], fwd[0]*up[1] - fwd[1]*up[0]]
        rn2 = math.sqrt(sum(x * x for x in rt)) or 1
        rt = [x / rn2 for x in rt]
        upv = [rt[1]*fwd[2] - rt[2]*fwd[1], rt[2]*fwd[0] - rt[0]*fwd[2], rt[0]*fwd[1] - rt[1]*fwd[0]]
        f = 1 / math.tan(fov / 2)
        aspect = W / H
        proj = []
        for v in verts:
            vx, vy, vz = v[0] - eye[0], v[1] - eye[1], v[2] - eye[2]
            camz = vx*fwd[0] + vy*fwd[1] + vz*fwd[2]
            if camz <= 0.01:
                proj.append(None)
                continue
            camx = vx*rt[0] + vy*rt[1] + vz*rt[2]
            camy = vx*upv[0] + vy*upv[1] + vz*upv[2]
            proj.append(((camx * f / aspect / camz * 0.5 + 0.5) * W,
                         (1 - (camy * f / camz * 0.5 + 0.5)) * H, camz))

        buf = [(0, 0, 0)] * (W * H)
        zb = [1e9] * (W * H)
        # graded sky backdrop
        for y in range(H):
            u = y / (H - 1)
            col = blend(SKY_TOP, SKY_BOT, math.pow(u, 2.2) * 0.75)
            for x in range(W):
                buf[y * W + x] = col

        def put(px, py, d, col):
            if 0 <= px < W and 0 <= py < H and d < zb[py * W + px]:
                zb[py * W + px] = d
                buf[py * W + px] = col

        facing = {}
        for fi in range(0, len(tris), 3):
            a, b, c = tris[fi], tris[fi+1], tris[fi+2]
            va, vb, vc = verts[a], verts[b], verts[c]
            e1 = [vb[0]-va[0], vb[1]-va[1], vb[2]-va[2]]
            e2 = [vc[0]-va[0], vc[1]-va[1], vc[2]-va[2]]
            n = [e1[1]*e2[2] - e1[2]*e2[1], e1[2]*e2[0] - e1[0]*e2[2], e1[0]*e2[1] - e1[1]*e2[0]]
            ln = math.sqrt(sum(x*x for x in n)) or 1
            facing[fi] = (n[0]/ln, n[1]/ln, n[2]/ln)

        for fi in range(0, len(tris), 3):
            a, b, c = tris[fi], tris[fi+1], tris[fi+2]
            pa, pb, pc = proj[a], proj[b], proj[c]
            if not (pa and pb and pc):
                continue
            ax, ay, _ = pa
            bx, by, _ = pb
            cx2, cy2, _ = pc
            area = (bx-ax)*(cy2-ay) - (by-ay)*(cx2-ax)
            if area == 0:
                continue
            n = facing[fi]
            # double-sided fill (material.doubleSided = true): flip the normal toward the eye
            viewdot = -(n[0]*fwd[0] + n[1]*fwd[1] + n[2]*fwd[2])
            sgn = 1.0 if viewdot >= 0 else -1.0
            nx, ny, nz = n[0]*sgn, n[1]*sgn, n[2]*sgn
            nd = max(0.0, min(1.0, (nx*kd[0] + ny*kd[1] + nz*kd[2])))
            band = min(CELBANDS - 1, int(nd * CELBANDS))
            base = PALETTE[vcol[a]]
            col = blend(base, (255, 255, 255), 0)
            lum = ramp[band]
            col = blend((10, 12, 20), base, lum)
            rim = max(0.0, nx*rd[0] + ny*rd[1] + nz*rd[2]) * max(0.0, 0.6 - viewdot * 0.5) * 2.2
            col = blend(col, RIM, min(0.75, rim))
            hot = max(0.0, nd - 0.72) * 2.0
            col = blend(col, KEY, min(0.45, hot))
            x0, x1 = max(0, int(min(ax, bx, cx2))), min(W - 1, int(max(ax, bx, cx2)) + 1)
            y0, y1 = max(0, int(min(ay, by, cy2))), min(H - 1, int(max(ay, by, cy2)) + 1)
            if x1 < x0 or y1 < y0:
                continue
            inv = 1.0 / area
            for py in range(y0, y1 + 1):
                row = py * W
                for px in range(x0, x1 + 1):
                    w0 = ((bx-px)*(cy2-py) - (by-py)*(cx2-px)) * inv
                    w1 = ((px-ax)*(cy2-py) - (py-ay)*(cx2-px)) * inv
                    w2 = 1 - w0 - w1
                    if w0 < 0 or w1 < 0 or w2 < 0:
                        continue
                    d = pa[2]*w0 + pb[2]*w1 + pc[2]*w2
                    if d < zb[py * W + px]:
                        zb[py * W + px] = d
                        buf[py * W + px] = col

        # ── anime eyes, welded to the animated head bone ────────────────────────────
        if not FACE and "-v" in sys.argv:
            print("    FACE is None")
        if FACE and head is not None:
            def proj_pt(q):
                vx, vy, vz = q[0] - eye[0] + 0, q[1] - eye[1], q[2] - eye[2]
                z = vx*fwd[0] + vy*fwd[1] + vz*fwd[2]
                if z <= 0.01:
                    return None
                x = vx*rt[0] + vy*rt[1] + vz*rt[2]
                y = vx*upv[0] + vy*upv[1] + vz*upv[2]
                return ((x * f / aspect / z * 0.5 + 0.5) * W,
                        (1 - (y * f / z * 0.5 + 0.5)) * H, z)

            shift = (NORM[0] - mx, NORM[1], NORM[2] - mz)
            if "-v" in sys.argv:
                hc = xf(head, FACE["head"])
                print(f"    head world=({hc[0] + shift[0]:.2f}, {hc[1] + shift[1]:.2f}, "
                      f"{hc[2] + shift[2]:.2f})")
            for e in FACE["eyes"]:
                # the SAME normalisation shift has to land on the centre *and* both edge
                # points: du/dv are differences, so offsetting only the centre folds the
                # hip's multi-metre travel straight into the quad's basis.
                c = xf(head, e["c"])
                c = (c[0] + shift[0], c[1] + shift[1], c[2] + shift[2])
                nw = xf_dir(head, e["n"])
                nl = math.sqrt(sum(x * x for x in nw)) or 1.0
                nw = [x / nl for x in nw]
                toCam = [eye[0] - c[0], eye[1] - c[1], eye[2] - c[2]]
                tl = math.sqrt(sum(x * x for x in toCam)) or 1.0
                toCam = [x / tl for x in toCam]
                turn = sum(nw[i] * toCam[i] for i in range(3))
                # mirrors updateAnimeFace() in src/engine/animeLook.ts: a flat disc seen
                # near-edge-on reads as a ring floating off the silhouette, so drop the pair
                # early, and past the 3/4 range let only the near-side eye survive.
                if turn < 0.15:
                    print(f"    eye {e['sgn']}: face turned away (dot={turn:.2f})")
                    continue
                # Gram-Schmidt: the skin matrix can carry non-uniform scale, so the rotated
                # axes are not orthonormal and the two dots would disagree.
                sw = xf_dir(head, e["side"])
                dn = sum(sw[i] * nw[i] for i in range(3))
                sw = [sw[i] - dn * nw[i] for i in range(3)]
                sl = math.sqrt(sum(x * x for x in sw)) or 1.0
                sw = [x / sl for x in sw]
                dv = sum(toCam[i] * nw[i] for i in range(3))
                vp = [toCam[i] - dv * nw[i] for i in range(3)]
                vl = math.sqrt(sum(x * x for x in vp)) or 1.0
                vp = [x / vl for x in vp]
                latcam = sum(sw[i] * vp[i] for i in range(3))
                if e["sgn"] * latcam < -0.72:
                    print(f"    eye {e['sgn']}: far side, closed (lat={latcam:.2f})")
                    continue
                pu = xf(head, [e["c"][i] + e["u"][i] for i in range(3)])
                pv = xf(head, [e["c"][i] + e["v"][i] for i in range(3)])
                pu = (pu[0] + shift[0], pu[1] + shift[1], pu[2] + shift[2])
                pv = (pv[0] + shift[0], pv[1] + shift[1], pv[2] + shift[2])
                pc, cu, cv = proj_pt(c), proj_pt(pu), proj_pt(pv)
                if not (pc and cu and cv):
                    print(f"    eye {sgn}: not projected (pc={bool(pc)} cu={bool(cu)} cv={bool(cv)})")
                    continue

                du = [cu[0] - pc[0], cu[1] - pc[1]]
                dv = [cv[0] - pc[0], cv[1] - pc[1]]
                rx = max(abs(du[0]), abs(dv[0])) * 1.25 + 1
                ry = max(abs(du[1]), abs(dv[1])) * 1.25 + 1
                det = du[0] * dv[1] - du[1] * dv[0]
                if abs(det) < 1e-6:
                    print(f"    eye {sgn}: degenerate basis")
                    continue
                if "-v" in sys.argv:
                    print(f"    eye {sgn}: world={[round(x,2) for x in c]} screen=({pc[0]:.0f},{pc[1]:.0f}) d={pc[2]:.2f} rx={rx:.1f} ry={ry:.1f}")
                x0, x1 = int(pc[0] - rx), int(pc[0] + rx)
                y0, y1 = int(pc[1] - ry), int(pc[1] + ry)
                for py in range(max(0, y0), min(H, y1 + 1)):
                    for px in range(max(0, x0), min(W, x1 + 1)):
                        ox, oy = px - pc[0], py - pc[1]
                        a = (ox * dv[1] - oy * dv[0]) / det
                        b = (oy * du[0] - ox * du[1]) / det
                        r2 = a * a + b * b
                        if r2 > 1.0:
                            continue
                        if zb[py * W + px] < pc[2] - 0.004:
                            continue  # something solid is in front (hair fringe, hand)
                        if r2 > 0.88:
                            col = (0x14, 0x18, 0x26)          # lash ring
                        elif r2 > 0.52:
                            col = blend((0x2A, 0x3C, 0x60), (0x5F, 0xD8, 0xF0), 0.55)
                        elif r2 > 0.2:
                            col = (0x12, 0x17, 0x24)          # pupil
                        else:
                            col = (0x08, 0x0A, 0x12)
                        # specular highlight, upper-left of the iris
                        hx2, hy2 = a + 0.34, b + 0.38
                        if hx2 * hx2 + hy2 * hy2 < 0.12:
                            col = (0xFF, 0xFF, 0xFF)
                        zb[py * W + px] = pc[2] - 0.004
                        buf[py * W + px] = col

        # lineart: true silhouettes + hard creases (never the 15k open-shell boundaries)
        strokes = [0, 0]
        for (a, b), faces in edge_faces.items():
            if len(faces) != 2:
                continue
            n1, n2 = facing[faces[0]], facing[faces[1]]
            v1 = -(n1[0]*fwd[0] + n1[1]*fwd[1] + n1[2]*fwd[2]) >= 0
            v2 = -(n2[0]*fwd[0] + n2[1]*fwd[1] + n2[2]*fwd[2]) >= 0
            dot = n1[0]*n2[0] + n1[1]*n2[1] + n1[2]*n2[2]
            is_line = (v1 != v2) or (v1 and v2 and dot < 0.34)
            if not is_line:
                continue
            strokes[0 if v1 != v2 else 1] += 1
            pa, pb = proj[a], proj[b]
            if not (pa and pb):
                continue
            steps = int(max(abs(pb[0]-pa[0]), abs(pb[1]-pa[1]))) + 1
            if steps < 2 or steps > 260:
                continue
            for i in range(steps + 1):
                f2 = i / steps
                put(int(pa[0] + (pb[0]-pa[0])*f2), int(pa[1] + (pb[1]-pa[1])*f2),
                    pa[2] + (pb[2]-pa[2])*f2 - 2e-3, PALETTE["line"])
        return buf, strokes

    # optional 7th arg: output/shots.json (from tools/export-shots.mts) → render the
    # scenario's own six cameras at their real cut times instead of an auto orbit.
    shots = None
    if len(sys.argv) > 7 and sys.argv[7].endswith(".json") and os.path.exists(sys.argv[7]):
        shots = json.load(open(sys.argv[7]))["shots"]
        frames = len(shots)
        times = [float(s["time"]) for s in shots]
        print(f"shot list: {sys.argv[7]} → {frames} authored cameras")
    else:
        dur = max(cache[s["input"]][-1][0] for s in anim["samplers"])
        times = [round(dur * i / max(1, frames - 1), 3) for i in range(frames)]
        shots = None
    grids = []
    for i, t in enumerate(times):
        b, st = render(t, shots[i] if shots else None)
        grids.append(b)
        tag = shots[i]["name"] if shots else ""
        print(f"  frame {i}: t={t:5.2f}s  silhouette={st[0]} crease={st[1]}  {tag}")

    # ── PNG writer ─────────────────────────────────────────────────────────────
    def png(path, w, h, rgb):
        rows = []
        for y in range(h):
            row = bytearray([0])
            for x in range(w):
                row += bytes(rgb[y * w + x])
            rows.append(bytes(row))
        data = zlib.compress(b"".join(rows), 6)

        def chunk(typ, payload):
            return struct.pack(">I", len(payload)) + typ + payload + \
                struct.pack(">I", zlib.crc32(typ + payload) & 0xFFFFFFFF)
        open(path, "wb").write(
            b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) +
            chunk(b"IDAT", data) + chunk(b"IEND", b""))

    # single hero frame (big) + contact sheet
    png(prefix + "-f0.png", W, H, grids[0])
    png(prefix + "-f5.png", W, H, grids[len(grids) // 2])
    png(prefix + "-f9.png", W, H, grids[-1])

    cols = 4
    rows = (len(grids) + cols - 1) // cols
    pad = 8
    GW, GH = cols * W + pad * (cols + 1), rows * H + pad * (rows + 1)
    bg = (8, 10, 16)
    sheet = [bg] * (GW * GH)
    for ci, g in enumerate(grids):
        ox, oy = pad + (ci % cols) * (W + pad), pad + (ci // cols) * (H + pad)
        for y in range(H):
            for x in range(W):
                sheet[(oy + y) * GW + ox + x] = g[y * W + x]
    # letterbox bars, like the scenario's post chain
    bar = int(GH * 0.055)
    for y in range(GH):
        for x in range(GW):
            if y < bar or y >= GH - bar:
                sheet[y * GW + x] = (0, 0, 0)
    png(prefix + "-sheet.png", GW, GH, sheet)
    print("wrote", prefix + "-sheet.png", os.path.getsize(prefix + "-sheet.png"), "bytes")

    if want_gif:
        pal = list(PALETTE.values()) + [SKY_TOP, SKY_BOT, RIM, KEY, (255, 255, 255), (0, 0, 0), (120, 90, 140), (40, 44, 66)]
        pal16 = (pal + [(0, 0, 0)] * 16)[:256]

        def quant(c):
            best, bi = 1e9, 0
            for i, p in enumerate(pal16):
                d = (c[0]-p[0])**2 + (c[1]-p[1])**2 + (c[2]-p[2])**2
                if d < best:
                    best, bi = d, i
            return bi

        def lzw(min_code, pixels):
            clear, eoi = 1 << min_code, (1 << min_code) + 1
            table = {bytes([i]): i for i in range(clear)}
            nxt, bits = eoi + 1, min_code + 1
            buf, nb, out = 0, 0, bytearray()

            def emit(code):
                nonlocal buf, nb
                buf |= code << nb
                nb += bits
                while nb >= 8:
                    out.append(buf & 0xFF)
                    buf >>= 8
                    nb -= 8
            emit(clear)
            run = b""
            for p in pixels:
                cand = run + bytes([p])
                if cand in table:
                    run = cand
                    continue
                emit(table[run])
                if nxt < 4096:
                    table[cand] = nxt
                    nxt += 1
                    if nxt == (1 << bits) and bits < 12:
                        bits += 1
                else:
                    emit(clear)
                    table = {bytes([i]): i for i in range(clear)}
                    nxt, bits = eoi + 1, min_code + 1
                run = bytes([p])
            if run:
                emit(table[run])
            emit(eoi)
            if nb:
                out.append(buf & 0xFF)
            return bytes(out)

        idx_frames = []
        for g in grids:
            idx_frames.append(bytes(quant(c) for c in g))
        out = bytearray(b"GIF89a")
        out += struct.pack("<HHBBB", W, H, 0xF7, 0, 0)
        out += b"".join(bytes(p) for p in pal16[:256])
        out += b"\x21\xFF\x0BNETSCAPE2.0\x03\x01\x00\x00\x00"  # loop forever
        for px in idx_frames:
            out += b"\x21\xF9\x04\x08\x06\x00\x00"  # dispose=bg? use 0, delay 6/100
            out += b"\x2C" + struct.pack("<HHHHH", 0, 0, W, H, 0)
            out += lzw(8, px)
        out += b"\x3B"
        open(prefix + ".gif", "wb").write(bytes(out))
        print("wrote", prefix + ".gif", os.path.getsize(prefix + ".gif"), "bytes")


if __name__ == "__main__":
    main()
