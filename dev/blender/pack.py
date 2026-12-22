"""Makes an exported .glb smaller without changing what it looks like: skin
weights, normals and picture coordinates go from 32 to 16 bits a number
(KHR_mesh_quantization, which three.js reads). Positions are left alone.
"""
import json
import struct

import numpy as np

SHORT, USHORT, FLOAT = 5122, 5123, 5126


def smaller(kind, table):
    """The table in 16 bits: (array padded to 4 bytes a row, glTF component type)."""
    if kind.startswith('WEIGHTS'):
        whole = np.floor(table / table.sum(1, keepdims=True) * 65535)
        whole[np.arange(len(whole)), whole.argmax(1)] += 65535 - whole.sum(1)          # still add up to one
        return whole.astype('<u2'), USHORT
    if kind == 'NORMAL':
        return np.pad(np.round(np.clip(table, -1, 1) * 32767), ((0, 0), (0, 1))).astype('<i2'), SHORT
    if kind.startswith('TEXCOORD') and table.min() >= 0 and table.max() <= 1:
        return np.round(table * 65535).astype('<u2'), USHORT
    return None, None


def pack(path):
    data = open(path, 'rb').read()
    (n,) = struct.unpack_from('<I', data, 12)
    gltf, body = json.loads(data[20:20 + n]), data[28 + n:]
    views, accessors = gltf['bufferViews'], gltf['accessors']
    chunks = [body[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in views]
    used = [a['bufferView'] for a in accessors]
    done = set()
    for mesh in gltf['meshes']:
        for part in mesh['primitives']:
            for kind, i in part['attributes'].items():
                a = accessors[i]
                if i in done or a['componentType'] != FLOAT or used.count(a['bufferView']) > 1 or a.get('byteOffset'):
                    continue
                wide = {'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
                small, component = smaller(kind, np.frombuffer(chunks[a['bufferView']], '<f4').reshape(-1, wide).astype(float))
                if small is None:
                    continue
                chunks[a['bufferView']] = small.tobytes()
                views[a['bufferView']]['byteStride'] = small.shape[1] * 2
                a.update(componentType=component, normalized=True)
                a.pop('min', None), a.pop('max', None)
                done.add(i)
    if not done:
        raise SystemExit(f'{path}: nothing to pack; has the exporter changed?')
    out = b''
    for view, chunk in zip(views, chunks):
        view['byteOffset'], view['byteLength'] = len(out), len(chunk)
        out += chunk + b'\0' * (-len(chunk) % 4)
    gltf['buffers'][0]['byteLength'] = len(out)
    for key in ('extensionsUsed', 'extensionsRequired'):
        gltf[key] = sorted({*gltf.get(key, []), 'KHR_mesh_quantization'})
    text = json.dumps(gltf, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(text) + len(out), len(text), 0x4E4F534A) + text)
        f.write(struct.pack('<II', len(out), 0x004E4942) + out)
