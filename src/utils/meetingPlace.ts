// Il ritrovo di un evento si salva in activities.meeting_place.
// Se è un locale trovato con la ricerca (es. Batik) si salva "Batik · Via Portico 55",
// altrimenti solo "Via Portico 55". Così nome del locale e indirizzo restano distinguibili.
const SEPARATOR = ' · ';

export function buildMeetingPlace(placeName: string | null | undefined, street: string, streetNumber?: string | null) {
  const address = `${street || ''} ${streetNumber || ''}`.trim();
  const name = String(placeName || '').trim();
  return name && address ? `${name}${SEPARATOR}${address}` : address || name;
}

export function splitMeetingPlace(value: string | null | undefined): { name: string; address: string } {
  const text = String(value || '').trim();
  const index = text.indexOf(SEPARATOR);
  if (index <= 0) return { name: '', address: text };
  return { name: text.slice(0, index).trim(), address: text.slice(index + SEPARATOR.length).trim() };
}

// Per testi su una riga (es. Google Calendar): "Batik, Via Portico 55".
export function meetingPlaceOneLine(value: string | null | undefined) {
  const { name, address } = splitMeetingPlace(value);
  return [name, address].filter(Boolean).join(', ');
}
