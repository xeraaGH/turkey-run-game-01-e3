// Gobble Out! — turn-based puzzle escape. Pure logic, no DOM: the browser renderer
// (main.js) and the node autopilot test both import this file.
// The turkey moves one tile per turn on a farm grid. After every player turn the
// farmer (every other turn — he is slow and heavy) and the patrolling carving
// knife (every turn) move. Reach the woods gate to escape the level; three
// levels and the turkey is free. Get caught by the farmer or the knife, or lose
// all three feathers to the oven's heat, and it's Thanksgiving dinner.

export const LEVELS = [
  {
    name: 'The Farmyard',
    hint: 'Drop corn (C) to lure the farmer away. Push hay bales to block him.',
    map: [
      '############',
      '#T..H.....G#',
      '#..##...##.#',
      '#.C..H..O..#',
      '#..##...##.#',
      '#....H.....#',
      '#.C....K...#',
      '#....F.....#',
      '############',
    ],
    knifePatrol: [[7, 6], [10, 6]],
  },
  {
    name: 'Past the Barn',
    hint: 'The knife sweeps the lower lane. Wait (.) and let it pass.',
    map: [
      '############',
      '#T...H....G#',
      '#..##...##.#',
      '#.C....O...#',
      '#..##...##.#',
      '#....H..C..#',
      '#.C....K...#',
      '#....F.....#',
      '############',
    ],
    knifePatrol: [[7, 6], [10, 6]],
  },
  {
    name: 'Thanksgiving Eve',
    hint: 'The top lane is fenced off — slip down the right side to the gate.',
    map: [
      '############',
      '#T..H...#.G#',
      '#.##.#....##',
      '#.C..HO....#',
      '#..###.###.#',
      '#....H...C.#',
      '#.##..K....#',
      '#..O..F..H.#',
      '############',
    ],
    knifePatrol: [[6, 6], [9, 6]],
  },
];

export const FEATHERS = 3;
export const CORN_START = 3;
export const LEVEL_BONUS = 300;
export const FEATHER_BONUS = 50;
export const CORN_POINTS = 50;
export const LURE_TURNS = 4;

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export function parseLevel(def) {
  const h = def.map.length;
  const w = def.map[0].length;
  const walls = new Set();
  const hay = new Set();
  const ovens = [];
  const corn = new Set();
  let turkey = null;
  let farmer = null;
  let gate = null;
  let knife = null;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const ch = def.map[y][x];
      const k = `${x},${y}`;
      if (ch === '#') walls.add(k);
      else if (ch === 'H') hay.add(k);
      else if (ch === 'O') ovens.push([x, y]);
      else if (ch === 'C') corn.add(k);
      else if (ch === 'T') turkey = [x, y];
      else if (ch === 'F') farmer = [x, y];
      else if (ch === 'G') gate = [x, y];
      else if (ch === 'K') knife = [x, y];
    }
  }
  return { w, h, walls, hay, ovens, corn, turkey, farmer, gate, knife, patrol: def.knifePatrol };
}

export function heatTiles(parsed) {
  const out = new Set();
  for (const [ox, oy] of parsed.ovens) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const x = ox + dx;
        const y = oy + dy;
        if (x >= 0 && y >= 0 && x < parsed.w && y < parsed.h) out.add(`${x},${y}`);
      }
    }
  }
  return out;
}

export function createGame() {
  return {
    levelIndex: 0,
    level: null, // parsed level, set by loadLevel
    turkey: [0, 0],
    farmer: [0, 0],
    knife: [0, 0],
    knifeLeg: 0, // index of patrol waypoint the knife is heading for
    knifeDir: 1,
    hay: new Set(),
    corn: new Set(), // corn pickups still on the floor
    dropped: new Map(), // "x,y" -> turns of lure left
    lure: 0, // turns the farmer stays lured (0 = not lured)
    lureTarget: null,
    feathers: FEATHERS,
    cornInv: CORN_START,
    score: 0,
    moves: 0,
    turn: 0,
    status: 'title', // title | play | escaped | caught
    endReason: '',
    levelScores: [],
    message: '',
  };
}

export function loadLevel(game, index) {
  const def = LEVELS[index];
  const p = parseLevel(def);
  game.levelIndex = index;
  game.level = p;
  game.turkey = [...p.turkey];
  game.farmer = [...p.farmer];
  game.knife = [...p.knife];
  game.knifeLeg = 1;
  game.knifeDir = 1;
  game.hay = new Set(p.hay);
  game.corn = new Set(p.corn);
  game.dropped = new Map();
  game.lure = 0;
  game.lureTarget = null;
  game.feathers = FEATHERS;
  game.cornInv = CORN_START + index; // a little more corn on later levels
  game.moves = 0;
  game.turn = 0;
  game.status = 'play';
  game.endReason = '';
  game.message = def.hint;
  return game;
}

export function startGame(game) {
  game.score = 0;
  game.levelScores = [];
  loadLevel(game, 0);
  return game;
}

function key(x, y) {
  return `${x},${y}`;
}
function inBounds(p, x, y) {
  return x >= 0 && y >= 0 && x < p.w && y < p.h;
}
function isWall(p, x, y) {
  return !inBounds(p, x, y) || p.walls.has(key(x, y));
}
function isOven(p, x, y) {
  return p.ovens.some(([ox, oy]) => ox === x && oy === y);
}
function passableForTurkey(game, x, y) {
  const p = game.level;
  if (isWall(p, x, y) || isOven(p, x, y)) return false;
  return true;
}

// BFS shortest path; `blocked` is a Set of extra blocked keys; `avoidHeat` blocks heat tiles.
function bfsPath(game, from, to, blocked, avoidHeat) {
  const p = game.level;
  const heat = heatTiles(p);
  const start = key(from[0], from[1]);
  const goal = key(to[0], to[1]);
  if (start === goal) return [from];
  const prev = new Map([[start, null]]);
  const queue = [from];
  while (queue.length > 0) {
    const [cx, cy] = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      const nk = key(nx, ny);
      if (prev.has(nk)) continue;
      if (isWall(p, nx, ny) || isOven(p, nx, ny)) continue;
      if (game.hay.has(nk)) continue;
      if (blocked && blocked.has(nk)) continue;
      if (avoidHeat && heat.has(nk) && nk !== goal) continue;
      prev.set(nk, [cx, cy]);
      if (nk === goal) {
        const path = [[nx, ny]];
        let cur = [cx, cy];
        while (cur) {
          path.unshift(cur);
          cur = prev.get(key(cur[0], cur[1]));
        }
        return path;
      }
      queue.push([nx, ny]);
    }
  }
  return null;
}

function stepFarmer(game) {
  // Farmer chases the turkey, or the nearest dropped corn while lured.
  let target = game.turkey;
  if (game.lure > 0 && game.lureTarget) {
    target = game.lureTarget;
    game.lure -= 1;
    if (game.lure === 0) game.lureTarget = null;
  }
  const blocked = new Set([key(game.knife[0], game.knife[1])]);
  const path = bfsPath(game, game.farmer, target, blocked, true);
  if (path && path.length > 1) {
    game.farmer = path[1];
    const fk = key(game.farmer[0], game.farmer[1]);
    if (game.dropped.has(fk)) {
      game.dropped.delete(fk); // farmer gobbles the decoy corn
      game.score += 25;
      game.message = 'The farmer stopped to gobble your decoy corn!';
      game.lure = 0;
      game.lureTarget = null;
    }
  }
}

function stepKnife(game) {
  const patrol = game.level.patrol;
  if (!patrol || patrol.length < 2) return;
  let target = patrol[game.knifeLeg];
  if (game.knife[0] === target[0] && game.knife[1] === target[1]) {
    game.knifeLeg += game.knifeDir;
    if (game.knifeLeg >= patrol.length) {
      game.knifeLeg = patrol.length - 2;
      game.knifeDir = -1;
    } else if (game.knifeLeg < 0) {
      game.knifeLeg = 1;
      game.knifeDir = 1;
    }
    target = patrol[game.knifeLeg];
  }
  const dx = Math.sign(target[0] - game.knife[0]);
  const dy = Math.sign(target[1] - game.knife[1]);
  // Prefer the axis with the bigger gap so the patrol reads as a sweep.
  if (Math.abs(target[0] - game.knife[0]) >= Math.abs(target[1] - game.knife[1])) {
    game.knife = [game.knife[0] + dx, game.knife[1]];
  } else {
    game.knife = [game.knife[0], game.knife[1] + dy];
  }
}

function checkCaught(game) {
  const [tx, ty] = game.turkey;
  if (game.farmer[0] === tx && game.farmer[1] === ty) {
    game.status = 'caught';
    game.endReason = 'farmer';
    game.message = 'The farmer caught you by the drumstick!';
    return true;
  }
  if (game.knife[0] === tx && game.knife[1] === ty) {
    game.status = 'caught';
    game.endReason = 'knife';
    game.message = 'The carving knife got you!';
    return true;
  }
  return false;
}

// One player action: 'up' | 'down' | 'left' | 'right' | 'wait' | 'drop'.
// Returns an event string: 'moved' | 'blocked' | 'caught' | 'escaped' | 'level' | 'dropped' | 'waited'.
export function doAction(game, action) {
  if (game.status !== 'play') return game.status;
  const p = game.level;
  const heat = heatTiles(p);

  if (action === 'drop') {
    if (game.cornInv <= 0) {
      game.message = 'No corn left to drop! Pick up corn on the floor.';
      return 'blocked';
    }
    const k = key(game.turkey[0], game.turkey[1]);
    if (game.dropped.has(k)) {
      game.message = 'There is already decoy corn here.';
      return 'blocked';
    }
    game.cornInv -= 1;
    game.dropped.set(k, LURE_TURNS);
    game.lure = LURE_TURNS;
    game.lureTarget = [...game.turkey];
    game.message = 'Corn trail dropped! The farmer smells it...';
    game.moves += 1;
    game.turn += 1;
    afterPlayerTurn(game);
    return 'moved';
  }

  let dx = 0;
  let dy = 0;
  if (action === 'wait') {
    game.message = 'You hold still...';
  } else if (DIRS[action]) {
    [dx, dy] = DIRS[action];
  } else {
    return 'blocked';
  }

  if (action !== 'wait') {
    const nx = game.turkey[0] + dx;
    const ny = game.turkey[1] + dy;
    if (!passableForTurkey(game, nx, ny)) {
      game.message = 'Blocked! The fence (or the oven) is in the way.';
      return 'blocked';
    }
    const nk = key(nx, ny);
    if (game.hay.has(nk)) {
      // Push the bale if the tile beyond is open floor (or corn).
      const bx = nx + dx;
      const by = ny + dy;
      const bk = key(bx, by);
      const beyondOpen =
        passableForTurkey(game, bx, by) && !game.hay.has(bk) && !game.corn.has(bk) &&
        !(game.farmer[0] === bx && game.farmer[1] === by) &&
        !(game.knife[0] === bx && game.knife[1] === by) &&
        !(p.gate[0] === bx && p.gate[1] === by);
      if (!beyondOpen) {
        game.message = 'The hay bale will not budge that way.';
        return 'blocked';
      }
      game.hay.delete(nk);
      game.hay.add(bk);
      game.message = 'You shove the hay bale aside!';
    }
    game.turkey = [nx, ny];
    // Pick up corn.
    if (game.corn.has(nk)) {
      game.corn.delete(nk);
      game.cornInv += 1;
      game.score += CORN_POINTS;
      game.message = 'Corn! +50 points, +1 decoy for your pouch.';
    }
    // Oven heat: stepping next to the oven singes a feather.
    if (heat.has(nk)) {
      game.feathers -= 1;
      game.score = Math.max(0, game.score - 10);
      game.message = game.feathers > 0
        ? `Ouch! The oven singed a feather — ${game.feathers} left!`
        : 'The oven roasted you!';
      if (game.feathers <= 0) {
        game.status = 'caught';
        game.endReason = 'oven';
        return 'caught';
      }
    }
    // Reached the woods gate?
    if (nx === p.gate[0] && ny === p.gate[1]) {
      const bonus = LEVEL_BONUS + game.feathers * FEATHER_BONUS;
      game.score += bonus;
      game.levelScores.push(game.score);
      game.message = `Level clear! +${bonus} points.`;
      if (game.levelIndex + 1 >= LEVELS.length) {
        game.status = 'escaped';
        game.endReason = 'woods';
        return 'escaped';
      }
      loadLevel(game, game.levelIndex + 1);
      game.message = `Level ${game.levelIndex + 1}: ${LEVELS[game.levelIndex].name} — ${LEVELS[game.levelIndex].hint}`;
      return 'level';
    }
    if (checkCaught(game)) return 'caught';
  }

  game.moves += 1;
  game.turn += 1;
  afterPlayerTurn(game);
  if (game.status === 'play' && checkCaught(game)) return 'caught';
  return 'moved';
}

function afterPlayerTurn(game) {
  // The knife patrols every turn; the farmer lumbers after you every other turn.
  stepKnife(game);
  if (game.turn % 2 === 0) stepFarmer(game);
  // Lure corn ages even when the farmer is not the one moving.
  if (game.lure > 0 && game.lureTarget) {
    // lure countdown is handled in stepFarmer; keep the dropped corn visible.
  }
  // If the turkey is standing on a dropped-corn tile the farmer already ate, nothing happens.
}

export function distanceToGate(game) {
  const g = game.level.gate;
  return Math.abs(game.turkey[0] - g[0]) + Math.abs(game.turkey[1] - g[1]);
}

// --- Solver (BFS over full game states) used by the autopilot test and the
// screenshot staging. Returns an array of actions that wins the current level,
// or null if none is found within `maxStates`. ---
function serialize(game) {
  return [
    game.turkey.join(','),
    game.farmer.join(','),
    game.knife.join(','),
    game.knifeLeg, game.knifeDir,
    [...game.hay].sort().join(';'),
    [...game.corn].sort().join(';'),
    [...game.dropped.keys()].sort().join(';'),
    game.lure, game.lureTarget ? game.lureTarget.join(',') : '-',
    game.feathers, game.cornInv, game.turn % 2,
  ].join('|');
}

export function cloneGame(game) {
  const g = createGame();
  g.levelIndex = game.levelIndex;
  g.level = game.level;
  g.turkey = [...game.turkey];
  g.farmer = [...game.farmer];
  g.knife = [...game.knife];
  g.knifeLeg = game.knifeLeg;
  g.knifeDir = game.knifeDir;
  g.hay = new Set(game.hay);
  g.corn = new Set(game.corn);
  g.dropped = new Map(game.dropped);
  g.lure = game.lure;
  g.lureTarget = game.lureTarget ? [...game.lureTarget] : null;
  g.feathers = game.feathers;
  g.cornInv = game.cornInv;
  g.score = game.score;
  g.moves = game.moves;
  g.turn = game.turn;
  g.status = game.status;
  g.endReason = game.endReason;
  g.message = game.message;
  return g;
}

const SOLVER_ACTIONS = ['up', 'down', 'left', 'right', 'wait', 'drop'];

export function solveLevel(game, maxStates = 200000) {
  // A* search: priority = moves so far + 2x Manhattan distance to the gate.
  const start = cloneGame(game);
  const heap = []; // binary heap of [priority, counter, state, path]
  let counter = 0;
  const push = (priority, state, path) => {
    heap.push([priority, counter, state, path]);
    counter += 1;
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent][0] <= heap[i][0]) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < heap.length && heap[left][0] < heap[smallest][0]) smallest = left;
        if (right < heap.length && heap[right][0] < heap[smallest][0]) smallest = right;
        if (smallest === i) break;
        [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
        i = smallest;
      }
    }
    return top;
  };
  const seen = new Set([serialize(start)]);
  push(2 * distanceToGate(start), start, []);
  let explored = 0;
  while (heap.length > 0) {
    const [, , cur, path] = pop();
    explored += 1;
    if (explored > maxStates) return { actions: null, explored };
    for (const action of SOLVER_ACTIONS) {
      const next = cloneGame(cur);
      const ev = doAction(next, action);
      if (ev === 'level' || ev === 'escaped') return { actions: [...path, action], explored };
      if (next.status !== 'play') continue;
      const s = serialize(next);
      if (seen.has(s)) continue;
      seen.add(s);
      push(path.length + 1 + 2 * distanceToGate(next), next, [...path, action]);
    }
  }
  return { actions: null, explored };
}

// Greedy one-step autopilot: the safest move that most reduces distance to the gate.
export function greedyAction(game) {
  let best = 'wait';
  let bestScore = -Infinity;
  for (const action of SOLVER_ACTIONS) {
    const next = cloneGame(game);
    const ev = doAction(next, action);
    if (ev === 'level' || ev === 'escaped') return action;
    if (next.status !== 'play') continue;
    const d = distanceToGate(next);
    const farmerD = Math.abs(next.turkey[0] - next.farmer[0]) + Math.abs(next.turkey[1] - next.farmer[1]);
    const knifeD = Math.abs(next.turkey[0] - next.knife[0]) + Math.abs(next.turkey[1] - next.knife[1]);
    const score = -d * 10 + Math.min(farmerD, 6) * 3 + Math.min(knifeD, 5) * 2 + (action === 'drop' && game.cornInv > 0 && farmerD <= 4 ? 8 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = action;
    }
  }
  return best;
}
