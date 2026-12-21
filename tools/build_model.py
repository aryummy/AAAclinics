"""Frames the Higgsfield model pictures for the front page and the LVL cards. Run: python3 tools/build_model.py
The people are computer generated. Only the empty backdrop is extended; the person is not changed."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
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

def backdrop(a, tol=22):
    """The empty backdrop of a card as a soft mask (1 on it, 0 on the person): what joins the top corners and is close to their colour.
    Only for a backdrop that is one flat colour; a picture with a lit, graded backdrop (Lift) gets an empty mask here, and lit() below does it."""
    im = Image.fromarray(a.clip(0, 255).astype('uint8')); H, W = a.shape[:2]; flat = a[:40, :40].std((0, 1)).max() < 2 and np.abs(a[:40, :40].mean((0, 1)) - a[:40, -40:].mean((0, 1))).max() < 6
    if not flat: return np.zeros((H, W))
    for xy in ((2, 2), (W - 3, 2)): ImageDraw.floodfill(im, xy, (255, 0, 255), thresh=tol)
    m = (np.asarray(im) == (255, 0, 255)).all(2).astype('uint8') * 255
    return np.asarray(Image.fromarray(m).filter(ImageFilter.GaussianBlur(3)), float) / 255

def even(b, m, tone, n=24):
    """Brings the empty backdrop (mask m) to one colour, tone: the slow drift in it (a pale warm patch under a chin, a darker corner) is taken out,
    the fine grain is kept, and the person is not touched. The drift is the backdrop averaged over n px cells, counting only what is surely backdrop."""
    H, W = m.shape; sure = (m > .98).astype('float32'); small = (max(1, W // n), max(1, H // n))
    if not sure.any(): return b
    lo = lambda v: np.asarray(Image.fromarray(np.ascontiguousarray(v, 'float32')).resize(small, Image.BOX).resize((W, H), Image.BICUBIC), float)
    wt = lo(sure); drift = np.stack([lo(b[..., i] * sure) for i in range(3)], -1) / np.maximum(wt, 1e-3)[..., None]
    f = ((wt - .1) / .2).clip(0, 1)[..., None]  # a cell with almost no backdrop in it (between strands of hair) gives no drift to trust: the overall shift is used there
    return b + m[..., None] * (f * (tone - drift) + (1 - f) * (tone - b[sure > 0].mean(0)))

def lit(b, tone, tol=26, s=8):
    """The same for a backdrop that is lit from one side (Lift: golden tan at the left, sand at the right), which no single colour finds.
    The backdrop's own colour at every point (B) is worked out from what is surely backdrop, a little further on each pass: it starts at the two top
    corners, and a pixel joins when it is within tol of B there and connected to a corner. Then each backdrop pixel is moved by (tone - B), so the
    slope goes and the grain stays. Loose hairs lying over the backdrop are moved by as much backdrop as shows through them (how near their colour
    is to B), so no darker or lighter rim is left along the hair; skin is never reached, because it is not joined to a corner."""
    H, W = b.shape[:2]; k = lambda g: np.exp(-.5 * (np.arange(-3 * g, 3 * g + 1) / g) ** 2)
    def blur(v, g): v = np.pad(v, 3 * g); v = np.apply_along_axis(np.convolve, 0, v, k(g) / k(g).sum(), 'same'); v = np.apply_along_axis(np.convolve, 1, v, k(g) / k(g).sum(), 'same'); return v[3 * g:-3 * g, 3 * g:-3 * g]
    lo = lambda v, g: blur(np.asarray(Image.fromarray(np.ascontiguousarray(v, 'float32')).resize((W // s, H // s), Image.BOX), float), g)
    hi = lambda v: np.asarray(Image.fromarray(np.ascontiguousarray(v, 'float32')).resize((W, H), Image.BICUBIC), float)
    field = lambda sure, g: np.stack([hi(lo(b[..., i] * sure, g) / np.maximum(lo(sure.astype('float32'), g), 1e-6)) for i in range(3)], -1)
    bit = lambda v: Image.fromarray((v * 255).astype('uint8')).copy()
    sure = np.zeros((H, W), bool); sure[:40, :40] = sure[:40, -40:] = True
    for _ in range(24):
        im = bit(np.abs(b - field(sure, 9)).sum(-1) < tol)
        for xy in ((2, 2), (W - 3, 2)): ImageDraw.floodfill(im, xy, 128)
        joined = np.asarray(im) == 128; inner = np.asarray(bit(joined).filter(ImageFilter.MinFilter(5))) > 0  # a few px in from the edge: surely backdrop
        if (inner == sure).all(): break
        sure = inner
    B = field(sure, 5); near = 1 - ((np.abs(b - B).sum(-1) - tol) / 84).clip(0, 1)
    reach = np.asarray(bit(joined).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(1.2)), float) / 255  # the backdrop, with the fine hairs lying over it
    return b + np.where(joined, 1, reach * near)[..., None] * (tone - B)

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
    # The same crop again for the LVL app's three opening cards, 1160 x 1450, so the photo stays sharp on a 3x phone (the 740 px file is upscaled there).
    # The crop must not change: the app draws its marks in the 740 x 925 card's coordinates (components/app/IntroArt.astro).
    # Only the empty backdrop is brought to the same even sand on all three (Volume's was greyer, with a pale patch under the chin; Lift's was a golden
    # tan that ran lighter from left to right, so its arch looked heavier than the other two); the person and her clothes
    # are not changed.
    # Three passes: the mask is what is close to the corner's colour, so a patch that had drifted too far from it is only reached once the rest is even.
    b = (a * gain)[y:y + w * 5 // 4, x:x + w]; sand = np.array([232., 219., 201.])
    for _ in range(3): m = backdrop(b); b = even(b, m, sand)
    if not m.any(): b = lit(b, sand)
    big = Image.fromarray(b.clip(0, 255).round().astype('uint8')).resize((1160, 1450), Image.LANCZOS)
    big.save(O + f'intro-{name}.webp', quality=83, method=6); print(f'intro-{name}.webp', big.size, 'backdrop evened' if m.any() else 'lit backdrop evened')
Image.open(R + 'portrait-higgsfield.png').convert('RGB').resize((1200, 1600), Image.LANCZOS).save(O + 'portrait.webp', quality=82, method=6)
# The same portrait for the front page's trust section: 70 px trimmed off each side, and 520 px of backdrop continued above the head.
# The headline is set on that empty backdrop. Its top rows are one flat colour, rgb(211 174 131) once saved, which the page uses behind the picture.
tall = up(np.asarray(Image.open(R + 'portrait-higgsfield.png').convert('RGB')).astype(float)[:, 70:1466], 520)
Image.fromarray(tall.clip(0, 255).round().astype('uint8')).resize((1200, 2208), Image.LANCZOS).save(O + 'portrait-tall.webp', quality=84, method=6)
print('portrait-tall top colour:', tall[:4].mean((0, 1)).round(1))
for n in ('hero.webp', 'hero-tall.webp', 'portrait.webp', 'portrait-tall.webp'): print(n, Image.open(O + n).size)
