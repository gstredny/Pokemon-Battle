"""Builds the realistic trainers and exports models/trainers/<id>.glb.

    blender -b -P dev/blender/build_person.py -- george lauren
    python3 dev/blender/build_person.py george           (after `pip install bpy pillow`)
No ids builds everyone in people.py.

A person is a real human body (human.py) shaped to their age, with photographed
skin and hair from people.py, carrying a whole wardrobe: every garment, hat and
cape is there, named, and the game shows the ones the player picked (wardrobe.js,
dressing-room.js), dyed and printed as they picked. They get the same joint names and
clips as the cartoon trainers of build_trainer.py, so the game drives both the
same way. Every bend also has a second, half-turned joint (<joint>Half, driven
by the game: half-joints.js), which keeps shoulders, elbows and knees from
pinching. Every export is read back and checked; any breach exits non-zero.
"""
import itertools
import math
import os
import random
import shutil
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFilter

sys.dont_write_bytecode = True   # keep __pycache__ out of dev/blender
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import costume  # noqa: E402
import human  # noqa: E402
import pack  # noqa: E402
import person_clips  # noqa: E402
import rig  # noqa: E402
from people import LETTERS, PEOPLE, WARDROBE  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
MAX_TRIANGLES = 75_000        # the whole wardrobe: about half of it is on at once
MAX_BYTES = 2_300_000
SIDES = {'R': '_l', 'L': '_r'}      # the rig calls the +x side R; MakeHuman calls it left
# joint: (parent, the human.py bone it sits on)
JOINTS = {'hips': (None, None), 'torso': ('hips', None), 'head': ('torso', 'head')}
for _s, _m in SIDES.items():
    JOINTS.update({f'shoulder{_s}': ('torso', 'upperarm' + _m), f'elbow{_s}': (f'shoulder{_s}', 'lowerarm' + _m),
                   f'hip{_s}': ('hips', 'thigh' + _m), f'knee{_s}': (f'hip{_s}', 'calf' + _m)})
HALVES = [j + 'Half' for j in JOINTS if j != 'hips']
NAMES = list(JOINTS) + HALVES


# --- pieces: dicts of verts, uvs, faces [(vertex ids, uv ids)], weights, hides ---------
def clipped(piece, normal, limit):
    """The part of a piece where normal . vertex <= limit, cut clean through its faces."""
    side = piece['verts'] @ np.array(normal, float) - limit
    verts, uvs, weights = list(piece['verts']), list(piece['uvs']), list(piece['weights'])
    cuts, faces = {}, []
    for vs, ts in piece['faces']:
        if all(side[v] <= 0 for v in vs):
            faces.append((vs, ts))
            continue
        if all(side[v] > 0 for v in vs):
            continue
        nv, nt = [], []
        for i in range(len(vs)):
            a, b, ta, tb = vs[i], vs[(i + 1) % len(vs)], ts[i], ts[(i + 1) % len(vs)]
            if side[a] <= 0:
                nv.append(a), nt.append(ta)
            if (side[a] <= 0) != (side[b] <= 0):
                lo, hi = min((a, ta), (b, tb)), max((a, ta), (b, tb))
                if (lo, hi) not in cuts:
                    k = side[lo[0]] / (side[lo[0]] - side[hi[0]])
                    if (lo[0], hi[0]) not in cuts:
                        cuts[lo[0], hi[0]] = len(verts)
                        verts.append(verts[lo[0]] * (1 - k) + verts[hi[0]] * k)
                        weights.append(weights[lo[0]] * (1 - k) + weights[hi[0]] * k)
                    uvs.append(uvs[lo[1]] * (1 - k) + uvs[hi[1]] * k)
                    cuts[lo, hi] = (cuts[lo[0], hi[0]], len(uvs) - 1)
                v, t = cuts[lo, hi]
                nv.append(v), nt.append(t)
        if len(nv) > 2:
            faces.append((nv, nt))
    return dict(piece, verts=np.array(verts), uvs=np.array(uvs), weights=np.array(weights), faces=faces)


def islands(piece):
    """Group faces that share vertices: a shirt and trousers saved as one garment come apart."""
    boss = list(range(len(piece['verts'])))

    def find(v):
        while boss[v] != v:
            boss[v] = boss[boss[v]]
            v = boss[v]
        return v
    for vs, _ in piece['faces']:
        for v in vs[1:]:
            boss[find(v)] = find(vs[0])
    out = {}
    for f in piece['faces']:
        out.setdefault(find(f[0][0]), []).append(f)
    return list(out.values())


def garment(body, folder, part, options):
    """One garment (or its top or bottom half), cut as asked."""
    piece = body.fit('clothes/' + folder)
    waist, ground = body.heads['spine_01'][1], body.verts[body.groups['body']][:, 1].min()
    hip = body.heads['thigh_l'][1]
    if part != 'all':
        chest = body.heads['spine_03'][1]
        keep = [f for f in islands(piece)
                if (max(piece['verts'][v][1] for vs, _ in f for v in vs) > chest) == (part == 'top')]
        piece['faces'] = [f for faces in keep for f in faces]
        piece['hides'] = {v for v in piece['hides'] if (body.verts[v][1] > waist) == (part == 'top')}
        if not piece['faces']:
            sys.exit(f'{folder} has no {part}')
    if 'hem' in options:
        cut = ground + (hip - ground) * options['hem']
        piece = clipped(piece, (0, -1, 0), -cut)
        piece['hides'] = {v for v in piece['hides'] if body.verts[v][1] > cut + 0.25}
    return piece


def skirt(body, length):
    """A flared, softly pleated skirt grown from the base mesh's own skirt shape."""
    piece = body.body('helper-skirt')
    ground, hip = body.verts[body.groups['body']][:, 1].min(), body.heads['thigh_l'][1]
    waist = body.heads['spine_01'][1] + 0.12
    hem = ground + (hip - ground) * length
    piece = clipped(clipped(piece, (0, 1, 0), waist), (0, -1, 0), -hem)
    used = sorted({v for vs, _ in piece['faces'] for v in vs})
    v = piece['verts']
    middle = np.array([0, 0, body.heads['pelvis'][2]])
    for i in used:
        down = (waist - v[i][1]) / (waist - hem)
        out = v[i] - middle
        angle = math.atan2(out[0], out[2])
        swell = 1.04 + 0.1 * down + 0.075 * down * math.sin(angle * 13)
        v[i] = middle + np.array([out[0] * swell, out[1], out[2] * swell])
    piece['hides'] = {i for i in body.groups['body'] if hem + 0.7 < body.verts[i][1] < waist - 0.2
                      and abs(body.verts[i][0]) < abs(body.heads['thigh_l'][0]) * 2.6}
    return piece


def second_cloth(folder, piece):
    """For each face, whether it is the shirt under a jacket or dungarees: each connected
    piece of cloth goes by the colour the photo shows there."""
    is_shirt = {'male_casualsuit05': lambda c: c[0] > c[1] * 1.25, 'male_worksuit01': lambda c: c.min() > 185}.get(folder)
    if not is_shirt:
        return [False] * len(piece['faces'])
    img = np.asarray(photo(cloth_file(folder, 'diffuse'), 512).convert('RGB'), float)
    at = {id(f): img[int((1 - np.mean([piece['uvs'][t][1] for t in f[1]])) * 511), int(np.mean([piece['uvs'][t][0] for t in f[1]]) * 511)]
          for f in piece['faces']}
    shirt = set()
    for faces in islands(piece):
        if is_shirt(np.median([at[id(f)] for f in faces], 0)):
            shirt |= {id(f) for f in faces}
    if not shirt or len(shirt) == len(piece['faces']):
        sys.exit(f'{folder}: could not tell the shirt from what goes over it')
    return [id(f) in shirt for f in piece['faces']]


def outfits():
    """Every set of clothes that can be worn together, by letter."""
    tops = [LETTERS[g] for g in WARDROBE if g.startswith('top') and g != 'top_dungarees']
    bottoms = [LETTERS[g] for g in WARDROBE if g.startswith('bottom')]
    return [set(pair) for pair in itertools.product(tops, bottoms)] + [{LETTERS['top_dungarees']}]


def under_clothes(body, faces, hides, always):
    """Which skin shows with which clothes: for each face None (never seen, left out) or a
    name. 'skin' always shows; 'skin tlj|ps' hides when one of tlj and one of ps are worn."""
    by_vertex = {}
    for garment_name, covered in hides.items():
        for v in covered:
            by_vertex.setdefault(v, set()).add(LETTERS[garment_name])
    names = []
    for vs, _ in faces:
        clauses = {frozenset(by_vertex.get(v, ())) for v in vs if v not in always}
        clauses = [c for c in clauses if not any(other < c for other in clauses)]
        if all(all(c & worn for c in clauses) for worn in outfits()):
            names.append(None)
        else:
            names.append('skin' if frozenset() in clauses else 'skin ' + '|'.join(sorted(''.join(sorted(c)) for c in clauses)))
    return names


def used_only(piece):
    """Drop vertices and uvs no face uses."""
    vs = sorted({v for f, _ in piece['faces'] for v in f})
    ts = sorted({t for _, f in piece['faces'] for t in f})
    vmap, tmap = {v: i for i, v in enumerate(vs)}, {t: i for i, t in enumerate(ts)}
    return dict(piece, verts=piece['verts'][vs], weights=piece['weights'][vs], uvs=piece['uvs'][ts],
                faces=[([vmap[v] for v in a], [tmap[t] for t in b]) for a, b in piece['faces']])


def game_weights(body, weights):
    """MakeHuman's 53 joints folded into the game's 11 and their half joints."""
    col = {b: weights[:, i] for i, b in enumerate(body.order)}
    out = {n: np.zeros(len(weights)) for n in NAMES}
    out['hips'] = col['Root'] + col['pelvis']
    out['torsoHalf'] = col['spine_01'].copy()
    out['torso'] = col['spine_02'] + col['spine_03']
    out['headHalf'], out['head'] = col['neck_01'].copy(), col['head'].copy()
    for s, m in SIDES.items():
        out['torso'] = out['torso'] + col['clavicle' + m]
        out['shoulder' + s] = col['upperarm' + m].copy()
        out['elbow' + s] = sum(col[b] for b in col if b.endswith(m)
                               and b.startswith(('lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')))
        out['hip' + s] = col['thigh' + m].copy()
        out['knee' + s] = col['calf' + m] + col['foot' + m] + col['ball' + m]
    for s in SIDES:         # between two joints the skin follows the half joint
        for a, b in (('torso', f'shoulder{s}'), (f'shoulder{s}', f'elbow{s}'), ('hips', f'hip{s}'), (f'hip{s}', f'knee{s}')):
            both = 2 * np.minimum(out[a], out[b])
            out[a], out[b], out[b + 'Half'] = out[a] - both / 2, out[b] - both / 2, both
    table = np.stack([out[n] for n in NAMES], 1)
    weakest = np.sort(table, 1)[:, -4:-3]            # glTF skins hold four joints a vertex
    table[table < weakest] = 0
    return table / table.sum(1, keepdims=True)


# --- pictures ---------------------------------------------------------------------------
def rgb(hex_colour):
    return np.array([int(hex_colour[i:i + 2], 16) for i in (1, 3, 5)], float)


def photo(path, size):
    img = Image.open(path)
    return img.convert('RGBA' if img.mode == 'RGBA' else 'RGB').resize((size, size), Image.LANCZOS)


def uv_mask(piece, size, grow=5):
    """Where the piece's faces lie in its picture, 0-1, spread a few pixels past the edge."""
    img = Image.new('L', (size, size))
    draw = ImageDraw.Draw(img)
    for _, ts in piece['faces']:
        draw.polygon([(piece['uvs'][t][0] * size, (1 - piece['uvs'][t][1]) * size) for t in ts], fill=255)
    return np.asarray(img.filter(ImageFilter.MaxFilter(grow * 2 + 1)), float)[..., None] / 255


def light(img):
    return np.asarray(img.convert('RGB'), float) @ np.array([0.299, 0.587, 0.114])


def skin_picture(look, piece, size=1024):
    """The skin photo, warmed to this person's tone, blank wherever clothes cover it."""
    folder = human.asset('skins', look['skin'])
    img = photo(os.path.join(folder, next(f for f in sorted(os.listdir(folder)) if f.endswith('.png'))), size)
    arr, mask = np.asarray(img.convert('RGB'), float), uv_mask(piece, size)
    mean = (arr * mask).sum((0, 1)) / mask.sum()
    tone = rgb(look['tone'])
    arr = np.clip(arr * (0.35 + 0.65 * tone / mean), 0, 255)
    return Image.fromarray((arr * mask + tone * (1 - mask)).astype('uint8'))


def cloth_file(folder, kind):
    path = human.asset('clothes', folder)
    return next((os.path.join(path, n) for n in sorted(os.listdir(path)) if n.endswith(kind + '.png')), None)


NEUTRAL = 0.6          # how bright flat, unshaded cloth is in the exported picture


def cloth_pictures(folder, piece, plain, size=512):
    """(folds, bumps) for a garment: its light and shade as greys, for the game to dye."""
    img, mask = photo(cloth_file(folder, 'diffuse'), size), uv_mask(piece, size)
    L, inside = light(img), mask[..., 0] > 0
    folds = L / np.median(L[inside])
    if plain:                                          # a printed logo: only its hollows count, not its colours
        folds = np.ones_like(folds)
    folds = np.clip(folds, 0.45, 1.45) ** 0.7
    if cloth_file(folder, 'ao'):
        folds = folds * (0.5 + 0.5 * np.asarray(photo(cloth_file(folder, 'ao'), size).convert('L'), float) / 255)
    grey = np.clip(folds * NEUTRAL, 0, 1) * mask[..., 0] + NEUTRAL * (1 - mask[..., 0])
    bumps = None
    if cloth_file(folder, 'normal'):
        raw = np.asarray(photo(cloth_file(folder, 'normal'), size).convert('RGB'), float)
        bumps = Image.fromarray((raw * mask + np.array([128, 128, 255]) * (1 - mask)).astype('uint8'))
    return Image.fromarray((grey * 255).astype('uint8')).convert('RGB'), bumps


def strands(path, colour, size=1024, depth=0.35, thicker=1.0):
    """A hair picture dyed to `colour`, keeping its light and dark strands and clear gaps."""
    img = photo(path, size).convert('RGBA')
    alpha = np.clip(np.asarray(img, float)[..., 3] * thicker, 0, 255)
    L = light(img)
    seen = L[alpha > 128]
    low, high = np.percentile(seen, 4), np.percentile(seen, 98)
    t = np.clip((L - low) / max(high - low, 1), 0, 1)[..., None]
    base = rgb(colour)
    arr = base * (depth + (1.25 - depth) * t) + 18 * t ** 3
    return Image.fromarray(np.dstack([np.clip(arr, 0, 255), alpha]).astype('uint8'), 'RGBA')


def bristles(colour, size=(256, 128)):
    """The moustache's own picture: short strands combed down and outward."""
    rnd = random.Random(7)
    img = Image.new('RGBA', size, (*[int(c * 0.7) for c in rgb(colour)], 0))
    draw = ImageDraw.Draw(img)
    w, h = size
    for _ in range(2200):
        x, y = rnd.random() * w, rnd.random() ** 1.2 * h * 0.78 - h * 0.12
        lean = (x / w - 0.5) * 1.5 + rnd.gauss(0, 0.12)
        long = h * rnd.uniform(0.18, 0.34)
        shade = rnd.uniform(0.6, 1.35)
        draw.line([(x, y), (x + lean * long, y + long)], width=rnd.choice((2, 2, 3)),
                  fill=(*[min(255, int(c * shade)) for c in rgb(colour)], 255))
    return img


# --- Blender ----------------------------------------------------------------------------
class Stage:
    """One person's scene: its armature, materials and temporary pictures."""

    def __init__(self, name, folder):
        self.name, self.folder = name, folder
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = rig.FPS

    def picture(self, img, name, data=False):
        path = os.path.join(self.folder, name + '.png')
        img.save(path)
        out = bpy.data.images.load(path)
        if data:
            out.colorspace_settings.name = 'Non-Color'
        return out

    def material(self, name, rough, colour=None, picture=None, bumps=None, cutout=False, two_sided=False, strength=1.0):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        tree = mat.node_tree
        bsdf = tree.nodes['Principled BSDF']
        bsdf.inputs['Roughness'].default_value = rough
        if colour:
            bsdf.inputs['Base Color'].default_value = [*((rgb(colour) / 255) ** 2.2), 1]
        if picture:
            tex = tree.nodes.new('ShaderNodeTexImage')
            tex.image = self.picture(picture, name)
            tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
            if cutout:                       # clear gaps between strands: cut out, not blended
                step = tree.nodes.new('ShaderNodeMath')
                step.operation = 'GREATER_THAN'
                step.inputs[1].default_value = 0.4
                tree.links.new(tex.outputs['Alpha'], step.inputs[0])
                tree.links.new(step.outputs[0], bsdf.inputs['Alpha'])
        if bumps:
            tex = tree.nodes.new('ShaderNodeTexImage')
            tex.image = self.picture(bumps, name + '-bumps', data=True)
            node = tree.nodes.new('ShaderNodeNormalMap')
            node.inputs['Strength'].default_value = strength
            tree.links.new(tex.outputs['Color'], node.inputs['Color'])
            tree.links.new(node.outputs['Normal'], bsdf.inputs['Normal'])
        mat.use_backface_culling = not two_sided
        return mat

    def mesh(self, name, piece, table, materials, keep=1.0, which=None):
        """`which` says for each face which of the materials it has."""
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in piece['verts']], [], [f for f, _ in piece['faces']])
        layer = me.uv_layers.new(name='UV')
        uv = [piece['uvs'][t] for _, ts in piece['faces'] for t in ts]
        layer.data.foreach_set('uv', np.array(uv, float).ravel())
        me.shade_smooth()
        for material in materials if isinstance(materials, list) else [materials]:
            me.materials.append(material)
        if which:
            me.polygons.foreach_set('material_index', which)
        obj = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(obj)
        for i, joint in enumerate(NAMES):
            group = obj.vertex_groups.new(name=joint)
            for v in np.nonzero(table[:, i] > 1e-3)[0]:
                group.add([int(v)], float(table[v, i]), 'REPLACE')
        if keep < 1:
            bpy.context.view_layer.objects.active = obj
            mod = obj.modifiers.new('Fewer', 'DECIMATE')
            mod.ratio = keep
            bpy.ops.object.modifier_apply(modifier=mod.name)
        obj.parent = self.arm
        obj.modifiers.new('Armature', 'ARMATURE').object = self.arm
        return obj

    def armature(self, places):
        data = bpy.data.armatures.new('trainer')
        self.arm = arm = bpy.data.objects.new('trainer', data)
        bpy.context.scene.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode='EDIT')
        for name in NAMES:                    # every bone straight up: an identity rest pose in the game
            joint = name.removesuffix('Half')
            bone = data.edit_bones.new(name)
            bone.head = places[joint]
            bone.tail = Vector(places[joint]) + Vector((0, 0, 0.06))
            bone.roll = 0
            parent = JOINTS[joint][0]
            bone.parent = data.edit_bones[parent] if parent else None
        bpy.ops.object.mode_set(mode='OBJECT')
        for pb in arm.pose.bones:
            pb.rotation_mode = 'XYZ'


def build(pid):
    look = PEOPLE[pid]
    body = human.Human(look['shape'])
    folder = tempfile.mkdtemp(prefix='person-')
    stage = Stage(pid, folder)
    body.relax()

    pieces, hides = {}, {}
    for name, usual in WARDROBE.items():
        source, part, options = look.get('wardrobe', {}).get(name, usual)
        pieces[name] = (source, garment(body, source, part, options), options)
        hides[name] = pieces[name][1]['hides']
    always = hides.pop('shoes')
    ankle = body.heads['foot_l'][1] + 0.1             # above it are socks, which trousers hide
    source, shoes, _ = pieces['shoes']
    socks = clipped(shoes, (0, -1, 0), -ankle)
    pieces['shoes'] = (source, clipped(shoes, (0, 1, 0), ankle), {})
    pieces['socks'] = (source, socks, {})
    flare = skirt(body, pieces['bottom_skirt'][2]['skirt'])
    hides['bottom_skirt'] |= flare['hides']
    skin = body.body()
    lips = inside_mouth(body)
    skin['faces'] = [(v, t) for v, t in skin['faces'] if not all(i in lips for i in v)]
    shows = under_clothes(body, skin['faces'], hides, always)
    skin['faces'], shows = [f for f, n in zip(skin['faces'], shows) if n], [n for n in shows if n]
    bare = trunk(body, skin['faces'])
    if bare:
        sys.exit(f'{pid}: {len(bare)} patches of skin between chest and hips are not under every top and bottom')

    # Everything posed, then moved to metres, feet on the ground, Blender's axes.
    whole = body.posed(body.verts, body.weights)[body.groups['body']]
    scale = look['height'] / (whole[:, 1].max() - whole[:, 1].min())
    ground = body.posed(shoes['verts'], shoes['weights'])[:, 1].min()
    place = lambda p: np.stack([p[..., 0], -p[..., 2], p[..., 1] - ground], -1) * scale

    joints = {}
    for joint, (_, bone) in JOINTS.items():
        joints[joint] = place(body.joint(bone)) if bone else None
    hip = (joints['hipL'] + joints['hipR']) / 2
    joints['hips'] = np.array([0, hip[1], hip[2]])
    joints['torso'] = place(body.joint('spine_01')) * np.array([0, 1, 1])
    stage.armature(joints)

    def add(name, piece, material, keep=1.0, which=None):
        piece = used_only(piece)
        table = game_weights(body, piece['weights'])
        piece['verts'] = place(body.posed(piece['verts'], piece['weights']))
        return stage.mesh(name, piece, table, material, keep, which)

    kinds = sorted(set(shows))
    first = stage.material(kinds[0], 0.6, picture=skin_picture(look, skin))
    skin_obj = add('skin', skin, renamed(first, kinds), which=[kinds.index(n) for n in shows])
    worn = {}
    for name, (source, piece, options) in pieces.items():
        folds, bumps = cloth_pictures(source, piece, plain=name in ('top_tee', 'top_long'))
        under = [True] * len(piece['faces']) if 'skirt' in options else second_cloth(source, piece)
        names = ['under ' + name] if all(under) else ['cloth ' + name, 'under ' + name] if any(under) else ['cloth ' + name]
        cloth = renamed(stage.material(names[0], 0.88, picture=folds, bumps=bumps, two_sided=True), names)
        worn[name] = add(name, piece, cloth, which=[int(u) for u in under] if len(names) > 1 else None)
    worn['skirt'] = add('skirt', flare, stage.material('cloth bottom_skirt', 0.9, two_sided=True))
    eyes = body.fit('eyes/high-poly')
    add('eyes', eyes, stage.material('eyes', 0.12, cutout=True, picture=photo(
        human.asset('eyes', 'materials', look['eyes'] + '_eye.png'), 256)), keep=0.5)
    head_parts = [skin_obj]
    for kind, folder_name in (('hair', 'hair'), ('brows', 'eyebrows')):
        style, colour, *cut = look[kind]
        path = human.asset(folder_name, style)
        source = next(f for f in sorted(os.listdir(path)) if f.endswith('.png') and 'normal' not in f)
        img = strands(os.path.join(path, source), colour, *((1024, 0.35, 1.0) if kind == 'hair' else (256, 0.7, 1.8)))
        piece = body.fit(f'{folder_name}/{style}')
        if cut:
            piece = clipped(piece, (0, -1, 0), cut[0] - body.verts[body.groups['joint-mouth']][:, 1].mean())
        head_parts.append(add(kind, piece, stage.material(kind, 0.55, picture=img, cutout=True, two_sided=True), keep=min(1, 2200 / len(piece['faces']))))
    if 'mustache' in look:
        mustache(stage, body, place, skin_obj, look['mustache'])
    dress_up(stage, joints, head_parts, [skin_obj, *worn.values()], look['height'])

    hand = bpy.data.objects.new('hand', None)         # the ball sits between palm and fingertips
    bpy.context.scene.collection.objects.link(hand)
    hand.parent, hand.parent_type, hand.parent_bone = stage.arm, 'BONE', 'elbowR'
    bpy.context.view_layer.update()
    grip = place((body.joint('middle_01_l') + body.joint('middle_03_l') + body.joint('thumb_03_l')) / 3)
    hand.matrix_world = Matrix.Translation(grip)
    rig.add_clips(stage.arm, person_clips.clips(look['height'] / 1.7))

    path = os.path.join(ROOT, 'models', 'trainers', f'{pid}.glb')
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_animation_mode='ACTIONS', export_skins=True,
        export_image_format='WEBP', export_image_quality=78, export_force_sampling=True,
        export_optimize_animation_size=True, export_optimize_animation_keep_anim_armature=False)
    shutil.rmtree(folder)
    pack.pack(path)
    return path


def inside_mouth(body):
    """Skin nobody sees: the back of the mouth, behind the teeth."""
    teeth = body.verts[body.groups['helper-upper-teeth']]
    lo, hi = teeth.min(0), teeth.max(0)
    v = body.verts
    near = (abs(v[:, 0]) < hi[0]) & (v[:, 1] > lo[1] - 0.12) & (v[:, 1] < hi[1] + 0.05) & (v[:, 2] < hi[2] - 0.12) & (v[:, 2] > lo[2] - 0.6)
    return set(np.nonzero(near)[0]) & set(body.groups['body'].tolist())


def tree_of(objs):
    verts, faces = [], []
    for obj in objs:
        n = len(verts)
        verts += [v.co.copy() for v in obj.data.vertices]
        faces += [tuple(i + n for i in p.vertices) for p in obj.data.polygons]
    return BVHTree.FromPolygons(verts, faces)


def on_head(stage, name, verts, uvs, faces, material):
    table = np.zeros((len(verts), len(NAMES)))
    table[:, NAMES.index('head')] = 1
    return stage.mesh(name, {'verts': np.array(verts), 'uvs': np.array(uvs), 'faces': faces}, table, material)


def mustache(stage, body, place, skin_obj, colour):
    """Three thin combed layers over the upper lip, following the face."""
    tree = tree_of([skin_obj])
    lift = body.turn['head'], body.spot['head']
    teeth = body.verts[body.groups['helper-upper-teeth']]
    mouth = place(lift[0] @ np.array([0, teeth[:, 1].mean() - 0.02, teeth[:, 2].max()]) + lift[1])
    wide = (teeth[:, 0].max() - teeth[:, 0].min()) * 0.1 * 0.98
    nose = max((tree.ray_cast(Vector((0, -1, mouth[2] + h)), Vector((0, 1, 0)))[0] for h in np.linspace(0.005, 0.06, 40)),
               key=lambda p: -p.y)
    lip = min((tree.ray_cast(Vector((0, -1, h)), Vector((0, 1, 0)))[0] for h in np.linspace(mouth[2], nose.z, 40)
               if h > mouth[2] + (nose.z - mouth[2]) * 0.3), key=lambda p: -p.y)
    verts, uvs, faces, across, down = [], [], [], 16, 5
    top, bottom = lip.z + (nose.z - lip.z) * 0.78, mouth[2] + (lip.z - mouth[2]) * 0.05
    for layer in range(3):
        for j in range(down + 1):
            for i in range(across + 1):
                u, v = i / across * 2 - 1, j / down
                droop = 0.0075 * u * u
                z = top + (bottom - top) * v - droop - (0.003 * (1 - v) * abs(u))
                hit, normal, *_ = tree.ray_cast(Vector((u * wide / 2, -1, z)), Vector((0, 1, 0)))
                puff = (0.0016 + layer * 0.0018) * (1 - 0.75 * u * u) * (0.55 + math.sin(math.pi * min(1, v + 0.12)) * 0.7)
                verts.append(tuple(hit + normal * puff))
                uvs.append((i / across, 1 - v + layer * 0.03))
        n = layer * (across + 1) * (down + 1)
        for j in range(down):
            for i in range(across):
                a = n + j * (across + 1) + i
                quad = [a, a + across + 1, a + across + 2, a + 1]
                faces.append((quad, quad))
    on_head(stage, 'mustache', verts, uvs, faces, stage.material('mustache', 0.6, picture=bristles(colour), cutout=True, two_sided=True))


def renamed(material, names):
    """The same material under several names, so the game can tell the parts apart."""
    out = [material] + [material.copy() for _ in names[1:]]
    for mat, name in zip(out, names):
        mat.name = name
    return out


def trunk(body, faces):
    """The faces that lie on the trunk, between the hips and the collar."""
    low, high = body.heads['thigh_l'][1] - 0.2, body.heads['spine_03'][1] + 0.6
    arms = [i for i, b in enumerate(body.order) if b.startswith(('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky'))]
    on_arm = body.weights[:, arms].sum(1)
    out = []
    for vs, ts in faces:
        middle = body.verts[vs].mean(0)
        if low < middle[1] < high and on_arm[vs].mean() < 0.3 and abs(middle[0]) < abs(body.heads['upperarm_l'][0]):
            out.append((vs, ts))
    return out


def dress_up(stage, joints, head_parts, clothes, height):
    """Everything in costume.py, made to this person's measure. All of it shares one little
    picture of flat colours, 8 pixels to a colour."""
    palette = [costume.MAIN, costume.DARK]
    head_tree, trunk_tree = tree_of(head_parts), tree_of(clothes)
    made = {}
    for name, make in costume.THINGS.items():
        trim = costume.Trim(palette)
        make(costume.Worn(trim, joints, head_tree, trunk_tree, height))
        made[name] = trim
    img = Image.new('RGB', (64, 64))
    draw = ImageDraw.Draw(img)
    if len(palette) > 64:
        sys.exit(f'{len(palette)} colours of trimmings, room for 64')
    for i, colour in enumerate(palette):
        x, y = i % 8 * 8, i // 8 * 8
        draw.rectangle([x, y, x + 7, y + 7], fill={costume.MAIN: '#ff00ff', costume.DARK: '#800080'}.get(colour, colour))
    names = ['trim ' + n for n in made]
    materials = dict(zip(made, renamed(stage.material(names[0], 0.55, picture=img, two_sided=True), names)))
    for name, trim in made.items():
        table = np.zeros((len(trim.verts), len(NAMES)))
        table[np.arange(len(trim.verts)), [NAMES.index(j) for j in trim.joints]] = 1
        uvs = np.array([((i % 8 + 0.5) / 8, 1 - (i // 8 + 0.5) / 8) for i in range(len(palette))])
        faces = [(vs, [ink] * len(vs)) for vs, ink in trim.faces]
        stage.mesh(name, {'verts': np.array(trim.verts), 'uvs': uvs, 'faces': faces}, table, materials[name])


def main():
    if '--' in sys.argv:
        argv = sys.argv[sys.argv.index('--') + 1:]
    else:
        argv = [] if bpy.app.binary_path else sys.argv[1:]
    unknown = [p for p in argv if p not in PEOPLE]
    if unknown:
        sys.exit(f'unknown people {unknown}; known: {sorted(PEOPLE)}')
    human.fetch()
    failures = []
    for pid in argv or list(PEOPLE):
        triangles, size, problems = rig.check(build(pid), MAX_TRIANGLES, MAX_BYTES, NAMES + ['hand'])
        print(f'{pid}: {triangles} triangles, {size} bytes, ' + ('; '.join(problems) or 'OK'))
        failures += [f'{pid}: {p}' for p in problems]
    if failures:
        sys.exit('BUDGET OR RIG CHECK FAILED\n' + '\n'.join(failures))


main()
