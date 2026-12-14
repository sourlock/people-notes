"""Draws the app icon (two overlapping speech bubbles) at the sizes iPhone and browsers need."""
import sys
from PIL import Image, ImageDraw

def icon(size, out):
    s = size * 4  # draw large, then shrink for smooth edges
    img = Image.new("RGB", (s, s), "#2f5d50")
    d = ImageDraw.Draw(img)
    u = s / 100
    # back bubble
    d.rounded_rectangle([40*u, 22*u, 82*u, 56*u], radius=12*u, fill="#a8d5c2")
    d.polygon([(68*u, 54*u), (76*u, 66*u), (60*u, 55*u)], fill="#a8d5c2")
    # front bubble
    d.rounded_rectangle([18*u, 38*u, 66*u, 76*u], radius=13*u, fill="#fdfaf3")
    d.polygon([(28*u, 74*u), (22*u, 86*u), (40*u, 75*u)], fill="#fdfaf3")
    for i, x in enumerate((30, 42, 54)):
        d.ellipse([(x-3.6)*u, 53.4*u, (x+3.6)*u, 60.6*u], fill="#2f5d50")
    img.resize((size, size), Image.LANCZOS).save(out)

outdir = sys.argv[1]
icon(192, f"{outdir}/icon-192.png")
icon(512, f"{outdir}/icon-512.png")
icon(180, f"{outdir}/apple-touch-icon.png")
