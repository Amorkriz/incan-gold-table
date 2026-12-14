import { randomInt } from 'node:crypto';

/**
 * newGame([{id}, ...]) 创建服务端私有状态并揭开第一张牌。整个状态可以用 JSON 存档。
 * choose(g, id, 'A' | 'B') 在 choosing 中暗选继续或撤退，最后一票触发同时结算。
 * advance(g) 从 revealed 翻下一张牌，或从 roundEnd 开始下一轮并翻第一张。
 * 两个操作均原地修改 g，非法操作抛出 Error。第五轮结束直接进入 finished。
 * gameView(g, id) 返回当前玩家的独立公开视图。未指定 id 时只显示旁观信息。
 * g.deck 的末尾为下一张牌。g.order 保存座次，g.seats 按玩家 id 索引。
 * 切勿把 g 或 g.seats 直接发给客户端。计时、机器人决策和房主权限由服务层处理。
 */
export const TREASURES = Object.freeze([1, 2, 3, 4, 5, 5, 7, 7, 9, 11, 11, 13, 14, 15, 17]);
export const ARTIFACTS = Object.freeze([5, 7, 8, 10, 12]);
export const HAZARDS = Object.freeze(['snake', 'jaguar', 'rocks', 'bats', 'spiders']);

function shuffle(cards) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

const activeIds = g => g.order.filter(id => g.seats[id].active);
const score = seat => seat.artifacts.reduce((sum, value) => sum + value, seat.bank);
const leftovers = g => g.path.reduce((sum, card) => sum + (card.left ?? 0), 0);
const unclaimed = g => g.path.filter(card => card.kind === 'artifact' && card.owner === null);

export function newGame(players) {
  if (!Array.isArray(players) || players.length < 3 || players.length > 8) {
    throw new Error('需要 3 至 8 位玩家。');
  }
  const order = Array.from(players, p => p?.id);
  if (order.some(id => typeof id !== 'string' || !id.trim()) || new Set(order).size !== order.length) {
    throw new Error('玩家编号不能为空或重复。');
  }
  const g = {
    round: 0, turn: 0, order, removed: [], lost: [], winners: [],
    seats: Object.fromEntries(order.map(id => [id, { bank: 0, artifacts: [] }]))
  };
  beginRound(g);
  return g;
}

function beginRound(g) {
  g.round++;
  g.path = [];
  const out = new Set(g.lost);
  for (const id of g.order) {
    const seat = g.seats[id];
    for (const value of seat.artifacts) out.add(value);
    Object.assign(seat, { active: true, outcome: 'exploring', carry: 0, secured: 0, dropped: 0 });
  }

  // 从仍然有效的牌重新组牌。前几轮已经加入但尚未翻出的神器继续留在牌堆里。
  const deck = TREASURES.map(value => ({ kind: 'treasure', value }));
  for (const value of HAZARDS) {
    const removed = g.removed.filter(h => h === value).length;
    for (let i = removed; i < 3; i++) deck.push({ kind: 'hazard', value });
  }
  for (const value of ARTIFACTS.slice(0, g.round)) {
    if (!out.has(value)) deck.push({ kind: 'artifact', value });
  }
  g.total = deck.length;
  g.deck = shuffle(deck);
  reveal(g);
}

function result() {
  return { exit: [], bonus: 0, claimed: [], hazard: null, victims: [], lost: [], returned: 0 };
}

function reveal(g) {
  const card = g.deck.pop();
  if (!card) throw new Error('牌堆为空，请检查存档。');
  g.turn++;
  g.stage = 'choosing';
  g.result = null;
  for (const id of g.order) g.seats[id].choice = null;
  const exploring = activeIds(g);
  g.path.push(card);

  if (card.kind === 'treasure') {
    card.share = Math.floor(card.value / exploring.length);
    card.left = card.value % exploring.length;
    for (const id of exploring) g.seats[id].carry += card.share;
  } else if (card.kind === 'artifact') {
    card.owner = null;
  } else if (g.path.some(other => other !== card && other.kind === 'hazard' && other.value === card.value)) {
    g.removed.push(card.value);
    g.result = { ...result(), hazard: card.value, victims: exploring };
    for (const id of exploring) {
      const seat = g.seats[id];
      seat.dropped = seat.carry;
      seat.carry = 0;
      seat.active = false;
      seat.outcome = 'fled';
    }
    finishRound(g);
  }
}

// 通道余数合并计算。为便于回看，按路径先后从各张宝藏牌上扣除已分走的份额。
function collect(g, amount) {
  for (const card of g.path) {
    if (amount === 0) break;
    if (card.kind !== 'treasure') continue;
    const take = Math.min(card.left, amount);
    card.left -= take;
    amount -= take;
  }
}

function settle(g, exploring) {
  const exit = exploring.filter(id => g.seats[id].choice === 'B');
  const bonus = exit.length ? Math.floor(leftovers(g) / exit.length) : 0;
  g.result = { ...result(), exit, bonus };
  collect(g, exit.length * bonus);
  for (const id of exit) {
    const seat = g.seats[id];
    seat.secured = seat.carry + bonus;
    seat.bank += seat.secured;
    seat.carry = 0;
    seat.active = false;
    seat.outcome = 'safe';
  }
  if (exit.length === 1) {
    for (const card of unclaimed(g)) {
      card.owner = exit[0];
      g.seats[exit[0]].artifacts.push(card.value);
      g.result.claimed.push(card.value);
    }
  }
  if (exit.length === exploring.length) finishRound(g);
  else g.stage = 'revealed';
}

function finishRound(g) {
  // 保留已翻出的路径作本轮回顾，未领取的神器及余数均不能带入下一轮。
  g.result.lost = unclaimed(g).map(c => c.value);
  g.lost.push(...g.result.lost);
  g.result.returned = leftovers(g);
  collect(g, g.result.returned);
  if (g.round < ARTIFACTS.length) {
    g.stage = 'roundEnd';
    return;
  }
  g.stage = 'finished';
  const best = Math.max(...g.order.map(id => score(g.seats[id])));
  const leaders = g.order.filter(id => score(g.seats[id]) === best);
  const most = Math.max(...leaders.map(id => g.seats[id].artifacts.length));
  g.winners = leaders.filter(id => g.seats[id].artifacts.length === most);
}

export function choose(g, id, choice) {
  if (g.stage !== 'choosing') throw new Error('本次选择已结束。');
  if (typeof id !== 'string' || !Object.hasOwn(g.seats, id) || !g.seats[id].active) {
    throw new Error('只有仍在探险的玩家可以选择。');
  }
  if (choice !== 'A' && choice !== 'B') throw new Error('请选择继续或撤退。');
  g.seats[id].choice = choice;
  const exploring = activeIds(g);
  if (exploring.every(pid => g.seats[pid].choice !== null)) settle(g, exploring);
}

export function advance(g) {
  if (g.stage === 'revealed') reveal(g);
  else if (g.stage === 'roundEnd') beginRound(g);
  else throw new Error(g.stage === 'finished' ? '游戏已结束。' : '请等待所有玩家选好。');
}

export function gameView(g, id) {
  const end = g.stage === 'finished';
  const seats = Object.fromEntries(g.order.map(pid => {
    const p = g.seats[pid];
    const own = pid === id;
    return [pid, {
      active: p.active, outcome: p.outcome, voted: p.choice !== null,
      choice: own || g.stage !== 'choosing' ? p.choice : null,
      carry: p.carry, secured: p.secured, dropped: p.dropped,
      bank: own || end ? p.bank : null, score: own || end ? score(p) : null,
      artifacts: [...p.artifacts]
    }];
  }));
  return {
    stage: g.stage, turn: g.turn, round: g.round, total: g.total, remaining: g.deck.length,
    path: g.path.map(card => ({ ...card })), left: leftovers(g),
    available: end || g.stage === 'roundEnd' ? [] : unclaimed(g).map(c => c.value),
    removed: [...g.removed], lost: [...g.lost], seats,
    result: g.result ? structuredClone(g.result) : null, winners: [...g.winners]
  };
}
