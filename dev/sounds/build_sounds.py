"""Builds the game's sounds into sounds/, from CC0 recordings only.

    python3 dev/sounds/build_sounds.py                 # every sound; needs curl and ffmpeg
    python3 dev/sounds/build_sounds.py hit-1 cry-bird  # only these, keeping the rest

Every source is a recording of something real, released under CC0 on Freesound;
its page is checked for the CC0 licence before the public preview is used (no
account needed). Before adding one, read its description: many "sound effects"
there are made with a synthesizer or by AI, and those are not wanted here.

Each sound is cut to length, starts at once, and is levelled by what a phone's
little speaker can play (nothing much below 350 Hz), so a deep boom is as loud
in the hand as a slap; one that is nearly all bass has some of it taken out.
Writes sounds/LICENSES.md, and removes sounds no longer in the table.
"""
import array
import html
import json
import math
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
CACHE = os.path.join(ROOT, 'dev', 'blender', 'cache', 'sounds', 'freesound')
OUT = os.path.join(ROOT, 'sounds')
RATE = 44100
LOUD = -17   # dB: the loudest tenth of a second of a 0 dB sound, as a phone plays it
PEAK = -1.5  # dB

# name: (Freesound id, start seconds, length seconds, louder or softer in dB, extra ffmpeg filters)
SOUNDS = {
    # A Pokemon's voice when it is picked, comes out of its ball, or faints: real animals (and a stone, a bowl, a bush).
    'cry-mouse': (435748, 0.05, 1.1, -3), 'cry-canine': (420449, 0.0, 0.6, -2), 'cry-bird': (575525, 0.0, 1.3, -4),
    'cry-dragon': (466830, 0.0, 1.55, -1), 'cry-turtle': (342204, 0.0, 1.7, -2), 'cry-frog': (536759, 0.08, 0.5, -2),
    'cry-ghost': (465697, 0.18, 1.25, -3), 'cry-psychic': (271370, 0.0, 1.8, -4), 'cry-fighter': (397276, 0.0, 0.45, -2),
    'cry-beast': (763026, 1.9, 1.7, -1), 'cry-rock': (844329, 0.0, 1.3, -2), 'cry-whale': (684188, 0.05, 2.2, -3),
    'cry-fairy': (448084, 0.0, 0.6, -4), 'cry-plant': (648958, 1.1, 1.4, -4), 'cry-bug': (482733, 5.6, 1.0, -5),
    # An attack setting off.
    'move-fire': (683179, 0.0, 1.3, -2), 'move-water': (563021, 0.4, 1.7, -3), 'move-electric': (210878, 0.06, 1.1, -4),
    'move-grass': (106114, 0.0, 1.3, -4), 'move-ice': (342546, 0.44, 1.5, -3), 'move-psychic': (198403, 0.0, 1.6, -6),
    'move-ghost': (346237, 0.6, 1.7, -4), 'move-dragon': (466830, 1.62, 1.6, -1), 'move-poison': (539823, 1.25, 1.6, -4),
    'move-flying': (389634, 0.08, 0.6, -2), 'move-bug': (482733, 2.28, 1.1, -5), 'move-fairy': (683323, 0.0, 1.9, -6),
    'move-steel': (581594, 0.3, 1.2, -5), 'move-dark': (169867, 0.3, 1.5, -3),
    'rush': (683101, 0.12, 0.5, -3), 'gust': (381853, 0.5, 1.5, -2), 'quake': (222521, 0.15, 2.0, 0, 'highpass=f=180'), 'rockfall': (488660, 0.0, 1.9, -2),
    # An attack landing. The blow on the body ('hit') is played on top.
    'land-fire': (186932, 0.85, 1.6, 0), 'land-water': (442773, 0.0, 1.6, -1), 'land-electric': (396240, 0.12, 1.1, -3),
    'land-grass': (106113, 0.0, 0.8, -2), 'land-ice': (221528, 0.3, 0.9, -3), 'land-psychic': (369428, 0.05, 1.8, -2),
    'land-ghost': (850703, 0.07, 0.6, -2), 'land-dragon': (587193, 0.0, 1.8, 0), 'land-rock': (512243, 6.58, 1.5, 0),
    'land-ground': (389630, 0.14, 0.7, 0), 'land-poison': (445109, 0.0, 0.42, -1), 'land-flying': (72190, 0.0, 0.4, -2),
    'land-bug': (348112, 0.0, 0.3, -2), 'land-fairy': (369506, 0.0, 0.85, -6), 'land-steel': (471095, 0.96, 1.0, -4),
    'land-dark': (420674, 0.03, 0.4, -3), 'thunder': (840628, 0.6, 2.6, 1), 'explosion': (587194, 0.0, 2.4, 2),
    'hit-1': (104183, 0.35, 0.45, 0), 'hit-2': (348243, 0.0, 0.4, 0, 'highpass=f=140'), 'hit-3': (390462, 0.0, 0.35, 0, 'highpass=f=140'),
    'hit-big-1': (348244, 0.0, 0.5, 2, 'highpass=f=140'), 'hit-big-2': (701309, 0.0, 1.2, 2), 'miss-1': (60013, 0.0, 0.38, -3), 'miss-2': (72191, 0.0, 0.4, -3),
    # Around the fight.
    'throw': (346373, 0.08, 0.25, -5), 'ball-open': (392624, 0.12, 0.55, -2), 'recall': (234782, 0.0, 0.7, -9, 'areverse'),
    'faint': (504626, 0.3, 1.1, 0), 'heal': (419594, 0.08, 2.2, -5), 'boost': (369428, 0.05, 1.3, -4, 'areverse'),
    'tap': (692828, 0.0, 0.2, -9), 'vs': (222517, 0.0, 2.6, 0), 'woah': (397317, 0.42, 1.7, -4), 'cheer': (333404, 0.05, 3.9, -3),
    # Arriving somewhere: heard once as the battle opens, then quiet.
    'place-jungle': (68065, 2.0, 5.0, -10), 'place-ocean': (531015, 2.0, 5.0, -9), 'place-mountains': (135447, 1.8, 5.0, -9),
    'place-volcano': (474852, 1.0, 5.0, -10), 'place-city': (36734, 10.0, 5.0, -10), 'place-cave': (234554, 1.0, 5.0, -9),
    'place-stadium': (868982, 4.0, 5.0, -8), 'place-snow': (675701, 2.0, 5.0, -10), 'place-desert': (557552, 4.0, 5.0, -10),
    'place-haunted': (719558, 1.0, 5.0, -10),
}


def curl(url, path=None):
    args = ['curl', '-sSfL', '--retry', '3', '--max-time', '100', '-A', 'Mozilla/5.0', url]
    if path:
        subprocess.run(args + ['-o', path + '.part'], check=True)
        os.replace(path + '.part', path)
        return path
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def freesound(sound_id):
    """The sound's HQ preview, after checking its page says CC0; returns (path, credit)."""
    os.makedirs(CACHE, exist_ok=True)
    meta = os.path.join(CACHE, f'{sound_id}.json')
    if not os.path.exists(meta):
        page = curl(f'https://freesound.org/s/{sound_id}/')
        if 'publicdomain/zero' not in page:
            sys.exit(f'build_sounds: Freesound {sound_id} is not CC0; pick another sound')
        preview = re.search(r'https://cdn\.freesound\.org/previews/[^"]+-hq\.mp3', page).group(0)
        title = html.unescape(re.search(r'<title>Freesound - (.*?)</title>', page).group(1))
        name, _, author = title.rpartition(' by ')
        with open(meta, 'w') as f:
            json.dump({'preview': preview, 'name': name, 'author': author}, f)
    with open(meta) as f:
        info = json.load(f)
    path = os.path.join(CACHE, f'{sound_id}.mp3')
    if not os.path.exists(path):
        curl(info['preview'], path)
    return path, info


def loudest(path, start, length, filters):
    """dB of the loudest tenth of a second."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(start), '-t', str(length), '-i', path, '-af', filters,
                          '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    wave = array.array('f', raw)
    tenth, step = RATE // 10, RATE // 40
    if len(wave) < step:
        sys.exit(f'build_sounds: nothing in {path} at {start} s')
    energy = [sum(x * x for x in wave[i:i + step]) for i in range(0, len(wave), step)]
    best = max(sum(energy[i:i + 4]) for i in range(max(1, len(energy) - 3)))
    return 10 * math.log10(max(best / tenth, 1e-12))


def build(name):
    sound_id, start, length, louder, *extra = SOUNDS[name]
    src, info = freesound(sound_id)
    filters = ''.join(f + ',' for f in extra)
    phone = 'highpass=f=350,highpass=f=350'
    lost = loudest(src, start, length, filters + phone) - loudest(src, start, length, filters + 'anull')   # how much of it a phone can't play
    shelf = f'lowshelf=f=250:g={max(-14.0, lost + 7):.1f},' if lost < -7 else ''
    gain = LOUD + louder - loudest(src, start, length, filters + shelf + phone)
    place = name.startswith('place-')
    # A backwards sound swells to its end, so only the last instant is faded.
    fade_in, fade_out = (0.8, 2.2) if place else (0.004, 0.05 if 'areverse' in extra else min(0.35, length * 0.35))
    graph = ','.join([
        f'aformat=channel_layouts=mono,{filters}{shelf}highpass=f=60', f'volume={gain:.1f}dB',
        f'alimiter=limit={10 ** (PEAK / 20):.3f}:attack=2:release=60:level=0',
        f'afade=t=in:d={fade_in}', f'afade=t=out:st={length - fade_out:.3f}:d={fade_out:.3f}'])
    dest = os.path.join(OUT, f'{name}.mp3')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-ss', str(start), '-t', str(length), '-i', src, '-af', graph, '-map_metadata', '-1',
                    '-ar', str(RATE), '-b:a', '64k' if place else '96k', dest], check=True)
    return name, info, lost, gain, loudest(dest, 0, length, phone)


def main():
    os.makedirs(OUT, exist_ok=True)
    wanted = sys.argv[1:] or list(SOUNDS)
    unknown = [n for n in wanted if n not in SOUNDS]
    if unknown:
        sys.exit(f'build_sounds: no such sound: {", ".join(unknown)}')
    for source in sorted({SOUNDS[n][0] for n in wanted}):   # one download at a time, to be polite
        freesound(source)
    with ThreadPoolExecutor(4) as pool:
        for name, info, lost, gain, level in pool.map(build, wanted):
            size = os.path.getsize(os.path.join(OUT, f'{name}.mp3')) / 1000
            print(f'  {name:16} {size:5.1f} KB  level {level:6.1f}  gain {gain:5.1f}  phone {lost:5.1f}  {info["name"][:44]} by {info["author"]}')
    for file in os.listdir(OUT):
        if file.endswith('.mp3') and file[:-4] not in SOUNDS:
            print(f'  removing {file}: not in the table')
            os.remove(os.path.join(OUT, file))
    with open(os.path.join(OUT, 'LICENSES.md'), 'w') as f:
        f.write('# Sounds: where every file comes from\n\nReal recordings, all CC0 (public domain), from Freesound. '
                'Built by `python3 dev/sounds/build_sounds.py`.\n\n| file | recording | by | source |\n|---|---|---|---|\n')
        for name, (sound_id, *_) in SOUNDS.items():
            info = freesound(sound_id)[1]
            f.write(f'| {name}.mp3 | {info["name"]} | {info["author"]} | https://freesound.org/s/{sound_id}/ |\n')
    print(f'  TOTAL {sum(os.path.getsize(os.path.join(OUT, f"{n}.mp3")) for n in SOUNDS) / 1e6:.2f} MB, {len(SOUNDS)} sounds')


main()
