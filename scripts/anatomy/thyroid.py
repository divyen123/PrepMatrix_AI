"""Schematic thyroid in BodyParts3D millimetres, facing anteriorly (-Y)."""

from math import cos, sin, tau


# Cross sections from the centre of the isthmus to the lateral edge of a
# lobe. The posterior contour wraps around the upper trachea (FJ2541).
# Columns are lateral distance, anterior and posterior Y, and lower and
# upper Z relative to the isthmus. Dimensions follow the NCBI overview
# https://www.ncbi.nlm.nih.gov/books/NBK28/.
_SECTIONS = (
    (0, -114, -109.9, -4.5, 4),
    (4, -114.3, -109.1, -5, 4.6),
    (7, -114.9, -107.7, -6.8, 6.2),
    (9, -115.5, -105.7, -10.5, 10.6),
    (11, -116, -102.2, -15, 17),
    (13, -116.2, -97.2, -18.8, 22.4),
    (16, -115.8, -94, -21, 25.4),
    (19, -114.8, -92.5, -21.4, 26),
    (22, -112.8, -91.8, -20.1, 24.3),
    (25, -110, -92.4, -17.4, 19.7),
    (27.5, -106.6, -93.8, -13, 13.5),
    (29, -103.1, -96, -7.3, 7),
    (29.5, -99.4, -99.4, 0, 0),
)


def _section(i, t):
    """Interpolate with reflection at the isthmus and a rounded outer pole."""
    start, end = _SECTIONS[i:i + 2]
    prev = _SECTIONS[i - 1] if i else (-end[0], *end[1:])
    following = _SECTIONS[i + 2] if i + 2 < len(_SECTIONS) else (
        start[0], start[2], start[1], start[4], start[3]
    )
    return tuple(
        b + .5 * t * (c - a + t * (2*a - 5*b + 4*c - d + t * (3*(b-c) + d-a)))
        for a, b, c, d in zip(prev, start, end, following)
    )


def thyroid():
    """Return a single closed mesh with a narrow bridge and unequal lobes."""
    verts, faces = [], []
    sides = 20
    steps = 3
    length = (len(_SECTIONS) - 1) * steps
    for j in range(-length, length + 1):
        i, sub = divmod(abs(j), steps)
        pole = abs(j) == length
        x, front, back, base, tip = _SECTIONS[-1] if pole else _section(i, sub / steps)
        side = -1 if j < 0 else 1
        first = len(verts)
        for k in range(1 if pole else sides):
            theta = tau * k / sides
            z = (tip + base + (tip - base) * sin(theta)) * .5
            # Taper superiorly and incline the gland with the trachea.
            y = (front + back + (back - front) * cos(theta) * (1 - .009 * z)) * .5
            z *= 1 - .06 * side * x / 29.5
            verts.append((side * x - .8, y - .17 * z, 1384 + z))
        if j == -length:
            continue
        for k in range(sides):
            n = (k + 1) % sides
            if j == -length + 1:
                faces.append((0, first + n, first + k))
            elif j == length:
                faces.append((first - sides + k, first - sides + n, first))
            else:
                faces.append((first - sides + k, first - sides + n, first + n, first + k))
    return verts, faces
