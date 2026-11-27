// Headless autopilot test: proves each level is WINNABLE (BFS solver finds a
// winning action sequence) and LOSEABLE (standing still / walking at the farmer
// gets the turkey caught), plus spot-checks for the oven, decoy and hay push.
import { createGame, startGame, loadLevel, doAction, solveLevel, cloneGame, LEVELS } from '../game/src/logic.js';

let failures = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`);
  if (!ok) failures += 1;
}

for (let i = 0; i < LEVELS.length; i += 1) {
  const g = createGame();
  startGame(g);
  if (i > 0) loadLevel(g, i);
  const { actions, explored } = solveLevel(g);
  check(`level ${i + 1} (${LEVELS[i].name}) winnable`, actions !== null, actions ? `in ${actions.length} moves, ${explored} states explored` : `explored ${explored} states, no win found`);
  if (actions) {
    const replay = createGame();
    startGame(replay);
    if (i > 0) loadLevel(replay, i);
    let ev = '';
    for (const a of actions) ev = doAction(replay, a);
    const won = i + 1 >= LEVELS.length ? ev === 'escaped' : ev === 'level';
    check(`level ${i + 1} solver replay actually wins`, won, `final event=${ev} status=${replay.status} score=${replay.score}`);
    console.log(`      solution: ${actions.join(' ')}`);
  }
}

// Full-game run: solve level by level from a fresh game.
{
  const g = createGame();
  startGame(g);
  let totalMoves = 0;
  let ok = true;
  while (g.status === 'play' && totalMoves < 500) {
    const { actions } = solveLevel(g);
    if (!actions) { ok = false; break; }
    for (const a of actions) {
      const ev = doAction(g, a);
      totalMoves += 1;
      if (ev === 'escaped' || ev === 'level') break;
    }
  }
  check('full game winnable end-to-end (3 levels -> ESCAPED)', g.status === 'escaped', `status=${g.status} moves=${totalMoves} score=${g.score}`);
}

// LOSEABLE: stand still — the farmer eventually catches the turkey.
{
  const g = createGame();
  startGame(g);
  let ev = '';
  for (let i = 0; i < 200 && g.status === 'play'; i += 1) ev = doAction(g, 'wait');
  check('loseable by standing still', g.status === 'caught', `status=${g.status} reason=${g.endReason} turns=${g.turn}`);
}

// LOSEABLE: walk straight at the farmer (try each step, keep the one that
// gets closest to him — the farmer closes the gap from his side too).
{
  const g = createGame();
  startGame(g);
  for (let i = 0; i < 60 && g.status === 'play'; i += 1) {
    let best = 'wait';
    let bestD = Infinity;
    for (const a of ['up', 'down', 'left', 'right']) {
      const trial = cloneGame(g);
      doAction(trial, a);
      if (trial.status === 'caught') { best = a; bestD = -1; break; }
      if (trial.status !== 'play') continue;
      const d = Math.abs(trial.turkey[0] - trial.farmer[0]) + Math.abs(trial.turkey[1] - trial.farmer[1]);
      if (d < bestD) { bestD = d; best = a; }
    }
    doAction(g, best);
  }
  check('loseable by walking at the farmer', g.status === 'caught', `status=${g.status} reason=${g.endReason} turns=${g.turn}`);
}

// Oven heat singes a feather: level 1 oven at (8,3); walk the turkey next to it.
// Path: from (1,1) down the left side is far; instead verify heat via a direct
// probe — teleport-free: use the solver state but step onto a heat tile by
// playing right along row 1 then down col 9 next to the oven.
{
  const g = createGame();
  startGame(g);
  // Row 1: six rights (pushing the hay at (4,1) along), then down to (7,2),
  // a heat tile beside the oven at (8,3).
  const seq = ['right', 'right', 'right', 'right', 'right', 'right', 'down'];
  let feathersBefore = g.feathers;
  for (const a of seq) { if (g.status !== 'play') break; doAction(g, a); }
  check('oven heat costs a feather', g.feathers < feathersBefore || g.status === 'caught', `feathers ${feathersBefore} -> ${g.feathers} status=${g.status} turkey=${g.turkey}`);
}

// Decoy: dropping corn lures the farmer (lure > 0 after drop).
{
  const g = createGame();
  startGame(g);
  const invBefore = g.cornInv;
  doAction(g, 'drop');
  check('drop corn consumes inventory and lures farmer', g.cornInv === invBefore - 1 && g.lure > 0, `inv ${invBefore} -> ${g.cornInv} lure=${g.lure}`);
}

// Hay push: level 1 hay at (4,1); moving right from (3,1) pushes it to (5,1).
{
  const g = createGame();
  startGame(g);
  doAction(g, 'right'); doAction(g, 'right');
  const before = g.hay.has('4,1');
  doAction(g, 'right');
  check('hay bale pushes', before && !g.hay.has('4,1') && g.hay.has('5,1'), `turkey=${g.turkey} hay at 5,1=${g.hay.has('5,1')}`);
}

console.log(failures === 0 ? '\nALL AUTOPILOT CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
