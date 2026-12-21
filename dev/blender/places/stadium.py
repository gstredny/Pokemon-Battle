"""The Stadium: a night match. A striped grass pitch sits in a bowl of steep
stands packed with fans, four floodlight towers stand over it, glowing boards
run around the edge, and a big screen hangs at the back. The crowd's waves, the
light beams, the boards and the screen's picture run in the game
(arenas/stadium.js).
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

import materials
import polyhaven
import props
import terrain
from places.city import FAN_SHIRTS

NAME = 'Stadium'
SKY = 'moonlit_golf'
SKY_PX = 2048        # the stands hide everything but the night sky
GROUND = 'leafy_grass'
PATCH = 'concrete_floor_worn_001'
CONCRETE = 'square_concrete_pavers'
CREDITS = [polyhaven.info(i) for i in [SKY, GROUND, PATCH, CONCRETE]]
TIERS, RISE, DEEP = 13, 0.62, 1.05
INNER = (20.0, 16.0)             # the pitch's half-width and half-depth, before the stands start
ARC = (58, 302)                  # the stands' compass sweep; the camera's side stays open
CENTRE_Z = -3.0
TOWERS = [(-31, -26), (31, -26), (-40, 2), (40, 2)]
TOWER_HEIGHT = 21.0


def height(x, z):
    return 0.0


def bowl(angle, out):
    """A point `out` metres back from the edge of the pitch, along compass `angle` (radians)."""
    return math.sin(angle) * (INNER[0] + out), CENTRE_Z + math.cos(angle) * (INNER[1] + out)


def _object(name, bm, *mats):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def pitch(material, dark):
    """The grass, mown in light and dark stripes."""
    g = terrain.ground('ground', material, height, size=120, cells=48, tiles=34)
    g.data.materials.append(dark)
    for p in g.data.polygons:
        p.material_index = int(math.floor(p.center.x / 2.5)) % 2


def stands(concrete, trim):
    """The stepped bowl, with a wall around the pitch and a roof edge at the top."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    n = 72
    profile = [(0.0, 0.0), (0.0, 1.1)]
    for t in range(TIERS):
        profile += [((t + 1) * DEEP, 1.1 + t * RISE), ((t + 1) * DEEP, 1.1 + (t + 1) * RISE)]
    top = profile[-1]
    profile += [(top[0] + 2.0, top[1]), (top[0] + 2.0, top[1] + 4.6), (top[0] - 3.2, top[1] + 5.4), (top[0] - 3.2, top[1] + 5.0)]
    rows = []
    for i in range(n + 1):
        a = math.radians(ARC[0] + (ARC[1] - ARC[0]) * i / n)
        rows.append([bm.verts.new(terrain.to_blender(bowl(a, out)[0], y, bowl(a, out)[1])) for out, y in profile])
    for i, (r0, r1) in enumerate(zip(rows, rows[1:])):
        for k in range(len(profile) - 1):
            f = bm.faces.new((r0[k], r1[k], r1[k + 1], r0[k + 1]))
            f.material_index = 1 if k == 0 or k >= len(profile) - 4 else 0
            for loop, (u, v) in zip(f.loops, ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1))):
                loop[uv].uv = (u * 0.8, v * 0.35)
    o = _object('stands', bm, concrete, trim)
    concrete.use_backface_culling = trim.use_backface_culling = False
    return o


def fan_mesh(name, shirt, skin, arms=False):
    """A tiny fan, few enough triangles that a thousand of them are cheap."""
    bm = bmesh.new()
    body = bmesh.ops.create_cone(bm, cap_ends=False, segments=6, radius1=0.2, radius2=0.25, depth=0.6)   # shoulders wider than the hips
    bmesh.ops.scale(bm, verts=body['verts'], vec=(1.15, 0.7, 1))
    bmesh.ops.translate(bm, verts=body['verts'], vec=(0, 0, 0.3))
    head = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.15)
    bmesh.ops.translate(bm, verts=head['verts'], vec=(0, 0, 0.78))
    if arms:   # some hold both arms up
        for side in (-1, 1):
            arm = bmesh.ops.create_cone(bm, cap_ends=False, segments=3, radius1=0.07, radius2=0.05, depth=0.5)
            bmesh.ops.rotate(bm, verts=arm['verts'], cent=(0, 0, 0), matrix=Matrix.Rotation(side * 0.35, 3, 'Y'))
            bmesh.ops.translate(bm, verts=arm['verts'], vec=(side * 0.33, 0, 0.8))
    for f in bm.faces:
        f.material_index = 1 if f.calc_center_median().z > 0.61 else 0
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(shirt)
    mesh.materials.append(skin)
    return mesh


def led_boards(material):
    """The glowing boards on the wall around the pitch. UVs: u runs once per 8 m, v up the board."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    n, along, last, rows = 96, 0.0, None, []
    for i in range(n + 1):
        x, z = bowl(math.radians(ARC[0] + (ARC[1] - ARC[0]) * i / n), -0.06)
        if last:
            along += math.hypot(x - last[0], z - last[1])
        last = (x, z)
        rows.append((bm.verts.new(terrain.to_blender(x, 0.12, z)), bm.verts.new(terrain.to_blender(x, 1.02, z)), -along / 8))   # the sweep runs right to left as the camera sees it
    for (a0, b0, u0), (a1, b1, u1) in zip(rows, rows[1:]):
        f = bm.faces.new((a0, b0, b1, a1))
        for loop, c in zip(f.loops, ((u0, 0), (u0, 1), (u1, 1), (u1, 0))):
            loop[uv].uv = c
    material.use_backface_culling = False
    return _object('led_boards', bm, material)


def tower(name, x, z, steel, lamp):
    """A lattice mast with a tilted bank of lamps facing the pitch."""
    bm = bmesh.new()

    def bar(a, b, r):
        a, b = terrain.to_blender(*a), terrain.to_blender(*b)
        a, b = Vector(a), Vector(b)
        c = bmesh.ops.create_cone(bm, cap_ends=False, segments=5, radius1=r, radius2=r, depth=(b - a).length)
        bmesh.ops.transform(bm, verts=c['verts'], matrix=Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4())

    legs = [(-0.8, -0.8), (0.8, -0.8), (0.8, 0.8), (-0.8, 0.8)]
    for k, (dx, dz) in enumerate(legs):
        bar((x + dx, 0, z + dz), (x + dx * 0.45, TOWER_HEIGHT, z + dz * 0.45), 0.09)
        ex, ez = legs[(k + 1) % 4]
        for s in range(6):
            y0, y1 = TOWER_HEIGHT * s / 6, TOWER_HEIGHT * (s + 1) / 6
            t0, t1 = 1 - 0.55 * s / 6, 1 - 0.55 * (s + 1) / 6
            bar((x + dx * t0, y0, z + dz * t0), (x + ex * t1, y1, z + ez * t1), 0.045)
    # The lamp bank: a frame of round lamps turned toward the middle of the pitch.
    at = Vector(terrain.to_blender(x, TOWER_HEIGHT + 1.2, z))
    look = (Vector(terrain.to_blender(0, 0, CENTRE_Z)) - at).normalized()
    turn = look.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    back = bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(at) @ turn @ Matrix.Diagonal((5.4, 3.4, 0.25, 1)))
    first = len(bm.faces)
    bm.faces.ensure_lookup_table()
    for i in range(6):
        for j in range(4):
            spot = Matrix.Translation(at) @ turn @ Matrix.Translation(((i - 2.5) * 0.86, (j - 1.5) * 0.8, 0.16))
            bmesh.ops.create_circle(bm, cap_ends=True, segments=10, radius=0.33, matrix=spot)
    bm.faces.ensure_lookup_table()
    for f in list(bm.faces)[first:]:
        f.material_index = 1
        if f.normal.dot(look) < 0:
            f.normal_flip()
    return _object(name, bm, steel, lamp)


def screen(steel, glow):
    """The big screen over the back stand. UVs cover the picture once."""
    y, z, w, h = 14.6, CENTRE_Z - INNER[1] - TIERS * DEEP + 1.0, 15.0, 6.6
    bm = bmesh.new()
    frame = bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, verts=frame['verts'], vec=(w + 0.8, 0.5, h + 0.8))
    bmesh.ops.translate(bm, verts=frame['verts'], vec=terrain.to_blender(0, y, z))
    _object('screen_frame', bm, steel)
    mesh = bpy.data.meshes.new('big_screen')
    mesh.from_pydata([terrain.to_blender(px, py, z + 0.3) for px, py in ((-w / 2, y - h / 2), (w / 2, y - h / 2), (w / 2, y + h / 2), (-w / 2, y + h / 2))], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name='UVMap')
    for loop, co in zip(mesh.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[loop.index].uv = co
    mesh.materials.append(glow)
    obj = bpy.data.objects.new('big_screen', mesh)
    bpy.context.scene.collection.objects.link(obj)


def patch_maps():
    return polyhaven.texture(PATCH)


def build(rng):
    pitch(materials.pbr('pitch_light', polyhaven.texture(GROUND), max_px=512), materials.pbr('pitch_dark', polyhaven.texture(GROUND), max_px=512))
    concrete = materials.pbr('stand_concrete', polyhaven.texture(CONCRETE), max_px=256)
    steel = materials.flat('steel', (0.16, 0.18, 0.22, 1), roughness=0.5, metallic=0.6)
    stands(concrete, materials.flat('stand_trim', (0.05, 0.09, 0.2, 1), roughness=0.6))
    led_boards(materials.flat('led', (1, 1, 1, 1), roughness=0.4, emission=1.0))
    screen(steel, materials.flat('screen_glow', (1, 1, 1, 1), roughness=0.4, emission=1.0))
    lamp = materials.flat('lamp_glow', (1, 0.98, 0.92, 1), roughness=0.3, emission=6.0)
    props.merge([tower(f'tower{i}', x, z, steel, lamp) for i, (x, z) in enumerate(TOWERS)], 'towers')

    skins = [materials.flat(f'fan_skin{i}', c, roughness=0.7) for i, c in enumerate([(0.85, 0.65, 0.5, 1), (0.45, 0.28, 0.18, 1), (0.95, 0.78, 0.65, 1)])]
    shirts = [materials.flat(f'fan_shirt{i}', c, roughness=0.8) for i, c in enumerate(FAN_SHIRTS)]
    meshes = [fan_mesh(f'crowd{i}', s, skins[i % 3], arms=i % 2 == 0) for i, s in enumerate(shirts)]
    seats = [[] for _ in meshes]
    for t in range(TIERS):
        out = (t + 0.45) * DEEP
        a = math.radians(ARC[0] + 1.5)
        while a < math.radians(ARC[1] - 1.5):
            x, z = bowl(a, out)
            if rng.random() < 0.86:
                seats[rng.randrange(len(meshes))].append((x, 1.1 + t * RISE, z, math.atan2(-x, -(z - CENTRE_Z)), rng.uniform(0.9, 1.12)))
            a += 0.72 / math.hypot(math.cos(a) * (INNER[0] + out), math.sin(a) * (INNER[1] + out))
    for i, mesh in enumerate(meshes):
        props.scatter(f'crowd{i}', mesh, seats[i])
    return {'fog': 0.002, 'lamps': [[x, TOWER_HEIGHT + 1.2, z] for x, z in TOWERS], 'fans': sum(map(len, seats))}
