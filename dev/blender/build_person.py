"""Builds the realistic trainers and exports models/trainers/<id>.glb.

    blender -b -P dev/blender/build_person.py -- george lauren
    python3 dev/blender/build_person.py george           (after `pip install bpy pillow`)
No ids builds everyone in people.py.

A person is a real human body (human.py) shaped to their age, with photographed
skin, fitted clothes and hair from people.py. They get the same joint names and
clips as the cartoon trainers of build_trainer.py, so the game drives both the
same way. Every bend also has a second, half-turned joint (<joint>Half, driven
by the game: half-joints.js), which keeps shoulders, elbows and knees from
pinching. Every export is read back and checked; any breach exits non-zero.
"""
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
import human  # noqa: E402
import person_clips  # noqa: E402
import rig  # noqa: E402
from people import PEOPLE  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
MAX_TRIANGLES = 32_000
MAX_BYTES = 1_700_000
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
    if options.get('sleeveless'):
        seam = abs(body.heads['upperarm_l'][0]) * 0.86
        for side in (1, -1):
            piece = clipped(piece, (side, 0.35, 0), seam + 0.35 * body.heads['upperarm_l'][1])
        reach = [v for v in piece['hides'] if abs(body.verts[v][0]) + 0.35 * body.verts[v][1]
                 < seam + 0.35 * body.heads['upperarm_l'][1] - 0.22]
        piece['hides'] = set(reach)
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


def cloth_pictures(folder, piece, options, size=1024):
    """(colour, bumps) for a garment, dyed if asked. The dye drops any printed logo and trim."""
    path = human.asset('clothes', folder)
    names = os.listdir(path)
    find = lambda kind: next((os.path.join(path, n) for n in names if n.endswith(kind + '.png')), None)
    img, mask = photo(find('diffuse'), size), uv_mask(piece, size)
    arr = np.asarray(img.convert('RGB'), float)
    if 'colour' in options:
        L = light(img)
        inside = mask[..., 0] > 0
        usual = np.median(L[inside])
        folds = L / usual
        if folder.startswith(('male_casual', 'female_casual')) and options['part'] == 'top':
            folds = np.where(abs(folds - 1) > 0.22, 1, folds)       # logo and trim, not cloth
        folds = np.clip(folds, 0.25, 1.6) ** 0.8
        keep = options.get('photo', 0)
        arr = arr * keep + (1 - keep) * np.clip(rgb(options['colour']) * folds[..., None], 0, 255)
    if find('ao'):
        shade = np.asarray(photo(find('ao'), size).convert('L'), float)[..., None] / 255
        arr = arr * (0.45 + 0.55 * shade)
    middle = (arr * mask).sum((0, 1)) / mask.sum()
    colour = Image.fromarray(np.clip(arr * mask + middle * (1 - mask), 0, 255).astype('uint8'))
    bumps = None
    if find('normal'):
        raw = np.asarray(photo(find('normal'), size).convert('RGB'), float)
        bumps = Image.fromarray((raw * mask + np.array([128, 128, 255]) * (1 - mask)).astype('uint8'))
    return colour, bumps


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

    def mesh(self, name, piece, table, material, keep=1.0):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in piece['verts']], [], [f for f, _ in piece['faces']])
        layer = me.uv_layers.new(name='UV')
        uv = [piece['uvs'][t] for _, ts in piece['faces'] for t in ts]
        layer.data.foreach_set('uv', np.array(uv, float).ravel())
        me.shade_smooth()
        me.materials.append(material)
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

    pieces = []                                       # (name, piece, material options)
    hidden = set()
    for part_of, part, options in look['wear']:
        options = dict(options, part=part)
        piece = garment(body, part_of, part, options)
        if part_of.startswith('shoes') and any(p == 'bottom' and 'hem' not in o for _, p, o in look['wear']):
            piece = clipped(piece, (0, 1, 0), body.heads['foot_l'][1] + 0.1)      # socks stay under long trousers
        hidden |= piece['hides']
        pieces.append((f'{part_of}-{part}', piece, 'cloth', (part_of, options)))
    if 'skirt' in look:
        colour, length = look['skirt']
        piece = skirt(body, length)
        hidden |= piece['hides']
        pieces.append(('skirt', piece, 'plain', colour))
    skin = body.body()
    skin['faces'] = [(v, t) for v, t in skin['faces'] if not all(i in hidden for i in v)]
    lips = inside_mouth(body)
    skin['faces'] = [(v, t) for v, t in skin['faces'] if not all(i in lips for i in v)]

    # Everything posed, then moved to metres, feet on the ground, Blender's axes.
    whole = body.posed(body.verts, body.weights)[body.groups['body']]
    scale = look['height'] / (whole[:, 1].max() - whole[:, 1].min())
    shoe = next(p for n, p, *_ in pieces if n.startswith('shoes'))
    ground = body.posed(shoe['verts'], shoe['weights'])[:, 1].min()
    place = lambda p: np.stack([p[..., 0], -p[..., 2], p[..., 1] - ground], -1) * scale

    joints = {}
    for joint, (_, bone) in JOINTS.items():
        joints[joint] = place(body.joint(bone)) if bone else None
    hip = (joints['hipL'] + joints['hipR']) / 2
    joints['hips'] = np.array([0, hip[1], hip[2]])
    joints['torso'] = place(body.joint('spine_01')) * np.array([0, 1, 1])
    stage.armature(joints)

    def add(name, piece, material, keep=1.0):
        piece = used_only(piece)
        table = game_weights(body, piece['weights'])
        piece['verts'] = place(body.posed(piece['verts'], piece['weights']))
        return stage.mesh(name, piece, table, material, keep)

    skin_obj = add('skin', skin, stage.material('skin', 0.6, picture=skin_picture(look, skin)))
    tops = [skin_obj]
    for name, piece, kind, extra in pieces:
        if kind == 'cloth':
            colour, bumps = cloth_pictures(extra[0], piece, extra[1])
            material = stage.material(name, 0.88, picture=colour, bumps=bumps, two_sided=True)
        else:
            material = stage.material(name, 0.9, colour=extra, two_sided=True)
        tops.append(add(name, piece, material))
    eyes = body.fit('eyes/high-poly')
    add('eyes', eyes, stage.material('eyes', 0.12, cutout=True, picture=photo(
        human.asset('eyes', 'materials', look['eyes'] + '_eye.png'), 256)), keep=0.5)
    for kind, folder_name in (('hair', 'hair'), ('brows', 'eyebrows')):
        style, colour, *cut = look[kind]
        path = human.asset(folder_name, style)
        source = next(f for f in sorted(os.listdir(path)) if f.endswith('.png') and 'normal' not in f)
        img = strands(os.path.join(path, source), colour, *((1024, 0.35, 1.0) if kind == 'hair' else (256, 0.7, 1.8)))
        piece = body.fit(f'{folder_name}/{style}')
        if cut:
            piece = clipped(piece, (0, -1, 0), cut[0] - body.verts[body.groups['joint-mouth']][:, 1].mean())
        add(kind, piece, stage.material(kind, 0.55, picture=img, cutout=True, two_sided=True), keep=min(1, 2200 / len(piece['faces'])))
    if 'mustache' in look:
        mustache(stage, body, place, skin_obj, look['mustache'])
    if 'pendant' in look:
        pendant(stage, joints, tops, look['pendant'])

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


def headed(stage, name, verts, uvs, faces, material, joint='head'):
    table = np.zeros((len(verts), len(NAMES)))
    table[:, NAMES.index(joint)] = 1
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
    headed(stage, 'mustache', verts, uvs, faces, stage.material('mustache', 0.6, picture=bristles(colour), cutout=True, two_sided=True))


def pendant(stage, joints, objs, colour):
    """A thin chain lying on the chest with a small drop."""
    tree = tree_of(objs)
    neck, breast = joints['head'][2] - 0.075, joints['torso'][2] + (joints['head'][2] - joints['torso'][2]) * 0.56
    path = []
    for k in np.linspace(-1, 1, 25):
        x, z = 0.062 * k, breast + (neck - breast) * abs(k) ** 1.25
        hit, normal, *_ = tree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
        if hit:                                       # past the side of the neck there is nothing to lie on
            path.append(hit + normal * 0.0035)
    verts, faces = [], []
    for p in path:
        for a in range(3):
            verts.append((p.x, p.y + 0.0016 * math.cos(a * 2.094), p.z + 0.0016 * math.sin(a * 2.094)))
    for i in range(len(path) - 1):
        for a in range(3):
            q = [i * 3 + a, i * 3 + (a + 1) % 3, i * 3 + 3 + (a + 1) % 3, i * 3 + 3 + a]
            faces.append((q, q))
    drop, n = path[len(path) // 2] + Vector((0, -0.003, -0.011)), len(verts)
    rings = 6
    for i in range(rings + 1):
        for a in range(8):
            t = math.pi * i / rings
            r = 0.0085 * math.sin(t)
            verts.append((drop.x + r * math.cos(a * math.pi / 4), drop.y + 0.5 * r * math.sin(a * math.pi / 4), drop.z + 0.012 * math.cos(t)))
    for i in range(rings):
        for a in range(8):
            q = [n + i * 8 + a, n + i * 8 + (a + 1) % 8, n + i * 8 + 8 + (a + 1) % 8, n + i * 8 + 8 + a]
            faces.append((q, q))
    mat = stage.material('pendant', 0.25, colour=colour, two_sided=True)
    mat.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.6
    headed(stage, 'pendant', verts, [(0, 0)] * len(verts), faces, mat, 'torso')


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
