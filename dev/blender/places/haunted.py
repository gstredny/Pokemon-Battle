"""Haunted Ruins: a moonlit old courtyard in the woods. Broken castle walls with
a great door, an iron gate and a stone statue stand behind the fight, bare
twisted trees reach up around it, and lanterns light the cobbles. The mist,
the flicker and the floating wisps are added in the game (arenas/haunted.js).
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

import materials
import polyhaven
import props
import terrain

NAME = 'Haunted Ruins'
SKY = 'kloppenheim_02'
GROUND = 'brown_mud_leaves_01'
PATCH = 'cobblestone_floor_08'
WALL = 'castle_brick_01'
BARK = 'bark_willow'
MODELS = {  # name: (Poly Haven id, most triangles kept, which piece of a set)
    'statue': ('gothic_statue', 4500), 'gate': ('large_iron_gate', 5000), 'door': ('large_castle_door', 2500),
    'stumps': ('tree_stump_01', 1500), 'lanterns': ('Lantern_01', 1600), 'boulders': ('boulder_01', 1200), 'trunk': ('dead_tree_trunk_02', 1600),
}
CREDITS = [polyhaven.info(i) for i in [SKY, GROUND, PATCH, WALL, BARK]] + props.credits(MODELS)
# Lanterns on their posts: (x, z). The game lights these spots.
LAMPS = [(-8.6, -5.2), (8.9, -7.4), (-3.6, -12.2), (4.6, -12.2)]
POST = 1.55


def height(x, z):
    return terrain.rolling(x, z, amount=1.9, start=9.0, ramp=14.0)


def _object(name, bm, *mats):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def wall(name, x0, x1, z, tops, material, thick=0.9, tile=2.4):
    """A broken wall from x0 to x1 whose top follows `tops`, a list of heights along it."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    n = len(tops) - 1
    cols = []
    for i, top in enumerate(tops):
        x = x0 + (x1 - x0) * i / n
        cols.append([bm.verts.new(terrain.to_blender(x, y, zz)) for y, zz in ((-0.6, z), (top, z), (top, z - thick), (-0.6, z - thick))])
    for a, b in zip(cols, cols[1:]):
        for i in range(3):
            bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
    bm.faces.new(cols[0])
    bm.faces.new(cols[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        side = abs(f.normal.x) > 0.7
        for loop in f.loops:
            c = loop.vert.co
            flat_top = f.normal.z > 0.7
            loop[uv].uv = ((c.y if side else c.x) / tile, (c.y if flat_top else c.z) / tile)
    return _object(name, bm, material)


def bare_tree(name, material, rng, levels=4):
    """A leafless, twisted tree: tapering limbs that fork and bend as they climb."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')

    def limb(at, way, length, radius, level):
        sides = max(4, 8 - level * 2)
        steps = 4 if level < 2 else 3
        ring = None
        for s in range(steps + 1):
            t = s / steps
            r = radius * (1 - 0.55 * t)
            turn = way.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            now = [bm.verts.new(at + turn @ Vector((math.cos(math.tau * k / sides) * r, math.sin(math.tau * k / sides) * r, 0))) for k in range(sides)]
            if ring:
                for k in range(sides):
                    f = bm.faces.new((ring[k], ring[(k + 1) % sides], now[(k + 1) % sides], now[k]))
                    f.smooth = True
                    for loop, (u, v) in zip(f.loops, ((k, t), (k + 1, t), (k + 1, t + 0.25), (k, t + 0.25))):
                        loop[uv].uv = (u / sides * 2, v * length)
            ring = now
            if s < steps:
                at = at + way * (length / steps)
                way = (way + Vector((rng.uniform(-0.32, 0.32), rng.uniform(-0.32, 0.32), rng.uniform(-0.1, 0.18)))).normalized()
        if level < levels:
            for _ in range(2 if level else 3):
                fork = Matrix.Rotation(rng.uniform(0.45, 1.0), 4, Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0.1)).normalized())
                limb(at, (fork @ way).normalized(), length * rng.uniform(0.6, 0.8), radius * 0.45, level + 1)

    limb(Vector((0, 0, -0.2)), Vector((0, 0, 1)), 2.0, 0.26, 0)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    return mesh


def standing_stone(name, material):
    """An old rounded marker stone."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    outline = [(-0.36, 0), (0.36, 0), (0.36, 0.75)] + [(math.cos(a) * 0.36, 0.75 + math.sin(a) * 0.3) for a in [math.pi * k / 8 for k in range(1, 8)]] + [(-0.36, 0.75)]
    front = [bm.verts.new((x, -0.09, y)) for x, y in outline]
    back = [bm.verts.new((x, 0.09, y)) for x, y in outline]
    bm.faces.new(front)
    bm.faces.new(back)
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        for loop in f.loops:
            loop[uv].uv = (loop.vert.co.x * 0.8, loop.vert.co.z * 0.8)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    return mesh


def posts(material):
    """The poles the lanterns stand on."""
    bm = bmesh.new()
    for x, z in LAMPS:
        cone = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.09, radius2=0.07, depth=POST + 0.4)
        bmesh.ops.translate(bm, verts=cone['verts'], vec=terrain.to_blender(x, height(x, z) + (POST - 0.4) / 2, z))
        top = bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, verts=top['verts'], vec=(0.42, 0.42, 0.06))
        bmesh.ops.translate(bm, verts=top['verts'], vec=terrain.to_blender(x, height(x, z) + POST, z))
    return _object('lamp_posts', bm, material)


def patch_maps():
    return polyhaven.texture(PATCH)


def build(rng):
    mud = materials.pbr('dark_mud', polyhaven.texture(GROUND), max_px=768)
    terrain.ground('ground', mud, height, size=220, cells=80, tiles=56)

    brick = materials.pbr('castle_wall', polyhaven.texture(WALL), max_px=768)
    ruins = [
        wall('wall_l', -13.5, -2.1, -15.5, [1.4, 2.6, 2.3, 3.6, 4.4, 4.1, 5.2, 5.6, 5.4], brick),
        wall('wall_r', 2.1, 13.0, -15.5, [5.4, 5.7, 4.8, 5.0, 3.4, 2.2, 2.8, 1.2], brick),
        wall('arch', -2.1, 2.1, -15.5, [5.5, 5.9, 5.8, 5.5], brick),
        wall('tower', -17.5, -12.8, -19.5, [8.4, 9.2, 7.6, 8.8, 6.2], brick, thick=4.0),
        wall('tower_r', 13.5, 17.0, -21.0, [5.5, 7.4, 6.2, 4.1], brick, thick=3.2),
    ]
    props.merge(ruins, 'ruins')

    m = props.load_all(MODELS)
    props.place('door', m['door'], 0, -0.1, -15.35, turn=0.0, size=1.25)
    props.place('gate', m['gate'], 11.8, height(11.8, -9.0), -9.0, turn=-0.75, size=1.0)
    props.place('statue', m['statue'], -10.2, height(-10.2, -9.0), -9.0, turn=0.75, size=1.55, cast=True)
    props.scatter('stumps', m['stumps'], props.spots(rng, 5, 9, 17, height, arc=(70, 290), scale=(0.8, 1.3)), cast=True)
    props.scatter('boulders', m['boulders'], props.spots(rng, 7, 9, 22, height, arc=(65, 295), scale=(0.6, 1.2), sink=0.2))
    props.place('trunk', m['trunk'], 9.6, 0.05, -1.2, turn=1.2, size=0.8, cast=True)

    stone = standing_stone('marker', materials.pbr('marker_stone', polyhaven.texture(WALL), max_px=256))
    props.scatter('markers', stone, props.spots(rng, 13, 9.5, 18, height, arc=(80, 280), scale=(0.9, 1.5), sink=0.1), tilt=0.14)

    posts(materials.flat('lamp_wood', (0.09, 0.06, 0.04, 1), roughness=0.9))
    props.scatter('lanterns', m['lanterns'], [(x, height(x, z) + POST + 0.03, z, rng.random() * 6, 1.9) for x, z in LAMPS])

    bark = materials.pbr('dead_bark', polyhaven.texture(BARK), max_px=256)
    for i in range(3):
        tree = bare_tree(f'bare_tree{i}', bark, rng)
        near = props.spots(rng, 2, 10, 16, height, arc=(80, 280), scale=(1.0, 1.5), sink=0.1, keep_out=lambda x, z: abs(x) < 6)
        far = props.spots(rng, 7, 21, 46, height, arc=(100, 260), scale=(1.4, 2.4), sink=0.1)
        props.scatter(f'bare_trees{i}', tree, near + far)
    return {'fog': 0.016, 'lamps': [[x, round(height(x, z) + POST + 0.3, 2), z] for x, z in LAMPS]}
