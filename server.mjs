import http from 'node:http';
import { newGame, gameView, choose, advance, TREASURES, HAZARDS, ARTIFACTS } from './game.mjs';
import { randomBytes, randomInt, createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';

const here = fileURLToPath(new URL('.', import.meta.url));
const SEATS = 8;
const ONLINE = 40_000;
const HOST_GRACE = 90_000;
const ROOM_TTL = 2 * 60 * 60 * 1000;
const MAX_JSON_BYTES = 8 * 1024;
const MAX_SCORE = 99_999;
const BOT_NAMES = ['松露', '羽毛', '山雀', '风铃', '琥珀', '阿布', '星芒', '椰子'];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4'
};

class HttpError extends Error {
  constructor(status, reason, message) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}
function check(ok, status, reason, message) {
  if (!ok) throw new HttpError(status, reason, message);
}
const hash = token => createHash('sha256').update(token).digest('hex');
const missing = () => new HttpError(404, 'NOT_FOUND', '没有找到房间，请检查房间号。');
const loggedOut = () => new HttpError(401, 'SESSION_ENDED', '你已离开这个房间，请重新加入。');

function json(res, status, data) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function fail(res, err) {
  if (res.headersSent || res.destroyed) return;
  if (err instanceof HttpError) return json(res, err.status, { error: err.message, reason: err.reason });
  console.error('Request failed:', err.code || err.name);
  json(res, 500, { error: '服务暂时不可用，请稍后再试。', reason: 'INTERNAL' });
}
async function bodyJSON(req) {
  check(/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''), 415, 'BAD_TYPE', '请提交 JSON 数据。');
  if (Number(req.headers['content-length']) > MAX_JSON_BYTES) {
    req.resume();
    throw new HttpError(413, 'TOO_LARGE', '请求内容超过 8 KB，请缩短牌名或减少牌数。');
  }
  const buffers = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > MAX_JSON_BYTES) {
      req.resume();
      throw new HttpError(413, 'TOO_LARGE', '请求内容超过 8 KB，请缩短牌名或减少牌数。');
    }
    buffers.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(buffers).toString()); } catch {}
  check(body && typeof body === 'object' && !Array.isArray(body), 400, 'BAD_JSON', '请求格式有误。');
  return body;
}
function sameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site === 'same-origin') return true; // Includes same-origin browsers behind a path proxy.
  if (site && site !== 'none') return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && url.host === req.headers.host;
  } catch { return false; }
}
async function serveStatic(req, res, base, pathname) {
  let path;
  try { path = decodeURIComponent(pathname); } catch { path = ''; }
  if (path === '/') path = '/index.html';
  const mime = TYPES[extname(path).toLowerCase()];
  let file, info;
  if (mime && !path.includes('\\') && !path.split('/').some(part => part.startsWith('.'))) {
    try {
      const root = await realpath(base);
      file = await realpath(join(root, path));
      if (file.startsWith(root + sep)) info = await stat(file);
    } catch {}
  }
  check(info?.isFile(), 404, 'NOT_FOUND', '资源不存在。');
  const etag = 'W/"' + info.size + '-' + Math.trunc(info.mtimeMs) + '"';
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'no-cache');
  if (req.headers['if-none-match'] === etag) { res.writeHead(304); res.end(); return; }
  res.writeHead(200, { 'Content-Type': mime, 'Content-Length': info.size });
  if (req.method === 'HEAD') return res.end();
  await pipeline(createReadStream(file), res);
}

function addPlayer(room, { name, avatar }, token) {
  check(room.phase === 'lobby', 409, 'STARTED', '房间已开始，请等待房主返回大厅。');
  check(room.players.length < SEATS, 409, 'FULL', '房间已满。');
  name = typeof name === 'string' ? name.normalize('NFC').trim() : '';
  check(name && [...name].length <= 12 && !/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(name) &&
    /[^\s\p{Cf}\p{M}]/u.test(name), 400, 'BAD_NAME', '请输入 1～12 个字符的昵称。');
  check(!room.players.some(p => p.name === name), 409, 'NAME_TAKEN', '这个昵称已被使用，请换一个。');
  let seat = 0;
  while (room.players.some(p => p.seat === seat)) seat++;
  const player = {
    id: randomBytes(8).toString('hex'), name, seat, bot: !token,
    avatar: Number.isInteger(avatar) && avatar >= 0 && avatar < SEATS ? avatar : seat,
    ready: !token || !room.hostId, online: true,
    secretHash: token ? hash(token) : null, seen: room.touched
  };
  if (!room.hostId) room.hostId = player.id;
  room.players.push(player);
  return player;
}

// Keep the original labels separate from the secret permutation. Repeated labels
// represent distinct physical cards, and a restored table retains its exact order.
function makeDeck(mode, cards) {
  check(['classic', 'custom', 'none'].includes(mode), 400, 'BAD_DECK', '请选择有效的牌组。');
  let labels = [];
  if (mode === 'custom') {
    check(Array.isArray(cards) && cards.length >= 1 && cards.length <= 100,
      400, 'BAD_DECK', '自定义牌组需要 1～100 张牌。');
    labels = cards.map((card, index) => {
      const label = typeof card === 'string' ? card.normalize('NFC').trim() : '';
      check(label && [...label].length <= 32 && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(label)
        && /[^\s\p{Cf}\p{M}]/u.test(label), 400, 'BAD_CARD',
        '第 ' + (index + 1) + ' 张牌的名称应为 1～32 个字符，不能包含换行。');
      return label;
    });
  }
  return { mode, labels, order: [], dealt: 0 };
}
function dealFirst(deck) {
  const order = deck.labels.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  deck.order = order;
  deck.dealt = order.length ? 1 : 0;
}
function deckView(room, me) {
  const { mode, labels, order, dealt } = room.deck;
  if (mode === 'classic') {
    return { mode, total: TREASURES.length + HAZARDS.length * 3 + ARTIFACTS.length,
      treasures: TREASURES, hazards: HAZARDS, artifacts: ARTIFACTS };
  }
  const history = order.slice(0, dealt).map(i => labels[i]);
  return {
    mode, total: labels.length, remaining: labels.length - dealt, history,
    current: history.at(-1) ?? null,
    cards: mode === 'custom' && me === room.hostId ? labels : null
  };
}
// The server is the only guide. The client's clock is purely for presentation.
function view(room, me, time) {
  if (room.game) {
    const g = room.game;
    const game = gameView(g, me);
    game.msLeft = room.nextAt == null ? null : Math.max(0, room.nextAt - time);
    game.rounds = room.rounds.map(({ round, hazard, turns, secured }) => ({
      round, hazard, turns, ...secured[me]
    }));
    return {
      code: room.code, version: room.version, hostId: room.hostId, phase: room.phase, me,
      deck: deckView(room, me), game,
      ballot: { id: room.ballotId, revealed: g.stage !== 'choosing', mine: g.seats[me].choice },
      players: room.players.map(({ id, name, bot, ready, online, seat, avatar }) =>
        ({ id, name, bot, ready, online, seat, avatar }))
    };
  }
  const atTable = room.phase === 'table';
  const revealed = atTable && room.revealed;
  const mine = room.players.find(p => p.id === me);
  return {
    code: room.code, version: room.version, hostId: room.hostId, phase: room.phase, me,
    deck: deckView(room, me),
    ballot: atTable ? { id: room.ballotId, revealed, mine: mine.choice } : null,
    players: room.players.map(({ id, name, bot, ready, online, seat, avatar, score, choice, active }) => ({
      id, name, bot, ready, online, seat, avatar,
      ...(atTable && { score, active, voted: Boolean(choice), choice: revealed ? choice : null })
    }))
  };
}
function prepareVote(p) {
  p.choice = p.active && p.bot ? ['A', 'B'][randomInt(2)] : null;
}
function revealIfReady(room) {
  // A revealed ballot stays visible even if the host edits the next voting group.
  if (room.players.every(p => !p.active || p.choice)) room.revealed = true;
}
function newBallot(room) {
  // Never reuse a ballot id, even if the host goes back to the lobby.
  room.ballotId = (room.ballotId || 0) + 1;
  room.revealed = false;
  for (const p of room.players) prepareVote(p);
  revealIfReady(room);
}
function designate(room, next) {
  const old = room.players.find(p => p.id === room.hostId);
  if (old) old.ready = false;
  room.hostId = next.id;
  next.ready = true;
}
function reset(room) {
  if (room.game) {
    delete room.game;
    delete room.nextAt;
    delete room.rounds;
    room.players = room.players.filter(p => !p.replacement);
  }
  room.phase = 'lobby';
  if (room.deck.mode === 'numbers') room.deck = makeDeck('none');
  room.deck.order = [];
  room.deck.dealt = 0;
  for (const p of room.players) {
    p.ready = p.bot || p.id === room.hostId;
    p.active = true;
    p.choice = null;
    p.score = 0;
  }
}
function depart(room, member) {
  room.players.splice(room.players.indexOf(member), 1);
  if (member.id === room.hostId) {
    const next = room.players.find(p => !p.bot && p.online) || room.players.find(p => !p.bot);
    if (next) designate(room, next);
    else room.hostId = null;
  }
  if (room.hostId && room.phase === 'table') {
    if (!room.players.some(p => p.active)) {
      room.players.find(p => p.id === room.hostId).active = true;
    }
    revealIfReady(room);
  }
}
function splitScore(room, { version, amount, targets }) {
  check(version === room.version, 409, 'STALE_VERSION', '房间已更新，请核对名单与分数后重新提交。');
  check(Number.isInteger(amount) && amount >= 1 && amount <= MAX_SCORE,
    400, 'BAD_AMOUNT', '待分配分数须为 1 至 99999 的整数。');
  check(Array.isArray(targets) && targets.length > 0 && targets.length <= room.players.length &&
    new Set(targets).size === targets.length, 400, 'BAD_TARGETS', '请选择玩家，名单不能重复。');
  const recipients = room.players.filter(p => targets.includes(p.id));
  check(recipients.length === targets.length, 400, 'BAD_TARGETS', '名单中有无效玩家。');
  const share = Math.floor(amount / recipients.length);
  check(recipients.every(p => p.score + share <= MAX_SCORE), 400, 'BAD_SCORE', '分配后有玩家总分超过 99999。');
  // Commit only after validating everyone. The unassigned remainder stays unallocated.
  for (const p of recipients) p.score += share;
}
// Bots use only public information and their own carried gems. No draw order,
// other players' choices or tent contents are consulted.
function botDecision(game, seat) {
  const hazards = game.path.filter(c => c.kind === 'hazard').length;
  const prize = game.path.some(c => c.kind === 'artifact' && !c.owner);
  const value = seat.carry + game.path.reduce((n, c) => n + (c.left || 0), 0);
  const chance = Math.min(94, 2 + hazards * 7 + value * 3 + (prize ? 26 : 0));
  return randomInt(100) < chance ? 'B' : 'A';
}
function resolveGame(room, time) {
  const g = room.game;
  const connected = room.players.some(p => !p.bot && p.online);
  for (const p of room.players) {
    const seat = g.seats[p.id];
    if (g.stage !== 'choosing') break;
    if (seat.active && !seat.choice &&
        (p.bot || (connected && !p.online && time - p.seen >= HOST_GRACE))) {
      choose(g, p.id, botDecision(g, seat));
    }
  }
  if (g.stage === 'choosing') return;
  if (g.stage === 'roundEnd' || g.stage === 'finished') {
    if (room.rounds.length < g.round) {
      const secured = Object.fromEntries(room.players.map(p => {
        const s = g.seats[p.id];
        const relics = g.path.filter(c => c.kind === 'artifact' && c.owner === p.id).map(c => c.value);
        return [p.id, { gems: s.secured, dropped: s.dropped, outcome: s.outcome, relics }];
      }));
      room.rounds.push({ round: g.round, hazard: g.result.hazard, turns: g.path.length, secured });
    }
  }
  if (g.stage !== 'finished' && room.nextAt == null) {
    room.nextAt = time + (g.stage === 'roundEnd' ? 7000 : 3500);
  }
}
function nextRoom(room, time) {
  advance(room.game);
  room.ballotId++;
  room.nextAt = null;
  resolveGame(room, time);
}
function leaveGame(room, me, time) {
  // A permanent departure preserves the seat and existing distribution.
  me.bot = me.ready = me.online = me.replacement = true;
  me.secretHash = null;
  if (room.hostId === me.id) {
    const next = room.players.find(p => !p.bot && p.online) || room.players.find(p => !p.bot);
    if (next) designate(room, next);
    else room.hostId = null;
  }
  if (room.hostId) resolveGame(room, time);
}
function act(room, me, body, time) {
  const { action, ready, target, choice, ballotId, delta, active, mode, cards, redraw } = body;
  const lobby = () => check(room.phase === 'lobby', 409, 'STARTED', '请先返回大厅。');
  const table = () => check(room.phase === 'table', 409, 'NOT_STARTED', '请先进入桌面。');
  const host = () => check(me.id === room.hostId, 403, 'HOST_ONLY', '只有房主可以进行此操作。');
  const player = room.players.find(p => p.id === target);
  if (room.game) {
    const g = room.game;
    if (action === 'leave') return leaveGame(room, me, time);
    if (action === 'reset') {
      host();
      check(ballotId === room.ballotId || (ballotId == null && g.stage === 'finished'), 409, 'STALE_BALLOT', '牌桌已更新，请重新确认。');
      return reset(room);
    }
    check(action === 'vote' || action === 'advance', 409, 'AUTO_GAME', '对局中由服务器自动发牌和结算。');
    check(ballotId === room.ballotId, 409, 'STALE_BALLOT', '已翻开新牌，请重新选择。');
    if (action === 'advance') {
      host();
      check(room.nextAt != null, 409, 'NOT_READY', '本次选择尚未结束，或已完成五轮探险。');
      return nextRoom(room, time);
    }
    check(g.stage === 'choosing', 409, 'REVEALED', '本次选择已经公开。');
    check(g.seats[me.id].active, 403, 'INACTIVE', '你已经回营，下轮可继续探险。');
    check(choice === 'A' || choice === 'B', 400, 'BAD_CHOICE', '请选择继续或撤退。');
    choose(g, me.id, choice);
    resolveGame(room, time);
    return;
  }
  switch (action) {
    case 'ready':
      lobby();
      check(typeof ready === 'boolean' && me.id !== room.hostId, 400, 'BAD_READY', '房主无需准备，请等待其他玩家。');
      me.ready = ready;
      break;
    case 'leave':
      depart(room, me);
      break;
    case 'transfer':
      host(); lobby();
      check(player && player !== me && player.online && !player.bot, 400, 'BAD_TARGET', '请选择另一位在线玩家。');
      designate(room, player);
      break;
    case 'kick':
      host(); lobby();
      check(player && player !== me, 400, 'BAD_TARGET', '请选择其他玩家。');
      depart(room, player);
      break;
    case 'addBot': {
      host(); lobby();
      const name = BOT_NAMES.find(s => !room.players.some(p => p.name === s));
      addPlayer(room, { name });
      break;
    }
    case 'removeBot': {
      host(); lobby();
      const bot = target === undefined ? room.players.findLast(p => p.bot) : player;
      check(bot?.bot, 400, 'BAD_TARGET', '请选择电脑玩家。');
      depart(room, bot);
      break;
    }
    case 'setDeck':
      host(); lobby();
      room.deck = makeDeck(mode, cards);
      break;
    case 'start': {
      host(); lobby();
      const classic = room.deck.mode === 'classic';
      check(room.players.length >= (classic ? 3 : 2), 409, 'TOO_FEW', classic ? '需要 3～8 位队员，可添加电脑补位。' : '请至少邀请一位伙伴。');
      check(room.players.every(p => p.ready && p.online), 409, 'NOT_READY', '请等待所有玩家在线并准备。');
      if (classic) {
        room.game = newGame(room.players);
        room.phase = 'table';
        room.ballotId = (room.ballotId || 0) + 1;
        room.nextAt = null;
        room.rounds = [];
        resolveGame(room, time);
        break;
      }
      dealFirst(room.deck);
      room.phase = 'table';
      for (const p of room.players) { p.score = 0; p.active = true; }
      newBallot(room);
      break;
    }
    case 'vote':
      table();
      check(ballotId === room.ballotId, 409, 'STALE_BALLOT', '已进入新一轮，请重新选择。');
      check(!room.revealed, 409, 'REVEALED', '本次选择已经公开。');
      check(me.active, 403, 'INACTIVE', '你未参加本次表决。');
      check(choice === 'A' || choice === 'B', 400, 'BAD_CHOICE', '请选择 A 或 B。');
      me.choice = choice;
      revealIfReady(room);
      break;
    case 'participate':
      host(); table();
      check(player && typeof active === 'boolean', 400, 'BAD_TARGET', '请指定成员和参与状态。');
      check(active || room.players.some(p => p !== player && p.active), 409, 'LAST_VOTER', '至少需要一位成员参与。');
      if (active !== player.active) {
        player.active = active;
        if (!room.revealed) {
          prepareVote(player);
          revealIfReady(room);
        }
      }
      break;
    case 'newBallot':
      host(); table();
      check(ballotId === room.ballotId || (room.deck.legacy && ballotId == null),
        409, 'STALE_BALLOT', '表决已更新，请刷新后再试。');
      check(redraw === undefined || typeof redraw === 'boolean', 400, 'BAD_REDRAW', '请确认是否换牌。');
      // A final vote can arrive while the host is confirming a restart. Do not
      // silently discard a newly revealed result or advance the deck in this race.
      check(redraw !== false || !room.revealed, 409, 'REVEALED', '本次选择刚刚公开，请查看结果后再继续。');
      check(redraw !== true || room.revealed, 409, 'NOT_REVEALED', '本次表决尚未结束。');
      if (room.revealed && room.deck.mode !== 'none') {
        check(room.deck.dealt < room.deck.order.length, 409, 'DECK_EMPTY', '牌已抽完，请重新洗牌。');
        room.deck.dealt++;
      }
      newBallot(room);
      break;
    case 'shuffle': {
      host(); table();
      check(ballotId === room.ballotId, 409, 'STALE_BALLOT', '表决已更新，请刷新后再试。');
      const deck = mode === undefined ? room.deck : makeDeck(mode, cards);
      check(deck.mode === 'custom', 409, 'NO_DECK', '请先选择要使用的牌组。');
      dealFirst(deck);
      room.deck = deck;
      for (const p of room.players) p.active = true;
      newBallot(room);
      break;
    }
    case 'score':
      host(); table();
      check(player, 400, 'BAD_TARGET', '请选择要计分的玩家。');
      check(Number.isInteger(delta) && player.score + delta >= 0 && player.score + delta <= MAX_SCORE,
        400, 'BAD_SCORE', '分数须为 0 至 99999 的整数。');
      player.score += delta;
      break;
    case 'splitScore':
      host(); table();
      splitScore(room, body);
      break;
    case 'reset':
      host();
      reset(room);
      break;
    default:
      throw new HttpError(400, 'BAD_ACTION', '未知操作。');
  }
}

/** One process owns all rooms. Only token digests enter memory and snapshots. */
export function createApp({
  publicDir = join(here, 'public'), dataDir = process.env.DATA_DIR,
  now = Date.now, waitMs = 15_000
} = {}) {
  const rooms = new Map();
  const pending = new Map();
  const limits = new Map();
  const snapshot = dataDir && resolve(dataDir, 'rooms.snapshot');
  if (snapshot) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    if (existsSync(snapshot)) {
      const saved = JSON.parse(readFileSync(snapshot, 'utf8'));
      for (const room of saved.rooms) {
        if (now() - room.touched >= ROOM_TTL) continue;
        // Rooms created before the deck feature keep their original no-card flow.
        room.deck ??= { ...makeDeck('none'), legacy: true };
        if (room.phase === 'lobby' && room.deck.mode === 'numbers') room.deck = makeDeck('none');
        room.version++;
        for (const p of room.players) p.online = p.bot;
        rooms.set(room.code, room);
      }
    }
  }
  let dirty = false;
  function save() {
    if (!snapshot || !dirty) return;
    try {
      writeFileSync(snapshot + '.tmp', JSON.stringify({ rooms: Array.from(rooms.values()) }), { mode: 0o600 });
      renameSync(snapshot + '.tmp', snapshot);
      dirty = false;
    } catch (err) {
      console.error('Room snapshot could not be written:', err.code || err.name);
    }
  }
  function changed(room) {
    room.version++;
    dirty = true;
    if (!room.hostId) rooms.delete(room.code);
    for (const respond of pending.get(room.code) || []) respond();
  }
  function tickGames() {
    const time = now();
    for (const room of rooms.values()) {
      if (!room.game || room.nextAt == null || room.nextAt > time) continue;
      if (!room.players.some(p => !p.bot && p.online)) continue;
      nextRoom(room, time);
      changed(room);
    }
  }
  function sweep() {
    tickGames();
    const time = now();
    for (const room of rooms.values()) {
      if (time - room.touched >= ROOM_TTL) {
        room.hostId = null;
        changed(room);
        continue;
      }
      let updated = false;
      for (const player of room.players) {
        if (player.bot || !player.online || time - player.seen < ONLINE) continue;
        player.online = false;
        if (player.id !== room.hostId) player.ready = false;
        updated = true;
      }
      const host = room.players.find(p => p.id === room.hostId);
      const next = room.players.find(p => p.online && !p.bot);
      if (next && !host.online && time - host.seen >= HOST_GRACE) {
        designate(room, next);
        updated = true;
      }
      if (next && room.game?.stage === 'choosing' && room.players.some(p =>
          !p.bot && !p.online && time - p.seen >= HOST_GRACE &&
          room.game.seats[p.id].active && !room.game.seats[p.id].choice)) {
        resolveGame(room, time);
        updated = true;
      }
      if (updated) changed(room);
    }
    for (const [key, state] of limits) if (state.reset <= time) limits.delete(key);
    save();
  }
  function poll(room, id, res) {
    let subscribers = pending.get(room.code);
    if (!subscribers) pending.set(room.code, subscribers = new Set());
    check(subscribers.size < 48, 429, 'BUSY', '连接太多，请稍后重试。');
    function clear() {
      clearTimeout(timer);
      subscribers.delete(reply);
      if (!subscribers.size) pending.delete(room.code);
      res.off('close', clear);
    }
    function reply() {
      clear();
      if (!rooms.has(room.code)) return fail(res, missing());
      if (!room.players.some(p => p.id === id && !p.bot)) return fail(res, loggedOut());
      json(res, 200, { room: view(room, id, now()) });
    }
    const timer = setTimeout(reply, waitMs);
    subscribers.add(reply);
    res.once('close', clear);
  }
  function throttle(req, route) {
    const peer = req.socket.remoteAddress;
    const proxy = ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(peer);
    const ip = (proxy && req.headers['x-real-ip']) || peer;
    const max = route === '/api/create' ? 24 : route === '/api/join' ? 80 : 900;
    const key = String(ip).slice(0, 64) + '/' + max;
    let state = limits.get(key);
    if (!state || now() >= state.reset) {
      state = { count: 0, reset: now() + 60_000 };
      limits.set(key, state);
    }
    check(++state.count <= max, 429, 'RATE_LIMIT', '操作太频繁，请稍后再试。');
  }
  function allocateCode() {
    check(rooms.size < 500, 503, 'BUSY', '房间暂时已满，请稍后再试。');
    let code;
    do { code = String(randomInt(1000, 10000)); } while (rooms.has(code));
    return code;
  }
  async function handle(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
    check(req.url.startsWith('/') && !req.url.startsWith('//'), 400, 'BAD_URL', '请求路径格式有误。');
    const { pathname: path, searchParams } = new URL(req.url, 'http://localhost');
    if (!path.startsWith('/api/')) {
      check(['HEAD', 'GET'].includes(req.method), 405, 'BAD_METHOD', '请求方式有误。');
      if (path === '/healthz') return json(res, 200, { ok: true });
      return serveStatic(req, res, publicDir, path);
    }
    check(sameOrigin(req), 403, 'BAD_ORIGIN', '请从本服务的页面进入。');
    check(['/api/create', '/api/join', '/api/room', '/api/action'].includes(path), 404, 'NOT_FOUND', '接口不存在。');
    const read = path === '/api/room';
    check(req.method === (read ? 'GET' : 'POST'), 405, 'BAD_METHOD', '请求方式有误。');
    throttle(req, path);
    const body = read ? {} : await bodyJSON(req);
    const code = read ? searchParams.get('code') : body.code;
    const creating = path === '/api/create';
    if (!creating) check(typeof code === 'string' && /^\d{4}$/.test(code), 400, 'BAD_CODE', '请输入四位房间号。');
    const time = now();
    const room = creating
      ? {
          code: allocateCode(), version: 0, hostId: null, phase: 'lobby', players: [], touched: time,
          deck: body.cards === undefined ? makeDeck(body.mode ?? 'classic') : makeDeck('custom', body.cards)
        }
      : rooms.get(code);
    if (!room || time - room.touched >= ROOM_TTL) throw missing();
    if (creating || path === '/api/join') {
      const token = randomBytes(32).toString('base64url');
      const member = addPlayer(room, body, token);
      member.seen = room.touched = time;
      if (creating && body.practice === true && room.deck.mode === 'classic') {
        act(room, member, { action: 'addBot' }, time);
        act(room, member, { action: 'addBot' }, time);
        act(room, member, { action: 'start' }, time);
      }
      rooms.set(room.code, room);
      changed(room);
      return json(res, 200, { token, room: view(room, member.id, time) });
    }

    const token = /^Bearer ([\w-]{43})$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw loggedOut();
    const digest = hash(token);
    const me = room.players.find(p => p.secretHash === digest);
    if (!me) throw loggedOut();
    if (time - room.touched > 5_000) dirty = true;
    room.touched = me.seen = time;
    if (!me.online) {
      me.online = true;
      changed(room);
    }
    if (read) {
      if (searchParams.get('since') === String(room.version)) return poll(room, me.id, res);
      return json(res, 200, { room: view(room, me.id, time) });
    }
    act(room, me, body, time);
    changed(room);
    return json(res, 200, { room: body.action === 'leave' ? null : view(room, me.id, time) });
  }
  const server = http.createServer({ requestTimeout: 12_000, headersTimeout: 10_000 },
    (req, res) => { handle(req, res).catch(err => fail(res, err)); });
  server.sweep = sweep;
  const timer = setInterval(sweep, 2_000).unref();
  const gameTimer = setInterval(tickGames, 200).unref();
  server.on('close', () => { clearInterval(timer); clearInterval(gameTimer); save(); });
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 3186);
  const server = createApp();
  server.listen(port, host, () => console.log('Listening on http://' + host + ':' + server.address().port));
  function finish() {
    server.close();
    server.closeAllConnections();
  }
  process.once('SIGTERM', finish);
  process.once('SIGINT', finish);
}
