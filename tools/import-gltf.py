#!/usr/bin/env python3
"""Import a Prisma3D-style .gltf into a single self-contained .glb.

Why this is needed: `New Project.gltf` (exported by "Prisma3D Pro") writes **one embedded
data-URI buffer per accessor** — 87 buffers for 87 accessors. That is legal glTF, but it inflates
the JSON, forces 87 base64 decodes at load time, and the studio analyzer only understood a single
GLB buffer. This tool merges everything into one BIN chunk and rewrites the bufferView offsets,
producing a compact .glb the engine (and /api/assets/upload) can consume directly.

Usage:  python3 tools/import-gltf.py <input.gltf> <output.glb> [name]
"""
import base64
import json
import struct
import sys
import os


def decode_buffer(buf):
    uri = buf.get("uri", "")
    if uri.startswith("data:"):
        _, _, b64 = uri.partition(",")
        return base64.b64decode(b64)
    if uri:  # external .bin beside the .gltf
        with open(os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), uri), "rb") as f:
            return f.read()
    return b""  # GLB chunk 1


def main():
    src, dst = sys.argv[1], sys.argv[2]
    name = sys.argv[3] if len(sys.argv) > 3 else os.path.splitext(os.path.basename(dst))[0]

    doc = json.loads(open(src, "r", encoding="utf-8").read())

    buffers = [decode_buffer(b) for b in doc.get("buffers", [])]
    offsets, cursor = [], 0
    for b in buffers:
        offsets.append(cursor)
        cursor += len(b) + ((-len(b)) % 4)  # 4-byte alignment per buffer

    # Re-point every bufferView at buffer 0 with an absolute offset.
    for bv in doc.get("bufferViews", []):
        bv["byteOffset"] = offsets[bv["buffer"]] + bv.get("byteOffset", 0)
        bv["buffer"] = 0

    doc["buffers"] = [{"byteLength": sum(len(b) for b in buffers)}]
    doc.setdefault("asset", {})["generator"] = f"{doc.get('asset', {}).get('generator', 'gltf')} → ufuq-import"

    blob = b"".join(b + b"\x00" * ((-len(b)) % 4) for b in buffers)
    json_bytes = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_bytes += b"\x20" * ((-len(json_bytes)) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(blob)

    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with open(dst, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(blob), 0x004E4942))
        f.write(blob)

    # report
    acc = doc["accessors"]
    mesh = doc["meshes"][0]["primitives"][0] if doc.get("meshes") else {}
    attrs = sorted(mesh.get("attributes", {}).keys())
    verts = acc[mesh["attributes"]["POSITION"]]["count"] if mesh.get("attributes") else 0
    tris = acc[mesh["indices"]]["count"] // 3 if mesh.get("indices") is not None else 0
    anim = doc["animations"][0] if doc.get("animations") else None
    dur = 0
    if anim:
        dur = max(acc[s["input"]]["max"][0] for s in anim["samplers"])
    print(f"  src      : {os.path.basename(src)} ({os.path.getsize(src):,} B, {len(buffers)} buffers)")
    print(f"  dst      : {dst} ({os.path.getsize(dst):,} B, 1 buffer)")
    print(f"  name     : {name}")
    print(f"  verts    : {verts:,}   triangles: {tris:,}   attributes: {attrs}")
    print(f"  rig      : {len(doc['skins'][0]['joints']) if doc.get('skins') else 0} joints")
    print(f"  animation: {len(anim['channels']) if anim else 0} channels, {dur:.2f}s")
    print(f"  nodes    : {len(doc['nodes'])}   materials: {len(doc.get('materials', []))}   images: {len(doc.get('images', []))}")
    # bounding box straight from POSITION accessor
    pa = acc[mesh["attributes"]["POSITION"]]
    print(f"  bind bbox: min={[round(v, 3) for v in pa['min']]} max={[round(v, 3) for v in pa['max']]}")
    if abs(pa["min"][2]) > 1 or abs(pa["max"][2]) > 1:
        print("  ⚠ geometry is authored far from the origin (z≈17m) — the importer must re-centre it")


if __name__ == "__main__":
    main()
