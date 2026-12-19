"""Frames the Higgsfield model pictures for the front page and the LVL cards. Run: python3 tools/build_model.py
The people are computer generated. Only the empty backdrop is extended; the person is not changed."""
import numpy as np
from PIL import Image, ImageFilter
R, O = 'research/models/', 'public/img/model/'
src = np.asarray(Image.open(R + 'hero-higgsfield.png').convert('RGB')).astype(float)
src *= np.array([1.0, 1.0, 1.045])  # backdrop nudged to the clinic's sand colour
rng = np.random.default_rng(3)

def clean(a):
    """Takes small, separate dark flecks off the neck, chest and shoulders. Straps, edges, shadows and the face are left alone."""
    X0, Y0, X1, Y1 = 790, 660, 1660, 1152; c = a[Y0:Y1, X0:X1]
    im = Image.fromarray(c.clip(0, 255).astype('uint8')); lum = np.asarray(im.convert('L'), float)
    near = np.asarray(im.filter(ImageFilter.BoxBlur(9)).convert('L'), float); dark = near - lum > 9
    H, W = dark.shape; seen = np.zeros_like(dark); out = c.copy(); yy, xx = np.mgrid[:H, :W]; n = 0
    for sy, sx in zip(*np.nonzero(dark)):
        if seen[sy, sx]: continue
        stack, pts = [(sy, sx)], []; seen[sy, sx] = True
        while stack:
            y, x = stack.pop(); pts.append((y, x))
            for v in (-1, 0, 1):
                for u in (-1, 0, 1):
                    q, r = y + v, x + u
                    if 0 <= q < H and 0 <= r < W and dark[q, r] and not seen[q, r]: seen[q, r] = True; stack.append((q, r))
        P = np.array(pts); (y0, x0), (y1, x1) = P.min(0), P.max(0); cy, cx = (y0 + y1) / 2, (x0 + x1) / 2; r = max(y1 - y0, x1 - x0) / 2 + 3.5
        if len(pts) < 5 or r > 15 or min(cy, cx, H - cy, W - cx) < r + 8: continue
        d = np.hypot(yy - cy, xx - cx); ring = c[(d > r + 1) & (d < r + 6)]
        if ring.mean(1).std() > 11 or ring[:, 0].mean() < 120 or ring[:, 2].mean() > 150: continue  # next to a strap, an edge or in deep shadow: skip
        m = np.clip((r + 1.5 - d) / 3, 0, 1)[..., None]; hit = m[..., 0] > 0
        out[hit] = (out * (1 - m) + (ring.mean(0) + rng.normal(0, 2, (H, W, 1))) * m)[hit]; n += 1
    print('flecks removed:', n); a = a.copy(); a[Y0:Y1, X0:X1] = out; return a
src = clean(src)

def up(a, n):  # continue the backdrop above the picture
    row = a[:6].mean(0); k = 161; row = np.stack([np.convolve(np.pad(row[:, c], k // 2, 'edge'), np.ones(k) / k, 'valid') for c in range(3)], 1)
    t = np.linspace(0, 1, n)[:, None, None]; t = t * t * (3 - 2 * t)
    top = row.mean(0) * (1 - t) + row[None] * t  # fades to one flat colour going up, so no vertical bands
    top = top + rng.normal(0, 1.7, (n, a.shape[1], 1)); out = np.concatenate([top, a]); d = min(70, n); f = np.linspace(0, 1, d)[:, None, None]
    out[n:n + d] = out[n:n + d] * f + (row + rng.normal(0, 1.7, (d, a.shape[1], 1))) * (1 - f)
    return out

def save(a, name, q=84): Image.fromarray(a.clip(0, 255).round().astype('uint8')).save(O + name, quality=q, method=6)

body = src[:, :1730]; left = src[:, 1:551][:, ::-1]
save(up(np.concatenate([left, body], 1), 130), 'hero.webp', 88)           # 2280 x 1282, picture offset +550 +130
save(up(src[:, 535:1825], 698), 'hero-tall.webp', 91)                      # 1290 x 1850, picture offset -535 +698
# The three LVL cards: a different computer-generated woman on each, 740 x 925. Left, top and width of the crop in the original,
# then a point on the empty backdrop whose colour is nudged towards the clinic's sand (at most 5 percent per channel).
for name, x, y, w, bx, by in (('ligaments', 100, 130, 1400, 1380, 300), ('volume', 110, 107, 1400, 1440, 900), ('lift', 80, 108, 1400, 1440, 900)):
    a = np.asarray(Image.open(R + f'card-{name}-higgsfield.png').convert('RGB')).astype(float)
    gain = (np.array([232., 219., 201.]) / a[by - 20:by + 20, bx - 20:bx + 20].mean((0, 1))).clip(.95, 1.05)
    c = Image.fromarray((a * gain).clip(0, 255).astype('uint8')).crop((x, y, x + w, y + w * 5 // 4)).resize((740, 925), Image.LANCZOS)
    c.save(O + f'card-{name}.webp', quality=88, method=6); print(f'card-{name}.webp', c.size, gain.round(3))
Image.open(R + 'portrait-higgsfield.png').convert('RGB').resize((1200, 1600), Image.LANCZOS).save(O + 'portrait.webp', quality=82, method=6)
# The same portrait for the front page's trust section: 70 px trimmed off each side, and 520 px of backdrop continued above the head.
# The headline is set on that empty backdrop. Its top rows are one flat colour, rgb(211 174 131) once saved, which the page uses behind the picture.
tall = up(np.asarray(Image.open(R + 'portrait-higgsfield.png').convert('RGB')).astype(float)[:, 70:1466], 520)
Image.fromarray(tall.clip(0, 255).round().astype('uint8')).resize((1200, 2208), Image.LANCZOS).save(O + 'portrait-tall.webp', quality=84, method=6)
print('portrait-tall top colour:', tall[:4].mean((0, 1)).round(1))
for n in ('hero.webp', 'hero-tall.webp', 'portrait.webp', 'portrait-tall.webp'): print(n, Image.open(O + n).size)
