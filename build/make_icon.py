# Indie Core Launchpad uygulama simgesi: arcade rozeti üzerinde roket (1024px çizim → çoklu boyut .ico)
import sys, math
from PIL import Image, ImageDraw, ImageFilter

out_dir = sys.argv[1]
S = 1024

def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))

# --- zemin: yuvarlak köşeli kare, dikey gradyan (mor → lacivert) + kalın altın kenar
bg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
grad = Image.new('RGBA', (S, S))
gd = ImageDraw.Draw(grad)
top, bot = (108, 92, 231), (30, 27, 75)
for y in range(S):
    gd.line([(0, y), (S, y)], fill=lerp(top, bot, y / S) + (255,))
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([24, 24, S - 24, S - 24], radius=210, fill=255)
bg.paste(grad, (0, 0), mask)
d = ImageDraw.Draw(bg)
d.rounded_rectangle([24, 24, S - 24, S - 24], radius=210, outline=(255, 211, 42, 255), width=30)

# --- arka ışık halesi
glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
ImageDraw.Draw(glow).ellipse([210, 170, 814, 774], fill=(255, 211, 42, 120))
glow = glow.filter(ImageFilter.GaussianBlur(70))
bg.alpha_composite(Image.composite(glow, Image.new('RGBA', (S, S), (0, 0, 0, 0)), mask))

# --- yıldızlar
d = ImageDraw.Draw(bg)
for (x, y, r) in [(200, 230, 14), (820, 260, 11), (760, 150, 8), (170, 520, 9), (860, 560, 12), (300, 120, 7)]:
    d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, 230))

# --- roket (hafif eğik): tek parça pürüzsüz profil (ogive burun + düz gövde + yuvarlak kuyruk)
rk = Image.new('RGBA', (S, S), (0, 0, 0, 0))
r = ImageDraw.Draw(rk)
cx = S // 2
W, TIP, SH, BOT = 112, 130, 400, 715
def half(y):
    if y < SH:  # ogive burun
        t = (y - TIP) / (SH - TIP)
        return W * math.sqrt(max(0.0, 1 - (1 - t) ** 2))
    if y > BOT - W:  # yuvarlak kuyruk
        u = (y - (BOT - W)) / W
        return W * math.sqrt(max(0.0, 1 - u * u * 0.55))
    return W
ys = [TIP + i * (BOT - TIP) / 160 for i in range(161)]
body = [(cx - half(y), y) for y in ys] + [(cx + half(y), y) for y in reversed(ys)]
def layer(color, box=None):
    L = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(L).polygon(body, fill=color)
    if box:
        m = Image.new('L', (S, S), 0); ImageDraw.Draw(m).rectangle(box, fill=255)
        L.putalpha(Image.composite(L.split()[3], Image.new('L', (S, S), 0), m))
    return L
# alev
r.polygon([(cx - 72, 690), (cx + 72, 690), (cx, 940)], fill=(255, 165, 2, 255))
r.polygon([(cx - 38, 690), (cx + 38, 690), (cx, 860)], fill=(255, 211, 42, 255))
# yan kanatlar
r.polygon([(cx - 100, 520), (cx - 215, 735), (cx - 100, 700)], fill=(255, 71, 87, 255))
r.polygon([(cx + 100, 520), (cx + 215, 735), (cx + 100, 700)], fill=(255, 71, 87, 255))
rk.alpha_composite(layer((255, 255, 255, 255)))
rk.alpha_composite(layer((222, 228, 246, 255), [cx + 45, 0, S, S]))      # gölge tarafı
rk.alpha_composite(layer((255, 71, 87, 255), [0, 0, S, 300]))           # kırmızı burun
rk.alpha_composite(layer((214, 52, 70, 255), [cx + 45, 0, S, 300]))     # burun gölgesi
rk.alpha_composite(layer((150, 40, 60, 255), [0, 296, S, 312]))         # burun çizgisi (gövdeye kırpılı)
r = ImageDraw.Draw(rk)
# pencere
r.ellipse([cx - 64, 380, cx + 64, 508], fill=(255, 255, 255, 255))
r.ellipse([cx - 51, 393, cx + 51, 495], fill=(0, 210, 211, 255))
r.ellipse([cx - 32, 408, cx - 2, 438], fill=(200, 255, 255, 255))
# orta kanat
r.rounded_rectangle([cx - 15, 600, cx + 15, 740], radius=13, fill=(255, 71, 87, 255))
rk = rk.rotate(-12, resample=Image.BICUBIC, center=(cx, 540))
shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
shadow.paste((20, 15, 60, 150), (0, 0), rk.split()[3])
shadow = shadow.filter(ImageFilter.GaussianBlur(18))
bg.alpha_composite(shadow, (14, 22))
bg.alpha_composite(rk)

bg.save(f'{out_dir}/icon.png')
sizes = [256, 128, 64, 48, 32, 24, 16]
bg.save(f'{out_dir}/icon.ico', sizes=[(s, s) for s in sizes])
print('ok')
