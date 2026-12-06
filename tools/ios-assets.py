# Draws the iPhone app icon and launch image from icons/icon.svg's design (a white tick on green).
# iOS rounds the icon's corners itself and refuses transparency, so the icon is a full green square.
# Usage: python3 tools/ios-assets.py   (needs Pillow)
from PIL import Image, ImageDraw
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ASSETS = os.path.join(ROOT, 'ios/App/App/Assets.xcassets')
GREEN, BG = (0x1f, 0x7a, 0x5c), (0xf6, 0xf4, 0xef)
TICK = [(18, 34), (27, 43), (46, 22)]  # icon.svg's path, on a 64-unit grid


def tick(draw, x0, y0, size):
    s = size / 64
    pts = [(x0 + x * s, y0 + y * s) for x, y in TICK]
    w = round(6 * s)
    draw.line(pts, fill='white', width=w, joint='curve')
    for x, y in (pts[0], pts[-1]):  # round caps
        draw.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill='white')


# Drawn 4x larger, then scaled down, for smooth edges.
big = 4096
icon = Image.new('RGB', (big, big), GREEN)
tick(ImageDraw.Draw(icon), 0, 0, big)
icon.resize((1024, 1024), Image.LANCZOS).save(os.path.join(ASSETS, 'AppIcon.appiconset/AppIcon-512@2x.png'))

# Launch image: the app's background with the icon in the middle (rounded like on the home screen).
splash = Image.new('RGB', (2732, 2732), BG)
mark = 360
m = Image.new('RGB', (mark * 4, mark * 4), GREEN)
tick(ImageDraw.Draw(m), 0, 0, mark * 4)
mask = Image.new('L', m.size, 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, m.size[0] - 1, m.size[1] - 1], radius=round(m.size[0] * 14 / 64), fill=255)
m.putalpha(mask)
m = m.resize((mark, mark), Image.LANCZOS)
splash.paste(m, ((2732 - mark) // 2, (2732 - mark) // 2), m)
for name in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
    splash.save(os.path.join(ASSETS, 'Splash.imageset', name))
print('wrote the app icon and launch images')
