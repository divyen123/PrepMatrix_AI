"""Export aligned heart cavities and pulmonary vessels from the 4.0 PART-OF zip.

Run with Python 3, passing the zip path. The exported organ surfaces use the
same millimeter-to-meter transform as build.py, followed by glTF's Y-up rotation.
"""
import json
import struct
import sys
from pathlib import Path
from zipfile import ZipFile

SOURCE = "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International"
PARTS = {
    "rightAtrium": [2424],
    "rightVentricle": [2423],
    "leftAtrium": [2425],
    "leftVentricle": [2422],
    "pulmonaryArteries": [2924, 3019],
    "pulmonaryVeins": [3020, 3040, 2925, 2933, 2955],
    "inferiorCava": [3441],
}


def chunk(tag, data):
    data += (b" " if tag == b"JSON" else b"\0") * (-len(data) % 4)
    return struct.pack("<I4s", len(data), tag) + data


def add_surface(data, vertices, faces, cut=None):
    # Clip triangles where the lower vena cava leaves the close-up. Keeping
    # every edge intersection avoids a sawtooth rim on the simplified mesh.
    points = [None]  # OBJ indices start at one.
    mapped = {}

    def index(key, point):
        if key not in mapped:
            x, y, z = point
            mapped[key] = len(vertices)
            vertices.append((x * .001, (z - 1190) * .001, -(y + 110) * .001))
        return mapped[key]

    for row in data.splitlines():
        if row.startswith(b"v "):
            points.append(tuple(map(float, row.split()[1:4])))
        elif row.startswith(b"f "):
            face = [int(ref.split(b"/")[0]) for ref in row.split()[1:]]
            polygon = []
            for i, end in enumerate(face):
                start = face[i - 1]
                a, b = points[start], points[end]
                if cut is not None and min(a[2], b[2]) < cut < max(a[2], b[2]):
                    t = (cut - a[2]) / (b[2] - a[2])
                    p = (a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), cut)
                    polygon.append(index(tuple(sorted((start, end))), p))
                if cut is None or b[2] >= cut:
                    polygon.append(index(end, b))
            for i in range(2, len(polygon)):
                faces.append((polygon[0], polygon[i - 1], polygon[i]))


def export(archive_path, output_path):
    data = bytearray()
    views, accessors, meshes, nodes = [], [], [], []

    def accessor(items, fmt, dimensions, **options):
        data.extend(b"\0" * (-len(data) % 4))
        offset = len(data)
        pack = struct.Struct("<" + fmt).pack
        for item in items:
            data.extend(pack(*item))
        views.append(dict(buffer=0, byteOffset=offset, byteLength=len(data) - offset))
        vec = dimensions == 3
        accessors.append(dict(bufferView=len(views) - 1, count=len(items) if vec else len(items) * 3,
                              componentType=5126 if vec else 5123, type="VEC3" if vec else "SCALAR", **options))
        return len(accessors) - 1

    with ZipFile(archive_path) as source:
        entries = {Path(p).stem: p for p in source.namelist()}
        for label, ids in PARTS.items():
            vertices, faces = [], []
            for element in ids:
                data_obj = source.read(entries["FJ" + str(element)])
                add_surface(data_obj, vertices, faces, 1158 if label == "inferiorCava" else None)
            positions = accessor(vertices, "3f", 3, min=list(map(min, zip(*vertices))), max=list(map(max, zip(*vertices))))
            indices = accessor(faces, "3H", 1)
            nodes.append(dict(mesh=len(meshes), name=label))
            meshes.append(dict(primitives=[dict(attributes={"POSITION": positions}, indices=indices)]))

    doc = dict(asset=dict(version="2.0", copyright=SOURCE), scene=0, scenes=[dict(nodes=list(range(len(nodes))))],
               nodes=nodes, meshes=meshes, bufferViews=views, accessors=accessors, buffers=[dict(byteLength=len(data))])
    chunks = chunk(b"JSON", json.dumps(doc).encode()) + chunk(b"BIN\0", bytes(data))
    output_path.write_bytes(struct.pack("<4sII", b"glTF", 2, len(chunks) + 12) + chunks)


if __name__ == "__main__":
    export(sys.argv[1], Path(__file__).resolve().parents[2] / "src/assets/anatomy/chambers.glb")
