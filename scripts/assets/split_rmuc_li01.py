"""One-time LI01 shell/emitter migration from #727 assets.

Run with the existing CAD conversion Python environment (numpy, trimesh):
python scripts/assets/split_rmuc_li01.py /path/to/rmuc-cad-conversion
The full source preview supplies the original LI01 occurrence transform and
solid boundaries. No geometry is synthesized; every triangle is retained.
"""
import copy
import gzip
import hashlib
import json
import struct
import sys
from pathlib import Path

import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "public/rmuc-robots"
MANIFEST = ROOT / "internal/frontend/app/lib/rmuc-infantry-appearance-assets.ts"
SOURCE = Path(sys.argv[1])
# Known #727 asset revisions and source assembly occurrences. Offsets are
# measured against the original LI01 occurrence in the full preview, in metres.
OCCURRENCES = [
    ("03", "infantry-03-17639993.glb.gz", "upper-team", "NAUO127", .00497358),
    ("04", "infantry-04-ef531de3.glb.gz", "base-team", "NAUO112", .11210106),
]
# The diffuser is the distinct 272-mm long solid nested in the 279-mm shell.
# Match both its complete local bounding box and its connected topology.
DIFFUSER = np.array([[-.254756,.012891,-.032749],[.017244,.038002,-.007638]])


def components(points, faces):
    _, inverse = np.unique(np.round(points, 5), axis=0, return_inverse=True)
    welded = inverse[faces]
    parent = list(range(int(inverse.max()) + 1))
    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for a, b, c in welded:
        a, b, c = root(a), root(b), root(c)
        parent[b] = a
        parent[c] = a
    groups = {}
    for i, vertex in enumerate(welded[:, 0]):
        groups.setdefault(root(vertex), []).append(i)
    return groups.values()


def diffuser_faces(points, faces, tolerance):
    hits = []
    for indices in components(points, faces):
        vertices = points[faces[indices]].reshape(-1, 3)
        bounds = np.array([vertices.min(0), vertices.max(0)])
        if np.allclose(bounds, DIFFUSER, atol=tolerance, rtol=0):
            hits.append(np.array(indices))
    assert len(hits) == 1, "LI01 diffuser must be exactly one original connected solid"
    return hits[0]


def read_glb(raw):
    _, version, total, length, kind = struct.unpack_from("<4s4I", raw)
    assert version == 2 and total == len(raw) and kind == 0x4E4F534A
    gltf = json.loads(raw[20:20 + length])
    count, kind = struct.unpack_from("<2I", raw, 20 + length)
    assert kind == 0x004E4942
    return gltf, raw[28 + length:28 + length + count]


def encode_glb(gltf, binary):
    gltf["buffers"][0]["byteLength"] = len(binary)
    header = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode()
    header += b" " * (-len(header) % 4)
    binary += b"\x00" * (-len(binary) % 4)
    return (struct.pack("<4s4I", b"glTF", 2, 28 + len(header) + len(binary),
                        len(header), 0x4E4F534A) + header
            + struct.pack("<2I", len(binary), 0x004E4942) + binary)


manifest = MANIFEST.read_text()
for number, filename, node_name, occurrence, floor in OCCURRENCES:
    original = trimesh.load(SOURCE / f"{number}-preview.glb", force="scene", process=False)
    node = next(n for n in original.graph.nodes_geometry if occurrence in n and "灯条模块" in n)
    matrix, mesh_name = original.graph[node]
    source_mesh = original.geometry[mesh_name]
    source_faces = diffuser_faces(source_mesh.vertices, source_mesh.faces, .00001)
    raw = gzip.open(ASSETS / filename, "rb").read()
    gltf, binary = read_glb(raw)
    target = next(n for n in gltf["nodes"] if n["name"] == node_name)
    mesh = gltf["meshes"][target["mesh"]]
    primitive = mesh["primitives"][0]
    positions_id, normals_id, indices_id = (primitive["attributes"]["POSITION"],
                                            primitive["attributes"]["NORMAL"], primitive["indices"])
    def values(index, dtype, shape):
        accessor = gltf["accessors"][index]
        view = gltf["bufferViews"][accessor["bufferView"]]
        offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        return np.frombuffer(binary, dtype=dtype, offset=offset,
                             count=accessor["count"] * shape).reshape(-1, shape)
    points = values(positions_id, "<f4", 3)
    normals = values(normals_id, "<f4", 3)
    faces = values(indices_id, "<u2", 1).reshape(-1, 3)
    local = trimesh.transform_points(points - [0, floor, 0], np.linalg.inv(matrix))
    assert np.allclose([local.min(0), local.max(0)], source_mesh.bounds, atol=.0002, rtol=0)
    emit = diffuser_faces(local, faces, .0002)
    shell = np.ones(len(faces), dtype=bool)
    shell[emit] = False
    assert len(emit) + int(shell.sum()) == len(faces)
    # Compact the two meshes and repack buffer views instead of duplicating
    # the original vertex arrays or retaining unused geometry.
    views = gltf["bufferViews"]
    payloads = [binary[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in views]
    def replace(index, array, bounds=False):
        a = gltf["accessors"][index]
        a["count"] = len(array)
        if bounds:
            a["min"] = array.min(0).tolist()
            a["max"] = array.max(0).tolist()
        payloads[a["bufferView"]] = array.tobytes()
    def add_accessor(template):
        a = copy.deepcopy(gltf["accessors"][template])
        a["bufferView"] = len(views)
        views.append(copy.deepcopy(views[gltf["accessors"][template]["bufferView"]]))
        payloads.append(b"")
        gltf["accessors"].append(a)
        return len(gltf["accessors"]) - 1
    emitter_ids = tuple(add_accessor(i) for i in (positions_id, normals_id, indices_id))
    def write_part(ids, f):
        unique, inverse = np.unique(f, return_inverse=True)
        replace(ids[0], points[unique], True)
        replace(ids[1], normals[unique])
        replace(ids[2], inverse.astype("<u2").reshape(-1))
    write_part((positions_id, normals_id, indices_id), faces[shell])
    write_part(emitter_ids, faces[emit])
    prefix = node_name.removesuffix("-team") + "-status-lamp"
    old_material = primitive["material"]
    gltf["materials"][old_material] = {
        "name": "lamp-housing", "doubleSided": False,
        "pbrMetallicRoughness": {"baseColorFactor":[.025,.029,.033,1],
                                "metallicFactor":.1,"roughnessFactor":.62},
    }
    target["name"] = mesh["name"] = prefix + "-housing"
    gltf["materials"].append({
        "name":"status-lamp", "doubleSided":False,
        "pbrMetallicRoughness":{"baseColorFactor":[.75,.75,.75,1],
                               "metallicFactor":0,"roughnessFactor":.48},
    })
    gltf["meshes"].append({"name":prefix + "-emitter","primitives":[{
        "attributes":{"POSITION":emitter_ids[0],"NORMAL":emitter_ids[1]},
        "indices":emitter_ids[2],"mode":4,"material":len(gltf["materials"])-1,
    }]})
    gltf["nodes"].append({"name":prefix+"-emitter","mesh":len(gltf["meshes"])-1})
    gltf["scenes"][gltf["scene"]]["nodes"].append(len(gltf["nodes"])-1)
    packed = bytearray()
    for view, data in zip(views, payloads):
        packed.extend(b"\x00" * (-len(packed) % 4))
        view.update(byteOffset=len(packed), byteLength=len(data))
        packed.extend(data)
    result = encode_glb(gltf, bytes(packed))
    digest = hashlib.sha256(result).hexdigest()
    compressed = gzip.compress(result, compresslevel=9, mtime=0)
    name = f"infantry-{number}-{digest[:8]}.glb.gz"
    (ASSETS / name).write_bytes(compressed)
    old_digest = hashlib.sha256(raw).hexdigest()
    manifest = manifest.replace(filename, name).replace(old_digest, digest)
    manifest = manifest.replace(str((ASSETS / filename).stat().st_size), str(len(compressed)))
    print(json.dumps({"number":number,"source":node,"sourceDiffuserTriangles":len(source_faces),
                      "originalTriangles":len(faces),"housingTriangles":int(shell.sum()),
                      "emitterTriangles":len(emit),"bytes":len(compressed),"sha256":digest},
                     ensure_ascii=False))
MANIFEST.write_text(manifest)
