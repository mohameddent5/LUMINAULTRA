"""Two states side by side at phone width: a frame that bounds the teeth, and one that does not.

The question this image answers is whether the honest state carries the same weight as the good one, which is only
judgeable by looking. Numbers are the measured ones: the wide frame gives 5 of 5 measurable widths inside the
published ranges with one lower bound; smile2 bounds only the two centrals.
"""
from PIL import Image, ImageDraw, ImageFont
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
def f(n, bold=True): return ImageFont.truetype(FB if bold else FR, n)

W, H = 430, 380
CANVAS = (1280, 460)
def card(state):
    im = Image.new("RGB", (W, H), (18, 18, 20)); d = ImageDraw.Draw(im)
    if state == "good":
        head = ["5 of 5 measurable widths", "inside the published ranges"]
        sub = "1 printed as a minimum (canine L)"
        rows = [("canine L", "at least 7.1", "minimum"), ("lateral L", "6.9", ""), ("central L", "9.5", ""),
                ("central R", "9.1", ""), ("lateral R", "7.3", ""), ("canine R", "8.0", "")]
        foot = ["Fit residual 0.45 mm.", "Provisional: the refusal threshold", "is not set."]
        colour = (255, 255, 255)
    else:
        head = ["2 widths measured,", "4 not visible"]
        sub = "the frame does not contain canine to canine"
        rows = [("canine L", "not visible", ""), ("lateral L", "not visible", ""), ("central L", "9.05", ""),
                ("central R", "8.95", ""), ("lateral R", "not visible", ""), ("canine R", "not visible", "")]
        foot = ["Retake with the whole smile in frame.", "Nothing is estimated for the teeth", "that are not visible."]
        colour = (255, 255, 255)
    y = 18
    _t = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    lines = []
    for line in head:
        cur = ""
        for word in line.split():
            t = (cur + " " + word).strip()
            if _t.textlength(t, font=f(30)) <= W - 40: cur = t
            else: lines.append(cur); cur = word
        if cur: lines.append(cur)
    for line in lines:
        d.text((20, y), line, font=f(30), fill=colour); y += 34
    d.text((20, y + 2), sub, font=f(17, False), fill=(150, 150, 155)); y += 34
    y += 8
    for name, val, note in rows:
        d.text((20, y), name, font=f(17, False), fill=(190, 190, 195))
        vcol = (120, 120, 125) if val == "not visible" else (0, 235, 255)
        d.text((190, y), val, font=f(17), fill=vcol)
        if note and _t.textlength(val, font=f(17)) + 190 < 260:
            d.text((20 + _t.textlength(val, font=f(17)) + 196, y + 3), note, font=f(13, False), fill=(255, 200, 120))
        y += 26
    y += 14
    for line in foot:
        d.text((20, y), line, font=f(15, False), fill=(210, 210, 215) if state == "good" else (255, 210, 130)); y += 21
    return im
c = Image.new("RGB", CANVAS, (8, 8, 10))
c.paste(card("good"), (60, 50)); c.paste(card("missing"), (60 + W + 40, 50))
d = ImageDraw.Draw(c)
d.text((60, 8), "A frame that bounds the teeth", font=f(18), fill=(255, 255, 255))
d.text((60 + W + 40, 8), "A frame that does not", font=f(18), fill=(255, 255, 255))
c.save("/downloads/design_page_two_states.png")
print("saved", c.size)
