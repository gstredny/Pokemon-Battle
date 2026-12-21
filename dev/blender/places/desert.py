"""Desert Canyon: red sand between scanned sandstone cliffs under a deep blue
sky. Flat-topped mesas step up in the distance, quiver trees and dry branches
stand about, and boulders lie along the canyon walls. Blowing sand and
tumbleweeds are added in the game (arenas/desert.js).
"""
import math
import os

import cards
import materials
import polyhaven
import props
import terrain

NAME = 'Desert Canyon'
SKY = 'goegap'
GROUND = 'red_sand'
PATCH = 'dry_ground_01'
MESA = 'cliff_side'
TREE = 'quiver_tree_02'
MODELS = {  # name: (Poly Haven id, most triangles kept, which piece of a set)
    'cliffs': ('namaqualand_cliff_02', 5000), 'walls': ('namaqualand_cliff_01', 3600), 'boulders': ('namaqualand_boulder_05', 1200),
    'stones': ('stone_01', 500), 'trunk': ('dead_tree_trunk_02', 1800),
}
CREDITS = [polyhaven.info(i) for i in [SKY, GROUND, PATCH, MESA, TREE]] + props.credits(MODELS)
# Flat-topped hills: (x, z, radius, height).
MESAS = [(-62, -104, 17, 17), (-16, -150, 20, 22), (40, -124, 15, 20), (92, -92, 20, 15), (-112, -64, 18, 18)]


def height(x, z):
    """Low dunes with wind-made crests."""
    dunes = terrain.rolling(x, z, amount=2.0, start=8.5, ramp=16.0)
    d = math.hypot(x, z)
    ripple = (1 - abs(math.sin(x * 0.11 + math.sin(z * 0.07) * 1.4))) * 1.6 * min(1.0, max(0.0, d - 20) / 30)
    return dunes + ripple


def mesa(name, x, z, radius, h, material):
    """A layered table mountain: rough walls that step in as they rise, and a flat top."""
    import bmesh
    import bpy
    segs, levels = 40, 9
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    rows = []
    for i in range(levels + 1):
        t = i / levels
        step = 1.28 - 0.30 * t - 0.07 * (i % 3 == 0)           # ledges every third layer
        row = []
        for j in range(segs):
            a = math.tau * j / segs
            r = radius * step * (0.82 + 0.36 * terrain.noise(math.cos(a) * 2.3 + x, math.sin(a) * 2.3 + z + t * 0.5))
            row.append(bm.verts.new(terrain.to_blender(x + math.sin(a) * r, h * t ** 0.85 - 1.5, z + math.cos(a) * r)))
        rows.append(row)
    for i in range(levels):
        for j in range(segs):
            f = bm.faces.new((rows[i][j], rows[i][(j + 1) % segs], rows[i + 1][(j + 1) % segs], rows[i + 1][j]))
            for loop, (u, v) in zip(f.loops, ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1))):
                loop[uv].uv = (u / segs * 8, v / levels * 2)
    top = bm.faces.new(rows[-1])
    for loop in top.loops:
        loop[uv].uv = (loop.vert.co.x / 12, loop.vert.co.y / 12)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def patch_maps():
    return polyhaven.texture(PATCH)


def build(rng):
    sand = materials.pbr('red_sand', polyhaven.texture(GROUND), max_px=1024)
    terrain.ground('ground', sand, height, size=280, cells=90, tiles=64)
    strata = materials.pbr('mesa_rock', polyhaven.texture(MESA), max_px=512)
    props.merge([mesa(f'mesa{i}', *spec, strata) for i, spec in enumerate(MESAS)], 'mesas')

    m = props.load_all(MODELS)
    # The canyon: long cliffs down both sides and one behind, all facing the fight.
    walls = []
    for x, z, k in ((-27, -14, 0.8), (28, -17, 0.85), (-34, -42, 1.1), (37, -46, 1.1)):
        walls.append((x, height(x, z) - 0.9, z, math.atan2(-x, -z) + math.pi + rng.uniform(-0.2, 0.2), k))
    props.scatter('cliffs', m['cliffs'], walls)
    props.scatter('walls', m['walls'], props.spots(rng, 4, 16, 27, height, arc=(95, 265), scale=(0.5, 0.75), sink=0.4))
    props.scatter('boulders', m['boulders'], props.spots(rng, 11, 9, 24, height, arc=(65, 295), scale=(1.2, 3.0), sink=0.15), cast=True)
    props.scatter('stones', m['stones'], props.spots(rng, 16, 7.8, 17, height, arc=(60, 300), scale=(3, 8)))
    props.scatter('trunk', m['trunk'], [(-10.5, height(-10.5, -5.5), -5.5, 0.7, 0.9), (13, height(13, -10), -10, 2.3, 0.8)], cast=True)

    shots = cards.photograph(TREE, SKY, os.path.join(polyhaven.CACHE, 'cards'), turns=(0, 130, 250), samples=20)
    tree_cards = [cards.card(f'quiver_card{i}', p, w, h) for i, (p, w, h) in enumerate(shots)]
    cards.forest('quiver_trees', tree_cards, props.spots(rng, 13, 10, 34, height, arc=(80, 280), scale=(1.6, 2.7)))
    return {'fog': 0.0035}
