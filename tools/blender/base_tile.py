# Doku kontrol tablosu: base_tile.py -- cikti.png hucre_px tekrar dosya1 dosya2 ... (yan yana döşenmiş)
import os
import sys
import numpy as np
import bpy


def load(p):
    im = bpy.data.images.load(os.path.abspath(p))
    im.colorspace_settings.name = 'sRGB'
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[::-1]


def main():
    a = sys.argv[sys.argv.index('--') + 1:]
    out, cell, rep, files = a[0], int(a[1]), int(a[2]), a[3:]
    cols = min(3, len(files))
    rows = (len(files) + cols - 1) // cols
    sheet = np.ones((rows * cell, cols * cell, 4), np.float32)
    for i, f in enumerate(files):
        im = load(f)
        k = max(1, im.shape[0] * rep // cell)
        t = np.tile(im, (rep, rep, 1))
        h = t.shape[0] // k * k
        t = t[:h, :h].reshape(h // k, k, h // k, k, 4).mean((1, 3))[:cell, :cell]
        if f.endswith('.png'):  # saydamlığı koyu zeminde göster
            t = np.dstack([t[..., :3] * t[..., 3:] + .22 * (1 - t[..., 3:]), np.ones(t.shape[:2])])
        r, c = divmod(i, cols)
        sheet[r * cell:r * cell + t.shape[0], c * cell:c * cell + t.shape[1]] = t
    img = bpy.data.images.new('s', sheet.shape[1], sheet.shape[0])
    img.pixels.foreach_set(sheet[::-1].ravel())
    img.file_format = 'PNG'
    img.save(filepath=out)


main()
