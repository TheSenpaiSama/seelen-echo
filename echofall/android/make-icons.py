# Erzeugt das App-Symbol (alle Dichten) – violetter Verlauf, goldenes "E", Echo-Kristall.
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

SIZES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
BASE = 512
here = os.path.dirname(os.path.abspath(__file__))

def icon():
    img = Image.new('RGBA', (BASE, BASE), (0, 0, 0, 0))
    bg = Image.new('RGBA', (BASE, BASE))
    d = ImageDraw.Draw(bg)
    for y in range(BASE):
        t = y / BASE
        d.line([(0, y), (BASE, y)], fill=(int(70 + 40 * t), int(36 + 10 * t), int(150 - 60 * t), 255))
    mask = Image.new('L', (BASE, BASE), 0)
    ImageDraw.Draw(mask).rounded_rectangle([8, 8, BASE - 8, BASE - 8], radius=110, fill=255)
    img.paste(bg, (0, 0), mask)
    d = ImageDraw.Draw(img)
    # Kristall
    cx, cy = 372, 150
    d.polygon([(cx, cy - 78), (cx + 44, cy), (cx, cy + 78), (cx - 44, cy)], fill=(126, 240, 255, 255))
    d.polygon([(cx, cy - 78), (cx + 44, cy), (cx, cy)], fill=(200, 250, 255, 255))
    glow = img.filter(ImageFilter.GaussianBlur(6))
    img = Image.alpha_composite(glow, img)
    d = ImageDraw.Draw(img)
    font = None
    for f in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf']:
        if os.path.exists(f):
            font = ImageFont.truetype(f, 340)
            break
    font = font or ImageFont.load_default()
    # Schatten + goldenes E
    d.text((112, 98 + 14), 'E', font=font, fill=(90, 42, 0, 255))
    d.text((112, 98), 'E', font=font, fill=(255, 196, 58, 255), stroke_width=10, stroke_fill=(120, 60, 0, 255))
    return img

src = icon()
for name, size in SIZES.items():
    out = os.path.join(here, 'res', f'mipmap-{name}')
    os.makedirs(out, exist_ok=True)
    src.resize((size, size), Image.LANCZOS).save(os.path.join(out, 'ic_launcher.png'))
src.save(os.path.join(here, 'icon-512.png'))
print('Symbole erzeugt')
