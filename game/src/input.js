// Ashfall Derby — keyboard and mouse input. The game is played with WASD or
// arrow keys to move, Shift to sprint, Space/J to pass, K or a mouse click to
// shoot, and M to mute. All state lives here; the game loop only reads it.
export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false, clickX: 0, clickY: 0 };
  let shootHeldMs = 0;
  let shootReleased = false;

  function keyOf(e) {
    return e.key.length === 1 ? e.key.toLowerCase() : e.key;
  }

  function onKeyDown(e) {
    const k = keyOf(e);
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    if (!e.repeat) keys.add(k);
    if (k === 'k') shootHeldMs = 0;
  }
  function onKeyUp(e) {
    const k = keyOf(e);
    keys.delete(k);
    if (k === 'k' && shootHeldMs >= 0) shootReleased = true;
  }
  function onMouseMove(e) {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
    mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
  }
  function onMouseDown(e) {
    onMouseMove(e);
    mouse.down = true;
    mouse.clicked = true;
    mouse.clickX = mouse.x;
    mouse.clickY = mouse.y;
    shootHeldMs = 0;
  }
  function onMouseUp() {
    mouse.down = false;
    if (shootHeldMs >= 0) shootReleased = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  return {
    // Movement vector from WASD / arrows, normalized.
    moveVector() {
      let x = 0;
      let y = 0;
      if (keys.has('a') || keys.has('arrowleft')) x -= 1;
      if (keys.has('d') || keys.has('arrowright')) x += 1;
      if (keys.has('w') || keys.has('arrowup')) y -= 1;
      if (keys.has('s') || keys.has('arrowdown')) y += 1;
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    },
    sprinting() {
      return keys.has('shift');
    },
    passPressed() {
      if (keys.has(' ') || keys.has('j')) {
        keys.delete(' ');
        keys.delete('j');
        return true;
      }
      return false;
    },
    // Shooting is charged while K is held or the mouse is held, and fires on release.
    updateShoot(dt) {
      if (keys.has('k') || mouse.down) shootHeldMs += dt * 1000;
    },
    shootCharge() {
      return Math.min(shootHeldMs / 1000, 1);
    },
    shootFired() {
      if (shootReleased) {
        shootReleased = false;
        const charge = Math.min(shootHeldMs / 1000, 1);
        shootHeldMs = 0;
        return charge;
      }
      return -1;
    },
    mouseClick() {
      if (mouse.clicked) {
        mouse.clicked = false;
        return { x: mouse.clickX, y: mouse.clickY };
      }
      return null;
    },
    mousePos() { return { x: mouse.x, y: mouse.y }; },
    anyKey() { return keys.size > 0; },
  };
}
