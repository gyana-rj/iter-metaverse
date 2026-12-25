"""Makes a .glb smaller without a library: normals and bone weights as bytes, which every glTF loader reads (KHR_mesh_quantization)."""
import json
import struct

import numpy as np


def pack(path):
    raw = open(path, "rb").read()
    n = struct.unpack_from("<I", raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + n]), raw[28 + n:]
    small = {}
    for mesh in doc["meshes"]:
        for p in mesh["primitives"]:
            for name, i in p["attributes"].items():
                if name in ("NORMAL", "WEIGHTS_0"):
                    small[i] = name
    views, out = [], bytearray()
    for i, a in enumerate(doc["accessors"]):  # the exporter gives every accessor its own view
        v = doc["bufferViews"][a["bufferView"]]
        data = blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
        view = {k: v[k] for k in v if k in ("target",)} | {"buffer": 0}
        if i in small:
            f = np.frombuffer(data, "<f4").reshape(a["count"], -1)
            if small[i] == "NORMAL":
                data = np.pad(np.rint(f * 127).astype("i1"), ((0, 0), (0, 1))).tobytes()
                a["componentType"], view["byteStride"] = 5120, 4
            else:
                w = np.rint(f * 255).astype(int)
                w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)  # they must add up to one
                data, a["componentType"] = w.astype("u1").tobytes(), 5121
            a["normalized"] = True
            a.pop("min", None), a.pop("max", None)
        view |= {"byteOffset": len(out), "byteLength": len(data)}
        out += data + b"\0" * (-len(data) % 4)
        a["bufferView"] = len(views)
        a.pop("byteOffset", None)
        views.append(view)
    assert not doc.get("images"), "pictures would be lost"
    doc["bufferViews"], doc["buffers"] = views, [{"byteLength": len(out)}]
    for k in ("extensionsUsed", "extensionsRequired"):
        doc[k] = sorted({*doc.get(k, []), "KHR_mesh_quantization"})
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + out)
    return 28 + len(text) + len(out)
