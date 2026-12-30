// Klavye/fare girdisi, pointer lock. Tuşlar settings.keys'ten (KeyboardEvent.code) okunur.
export function createInput({ canvas, settings, ui, on }) {
  const down = new Set(), codeAct = () => { const m = new Map(); for (const a in settings.keys) m.set(settings.keys[a], a); return m; };
  let map = codeAct(); const off = [settings.onChange((id) => { if (id === 'keys' || id === '*') map = codeAct(); })];
  const I = {
    dx: 0, dy: 0, wheel: 0, x: innerWidth / 2, y: innerHeight / 2, left: false, right: false, middle: false, locked: false, everLocked: false,
    /** Sınama: pointer lock olmadan da fareyi kamera girdisi say */ free: false, wantLock: true,
    blocked: () => ui.isTyping() || ui.isTabletOpen(),
    held(a) { return !I.blocked() && down.has(settings.keys[a]); },
    axis: (pos, neg) => (I.held(pos) ? 1 : 0) - (I.held(neg) ? 1 : 0),
    code: (c) => !I.blocked() && down.has(c),
    lock() { if (!I.locked && I.wantLock && !I.blocked()) { try { canvas.requestPointerLock({ unadjustedMovement: true })?.catch?.(() => { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* desteklenmiyor */ } }); } catch { /* desteklenmiyor */ } } },
    unlock() { if (document.pointerLockElement) document.exitPointerLock(); },
    release() { down.clear(); I.left = I.right = I.middle = false; I.dx = I.dy = I.wheel = 0; },
    /** Kare sonunda birikimi sıfırla */ flush() { I.dx = I.dy = I.wheel = 0; },
    active: () => I.locked || I.free,
    stop() { for (const f of off) f(); I.release(); I.unlock(); },
  };
  const add = (t, n, f, o) => { t.addEventListener(n, f, o); off.push(() => t.removeEventListener(n, f, o)); };
  add(window, 'keydown', (e) => {
    const a = map.get(e.code), typing = ui.isTyping();
    if (typing) return;
    if (a || /^(Space|Tab|Alt|Control|F1$|Digit[1-9])/.test(e.code) || (e.ctrlKey && /^Key[SDFGR]$/.test(e.code))) if (e.code !== 'F5' && e.code !== 'F11' && e.code !== 'F12') e.preventDefault();
    if (e.repeat) return; down.add(e.code); on.key?.(a, e.code, e);
  });
  add(window, 'keyup', (e) => { down.delete(e.code); if (e.code === 'AltLeft') e.preventDefault(); on.keyUp?.(map.get(e.code), e.code); });
  add(window, 'blur', () => I.release()); add(document, 'visibilitychange', () => { if (document.hidden) I.release(); });
  add(document, 'pointerlockchange', () => { I.locked = document.pointerLockElement === canvas; if (I.locked) I.everLocked = true; else { I.left = I.right = false; } on.lock?.(I.locked); });
  add(window, 'mousemove', (e) => { I.x = e.clientX; I.y = e.clientY; if (I.locked || I.free) { const m = 400; I.dx += Math.max(-m, Math.min(m, e.movementX)); I.dy += Math.max(-m, Math.min(m, e.movementY)); } });
  add(canvas, 'mousedown', (e) => {
    canvas.focus(); if (I.blocked()) return; if (e.button === 1) e.preventDefault();
    if (!I.locked && !I.free && I.wantLock) { I.lock(); return; } // ilk tık yalnız fareyi yakalar
    if (e.button === 0) I.left = true; else if (e.button === 2) I.right = true; else I.middle = true; on.mouse?.(e.button, true, e);
  });
  add(window, 'mouseup', (e) => { if (e.button === 0) I.left = false; else if (e.button === 2) I.right = false; else I.middle = false; on.mouse?.(e.button, false, e); });
  add(canvas, 'wheel', (e) => { e.preventDefault(); if (I.blocked()) return; I.wheel += Math.sign(e.deltaY); on.wheel?.(Math.sign(e.deltaY)); }, { passive: false });
  add(window, 'contextmenu', (e) => { if (e.target === canvas) e.preventDefault(); });
  // Ctrl+W (çömelerek yürüme) sekmeyi kapatmasın: oyundayken tarayıcı onay ister
  add(window, 'beforeunload', (e) => { if (I.locked && (down.has('ControlLeft') || down.has('ControlRight'))) { e.preventDefault(); e.returnValue = ''; } });
  return I;
}
