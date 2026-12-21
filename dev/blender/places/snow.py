"""Frozen Peak: a frozen lake high in snowy mountains at sunrise. White ridges
rise behind the fight, snow lies on the scanned rocks, firs stand frosted, and
clusters of blue ice crystals grow around the circle. Falling snow and the
glint on the ice are added in the game (arenas/snow.js).
"""
import math
import os

import bpy

import cards
import materials
import polyhaven
import props
import terrain
from places.cave import crystal_cluster

NAME = 'Frozen Peak'
SKY = 'winter_lake_01'
GROUND = 'snow_02'
PATCH = 'snow_floor'
TREE = 'fir_tree_01'
MODELS = {  # name: (Poly Haven id, most triangles kept, which piece of a set)
    'crags': ('rock_face_02', 2600), 'cliffs': ('rock_face_01', 2600), 'boulders': ('boulder_01', 1500), 'stones': ('rock_07', 450),
}
CREDITS = [polyhaven.info(i) for i in [SKY, GROUND, PATCH, TREE]] + props.credits(MODELS)
LAKE = {'x': 4.0, 'z': -19.0, 'rx': 15.0, 'rz': 7.0}


def lake_distance(x, z):
    """Below 1 inside the lake's oval."""
    return math.hypot((x - LAKE['x']) / LAKE['rx'], (z - LAKE['z']) / LAKE['rz'])


def height(x, z):
    """Soft drifts near the fight, a hollow for the lake, and sharp white peaks far behind."""
    d = math.hypot(x, z)
    k = min(1.0, max(0.0, (lake_distance(x, z) - 1.0) / 0.5))
    drifts = terrain.rolling(x, z, amount=1.8, start=8.0, ramp=12.0) * k - 0.25 * (1 - k)
    if d < 55 or z > 10:
        return drifts
    n = 1 - abs(terrain.noise(x * 0.022 + 5, z * 0.022) * 2 - 1)      # ridged noise makes sharp crests
    n += (1 - abs(terrain.noise(x * 0.06, z * 0.06 + 9) * 2 - 1)) * 0.35
    return drifts + min(1.0, (d - 55) / 60) * n * n * 15 * min(1.0, (10 - z) / 30)


def snow_caps(mesh, material, steepest=0.55):
    """Snow on every face of a rock that looks up."""
    mesh.materials.append(material)
    slot = len(mesh.materials) - 1
    for p in mesh.polygons:
        if p.normal.z > steepest:
            p.material_index = slot


def frost(path):
    """A copy of a tree picture with snow on its needles: the brighter the needle, the whiter."""
    import numpy as np
    out = path.replace('.png', '-frost.png')
    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    lum = px[..., :3].mean(axis=2)
    seen = px[..., 3] > 0.5
    lo, hi = np.percentile(lum[seen], [25, 85])
    k = np.clip((lum - lo) / (hi - lo), 0, 1)[..., None] * 0.85
    px[..., :3] = px[..., :3] * (1 - k) + np.array([0.86, 0.91, 1.0]) * k
    fresh = bpy.data.images.new('frost', w, h, alpha=True)
    fresh.pixels.foreach_set(px.ravel())
    fresh.filepath_raw, fresh.file_format = out, 'PNG'
    fresh.save()
    return out


def lake(material):
    n = 56
    ring = [terrain.to_blender(LAKE['x'] + math.sin(math.tau * j / n) * LAKE['rx'] * 1.05, -0.12,
                               LAKE['z'] + math.cos(math.tau * j / n) * LAKE['rz'] * 1.05) for j in range(n)]
    mesh = bpy.data.meshes.new('ice_lake')
    mesh.from_pydata(ring, [], [tuple(range(n))])
    mesh.materials.append(material)
    obj = bpy.data.objects.new('ice_lake', mesh)
    bpy.context.scene.collection.objects.link(obj)


def patch_maps():
    return polyhaven.texture(PATCH)


def build(rng):
    snow = materials.pbr('snow', polyhaven.texture(GROUND), max_px=1024)
    terrain.ground('ground', snow, height, size=280, cells=104, tiles=60)
    lake(materials.flat('ice', (0.16, 0.42, 0.62, 1), roughness=0.05))

    m = props.load_all(MODELS)
    cap = materials.flat('snow_cap', (0.9, 0.94, 1.0, 1), roughness=0.75)
    for name in m:
        snow_caps(m[name], cap)
    wet = lambda x, z: lake_distance(x, z) < 1.15
    props.scatter('cliffs', m['cliffs'], props.spots(rng, 4, 20, 38, height, arc=(110, 250), scale=(1.2, 2.0), sink=0.8, keep_out=wet))
    props.scatter('crags', m['crags'], props.spots(rng, 5, 14, 30, height, arc=(85, 275), scale=(0.6, 1.0), sink=0.5, keep_out=wet))
    props.scatter('boulders', m['boulders'], props.spots(rng, 9, 9, 24, height, arc=(70, 290), scale=(0.8, 1.7), sink=0.25, keep_out=wet), cast=True)
    props.scatter('stones', m['stones'], props.spots(rng, 14, 7.8, 15, height, arc=(60, 300), scale=(2.5, 5.0), keep_out=wet))

    crystal = materials.flat('ice_crystal', (0.16, 0.55, 0.95, 1), roughness=0.08, emission=0.25)
    for c in range(2):
        cluster = crystal_cluster(f'icespike{c}', crystal, rng, 8)
        props.scatter(f'icespike{c}', cluster, props.spots(rng, 6, 9, 19, height, arc=(75, 285), scale=(0.9, 2.2)), tilt=0.12)

    shots = cards.photograph(TREE, SKY, os.path.join(polyhaven.CACHE, 'cards'), samples=20)
    tree_cards = [cards.card(f'fir_card{i}', frost(p), w, h) for i, (p, w, h) in enumerate(shots)]
    cards.forest('young_firs', tree_cards, props.spots(rng, 9, 13, 24, height, arc=(95, 265), scale=(0.3, 0.5), keep_out=wet))
    cards.forest('forest', tree_cards, props.spots(rng, 34, 28, 62, height, arc=(95, 265), scale=(0.7, 1.15), keep_out=wet))
    return {'fog': 0.006}
