// Input: keyboard + mouse. Exposes a live state object the game loop reads.

export function createInput(canvas) {
  const keys = {};
  const input = {
    keys,
    mouse: { x: 0, y: 0, clicked: false, cx: 0, cy: 0 },
    up: false, down: false, left: false, right: false,
    handbrake: false,
    pressed: {}, // edge-triggered keys, consumed by the game each frame
  };
  const codeMap = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  };
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys[e.code]) input.pressed[e.code] = true;
    keys[e.code] = true;
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
    input.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    input.mouse.clicked = true;
  });
  input.poll = () => {
    input.up = !!(keys.ArrowUp || keys.KeyW);
    input.down = !!(keys.ArrowDown || keys.KeyS);
    input.left = !!(keys.ArrowLeft || keys.KeyA);
    input.right = !!(keys.ArrowRight || keys.KeyD);
    input.handbrake = !!keys.Space;
  };
  input.consumeClick = () => {
    const c = input.mouse.clicked;
    input.mouse.clicked = false;
    return c ? { x: input.mouse.x, y: input.mouse.y } : null;
  };
  input.consumeKey = (code) => {
    const p = !!input.pressed[code];
    if (p) input.pressed[code] = false;
    return p;
  };
  input.clearPressed = () => { input.pressed = {}; };
  return input;
}
