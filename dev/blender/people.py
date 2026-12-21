"""The realistic trainers: who they are and what they wear (build_person.py).

height   metres, head to toe
shape    human.py's body sliders: gender 0 female - 1 male, age in years, the rest average at 0.5;
         details {MakeHuman target: amount}, here a smile
skin     a MakeHuman skin photo; tone nudges its colour toward this
hair     (MakeHuman hair, colour), and to cut it short, how far below the mouth (10 cm units);
         brows (MakeHuman eyebrows, colour)
wear     garments, inside out: (MakeHuman folder, part, options). part is 'top', 'bottom' or 'all';
         options: colour (dye the cloth), photo (how much of the photo's own colour stays, 0-1),
         hem (cut the legs off at this share of the leg, 0 ground - 1 hip), sleeveless
skirt    (colour, length as a share of the leg)
"""

FACE = 'expression/units/caucasian/'


def smile(much):
    return {FACE + 'mouth-corner-puller': much, 'mouth/mouth-angles-up': much * 0.3}


def child(much):
    """A small smile on a rounder, younger face with bigger eyes."""
    return dict(smile(0.22), **{'head/head-age-decr': much, 'head/head-round': much * 0.3,
                                'eyes/l-eye-scale-incr': much * 0.2, 'eyes/r-eye-scale-incr': much * 0.2})


PEOPLE = {
    'george': {
        'height': 1.74, 'shape': {'gender': 1, 'years': 38, 'muscle': 0.6, 'weight': 0.55, 'height': 0.5, 'details': smile(0.3)},
        'skin': 'middleage_caucasian_male', 'tone': '#cf9674', 'eyes': 'blue',
        'hair': ('short02', '#5e4230'), 'brows': ('eyebrow012', '#4a3325'), 'mustache': '#5a3f2e',
        'wear': [('shoes05', 'all', {'photo': 1.0}),
                 ('male_casualsuit04', 'bottom', {'photo': 1.0}),
                 ('male_casualsuit04', 'top', {'colour': '#27324f'})],
    },
    'lauren': {
        'height': 1.65, 'shape': {'gender': 0, 'years': 35, 'muscle': 0.5, 'weight': 0.45, 'height': 0.5, 'details': smile(0.4)},
        'skin': 'young_caucasian_female', 'tone': '#d59c7a', 'eyes': 'brownlight',
        'hair': ('long01', '#553c2c'), 'brows': ('eyebrow010', '#5a4231'), 'pendant': '#dfe3ea',
        'wear': [('shoes01', 'all', {'colour': '#c49a6c', 'photo': 0.35}),
                 ('female_casualsuit01', 'bottom', {'photo': 1.0}),
                 ('female_casualsuit01', 'top', {'colour': '#f1e7d6', 'sleeveless': True})],
    },
    'georgie': {
        'height': 1.30, 'shape': {'gender': 1, 'years': 8, 'muscle': 0.5, 'weight': 0.45, 'details': child(0.6)},
        'skin': 'young_caucasian_female2', 'tone': '#dda688', 'eyes': 'blue',
        'hair': ('short02', '#d8b878'), 'brows': ('eyebrow001', '#cfae78'),
        'wear': [('shoes04', 'all', {'colour': '#2a2a2a', 'photo': 0.5}),
                 ('male_casualsuit02', 'bottom', {'colour': '#25252b'}),
                 ('male_casualsuit02', 'top', {'colour': '#f4f4f2'})],
    },
    'dora': {
        'height': 1.16, 'shape': {'gender': 0, 'years': 6, 'muscle': 0.5, 'weight': 0.48, 'details': child(0.7)},
        'skin': 'young_caucasian_female2', 'tone': '#e0aa8d', 'eyes': 'blue',
        'hair': ('long01', '#d6ad7a'), 'brows': ('eyebrow001', '#c79f6c'),
        'skirt': ('#cbb7df', 0.52),
        'wear': [('shoes05', 'all', {'colour': '#e89bb5'}),
                 ('male_casualsuit04', 'top', {'colour': '#cbb7df'})],
    },
    'winnie': {
        'height': 1.03, 'shape': {'gender': 0, 'years': 4.5, 'muscle': 0.5, 'weight': 0.48, 'details': child(0.8)},
        'skin': 'young_caucasian_female2', 'tone': '#e0aa8d', 'eyes': 'blue',
        'hair': ('long01', '#d9a870', 0.35), 'brows': ('eyebrow001', '#c79f6c'),
        'wear': [('shoes05', 'all', {'colour': '#f2f2f2'}),
                 ('male_casualsuit04', 'bottom', {'colour': '#5d6068', 'hem': 0.56}),
                 ('male_casualsuit02', 'top', {'colour': '#f4f6fa'})],
    },
}
