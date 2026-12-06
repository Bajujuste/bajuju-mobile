// Messaggi automatici della chat evento scritti dal database quando qualcuno
// si iscrive o si disiscrive (trigger bajuju_chat_join_leave_message_trg).
// Iniziano con il segno invisibile U+2063.
export const CHAT_JOIN_LEAVE_MARKER = '⁣';

export type ChatJoinLeaveKind = 'join' | 'leave';

export function chatJoinLeaveKind(text: unknown): ChatJoinLeaveKind | null {
  const value = typeof text === 'string' ? text : '';
  if (!value.startsWith(CHAT_JOIN_LEAVE_MARKER)) return null;
  if (value.endsWith(' si è iscritto all’evento') || value.endsWith(' si è iscritta all’evento')) return 'join';
  if (value.endsWith(' si è disiscritto')) return 'leave';
  return null;
}

export function chatJoinLeaveText(text: unknown) {
  return String(text || '').replace(CHAT_JOIN_LEAVE_MARKER, '').trim();
}
