"""The hats, scarves, capes and other things anyone in the family can put on
(the dressing room: wardrobe.js). Each is a small mesh in flat colours that
rides one joint, sized and set down on that person's own hair and clothes.
Whatever is MAIN takes the colour the player picks.
"""
import math

import numpy as np
from mathutils import Vector

MAIN, DARK = 'main', 'main-dark'        # the first two squares of the palette: repainted in the game
RAINBOW = ['#ff5c7a', '#ff9f45', '#ffe066', '#6fdc8c', '#5cc8ff', '#a98bff']


class Trim:
    """One thing to wear: a mesh in flat colours, each point following a joint.
    Everybody's things share one palette of colours."""

    def __init__(self, palette):
        self.verts, self.joints, self.faces, self.palette = [], [], [], palette

    def ink(self, colour):
        if colour not in self.palette:
            self.palette.append(colour)
        return self.palette.index(colour)

    def grid(self, rows, joint, paint, closed=True, caps=True):
        """Rings of points joined up; paint is a colour or a function of (ring, side)."""
        n, start = len(rows[0]), len(self.verts)
        for row in rows:
            self.verts += [tuple(p) for p in row]
            self.joints += [joint] * n
        shade = paint if callable(paint) else (lambda i, k: paint)
        for i in range(len(rows) - 1):
            for k in range(n if closed else n - 1):
                a, b = start + i * n, start + (i + 1) * n
                self.faces.append(([a + k, a + (k + 1) % n, b + (k + 1) % n, b + k], self.ink(shade(i, k))))
        if closed and caps:
            self.faces.append((list(range(start, start + n))[::-1], self.ink(shade(0, 0))))
            last = start + (len(rows) - 1) * n
            self.faces.append((list(range(last, last + n)), self.ink(shade(len(rows) - 2, 0))))

    def tube(self, path, joint, paint, sides=8, flat=None, loop=False):
        """A tube along [(point, half-width, half-depth)]; flat is the way its width faces."""
        rows, points = [], [Vector(p) for p, _, _ in path]
        for i, (p, w, d) in enumerate(path):
            ahead = points[(i + 1) % len(points)] if loop or i + 1 < len(points) else points[i]
            behind = points[i - 1] if loop or i else points[i]
            along = (ahead - behind).normalized()
            across = Vector(flat[i] if isinstance(flat, list) else flat or (0, 0, 1))
            across = (across - along * across.dot(along)).normalized()
            other = along.cross(across)
            rows.append([points[i] + across * w * math.cos(t) + other * d * math.sin(t)
                         for t in (2 * math.pi * k / sides for k in range(sides))])
        if loop:
            rows.append(rows[0])
        self.grid(rows, joint, paint, caps=not loop)

    def ball(self, centre, size, joint, paint, up=(0, 0, 1), sides=12, rings=8):
        up = Vector(up).normalized()
        side = up.orthogonal().normalized()
        other = up.cross(side)
        w, d, h = size
        rows = []
        for i in range(rings + 1):
            t = math.pi * min(max(i / rings, 0.02), 0.98)
            rows.append([Vector(centre) - up * h * math.cos(t) + side * w * math.sin(t) * math.cos(a) + other * d * math.sin(t) * math.sin(a)
                         for a in (2 * math.pi * k / sides for k in range(sides))])
        self.grid(rows, joint, paint)


class Worn:
    """Where to put things: the head and trunk as they stand dressed, in metres
    (z up, the face toward -y), and `m`, this person's size beside a 1.7 m adult."""

    def __init__(self, trim, joints, head_tree, trunk_tree, height):
        self.trim, self.joints, self.head_tree, self.trunk_tree = trim, joints, head_tree, trunk_tree
        self.m = height / 1.7
        neck, top = joints['head'], height
        self.centre = Vector((0, neck[1] - 0.012 * self.m, neck[2] + (top - neck[2]) * 0.52))
        self.r = (top - neck[2]) * 0.5                               # about half a head

    def crown(self, round_, up, lift=0.0):
        """On the hair, `round_` from the face (radians, + is their left) and `up` from the ears."""
        way = Vector((math.sin(round_) * math.cos(up), -math.cos(round_) * math.cos(up), math.sin(up)))
        hit = self.head_tree.ray_cast(self.centre + way * 1.0, -way)[0]
        return (hit if hit else self.centre + way * self.r) + way * lift, way

    def trunk(self, round_, z, lift=0.0):
        way = Vector((math.sin(round_), -math.cos(round_), 0))
        middle = Vector((0, float(self.joints['torso'][1]), z))
        hit = self.trunk_tree.ray_cast(middle + way * 1.0, -way)[0]
        return (hit if hit else middle + way * 0.1 * self.m) + way * lift, way


    def neck(self, round_, z, lift):
        """On the side of the neck (or collar) at height z."""
        way = Vector((math.sin(round_), -math.cos(round_), 0))
        middle = Vector((0, float(self.joints['head'][1]), z))
        hit = self.trunk_tree.ray_cast(middle + way * 0.14 * self.m, -way)[0]
        return (hit if hit else middle + way * 0.06 * self.m) + way * lift

    def shell(self, front, back, rows=7, cols=24, lift=0.006, top=1.45):
        """A smooth dome over the hair, its edge running from `front` over the brow down to
        `back` at the nape (radians up from the ears): rows of points, lowest first."""
        reach = np.zeros((rows, cols))
        ups = np.zeros((rows, cols))
        for i in range(rows):
            for k in range(cols):
                a = 2 * math.pi * k / cols
                low = front + (back - front) * (1 - math.cos(a)) / 2
                ups[i, k] = low + (top - low) * i / (rows - 1)
                reach[i, k] = (self.crown(a, ups[i, k])[0] - self.centre).length
        across = lambda m, n: np.roll(m, n, 1)
        above, below = np.vstack([reach[1:], reach[-1:]]), np.vstack([reach[:1], reach[:-1]])
        reach = np.maximum.reduce([reach, across(reach, 1), across(reach, -1), above * 0.99, below * 0.99])
        for _ in range(3):
            above, below = np.vstack([reach[1:], reach[-1:]]), np.vstack([reach[:1], reach[:-1]])
            reach = (reach * 2 + across(reach, 1) + across(reach, -1) + above + below) / 6
        reach[-1] = reach[-1].mean()
        out = []
        for i in range(rows):
            row = []
            for k in range(cols):
                a, up = 2 * math.pi * k / cols, ups[i, k]
                way = Vector((math.sin(a) * math.cos(up), -math.cos(a) * math.cos(up), math.sin(up)))
                row.append(self.centre + way * (float(reach[i, k]) + lift * self.m))
            out.append(row)
        return out


def cap(w):
    """A baseball cap with a white front, a star on it and a curved peak."""
    r, rows = w.r, w.shell(0.42, 0.2)
    w.trim.grid(rows, 'head', lambda i, k: '#ffffff' if (k < 4 or k > 19) and i < 5 else MAIN)
    w.trim.ball(rows[-1][0].lerp(rows[-1][12], 0.5), (r * 0.09, r * 0.09, r * 0.05), 'head', DARK)
    edge = [rows[0][k % 24] for k in range(-5, 6)]
    peak = []
    for t in (0, 0.35, 0.7, 1):
        peak.append([p + Vector((0, -1, -0.12 - 0.3 * t * (i / 5 - 1) ** 2)) * r * 0.72 * t * math.sqrt(max(0.0, 1 - ((i - 5) / 5.4) ** 2)) for i, p in enumerate(edge)])
    under = [[p - Vector((0, 0, r * 0.045)) for p in row] for row in peak[::-1]]
    w.trim.grid([a for a in peak] + under, 'head', lambda i, k: MAIN if i < 3 else DARK, closed=False)
    p, way = rows[2][0], (rows[2][0] - w.centre).normalized()
    star(w, p + way * r * 0.03, way, r * 0.3, MAIN)


def star(w, p, way, size, colour, joint='head'):
    """A flat five-pointed star facing `way`."""
    side = Vector((way.y, -way.x, 0)).normalized()
    tall = side.cross(way).normalized()
    tall = tall if tall.z > 0 else -tall
    ring = lambda k_, off: [p + way * off + (side * math.sin(math.pi * k / 5) + tall * math.cos(math.pi * k / 5)) * size * k_ * (1 if k % 2 == 0 else 0.45) for k in range(10)]
    w.trim.grid([ring(1, -size * 0.1), ring(1, size * 0.06), ring(0.4, size * 0.16)], joint, colour)


def crown(w):
    """A golden crown with jewels."""
    r, n = w.r, 30
    base = w.shell(0.72, 0.5, rows=3, cols=n, lift=0.012)[0]
    out = lambda p: Vector((p.x - w.centre.x, p.y - w.centre.y, 0)).normalized()
    high = [p + Vector((0, 0, r * (0.62 if k % 5 == 0 else 0.44 if k % 5 in (1, 4) else 0.28))) + out(p) * r * 0.1 for k, p in enumerate(base)]
    inner = lambda row: [p - out(p) * r * 0.06 for p in row]
    w.trim.grid([base, high, inner(high), inner(base), base], 'head', '#ffc928', caps=False)
    for k in range(0, n, 5):
        way = out(base[k])
        w.trim.ball(high[k] + Vector((0, 0, r * 0.05)), (r * 0.08,) * 3, 'head', '#fff1b0', sides=8, rings=6)
        w.trim.ball(base[k] + Vector((0, 0, r * 0.2)) + way * r * 0.06, (r * 0.09, r * 0.09, r * 0.05), 'head', MAIN, way, 10, 6)


def straw_hat(w):
    """A wide straw hat with a ribbon."""
    r, rows = w.r, w.shell(0.45, 0.3, rows=7, lift=0.01)
    flat = max(p.z for p in rows[-1]) - r * 0.06
    rows = [[Vector((p.x, p.y, min(p.z, flat))) for p in row] for row in rows]
    straw = lambda i, k: '#e9c46f' if (i + k) % 2 else '#f2d58a'
    w.trim.grid(rows, 'head', lambda i, k: MAIN if i < 2 else straw(i, k))
    brim = []
    for t in (0, 0.33, 0.66, 1):
        brim.append([p + Vector((p.x - w.centre.x, p.y - w.centre.y, 0)).normalized() * r * 0.8 * t + Vector((0, 0, r * 0.12 * t * t)) for p in rows[0]])
    under = [[p - Vector((0, 0, r * 0.05)) for p in row] for row in brim[::-1]]
    w.trim.grid(brim + under, 'head', straw, caps=False)


def goggles(w):
    """A racer's goggles pushed up on the forehead."""
    r, strap, ways = w.r, [], []
    for k in range(28):
        a = 2 * math.pi * k / 28
        p, way = w.crown(a, 0.52 - 0.32 * (1 - math.cos(a)) / 2, 0.005 * w.m)
        strap.append((p, r * 0.13, r * 0.035))
        ways.append(Vector((0, 0, 1)))
    w.trim.tube(strap, 'head', '#23242e', 6, ways, loop=True)
    for s in (-1, 1):
        p, way = w.crown(s * 0.42, 0.56, 0.018 * w.m)
        w.trim.ball(p, (r * 0.36, r * 0.36, r * 0.13), 'head', MAIN, way, 16, 6)
        w.trim.ball(p + way * r * 0.07, (r * 0.27, r * 0.27, r * 0.11), 'head', lambda i, k: '#e8fbff' if k in (2, 3) and i > 3 else '#4fd8ff', way, 16, 6)


def scarf(w):
    """A scarf round the neck, its two ends streaming behind."""
    m, neck = w.m, w.joints['head']
    z = neck[2] - 0.045 * m
    ring = [(Vector((math.sin(a) * 0.088 * m, neck[1] - 0.004 * m - math.cos(a) * 0.088 * m, z - math.cos(a) * 0.018 * m)), 0.034 * m, 0.026 * m)
            for a in (2 * math.pi * k / 18 for k in range(18))]
    w.trim.tube(ring, 'torso', lambda i, k: DARK if i % 6 == 0 else MAIN, 8, (0, 0, 1), loop=True)
    for s, long in ((-1, 0.36), (1, 0.46)):
        path = []
        for i in range(9):
            t = i / 8
            path.append((Vector((s * (0.03 + 0.10 * t) * m, neck[1] + (0.085 + long * t * 0.75) * m,
                                 z + (0.01 - long * 0.62 * t + 0.035 * math.sin(t * 7 + s)) * m)), (0.03 + 0.028 * t) * m, 0.006 * m))
        w.trim.tube(path, 'torso', lambda i, k: '#ffffff' if i in (5, 7) else MAIN, 6, (1, 0, 0.25 * s))


def band(w, up_front, colour, thick=0.1):
    """A headband from ear to ear over the crown."""
    path, ways = [], []
    for k in range(17):
        a = -1.45 + 2.9 * k / 16
        way = Vector((math.sin(a), -math.cos(a) * math.cos(up_front), math.cos(a) * math.sin(up_front)))
        hit = w.head_tree.ray_cast(w.centre + way, -way)[0] or w.centre + way * w.r
        path.append((hit + way * 0.004 * w.m, w.r * thick, w.r * 0.045))
        ways.append(way.cross(Vector((1, 0, 0))) if abs(way.x) < 0.95 else Vector((0, 1, 0)))
    w.trim.tube(path, 'head', colour, 6, [Vector((0, -math.sin(up_front), -math.cos(up_front)))] * 17)


def unicorn(w):
    """A golden horn, two ears and a few flowers on a headband."""
    r, up = w.r, 1.12
    band(w, up, '#ffffff')
    p, way = w.crown(0, up - 0.05)
    lean = (way + Vector((0, -0.25, 0.35))).normalized()
    horn = [(p + lean * r * (1.25 * i / 12) - way * r * 0.05, r * 0.2 * (1 - i / 12.6), r * 0.2 * (1 - i / 12.6)) for i in range(13)]
    w.trim.tube(horn, 'head', lambda i, k: '#ffd23d' if (i * 2 + k) % 10 < 7 else '#fff4c2', 10, (1, 0, 0))
    for s in (-1, 1):
        p, way = w.crown(s * 0.95, 0.95)
        out = (way + Vector((0, 0, 0.55))).normalized()
        w.trim.ball(p + out * r * 0.27, (r * 0.2, r * 0.1, r * 0.42), 'head', '#ffffff', out, 10, 8)
        w.trim.ball(p + out * r * 0.25 + Vector((0, -r * 0.075, 0)), (r * 0.12, r * 0.06, r * 0.28), 'head', '#ff9ccb', out, 8, 6)
    for i, a in enumerate((-0.62, -0.32, 0.32, 0.62)):
        p, way = w.crown(a * 1.25, up - 0.2 - abs(a) * 0.18, 0.006 * w.m)
        flower(w, p, way, r * 0.17, RAINBOW[(i * 2) % 6])


def flower(w, p, way, size, colour, joint='head'):
    """Five cupped petals round a yellow middle."""
    side = way.orthogonal().normalized()
    other = way.cross(side)
    out = lambda a, far, high: p + (side * math.cos(a) + other * math.sin(a)) * size * far + way * size * high
    for k in range(5):
        a = 2 * math.pi * k / 5
        w.trim.grid([[out(a - 0.5, 0.18, 0.08), out(a, 0.12, 0.02), out(a + 0.5, 0.18, 0.08)],
                     [out(a - 0.52, 0.72, 0.3), out(a, 0.62, 0.14), out(a + 0.52, 0.72, 0.3)],
                     [out(a - 0.26, 1.02, 0.3), out(a, 1.08, 0.24), out(a + 0.26, 1.02, 0.3)]], joint, colour, closed=False)
    w.trim.ball(p + way * size * 0.14, (size * 0.3, size * 0.3, size * 0.24), joint, '#ffd23d', way, 7, 4)


def unicorn_tail(w):
    """A rainbow tail."""
    m = w.m
    p, _ = w.trunk(math.pi, w.joints['hips'][2] + 0.07 * m)
    for i, colour in enumerate(RAINBOW):
        s = (i - 2.5) / 2.5
        path = []
        for k in range(9):
            t = k / 8
            path.append((p + Vector((s * (0.02 + 0.09 * t) * m, (0.02 + 0.3 * math.sin(t * 1.9)) * m, (0.05 * math.sin(t * 3.1) - 0.5 * t * t) * m)),
                         0.028 * m * math.sin(0.5 + 2.5 * t), 0.022 * m * math.sin(0.5 + 2.5 * t)))
        w.trim.tube(path, 'hips', colour, 6, (1, 0, 0))


def bow(w):
    """A big spotted bow on top of the head."""
    r = w.r
    p, way = w.crown(0.35, 1.0, r * 0.1)
    side = Vector((1, 0, -0.28)).normalized()
    for s in (-1, 1):
        rows = []
        for i in range(7):
            t = i / 6
            c, h, d = p + side * s * r * (0.06 + 0.86 * t) + way * r * 0.1 * math.sin(t * 3), r * (0.13 + 0.42 * t ** 0.8), r * (0.09 + 0.16 * math.sin(t * 2.6))
            tall = way.cross(side).cross(side).normalized() * -1
            deep = side.cross(tall)
            rows.append([c + tall * h * math.cos(a) + deep * d * math.sin(a) for a in (2 * math.pi * k / 10 for k in range(10))])
        w.trim.grid(rows if s > 0 else [row[::-1] for row in rows], 'head', lambda i, k: '#ffffff' if (i * 3 + k * 2) % 11 == 4 else MAIN)
    w.trim.ball(p + way * r * 0.06, (r * 0.2, r * 0.2, r * 0.2), 'head', DARK)


def balloons(w):
    """Three balloons on strings, tied on behind."""
    m = w.m
    knot, _ = w.trunk(math.pi, w.joints['torso'][2] + 0.22 * m, 0.01 * m)
    top = w.centre.z + w.r
    for (x, y, z), colour, shine in (((-0.27, 0.24, 0.26), MAIN, '#ffffff'), ((0.05, 0.33, 0.37), '#ffd93b', '#fff0a8'), ((0.31, 0.22, 0.2), '#3f8cff', '#a5c8ff')):
        c = Vector((x * m, knot.y + y * m, top + z * m))
        w.trim.ball(c, (0.125 * m, 0.125 * m, 0.155 * m), 'torso', lambda i, k, a=colour, b=shine: b if i == 6 and k in (6, 7) else a, (x * 0.4, y * 0.3, 1), 14, 10)
        foot = c - Vector((x * 0.4, y * 0.3, 1)).normalized() * 0.16 * m
        w.trim.ball(foot, (0.02 * m, 0.02 * m, 0.016 * m), 'torso', colour, (0, 0, 1), 6, 4)
        path = [(knot.lerp(foot, t) + Vector((0, 0.05 * m * math.sin(t * math.pi), 0)), 0.0028 * m, 0.0028 * m) for t in (i / 6 for i in range(7))]
        w.trim.tube(path, 'torso', '#ffffff', 4, (1, 0, 0))


def flower_crown(w):
    """Blossoms all the way round, with leaves between."""
    r = w.r
    for k in range(11):
        a = 2 * math.pi * k / 11
        up = 0.62 - 0.3 * (1 - math.cos(a)) / 2
        p, way = w.crown(a, up, 0.004 * w.m)
        flower(w, p, way, r * (0.36 if k % 2 == 0 else 0.29), ['#ff5c93', '#ffffff', '#ff9f45', '#ffe066'][k % 4])
        b = a + math.pi / 11
        q, out = w.crown(b, up - 0.1, 0.003 * w.m)
        w.trim.ball(q, (r * 0.07, r * 0.03, r * 0.2), 'head', '#2fae66', out.cross(Vector((0, 0, 1))) + Vector((0, 0, 0.6)), 6, 5)


def beads(w):
    """A string of chunky beads."""
    m, neck = w.m, w.joints['head']
    for k in range(20):
        a = 2 * math.pi * k / 20
        x, z = math.sin(a) * 0.082 * m, neck[2] - (0.05 + 0.075 * (1 + math.cos(a)) / 2) * m
        front = math.cos(a) > -0.1
        hit = w.trunk_tree.ray_cast(Vector((x, neck[1] + (-m if front else m), z)), Vector((0, 1 if front else -1, 0)))[0]
        w.trim.ball(hit if hit else Vector((x, neck[1] - math.cos(a) * 0.07 * m, z)), (0.016 * m,) * 3, 'torso', MAIN if k % 2 == 0 else '#ffffff', sides=8, rings=6)


def cape(w):
    """A hero's cape, gathered at the shoulders, darker inside."""
    m, neck, knee = w.m, w.joints['head'], w.joints['kneeL'][2]
    top = neck[2] - 0.035 * m
    rows, cols = 9, 17
    outer = []
    for i in range(rows):
        t, row = i / (rows - 1), []
        z = top + (knee * 0.92 - top) * t
        half = (0.085 + 0.2 * min(1, t * 3.5) + 0.12 * t) * m
        for k in range(cols):
            s = k / (cols - 1) * 2 - 1
            folds = 0.022 * m * math.sin(k * 1.9) * min(1, t * 2)
            # Round the neck at the top, then hanging clear of whatever is worn, swinging out.
            back = w.trunk(math.pi, max(z, w.joints['hips'][2]))[0].y + (0.02 + 0.17 * t) * m
            y = back - abs(s) ** 2.2 * (0.12 if t > 0.12 else 0.16) * m * (1 - 0.3 * t) + folds
            row.append(Vector((s * half, y, z - (0.03 * abs(s) * m if i else -0.0))))
        outer.append(row)
    inner = [[p + Vector((0, -0.007 * m, 0)) for p in row] for row in outer]
    w.trim.grid(outer, 'torso', MAIN, closed=False)
    w.trim.grid([row[::-1] for row in inner], 'torso', DARK, closed=False)
    cord = []                                                        # tied across the front
    for k in range(13):
        a = -1.9 + 3.8 * k / 12
        cord.append((w.neck(a, top - 0.012 * m - 0.02 * m * math.cos(a), 0.008 * m), 0.011 * m, 0.011 * m))
    w.trim.tube(cord, 'torso', MAIN, 6)
    w.trim.ball(cord[6][0] + Vector((0, -0.008 * m, 0)), (0.024 * m, 0.024 * m, 0.012 * m), 'torso', '#ffc928', (0, -1, 0.3), 12, 6)


def wings(w):
    """Butterfly wings: a big pair above, a small pair below, edged in white."""
    m = w.m
    root, _ = w.trunk(math.pi, w.joints['torso'][2] + 0.22 * m, 0.012 * m)
    for s in (-1, 1):
        for size, lean, colours in ((0.42, 0.62, (MAIN, DARK, '#ffffff')), (0.3, -0.62, (DARK, MAIN, '#ffffff'))):
            layers = []
            for reach in (0.02, 0.45, 0.8, 1.0):
                row = []
                for k in range(16):
                    a = 2 * math.pi * k / 16
                    along, wide = 0.5 + 0.5 * math.cos(a), 0.36 * math.sin(a) * (0.55 + 0.45 * math.cos(a) * 0.6)
                    u = 0.5 + (along - 0.5) * reach
                    v = wide * reach
                    x = (u * math.cos(lean) - v * math.sin(lean)) * size * m
                    z = (u * math.sin(lean) + v * math.cos(lean)) * size * m
                    row.append(root + Vector((s * (x + 0.015 * m), 0.02 * m + 0.35 * x, z)))
                layers.append(row)
            shift = Vector((0, 0.006 * m, 0))
            for side, turn in ((1, 1), (-1, -1)):
                rows = [[p + shift * side for p in row] for row in layers]
                rows = rows if turn * s > 0 else [row[::-1] for row in rows]
                w.trim.grid(rows, 'torso', lambda i, k, c=colours: c[min(i, 2)], caps=False)


def medal(w):
    """A gold star medal on a ribbon."""
    m, neck = w.m, w.joints['head']
    low = w.joints['torso'][2] + (neck[2] - w.joints['torso'][2]) * 0.5
    path = []
    for k in range(17):
        s = k / 8 - 1
        x, z = 0.066 * m * s, low + (neck[2] - 0.05 * m - low) * abs(s) ** 1.1
        hit = w.trunk_tree.ray_cast(Vector((x, neck[1] - m, z)), Vector((0, 1, 0)))[0]
        onto = hit is not None and hit.y < neck[1] - 0.03 * m
        path.append((hit + Vector((0, -0.006 * m, 0)) if onto else w.neck(1.25 * s, z, 0.004 * m), 0.013 * m, 0.003 * m))
    w.trim.tube(path, 'torso', MAIN, 6, (1, 0, 0))
    p = path[8][0] + Vector((0, -0.006 * m, -0.03 * m))
    w.trim.ball(p, (0.042 * m, 0.042 * m, 0.01 * m), 'torso', '#ffc928', (0, -1, 0.1), 18, 6)
    star(w, p + Vector((0, -0.011 * m, 0)), Vector((0, -1, 0.1)).normalized(), 0.028 * m, '#fff1b0', 'torso')


def garland(w):
    """A ring of flowers round the neck, as at a beach party."""
    m, neck = w.m, w.joints['head']
    for k in range(16):
        a = 2 * math.pi * k / 16
        drop = 0.075 + 0.085 * (1 + math.cos(a)) / 2
        x, z = math.sin(a) * 0.105 * m, neck[2] - drop * m
        way = Vector((math.sin(a) * 0.6, -math.cos(a), 0.35)).normalized()
        front = math.cos(a) > 0
        start = Vector((x, neck[1] + (-1 if front else 1) * m, z))
        hit = w.trunk_tree.ray_cast(start, Vector((0, 1 if front else -1, 0)))[0]
        p = (hit if hit else Vector((x, neck[1] - math.cos(a) * 0.09 * m, z))) + way * 0.012 * m
        flower(w, p, way, 0.034 * m, ['#ff5c93', '#ffffff', '#ffd23d'][k % 3], 'torso')


# The names the dressing room knows them by (wardrobe.js).
THINGS = {'hat_cap': cap, 'hat_crown': crown, 'hat_unicorn': unicorn, 'hat_bow': bow, 'hat_goggles': goggles,
          'hat_flowers': flower_crown, 'hat_straw': straw_hat, 'neck_scarf': scarf, 'neck_garland': garland,
          'neck_medal': medal, 'neck_beads': beads, 'back_cape': cape, 'back_wings': wings, 'back_balloons': balloons, 'back_tail': unicorn_tail}
