"""Real human bodies: MakeHuman's base mesh, shaped, dressed and posed in numpy.

The data is all CC0 (public domain): the base mesh, body shapes and joint
weights ship inside the MPFB add-on, the clothes, hair, eyes and skins are the
MakeHuman system assets. Both archives are downloaded once into cache/people/;
nothing of the add-on's own code is used.

Everything here works in MakeHuman's own space: y up, facing +z, 1 unit = 10 cm.
"""
import gzip
import hashlib
import json
import os
import re
import subprocess
import sys
import zipfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, 'cache', 'people')
SOURCES = {
    'mpfb': ('https://extensions.blender.org/download/sha256:c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad/add-on-mpfb-v2.0.18.zip',
             'c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad'),
    'makehuman': ('https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip',
                  'b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107'),
}


def fetch():
    """Download and check both archives once; returns nothing, fails loudly."""
    os.makedirs(CACHE, exist_ok=True)
    for name, (url, sha) in SOURCES.items():
        folder, archive = os.path.join(CACHE, name), os.path.join(CACHE, name + '.zip')
        if os.path.isdir(folder):
            continue
        if not os.path.exists(archive):
            subprocess.run(['curl', '-fsSL', '-o', archive, url], check=True)
        with open(archive, 'rb') as f:
            got = hashlib.file_digest(f, 'sha256').hexdigest()
        if got != sha:
            sys.exit(f'{archive}: checksum {got}, expected {sha}')
        with zipfile.ZipFile(archive) as z:
            z.extractall(folder + '.part', [n for n in z.namelist() if name != 'mpfb' or n.startswith('data/')])
        os.rename(folder + '.part', folder)


def data(*path):
    return os.path.join(CACHE, 'mpfb', 'data', *path)


def asset(*path):
    return os.path.join(CACHE, 'makehuman', *path)


def read_obj(path):
    """Vertices, uvs, and faces as (vertex ids, uv ids, group)."""
    verts, uvs, faces, group = [], [], [], ''
    with open(path) as f:
        for line in f:
            kind, _, rest = line.partition(' ')
            if kind == 'v':
                verts.append([float(x) for x in rest.split()[:3]])
            elif kind == 'vt':
                uvs.append([float(x) for x in rest.split()[:2]])
            elif kind == 'g':
                group = rest.strip()
            elif kind == 'f':
                corners = [c.split('/') for c in rest.split()]
                faces.append(([int(c[0]) - 1 for c in corners],
                              [int(c[1]) - 1 for c in corners] if len(corners[0]) > 1 and corners[0][1] else None, group))
    return np.array(verts), np.array(uvs), faces


def _parts(value, low, mid, high, middle=0.5):
    """How much of each named step a 0-1 slider asks for."""
    if value <= middle:
        t = value / middle
        return {low: 1 - t, mid: t}
    t = (value - middle) / (1 - middle)
    return {mid: 1 - t, high: t}


def _ages(years):
    """MakeHuman has bodies at 1, 10, 25 and 90 years; blend the two around this one."""
    steps = [(1, 'baby'), (10, 'child'), (25, 'young'), (90, 'old')]
    for (a, low), (b, high) in zip(steps, steps[1:]):
        if years <= b:
            t = (years - a) / (b - a)
            return {low: 1 - t, high: t}
    return {'old': 1}


class Human:
    """One body, shaped by `shape`; dress it with fit(), then stand it up with pose()."""

    def __init__(self, shape):
        self.base, self.uvs, self.faces = read_obj(data('3dobjs', 'base.obj'))
        self.verts = self.base.copy()
        self._shape(**shape)
        with open(data('rigs', 'standard', 'rig.game_engine.json')) as f:
            self.bones = json.load(f)
        with open(data('rigs', 'standard', 'weights.game_engine.json')) as f:
            weights = json.load(f)['weights']
        self.order = []
        while len(self.order) < len(self.bones):        # parents before children
            self.order += [b for b in self.bones if b not in self.order
                           and (self.bones[b]['parent'] in self.order or not self.bones[b]['parent'])]
        self.weights = np.zeros((len(self.verts), len(self.order)))
        for i, bone in enumerate(self.order):
            for v, w in weights[bone]:
                self.weights[v, i] = w
        self.weights /= np.maximum(self.weights.sum(1, keepdims=True), 1e-9)
        groups = {}
        for vs, _, g in self.faces:
            groups.setdefault(g, set()).update(vs)
        self.groups = {g: np.array(sorted(vs)) for g, vs in groups.items()}
        self.heads = {b: self._joint(self.bones[b]['head']) for b in self.order}
        self.tails = {b: self._joint(self.bones[b]['tail']) for b in self.order}

    def _joint(self, spec):
        if spec['strategy'] == 'CUBE':
            return self.verts[self.groups[spec['cube_name']]].mean(0)
        return self.verts[spec['vertex_indices']].mean(0)

    def _add(self, path, amount):
        if amount < 1e-4:
            return
        with gzip.open(data('targets', path + '.target.gz'), 'rt') as f:
            rows = [line.split() for line in f if line.strip() and not line.startswith('#')]
        if not rows:                     # the average body: nothing to move
            return
        idx = np.array([int(r[0]) for r in rows])
        self.verts[idx] += amount * np.array([[float(x) for x in r[1:4]] for r in rows])

    def _shape(self, gender, years, muscle=0.5, weight=0.5, height=0.5, proportions=0.6, details=()):
        """gender 0 female - 1 male; the 0-1 sliders are average at 0.5; details: {target: amount}."""
        for g, gw in {'female': 1 - gender, 'male': gender}.items():
            for a, aw in _ages(years).items():
                self._add(f'macrodetails/caucasian-{g}-{a}', gw * aw)
                for m, mw in _parts(muscle, 'minmuscle', 'averagemuscle', 'maxmuscle').items():
                    for w, ww in _parts(weight, 'minweight', 'averageweight', 'maxweight').items():
                        k = gw * aw * mw * ww
                        self._add(f'macrodetails/universal-{g}-{a}-{m}-{w}', k)
                        for h, hw in _parts(height, 'minheight', '', 'maxheight').items():
                            if h:
                                self._add(f'macrodetails/height/{g}-{a}-{m}-{w}-{h}', k * hw)
                        for p, pw in _parts(proportions, 'uncommonproportions', '', 'idealproportions').items():
                            if p and a != 'baby':        # MakeHuman has none for babies
                                self._add(f'macrodetails/proportions/{g}-{a}-{m}-{w}-{p}', k * pw)
        for target, amount in dict(details).items():
            self._add(target, amount)

    def fit(self, folder, name=None):
        """A MakeHuman garment (or hair, eyes, brows) fitted to this body:
        dict with verts, uvs, faces, weights, and hides: the body vertices it covers."""
        name = name or os.path.basename(folder)
        rows, hides, scale, obj, mode = [], [], {}, None, None
        with open(asset(folder, name + '.mhclo')) as f:
            for line in f:
                words = line.split()
                if not words or words[0].startswith('#'):
                    continue
                if words[0] in ('x_scale', 'y_scale', 'z_scale'):
                    axis = 'xyz'.index(words[0][0])
                    a, b = int(words[1]), int(words[2])
                    scale[axis] = abs(self.verts[a][axis] - self.verts[b][axis]) / float(words[3])
                elif words[0] == 'obj_file':
                    obj = words[1]
                elif words[0] in ('verts', 'delete_verts'):
                    mode = words[0]
                elif mode == 'verts' and re.match(r'^\d+$', words[0]):
                    rows.append([float(x) for x in words])
                elif mode == 'delete_verts':
                    for a, b in re.findall(r'(\d+)(?:\s*-\s*(\d+))?', line):
                        hides += range(int(a), int(b or a) + 1)
        size = np.array([scale.get(i, 1.0) for i in range(3)])
        verts, weights = [], []
        for r in rows:
            if len(r) == 1:
                verts.append(self.verts[int(r[0])])
                weights.append(self.weights[int(r[0])])
            else:
                ids, w = [int(x) for x in r[:3]], np.array(r[3:6])
                verts.append(w @ self.verts[ids] + np.array(r[6:9]) * size)
                soft = np.clip(w, 0, None)
                weights.append(soft @ self.weights[ids] / max(soft.sum(), 1e-9))
        _, uvs, faces = read_obj(asset(folder, obj))
        weights = np.array(weights)
        return {'verts': np.array(verts), 'uvs': uvs, 'faces': [(v, t) for v, t, _ in faces],
                'weights': weights / np.maximum(weights.sum(1, keepdims=True), 1e-9), 'hides': set(hides)}

    def body(self, group='body'):
        """The skin itself, or one of the base mesh's helper shapes (helper-skirt...)."""
        faces = [(v, t) for v, t, g in self.faces if g == group]
        return {'verts': self.verts.copy(), 'uvs': self.uvs, 'faces': faces, 'weights': self.weights, 'hides': set()}

    # --- standing naturally -------------------------------------------------
    def relax(self):
        """Joint transforms that take the base mesh's spread arms down to a natural stance."""
        turn = {}
        spot = {}
        for bone in self.order:
            parent = self.bones[bone]['parent']
            Rp, Tp = (turn[parent], spot[parent]) if parent else (np.eye(3), np.zeros(3))
            local = self._stance(bone, Rp)
            head = self.heads[bone]
            turn[bone] = Rp @ local
            spot[bone] = Tp + Rp @ (head - local @ head)
        self.turn, self.spot = turn, spot

    def _stance(self, bone, Rp):
        side = 1 if bone.endswith('_l') else -1          # _l is the +x side
        def aim(target):
            now = Rp @ (self.tails[bone] - self.heads[bone])
            return Rp.T @ align(now, np.array(target, float)) @ Rp
        stem = bone[:-2]
        if stem == 'clavicle':
            return axis_turn([0, 0, 1], -side * 0.07)
        if stem == 'upperarm':
            return aim([side * 0.17, -1, -0.03])
        if stem == 'lowerarm':
            return aim([side * 0.07, -1, 0.24])
        if stem == 'hand':
            return aim([side * 0.0, -1, 0.2])
        found = re.match(r'(thumb|index|middle|ring|pinky)_0(\d)$', stem)
        if found:
            finger, joint = found[1], int(found[2])
            s = '_l' if side == 1 else '_r'
            across = self.heads['index_01' + s] - self.heads['pinky_01' + s]
            along = self.heads['middle_01' + s] - self.heads['hand' + s]
            unit = lambda v: v / np.linalg.norm(v)
            own = self.tails[bone] - self.heads[bone]
            if finger == 'thumb':            # tucked in beside the index finger
                return align(own, unit(own) + 0.9 * unit(along)) if joint == 1 else np.eye(3)
            curl = {'index': 0.75, 'middle': 0.95, 'ring': 1.1, 'pinky': 1.2}[finger] * {1: 0.38, 2: 0.5, 3: 0.35}[joint]
            bend = axis_turn(across, -side * curl)
            return bend @ align(own, unit(own) + 1.6 * unit(along)) if joint == 1 else bend     # fingers together
        return np.eye(3)

    def posed(self, verts, weights):
        out = np.zeros_like(verts)
        for i, bone in enumerate(self.order):
            w = weights[:, i:i + 1]
            if w.any():
                out += w * (verts @ self.turn[bone].T + self.spot[bone])
        return out

    def joint(self, bone):
        """Where a joint is once relaxed."""
        return self.turn[bone] @ self.heads[bone] + self.spot[bone]


def axis_turn(axis, angle):
    a = np.array(axis, float)
    a /= np.linalg.norm(a)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(angle) * K + (1 - np.cos(angle)) * K @ K


def align(a, b):
    """The smallest turn that points a along b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    axis = np.cross(a, b)
    s = np.linalg.norm(axis)
    return np.eye(3) if s < 1e-9 else axis_turn(axis, np.arctan2(s, a @ b))
