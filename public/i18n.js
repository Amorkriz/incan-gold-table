// Language belongs to this browser, never to the room or a player's session.
const key = 'andes:lang';
export function resolveLanguage(query, saved, browser) {
  for (const value of [query, saved]) {
    if (value === 'en' || value === 'zh') return value;
  }
  return /^en(?:-|$)/i.test(browser || '') ? 'en' : 'zh';
}
export let lang = 'zh';
export function setLanguage(value) {
  lang = value === 'en' ? 'en' : 'zh';
  try { localStorage.setItem(key, lang) } catch {}
}
if (typeof window !== 'undefined') {
  let saved;
  try { saved = localStorage.getItem(key) } catch {}
  const query = new URL(window.location.href).searchParams.get('lang');
  lang = resolveLanguage(query, saved, navigator.language);
  if (query === lang) setLanguage(lang);
}
export const t = (zh, en) => lang === 'en' ? en : zh;
export const countOf = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
export const points = n => t(n + ' 分', countOf(n, 'pt'));
export const decision = choice => choice === 'A' ? t('继续','Explore') : t('撤退','Return');

const bots = {松露:'Truffle',羽毛:'Feather',山雀:'Finch',风铃:'Chime',琥珀:'Amber',阿布:'Abu',星芒:'Star',椰子:'Coconut'};
export function playerName(p) {
  if (!p) return t('队员','Explorer');
  return lang === 'en' && p.bot && Object.hasOwn(bots, p.name) ? bots[p.name] : p.name;
}

// The API returns a stable reason alongside a Chinese explanation.
const errors = {
  NOT_FOUND: 'Room not found. Check the room code.',
  SESSION_ENDED: 'Your session has ended. Please rejoin the room.',
  INTERNAL: 'Service unavailable. Please try again later.',
  BAD_TYPE: 'The request must use JSON.',
  TOO_LARGE: 'Request exceeds 8 KB. Use shorter names or fewer cards.',
  BAD_JSON: 'Invalid request. Please try again.',
  STARTED: 'The game has started. Wait for the host to return to the lobby.',
  FULL: 'This room is full.',
  BAD_NAME: 'Enter a nickname of 1–12 characters.',
  NAME_TAKEN: 'That nickname is taken. Try another one.',
  BAD_DECK: 'Select a valid deck. Custom decks need 1–100 cards.',
  BAD_CARD: 'Use 1–32 characters per card, with no line breaks.',
  STALE_VERSION: 'The room changed. Check the players and scores before trying again.',
  BAD_AMOUNT: 'Enter a whole number from 1 to 99,999.',
  BAD_TARGETS: 'Select valid players only, with no duplicates.',
  BAD_SCORE: 'Each score must be a whole number from 0 to 99,999.',
  NOT_STARTED: 'Start the game first.',
  HOST_ONLY: 'Only the host can do this.',
  STALE_BALLOT: 'The table changed. Check the current card and try again.',
  AUTO_GAME: 'The server deals and scores automatically.',
  NOT_READY: 'Wait for everyone to be online and ready.',
  REVEALED: 'Choices are already public.',
  INACTIVE: 'You are sitting out this turn.',
  BAD_CHOICE: 'Choose Explore or Return.',
  BAD_READY: 'The host is always ready. Wait for the others.',
  BAD_TARGET: 'Choose an eligible player.',
  TOO_FEW: 'Invite another player or add a bot.',
  LAST_VOTER: 'At least one player must take part.',
  BAD_REDRAW: 'Confirm whether to draw a new card.',
  NOT_REVEALED: 'Some players are still choosing.',
  DECK_EMPTY: 'The deck is empty. Please reshuffle.',
  NO_DECK: 'Choose a deck first.',
  BAD_ACTION: 'Unknown action.',
  BUSY: 'The server is busy. Please try again later.',
  RATE_LIMIT: 'Too many requests. Please wait a moment.',
  BAD_URL: 'Invalid request URL.',
  BAD_METHOD: 'Invalid request method.',
  BAD_ORIGIN: 'Please open the game from its website.',
  BAD_CODE: 'Enter a four-digit room code.'
};
export function apiMessage({ reason, error }, action) {
  if (lang === 'zh') return error || '请求失败';
  if (reason === 'NOT_READY' && action === 'advance') return 'Wait for this turn to end. Play stops after five rounds.';
  if (reason === 'BAD_CARD') {
    const number = error?.match(/\d+/)?.[0];
    if (number) return 'Card ' + number + ' needs 1–32 characters and no line breaks.';
  }
  return Object.hasOwn(errors, reason) ? errors[reason] : 'Request failed. Please try again.';
}
