"""Draw the Fathom app icon at all Windows icon sizes using only Python stdlib."""
from __future__ import annotations
from math import hypot
from pathlib import Path
from struct import pack
from zlib import compress, crc32


def _chunk(kind: bytes, data: bytes) -> bytes:
    return pack(">I", len(data)) + kind + data + pack(">I", crc32(kind + data))


def _cubic_bezier_segments(p0, p1, p2, p3, steps=64):
    pts = []
    for i in range(steps + 1):
        t = i / steps
        u = 1.0 - t
        x = (u ** 3) * p0[0] + 3 * (u ** 2) * t * p1[0] + 3 * u * (t ** 2) * p2[0] + (t ** 3) * p3[0]
        y = (u ** 3) * p0[1] + 3 * (u ** 2) * t * p1[1] + 3 * u * (t ** 2) * p2[1] + (t ** 3) * p3[1]
        pts.append((x, y))
    segs = []
    for i in range(steps):
        ax, ay = pts[i]
        bx, by = pts[i + 1]
        dx, dy = bx - ax, by - ay
        segs.append((ax, ay, dx, dy, dx * dx + dy * dy))
    return segs


ARC_SEGS = _cubic_bezier_segments((8.6, 27.6), (14.6, 31.8), (25.4, 31.8), (31.4, 27.6), 64)

BARS = (
    (12.2, 18.2, 24.0, 1.15, (100, 191, 164), 0.78),
    (19.2, 13.0, 24.0, 1.15, (136, 228, 200), 1.00),
    (26.2, 16.4, 24.0, 1.15, (116, 207, 179), 0.90),
)


def _dist_seg(x: float, y: float, seg) -> float:
    ax, ay, dx, dy, len2 = seg
    if len2 <= 1e-12:
        return hypot(x - ax, y - ay)
    t = ((x - ax) * dx + (y - ay) * dy) / len2
    if t < 0.0:
        t = 0.0
    elif t > 1.0:
        t = 1.0
    return hypot(x - (ax + t * dx), y - (ay + t * dy))


def _dist_arc(x: float, y: float) -> float:
    if y < 23.5 or y > 34.5 or x < 5.5 or x > 34.5:
        return 99.0
    best = 99.0
    for seg in ARC_SEGS:
        d = _dist_seg(x, y, seg)
        if d < best:
            best = d
    return best


def _dist_capsule_v(x: float, y: float, cx: float, y0: float, y1: float) -> float:
    dy = y0 - y if y < y0 else (y - y1 if y > y1 else 0.0)
    return hypot(x - cx, dy)


def _blend(dst, src, a: float):
    if a <= 0.0:
        return dst
    if a >= 1.0:
        return src
    inv = 1.0 - a
    return (
        dst[0] * inv + src[0] * a,
        dst[1] * inv + src[1] * a,
        dst[2] * inv + src[2] * a,
    )


def _coverage(dist: float, aa: float) -> float:
    if dist <= -aa:
        return 1.0
    if dist >= aa:
        return 0.0
    return 0.5 - dist / (2.0 * aa)


def sample(x: float, y: float, aa: float):
    # Squircle tile centered at (20, 20), outer bounds [1, 39], corner radius 10.5
    d_box = hypot(max(abs(x - 20.0) - 8.5, 0.0), max(abs(y - 20.0) - 8.5, 0.0)) - 10.5
    tile_a = _coverage(d_box, aa)
    if tile_a <= 0.0:
        return (0.0, 0.0, 0.0, 0.0)

    # Deep obsidian pine tile (#122121 -> #0d1818)
    t = min(1.0, max(0.0, y / 40.0))
    col = (18.0 - 5.0 * t, 33.0 - 9.0 * t, 33.0 - 9.0 * t)

    # Hairline inner bevel matching Until 23's refined squircle edge
    rim_a = _coverage(abs(d_box + 0.22) - 0.16, aa) * 0.14
    if rim_a > 0.0:
        col = _blend(col, (152.0, 228.0, 204.0), rim_a)

    # Subtle warm gold focal halo behind star dot
    d_star_center = hypot(x - 30.4, y - 11.2)
    if d_star_center < 4.6:
        u = 1.0 - d_star_center / 4.6
        col = _blend(col, (242.0, 204.0, 140.0), u * u * 0.13)

    # Sonar depth curve underneath
    d_arc = _dist_arc(x, y) - 1.00
    arc_a = _coverage(d_arc, aa) * 0.76
    if arc_a > 0.0:
        col = _blend(col, (77.0, 167.0, 142.0), arc_a)

    # Three vertical monoline gauge bars
    for cx, y0, y1, rad, rgb, opacity in BARS:
        d = _dist_capsule_v(x, y, cx, y0, y1) - rad
        a = _coverage(d, aa) * opacity
        if a > 0.0:
            col = _blend(col, rgb, a)

    # Warm champagne-gold focal star dot
    star_a = _coverage(d_star_center - 1.85, aa)
    if star_a > 0.0:
        col = _blend(col, (242.0, 204.0, 140.0), star_a)

    return (col[0], col[1], col[2], tile_a)


def png(size: int) -> bytes:
    samples = 4 if size <= 64 else 2
    step = 40.0 / size
    aa = step * 0.6
    raw = bytearray()
    offsets = [((i + 0.5) / samples) * step for i in range(samples)]
    inv_n = 1.0 / (samples * samples)
    for y in range(size):
        raw.append(0)
        py = step * y
        for x in range(size):
            px = step * x
            r = g = b = a = 0.0
            for oy in offsets:
                sy = py + oy
                for ox in offsets:
                    sr, sg, sb, sa = sample(px + ox, sy, aa)
                    r += sr * sa
                    g += sg * sa
                    b += sb * sa
                    a += sa
            if a > 1e-6:
                raw.append(min(255, max(0, round(r / a))))
                raw.append(min(255, max(0, round(g / a))))
                raw.append(min(255, max(0, round(b / a))))
                raw.append(min(255, max(0, round(a * inv_n * 255.0))))
            else:
                raw.extend((0, 0, 0, 0))
    return (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
        + _chunk(b"IDAT", compress(bytes(raw), 9))
        + _chunk(b"IEND", b"")
    )


def build_icon(path: Path) -> None:
    sizes = (16, 20, 24, 32, 40, 48, 64, 128, 256)
    header = pack("<HHH", 0, 1, len(sizes))
    offset = 6 + len(sizes) * 16
    data = b""
    for size in sizes:
        entry = png(size)
        header += pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(entry), offset + len(data))
        data += entry
    path.write_bytes(header + data)


if __name__ == "__main__":
    build_icon(Path(__file__).with_name("Fathom.ico"))
