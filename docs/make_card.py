"""Builds docs/social-card.jpg (1280x640), the GitHub social preview, from the two real shop
photos in img/. Run from the repo root: python docs/make_card.py"""
from PIL import Image, ImageDraw, ImageFont, ImageOps

W, H = 1280, 640
BG, CARD, INK, MUTED, ACCENT, LINE = (18, 18, 18), (26, 26, 26), (241, 239, 237), (163, 158, 153), (232, 96, 59), (51, 51, 51)
f = lambda name, size: ImageFont.truetype(f'fonts/{name}', size)

img = Image.new('RGB', (W, H), BG)
d = ImageDraw.Draw(img)
for x in range(0, W, 22):
    for y in range(0, H, 22):
        d.point((x, y), fill=(34, 34, 34))


def framed(path, box, label, centering=(0.5, 0.5)):
    x0, y0, x1, y1 = box
    ph = ImageOps.fit(Image.open(path).convert('RGB'), (x1 - x0, y1 - y0), centering=centering)
    img.paste(ph, (x0, y0))
    d.rectangle(box, outline=LINE, width=2)
    tag = f('ShareTechMono-Regular.ttf', 18)
    tw = d.textlength(label, font=tag)
    d.rectangle((x0 + 12, y1 - 42, x0 + 28 + tw, y1 - 12), fill=(18, 18, 18))
    d.text((x0 + 20, y1 - 38), label, font=tag, fill=ACCENT)


# Two real photos on the right
framed('img/defroster-tab.jpg', (640, 60, 1220, 390), 'DEFROSTER TAB / IN PROGRESS')
framed('img/kuggis-corner.jpg', (640, 410, 920, 580), 'KUGGIS CORNER', (0.5, 0.86))
d.rectangle((940, 410, 1220, 580), fill=CARD, outline=LINE, width=2)
small = f('ShareTechMono-Regular.ttf', 18)
for i, line in enumerate(['STATUS', 'SUBMITTED', 'IN PROGRESS', 'RESOLVED']):
    col = [MUTED, MUTED, (251, 191, 36), (74, 222, 128)][i]
    d.text((962, 428 + i * 36), line, font=small, fill=col)

# Left: brand + title
d.text((60, 70), '// RANDOTECHNERD STUDIOS', font=f('ShareTechMono-Regular.ttf', 22), fill=ACCENT)
big = f('SpaceGrotesk-Bold.ttf', 84)
d.text((56, 110), 'ISSUE', font=big, fill=INK)
d.text((56, 196), 'TRACKER', font=big, fill=INK)
body = f('DMSans-Regular.ttf', 27)
for i, line in enumerate(['Log what broke, paste a photo,', 'track it to the fix.']):
    d.text((60, 312 + i * 38), line, font=body, fill=MUTED)
pills = f('ShareTechMono-Regular.ttf', 19)
x = 60
for word in ['FREE', 'OPEN SOURCE', 'NO SERVER']:
    w = d.textlength(word, font=pills)
    d.rectangle((x, 420, x + w + 28, 456), outline=ACCENT, width=2)
    d.text((x + 14, 427), word, font=pills, fill=ACCENT)
    x += w + 44
d.text((60, 540), 'github.com/RandoTechNerd/rtn-issue-tracker', font=f('ShareTechMono-Regular.ttf', 21), fill=MUTED)
d.rectangle((0, 0, W, 6), fill=ACCENT)

img.save('docs/social-card.jpg', quality=90, optimize=True)
print('docs/social-card.jpg', img.size)
