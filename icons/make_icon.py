# 아이콘: 검은 바탕 + 캔들 + 노란 매수 화살표·분홍 매도 화살표 + 돋보기(복기)
from PIL import Image, ImageDraw
import os
def make(size, pad):
    s = size; im = Image.new('RGBA', (s, s), (0, 0, 0, 255)); d = ImageDraw.Draw(im)
    u = (s - 2 * pad) / 100.0
    X = lambda v: pad + v * u
    cs = [(10, 50, 72, 44, 78, (202, 63, 100)), (28, 38, 60, 30, 66, (37, 167, 80)), (46, 44, 56, 38, 62, (202, 63, 100)), (64, 20, 46, 12, 52, (37, 167, 80))]
    for x, top, bot, hi, lo, c in cs:
        d.line([X(x + 5), X(hi), X(x + 5), X(lo)], fill=c, width=max(2, int(2.2 * u)))
        d.rectangle([X(x), X(top), X(x + 10), X(bot)], fill=c)
    d.polygon([(X(33), X(70)), (X(27), X(80)), (X(39), X(80))], fill=(255, 214, 10))
    d.polygon([(X(15), X(40)), (X(9), X(30)), (X(21), X(30))], fill=(255, 79, 216))
    # 돋보기
    w = max(3, int(5 * u))
    d.ellipse([X(52), X(56), X(84), X(88)], outline=(255, 255, 255), width=w)
    d.line([X(80), X(84), X(96), X(100)], fill=(255, 255, 255), width=w + 2)
    return im
here = os.path.dirname(os.path.abspath(__file__))
make(192, 16).save(os.path.join(here, 'icon-192.png'))
make(512, 42).save(os.path.join(here, 'icon-512.png'))
make(512, 96).save(os.path.join(here, 'icon-maskable-512.png'))
print('ok')
