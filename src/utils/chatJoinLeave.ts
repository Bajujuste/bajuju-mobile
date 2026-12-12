// Messaggi automatici della chat evento scritti dal database quando qualcuno
// si iscrive o si disiscrive (trigger bajuju_chat_join_leave_message_trg).
// Iniziano con il segno invisibile U+2063.
export const CHAT_JOIN_LEAVE_MARKER = '⁣';

// Doppio segno invisibile all'inizio = nuvoletta rossa (messaggio speciale scritto a mano dagli admin).
export const CHAT_RED_MARKER = CHAT_JOIN_LEAVE_MARKER + CHAT_JOIN_LEAVE_MARKER;

export type ChatJoinLeaveKind = 'join' | 'leave' | 'red';

export function chatJoinLeaveKind(text: unknown): ChatJoinLeaveKind | null {
  const value = typeof text === 'string' ? text : '';
  if (!value.startsWith(CHAT_JOIN_LEAVE_MARKER)) return null;
  if (value.startsWith(CHAT_RED_MARKER)) return 'red';
  if (value.endsWith(' si è iscritto all’evento')) return 'join';
  if (value.endsWith(' si è disiscritto')) return 'leave';
  return null;
}

export function chatJoinLeaveText(text: unknown) {
  return String(text || '').split(CHAT_JOIN_LEAVE_MARKER).join('').trim();
}
