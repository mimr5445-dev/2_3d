#!/usr/bin/env python3
"""Headless CPU proof-renderer for an imported skinned glTF.

The sandbox has no WebGL/browser, so this renders the actual binary the same way the engine will:
it decodes POSITION/NORMAL/JOINTS_0/WEIGHTS_0, samples the animation channels at time t, builds
bone matrices (worldMatrix * inverseBindMatrix), skins the vertices, then draws with an anime cel
shader (3-band key light + rim + silhouette lineart). If the rig or the clips were malformed the
character would fall apart here, so this doubles as a data-validation test for the import.

Outputs: a contact-sheet PNG of N frames, and an animated GIF.
Usage: python3 tools/render-preview.py <model.glb> <outprefix> [frames] [w] [h]
"""
import json
import math
import struct
import sys
import zlib
import os

# ------------------------------------------------------------------ glb read
def read_glb(path):
    data = open(path, "rb").read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2, "not a GLB"
    off = 12
    js = blob = None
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
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def accessor(doc, blob, idx, stride_elems=None):
    a = doc["accessors"][idx]
    bv = doc["bufferViews"][a["bufferView"]]
    n = NCOMP[a["type"]]
    esize = COMP[a["componentType"]] * n
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    step = bv.get("byteStride") or esize
    out = []
    for i in range(a["count"]):
        base = start + i * step
        vals = struct.unpack_from(f"<{n}{FMT[a['componentType']]}", blob, base)
        out.append(list(vals))
    return out, a


# ------------------------------------------------------------------ mat4 math
def ident():
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]


def mul(a, b):  # column-major
    r = [0.0] * 16
    for c in range(4):
        for rr in range(4):
            r[c * 4 + rr] = sum(a[k * 4 + rr] * b[c * 4 + k] for k in range(4))
    return r


def compose(t, r, s):
    x, y, z, w = r
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    sx, sy, sz = s
    m = [
        (1 - 2 * (yy + zz)) * sx, (2 * (xy + wz)) * sx, (2 * (xz - wy)) * sx, 0,
        (2 * (xy - wz)) * sy, (1 - 2 * (xx + zz)) * sy, (2 * (yz + wx)) * sy, 0,
        (2 * (xz + wy)) * sz, (2 * (yz - wx)) * sz, (1 - 2 * (xx + yy)) * sz, 0,
        t[0], t[1], t[2], 1,
    ]
    return m


def xform(m, v):
    return [
        m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
        m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
        m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
    ]


def xform_dir(m, v):
    return [
        m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
        m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
        m[2] * v[0] + m[6] * v[1] + m[10] * v[2],
    ]


def nlerp(a, b, f):
    if sum(x * y for x, y in zip(a, b)) < 0:
        b = [-x for x in b]
    r = [a[i] + (b[i] - a[i]) * f for i in range(len(a))]
    n = math.sqrt(sum(x * x for x in r)) or 1.0
    return [x / n for x in r]


def lerp(a, b, f):
    return [a[i] + (b[i] - a[i]) * f for i in range(len(a))]


# ------------------------------------------------------------------ main
def main():
    src = sys.argv[1]
    prefix = sys.argv[2]
    frames = int(sys.argv[3]) if len(sys.argv) > 3 else 8
    W = int(sys.argv[4]) if len(sys.argv) > 4 else 300
    H = int(sys.argv[5]) if len(sys.argv) > 5 else 380

    doc, blob = read_glb(src)
    prim = doc["meshes"][0]["primitives"][0]
    pos, _ = accessor(doc, blob, prim["attributes"]["POSITION"])
    nrm, _ = accessor(doc, blob, prim["attributes"]["NORMAL"])
    joints, _ = accessor(doc, blob, prim["attributes"]["JOINTS_0"])
    weights, _ = accessor(doc, blob, prim["attributes"]["WEIGHTS_0"])
    idx, ia = accessor(doc, blob, prim["indices"])
    tris = [int(v[0]) for v in idx]  # SCALAR accessor → one index per entry

    nodes = doc["nodes"]
    skin = doc["skins"][0]
    joint_nodes = skin["joints"]
    ibm, _ = accessor(doc, blob, skin["inverseBindMatrices"]) if "inverseBindMatrices" in skin else (None, None)
    if ibm is None:
        ibm = [ident() for _ in joint_nodes]

    parents = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parents[c] = i

    anim = doc["animations"][0]
    samplers = anim["samplers"]
    cache = {}
    for s in samplers:
        cache[s["input"]] = accessor(doc, blob, s["input"])[0]
    for s in samplers:
        cache[s["output"]] = accessor(doc, blob, s["output"])[0]

    def sample_at(t):
        """Return per-node overridden local TRS at time t."""
        over = {}
        for ch in anim["channels"]:
            node_i, path = ch["target"]["node"], ch["target"]["path"]
            s = samplers[ch["sampler"]]
            times = cache[s["input"]]
            vals = cache[s["output"]]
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
                f = (t - t0) / (t1 - t0) if t1 > t0 else 0.0
                a, b = vals[lo], vals[hi]
                v = nlerp(a, b, f) if path == "rotation" else lerp(a, b, f)
            over.setdefault(node_i, {})[path] = v
        return over

    def bone_matrices(t):
        over = sample_at(t)
        world = [None] * len(nodes)
        order = sorted(range(len(nodes)), key=lambda i: (depth(i)))
        for i in order:
            n = nodes[i]
            o = over.get(i, {})
            loc = compose(o.get("translation", n.get("translation", [0, 0, 0])),
                          o.get("rotation", n.get("rotation", [0, 0, 0, 1])),
                          o.get("scale", n.get("scale", [1, 1, 1])))
            p = parents.get(i)
            world[i] = loc if p is None else mul(world[p], loc)
        return [mul(world[joint_nodes[k]], ibm[k]) for k in range(len(joint_nodes))], world

    def depth(i, seen=0):
        d = 0
        while i in parents and seen < 64:
            i = parents[i]
            d += 1
            seen += 1
        return d

    dur = max(cache[s["input"]][-1][0] for s in samplers)
    print(f"model={src} verts={len(pos)} tris={len(tris)//3} joints={len(joint_nodes)} clips={dur:.2f}s")

    # mesh node world transform (node holding the mesh)
    mesh_node = next(i for i, n in enumerate(nodes) if "mesh" in n)

    # palette (anime cel): index -> rgb
    PAL = [
        (11, 15, 22),    # 0 background
        (247, 214, 178),  # 1 skin lit
        (196, 146, 122),  # 2 skin shade
        (232, 236, 245),  # 3 garment lit (white/blue uniform)
        (124, 148, 190),  # 4 garment shade
        (40, 52, 78),     # 5 dark gear / boots
        (26, 30, 42),     # 6 hair / lineart
        (255, 232, 176),  # 7 rim / key highlight
        (90, 200, 235),   # 8 cyan accent
        (255, 140, 150),  # 9 sakura
    ]
    BG = 0
    LINE = 6

    def skin_verts(t):
        bm, world = bone_matrices(t)
        mw = world[mesh_node]
        out = []
        for i in range(len(pos)):
            v = pos[i]
            n = nrm[i]
            w = weights[i]
            j = joints[i]
            x = y = z = 0.0
            nx = ny = nz = 0.0
            for k in range(4):
                wk = w[k]
                if wk <= 0:
                    continue
                m = bm[j[k]]
                p = xform(m, v)
                x += p[0] * wk
                y += p[1] * wk
                z += p[2] * wk
                d = xform_dir(m, n)
                nx += d[0] * wk
                ny += d[1] * wk
                nz += d[2] * wk
            pw = xform(mw, [x, y, z])
            out.append((pw[0], pw[1], pw[2], nx, ny, nz))
        return out

    # edge -> adjacent faces, so lineart can be view-dependent (a real silhouette test)
    edge_faces = {}
    for fi in range(0, len(tris), 3):
        a, b, c = tris[fi], tris[fi + 1], tris[fi + 2]
        for e in ((a, b), (b, c), (c, a)):
            edge_faces.setdefault((min(e), max(e)), []).append(fi)
    boundary = sum(1 for v in edge_faces.values() if len(v) == 1)
    print(f"edges: {len(edge_faces)} total, {boundary} open (non-watertight mesh)")

    key = (-0.45, 0.72, 0.52)
    kn = math.sqrt(sum(x * x for x in key))
    key = [x / kn for x in key]

    def render(t):
        verts = skin_verts(t)
        xs = [v[0] for v in verts]
        ys = [v[1] for v in verts]
        zs = [v[2] for v in verts]
        cx, cy, cz = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (min(zs) + max(zs)) / 2
        span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
        # camera: 3/4 front view, auto-framed on the character
        dist = span * 1.55
        az = math.radians(38)
        el = math.radians(12)
        eye = [cx + dist * math.cos(el) * math.sin(az),
               cy + dist * math.sin(el) * 0.55 + 0.15,
                cz + dist * math.cos(el) * math.cos(az)]

        fwd = [cx - eye[0], cy - eye[1], cz - eye[2]]
        fn = math.sqrt(sum(x * x for x in fwd))
        fwd = [x / fn for x in fwd]
        up = [0, 1, 0]
        rt = [fwd[1] * up[2] - fwd[2] * up[1], fwd[2] * up[0] - fwd[0] * up[2], fwd[0] * up[1] - fwd[1] * up[0]]
        rn = math.sqrt(sum(x * x for x in rt)) or 1
        rt = [x / rn for x in rt]
        upv = [rt[1] * fwd[2] - rt[2] * fwd[1], rt[2] * fwd[0] - rt[0] * fwd[2], rt[0] * fwd[1] - rt[1] * fwd[0]]

        fov = math.radians(38)
        f = 1 / math.tan(fov / 2)
        aspect = W / H
        proj = []
        for v in verts:
            px, py, pz = v[0], v[1], v[2]
            vx, vy, vz = px - eye[0], py - eye[1], pz - eye[2]
            cam = [vx * rt[0] + vy * upv[0] + vz * fwd[0],
                   vx * rt[1] + vy * upv[1] + vz * fwd[1],
                   vx * rt[2] + vy * upv[2] + vz * fwd[2]]
            depth = cam[2]  # fwd points eye→target, so this is the positive view depth
            if depth <= 0.01:
                proj.append(None)
                continue
            ndc_x = (cam[0] * f / aspect) / depth
            ndc_y = (cam[1] * f) / depth
            proj.append(((ndc_x * 0.5 + 0.5) * W, (1 - (ndc_y * 0.5 + 0.5)) * H, depth))

        buf = [BG] * (W * H)
        zbuf = [1e9] * (W * H)

        def put(x, y, d, c):
            if 0 <= x < W and 0 <= y < H and d < zbuf[y * W + x]:
                zbuf[y * W + x] = d
                buf[y * W + x] = c

        # faces
        for fi in range(0, len(tris), 3):
            a, b, c = tris[fi], tris[fi + 1], tris[fi + 2]
            pa, pb, pc = proj[a], proj[b], proj[c]
            if not pa or not pb or not pc:
                continue
            ax, ay, _ = pa
            bx, by, _ = pb
            cx2, cy2, _ = pc
            area = (bx - ax) * (cy2 - ay) - (by - ay) * (cx2 - ax)
            if area == 0:
                continue  # degenerate in screen space
            # NOTE: no backface culling. The material declares doubleSided=true and the
            # mesh is not watertight, so triangle winding is unreliable — culling here
            # made the whole character disappear.
            x0, x1 = max(0, int(min(ax, bx, cx2))), min(W - 1, int(max(ax, bx, cx2)) + 1)
            y0, y1 = max(0, int(min(ay, by, cy2))), min(H - 1, int(max(ay, by, cy2)) + 1)
            if x1 < x0 or y1 < y0:
                continue
            inv = 1.0 / area
            # face normal (world) for cel shading
            va, vb, vc = verts[a], verts[b], verts[c]
            e1 = [vb[0] - va[0], vb[1] - va[1], vb[2] - va[2]]
            e2 = [vc[0] - va[0], vc[1] - va[1], vc[2] - va[2]]
            fnm = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
            ln = math.sqrt(sum(x * x for x in fnm)) or 1
            fnm = [x / ln for x in fnm]
            nd = fnm[0] * key[0] + fnm[1] * key[1] + fnm[2] * key[2]
            ry = (va[1] + vb[1] + vc[1]) / 3
            rz = (va[2] + vb[2] + vc[2]) / 3
            # anime zone colouring: hair, face, garment, gear by height
            if ry > 1.62:
                lit, shade = 6, 6 if nd < 0.15 else 6
            elif ry > 1.44:
                lit, shade = 1, 2
            elif ry > 0.86:
                lit, shade = 3, 4
            elif rz > 17.4:
                lit, shade = 5, 5
            else:
                lit, shade = 4, 5
            band = lit if nd > 0.28 else (lit if nd > 0.05 else shade)
            viewdot = fnm[0] * -fwd[0] + fnm[1] * -fwd[1] + fnm[2] * -fwd[2]
            col = band
            for py in range(y0, y1 + 1):
                for px in range(x0, x1 + 1):
                    w0 = ((bx - px) * (cy2 - py) - (by - py) * (cx2 - px)) * inv
                    w1 = ((px - ax) * (cy2 - py) - (py - ay) * (cx2 - px)) * inv
                    w2 = 1 - w0 - w1
                    if w0 < 0 or w1 < 0 or w2 < 0:
                        continue
                    d = pa[2] * w0 + pb[2] * w1 + pc[2] * w2
                    c_final = col
                    if nd > 0.72 and viewdot < 0.55:
                        c_final = 7  # specular-ish hot edge
                    elif viewdot < 0.30:
                        c_final = 8  # rim / back-light
                    put(px, py, d, c_final)

        # ---- view-dependent silhouette lineart ----
        facing = {}
        for fi in range(0, len(tris), 3):
            a, b, c = tris[fi], tris[fi + 1], tris[fi + 2]
            va, vb, vc = verts[a], verts[b], verts[c]
            e1 = [vb[0] - va[0], vb[1] - va[1], vb[2] - va[2]]
            e2 = [vc[0] - va[0], vc[1] - va[1], vc[2] - va[2]]
            n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
            ln = math.sqrt(sum(x * x for x in n)) or 1
            facing[fi] = (n[0] * -fwd[0] + n[1] * -fwd[1] + n[2] * -fwd[2]) / ln > 0

        drawn = 0
        for (a, b), faces in edge_faces.items():
            side = [facing[f] for f in faces]
            # silhouette = front/back transition, or a front-facing open edge
            if len(side) == 1:
                if not side[0]:
                    continue
            elif len(set(side)) == 1:
                continue
            pa, pb = proj[a], proj[b]
            if not pa or not pb:
                continue
            steps = int(max(abs(pb[0] - pa[0]), abs(pb[1] - pa[1]))) + 1
            if steps < 2 or steps > 200:
                continue
            drawn += 1
            for i in range(steps + 1):
                f2 = i / steps
                put(int(pa[0] + (pb[0] - pa[0]) * f2), int(pa[1] + (pb[1] - pa[1]) * f2),
                    pa[2] + (pb[2] - pa[2]) * f2 - 1e-4, LINE)
        global_edge_count[0] = drawn
        cand_stats[0] = len(edge_faces)

        # sakura petals for the anime mood (deterministic)
        for i in range(26):
            fx = (i * 97 % 100) / 100.0
            fy = ((i * 61 + int(t * 12)) % 100) / 100.0
            px, py = int(fx * W), int(fy * H)
            if buf[py * W + px] == BG:
                buf[py * W + px] = 9
        return buf

    global_edge_count = [0]
    cand_stats = [0]
    # ---- outputs
    times = [dur * i / (frames - 1) for i in range(frames)]
    grids = []
    for t in times:
        grids.append(render(t))
        print(f"  rendered t={t:5.2f}s")

    cols = min(4, frames)
    rows = (frames + cols - 1) // cols
    pad = 6
    GW = cols * W + pad * (cols + 1)
    GH = rows * H + pad * (rows + 1)

    def png(path, w, h, rgb):
        rows_b = []
        for y in range(h):
            row = bytearray([0])
            for x in range(w):
                row += bytes(rgb[y * w + x])
            rows_b.append(bytes(row))
        data = zlib.compress(b"".join(rows_b), 6)

        def chunk(typ, payload):
            c = struct.pack(">I", len(payload)) + typ + payload
            return c + struct.pack(">I", zlib.crc32(typ + payload) & 0xFFFFFFFF)

        sig = b"\x89PNG\r\n\x1a\n"
        ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
        open(path, "wb").write(sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", data) + chunk(b"IEND", b""))

    # contact sheet
    sheet = []
    for gy in range(GH):
        for gx in range(GW):
            col = [(20, 26, 38)]
            cell_x, cell_y = gx - pad, gy - pad
            ci, cj = cell_x // (W + pad), cell_y // (H + pad)
            lx, ly = cell_x % (W + pad), cell_y % (H + pad)
            if 0 <= ci < cols and 0 <= cj < rows and lx < W and ly < H:
                k = cj * cols + ci
                if k < frames:
                    col = [PAL[b] for b in [grids[k][ly * W + lx]]]
            sheet.append(col[0])
    png(prefix + "-sheet.png", GW, GH, sheet)
    print("wrote", prefix + "-sheet.png", os.path.getsize(prefix + "-sheet.png"), "bytes")

    # animated gif (indexed, so no quantisation needed)
    def gif(path, bufs, pal):
        w, h = W, H
        out = bytearray(b"GIF89a")
        out += struct.pack("<HHBBB", w, h, 0xF7, 0, 0)
        for i in range(16):
            out += bytes(pal[i] if i < len(pal) else (0, 0, 0))
        out += b"\x21\xF9\x04\x04\x09\x00\x00"  # gce: delay 9/100s, no transparency
        for buf in bufs:
            out += b"\x21\xF9\x04\x04\x09\x00\x00"
            out += b"\x2C" + struct.pack("<HHHHH", 0, 0, w, h, 0)
            out += lzw(bytes(buf), 4)
        out += b"\x3B"
        open(path, "wb").write(bytes(out))

    def lzw(pixels, min_code):
        clear = 1 << min_code
        eoi = clear + 1
        table = {bytes([i]): i for i in range(clear)}
        next_code = eoi + 1
        bits = 4  # code width
        buf = 0
        nbits = 0
        out = bytearray()

        def emit(code):
            nonlocal buf, nbits
            buf |= code << nbits
            nbits += bits
            while nbits >= 8:
                out.append(buf & 0xFF)
                buf >>= 8
                nbits -= 8

        emit(clear)
        run = b""
        for p in pixels:
            cand = run + bytes([p])
            if cand in table:
                run = cand
                continue
            emit(table[run])
            if next_code < 4096:
                table[cand] = next_code
                next_code += 1
                if next_code > (1 << bits) and bits < 12:
                    bits += 1
            else:
                emit(clear)
                table = {bytes([i]): i for i in range(clear)}
                next_code = eoi + 1
                bits = 4
            run = bytes([p])
        if run:
            emit(table[run])
        emit(eoi)
        if nbits:
            out.append(buf & 0xFF)
        return bytes(out)

    print(f"line strokes drawn on last frame: {global_edge_count[0]}")
    gif(prefix + ".gif", grids, PAL)
    print("wrote", prefix + ".gif", os.path.getsize(prefix + ".gif"), "bytes")


if __name__ == "__main__":
    main()
