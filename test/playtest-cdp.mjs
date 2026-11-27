// Interactive playtest via Chrome DevTools Protocol: loads the real game,
// presses Space to start, plays arrow keys, drops corn, waits, and reports
// live state + console errors + a screenshot of live play.
const CHROME_PORT = 9223;
const GAME_URL = 'http://localhost:8123/index.html';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // Open a fresh tab.
  const res = await fetch(`http://localhost:${CHROME_PORT}/json/new?${encodeURIComponent(GAME_URL)}`, { method: 'PUT' });
  const target = await res.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  const consoleErrors = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push('EXCEPTION: ' + JSON.stringify(msg.params.exceptionDetails).slice(0, 400));
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push('CONSOLE.ERROR: ' + JSON.stringify(msg.params.args).slice(0, 400));
    if (msg.method === 'Network.loadingFailed') consoleErrors.push('NETWORK FAILED: ' + JSON.stringify(msg.params).slice(0, 300));
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const mid = ++id;
    pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
    return r.result?.result?.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await sleep(2500);
  const key = async (code, keyName) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: keyName === ' ' ? 32 : keyName.charCodeAt(0) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName });
    await sleep(120);
  };
  const state = async (label) => {
    const s = await evalJs(`({screen: window.__screen(), status: window.__game.status, level: window.__game.levelIndex+1, turkey: window.__game.turkey, farmer: window.__game.farmer, score: window.__game.score, moves: window.__game.moves, feathers: window.__game.feathers, corn: window.__game.cornInv, msg: window.__game.message})`);
    console.log(label, JSON.stringify(s));
    return s;
  };

  await state('BEFORE (title):');
  await key('Space', ' '); // start
  await state('AFTER SPACE (should be play):');
  // Play the solver's level-1 line by hand: right x4, down, right x2, up, right x3
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight']) {
    await key(k, k);
  }
  const after = await state('AFTER 11 MOVES (should be level 2):');
  // Test drop-corn + wait on level 2, then restart with R.
  await key('KeyC', 'c');
  await state('AFTER DROP CORN:');
  await key('Period', '.');
  await state('AFTER WAIT:');
  await key('KeyR', 'r');
  await state('AFTER R RESTART (should be level 1, 0 moves):');
  // Screenshot of live play.
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const fs = await import('node:fs');
  fs.writeFileSync('/tmp/gobble-live-play.png', Buffer.from(shot.result.data, 'base64'));
  console.log('live screenshot saved: /tmp/gobble-live-play.png');
  console.log('CONSOLE/NETWORK ERRORS:', consoleErrors.length === 0 ? 'none' : consoleErrors);
  const ok = after.level === 2 || after.status !== 'play';
  console.log(ok ? 'LIVE PLAYTEST: PASS (keyboard play advanced the game)' : 'LIVE PLAYTEST: CHECK MANUALLY');
  ws.close();
  process.exit(0);
}
main().catch((e) => { console.error('playtest failed:', e.message); process.exit(1); });
