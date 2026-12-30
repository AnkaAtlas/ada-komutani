# Periyodik gürültü, normal haritası ve görüntü yazma yardımcıları (numpy).
import os
import numpy as np
import bpy


def rng(seed):
    return np.random.default_rng(seed)


def band(n, f0, f1, beta=1.0, seed=0, aniso=None):
    """Kesintisiz döşenen bant sınırlı gürültü; ortalama 0, sapma 1. n: kenar ya da (h, w)."""
    h, w = (n, n) if np.isscalar(n) else n
    fy = np.fft.fftfreq(h)[:, None] * h
    fx = np.fft.fftfreq(w)[None, :] * w
    if aniso:
        fx = fx * aniso[0]
        fy = fy * aniso[1]
    f = np.hypot(fx, fy)
    amp = np.where((f >= f0) & (f <= f1), 1.0 / np.maximum(f, 1e-6) ** beta, 0)
    r = rng(seed)
    spec = np.fft.fft2(r.standard_normal((h, w))) * amp
    o = np.real(np.fft.ifft2(spec))
    s = o.std()
    return (o - o.mean()) / (s if s > 1e-12 else 1)


def worley(n, g, seed=0, jitter=0.9, warp=None):
    """Periyodik Voronoi: (F1, F2, hücre no) ; uzaklık birimi hücre."""
    h, w = (n, n) if np.isscalar(n) else n
    gy, gx = (g, g) if np.isscalar(g) else g
    r = rng(seed)
    px = r.random((gy, gx)) * jitter + (1 - jitter) / 2
    py = r.random((gy, gx)) * jitter + (1 - jitter) / 2
    X, Y = np.meshgrid((np.arange(w) + .5) / w * gx, (np.arange(h) + .5) / h * gy)
    if warp is not None:
        X = X + warp[0]
        Y = Y + warp[1]
    cx, cy = np.floor(X).astype(int), np.floor(Y).astype(int)
    f1 = np.full((h, w), 9.0)
    f2 = np.full((h, w), 9.0)
    cid = np.zeros((h, w), int)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            ix, iy = (cx + dx) % gx, (cy + dy) % gy
            d = np.hypot(cx + dx + px[iy, ix] - X, cy + dy + py[iy, ix] - Y)
            nid = iy * gx + ix
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d))
            cid = np.where(closer, nid, cid)
            f1 = np.where(closer, d, f1)
    return f1, f2, cid


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t)
    if np.ndim(a) == 3 or np.ndim(b) == 3 or np.ndim(a) == 1 or np.ndim(b) == 1:
        if t.ndim == 2:
            t = t[..., None]
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


def normal_from(h, strength=1.0, wrap=True):
    """Yükseklik (piksel birimi) -> OpenGL normal (yeşil görüntüde yukarı), 0..1. Satır 0 üsttür."""
    if wrap:
        dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
        dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / 2
    else:
        p = np.pad(h, 1, mode='edge')
        dx = (p[1:-1, 2:] - p[1:-1, :-2]) / 2
        dy = (p[:-2, 1:-1] - p[2:, 1:-1]) / 2
    n = np.dstack([-dx * strength, -dy * strength, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * .5 + .5


def blur(a, r):
    """Periyodik Gauss bulanıklığı."""
    h, w = a.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    g = np.exp(-2 * (np.pi * r) ** 2 * (fx ** 2 + fy ** 2))
    if a.ndim == 2:
        return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
    return np.dstack([blur(a[..., i], r) for i in range(a.shape[2])])


def save(path, arr, quality=90):
    """arr: (h,w), (h,w,3) ya da (h,w,4) 0..1 ham piksel; satır 0 üst."""
    a = np.clip(np.asarray(arr, np.float32), 0, 1)
    if a.ndim == 2:
        a = np.dstack([a, a, a])
    h, w = a.shape[:2]
    alpha = a.shape[2] == 4
    if not alpha:
        a = np.dstack([a, np.ones((h, w), np.float32)])
    img = bpy.data.images.new('t', w, h, alpha=alpha, float_buffer=False)
    if alpha:
        img.alpha_mode = 'STRAIGHT'
    img.pixels.foreach_set(a[::-1].astype(np.float32).ravel())
    png = path.lower().endswith('.png')
    img.file_format = 'PNG' if png else 'JPEG'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(filepath=path, quality=quality)
    bpy.data.images.remove(img)
    print('yazildi', os.path.basename(path), w, h, os.path.getsize(path) // 1024, 'KB')
