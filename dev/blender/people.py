"""The realistic trainers: who they are and what they wear (build_person.py).

height   metres, head to toe
shape    human.py's body sliders: gender 0 female - 1 male, age in years, the rest average at 0.5;
         details {MakeHuman target: amount}, here a smile
skin     a MakeHuman skin photo; tone nudges its colour toward this
hair     (MakeHuman hair, colour), and to cut it short, how far below the mouth (10 cm units);
         brows (MakeHuman eyebrows, colour)

What they wear is not here: everybody carries the whole WARDROBE, and the game
shows the pieces the player picked, in the colours and prints they picked
(wardrobe.js, which also holds what each of them wears to begin with).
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
    },
    'lauren': {
        'height': 1.65, 'shape': {'gender': 0, 'years': 35, 'muscle': 0.5, 'weight': 0.45, 'height': 0.5, 'details': smile(0.4)},
        'skin': 'young_caucasian_female', 'tone': '#d59c7a', 'eyes': 'brownlight',
        'hair': ('long01', '#553c2c'), 'brows': ('eyebrow010', '#5a4231'),
    },
    'georgie': {
        'height': 1.30, 'shape': {'gender': 1, 'years': 8, 'muscle': 0.5, 'weight': 0.45, 'details': child(0.6)},
        'skin': 'young_caucasian_female2', 'tone': '#dda688', 'eyes': 'blue',
        'hair': ('short02', '#d8b878'), 'brows': ('eyebrow001', '#cfae78'),
    },
    'dora': {
        'height': 1.16, 'shape': {'gender': 0, 'years': 6, 'muscle': 0.5, 'weight': 0.48, 'details': child(0.7)},
        'skin': 'young_caucasian_female2', 'tone': '#e0aa8d', 'eyes': 'blue',
        'hair': ('long01', '#d6ad7a'), 'brows': ('eyebrow001', '#c79f6c'),
    },
    'winnie': {
        'height': 1.03, 'shape': {'gender': 0, 'years': 4.5, 'muscle': 0.5, 'weight': 0.48, 'details': child(0.8)},
        'skin': 'young_caucasian_female2', 'tone': '#e0aa8d', 'eyes': 'blue',
        'hair': ('long01', '#d9a870', 0.35), 'brows': ('eyebrow001', '#c79f6c'),
    },
}

# What there is to wear: name: (MakeHuman folder, 'top', 'bottom' or 'all', options). hem cuts the
# legs off at this share of the leg (0 ground - 1 hip); a skirt has its own length and
# shorts underneath. Cloth is exported as light and shade only: the game dyes it.
SUIT = 'male_casualsuit04'
WARDROBE = {
    'shoes': ('shoes05', 'all', {}),                     # always worn
    'top_tee': (SUIT, 'top', {}),
    'top_long': ('male_casualsuit02', 'top', {}),
    'top_jacket': ('male_casualsuit05', 'top', {}),
    'top_dungarees': ('male_worksuit01', 'all', {}),
    'bottom_trousers': (SUIT, 'bottom', {}),
    'bottom_shorts': (SUIT, 'bottom', {'hem': 0.52}),
    'bottom_skirt': (SUIT, 'bottom', {'hem': 0.74, 'skirt': 0.55}),
}
# Cut to fit a woman's shape.
FITTED = {'top_tee': ('female_casualsuit01', 'top', {}), 'bottom_trousers': ('female_casualsuit01', 'bottom', {}),
          'bottom_shorts': ('female_casualsuit01', 'bottom', {'hem': 0.52}),
          'bottom_skirt': ('female_casualsuit01', 'bottom', {'hem': 0.74, 'skirt': 0.55})}
PEOPLE['lauren']['wardrobe'] = FITTED
# One letter each, for naming the skin under them (dressing-room.js reads the same letters).
LETTERS = {'top_tee': 't', 'top_long': 'l', 'top_jacket': 'j', 'top_dungarees': 'd',
           'bottom_trousers': 'p', 'bottom_shorts': 's', 'bottom_skirt': 'k'}
