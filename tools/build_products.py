"""Makes the product pictures for the front page's signature treatments and for the treatment pages. Run: python3 tools/build_products.py
The originals are the clinic's own pictures from aaaclinics.com (kept in research/img-src). They are only trimmed and resized,
with one correction: the PDRN vial's label read "PORN", so its second letter is redrawn as a D."""
import numpy as np
from PIL import Image
R, O = 'research/img-src/', 'public/img/products/'
SRC = {'sculptra': '8FB71323-C68A-4756-8B6D-B5D2AEA070D5.png', 'radiesse': '1116148F-3166-47FC-A638-8B2B322753A2.png',
       'aptos-threads': 'AB60A92A-1D32-4AD2-9150-64A9D8BB2796.png', 'exosomes': 'F932635A-DA3F-4B3F-B97C-BFA4B7C1289D.png',
       'pdrn': 'AE69982A-7345-46EF-971E-055734322B69.png', 'nctf': '55F2D0EE-1324-453D-A5D3-C5E0761B3E55.png'}

def fix_pdrn(a):
    """The O of the label sits at x 478 to 500, y 573 to 598. A straight stem and two short bars turn it into a D."""
    a[573, 478:501] = a[572, 478:501]; a[598, 478:501] = a[599, 478:501]  # the O's rounded top and bottom rows go
    for ys, xs in ((slice(574, 598), slice(478, 483)), (slice(574, 577), slice(478, 490)), (slice(595, 598), slice(478, 490))): a[ys, xs] = (250, 250, 250, 255)
    return a

import os; os.makedirs(O, exist_ok=True)
for slug, f in SRC.items():
    a = np.asarray(Image.open(R + f).convert('RGBA')).copy()
    if slug == 'pdrn': a = fix_pdrn(a)
    m = Image.fromarray(a); box = m.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox(); m = m.crop(box)
    m.thumbnail((900, 900), Image.LANCZOS); m.save(O + slug + '.webp', quality=88, method=6)
    print(f"'{slug}': [{m.width}, {m.height}],")

# The ten treatments the clinic's site has no product picture for: unbranded still lifes, computer generated with Higgsfield
# (originals in research/products). They are shown in a circle, so they are only resized.
for f in sorted(os.listdir('research/products')):
    if not f.endswith('-higgsfield.jpg'): continue
    m = Image.open('research/products/' + f).convert('RGB').resize((1200, 1200), Image.LANCZOS)
    m.save(O + f.replace('-higgsfield.jpg', '.webp'), quality=84, method=6); print(f, '->', f.replace('-higgsfield.jpg', '.webp'))
