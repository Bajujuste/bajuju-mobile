import { Platform, Share } from 'react-native';

const BAJUJU_EVENT_LINK = 'https://bajuju.it';
const BAJUJU_GROUP_LINK = 'https://bajuju.it';
const BAJUJU_LINK = 'https://bajuju.it';

type ShareExperienceParams = {
  title?: string | null;
  category?: string | null;
  city?: string | null;
  province?: string | null;
  date?: string | null;
  time?: string | null;
  id?: string | null;
  activityId?: string | null;
};

const MONTHS_IT = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

// Le date arrivano dal database come "2026-12-05": nel messaggio diventano "5 dicembre 2026".
function formatShareDate(value?: string | null) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw;

  const [, year, month, day] = match;
  const monthName = MONTHS_IT[Number(month) - 1];
  return monthName ? `${Number(day)} ${monthName} ${year}` : raw;
}

// Gli orari arrivano come "20:00:00": nel messaggio diventano "20:00".
function formatShareTime(value?: string | null) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : raw;
}

function formatShareWhen(date?: string | null, time?: string | null) {
  return [formatShareDate(date), formatShareTime(time)].filter(Boolean).join(' alle ');
}

type ShareGroupParams = {
  id?: string | null;
  name?: string | null;
  category?: string | null;
  city?: string | null;
  province?: string | null;
};

export async function shareBajujuHome() {
  if (Platform.OS === 'ios') {
    // Su iPhone solo il link: così "Copia" copia il link e basta. L'anteprima del sito mostra il resto.
    await Share.share({ message: BAJUJU_LINK });
    return;
  }

  await Share.share({
    title: 'Bajuju',
    message: `Bajuju - Dal Vivo è Meglio\nTrova persone per esperienze dal vivo.\n${BAJUJU_LINK}`,
  });
}

export async function shareBajujuExperience(params: ShareExperienceParams) {
  const title = params.title?.trim() || 'Esperienza Bajuju';
  const id = String(params.id || params.activityId || '').trim();
  const eventLink = id
    ? `${BAJUJU_EVENT_LINK}/experience-detail?id=${encodeURIComponent(id)}`
    : BAJUJU_LINK;

  if (Platform.OS === 'ios') {
    // Su iPhone il link va come testo (message), non come url: con solo url WhatsApp mandava
    // l'anteprima con "www.bajuju.it" invece del link dell'evento. Così "Copia" copia il link.
    await Share.share({ message: eventLink });
    return;
  }

  // Su Android Share.share manda un solo testo: l'app di Facebook crea la card di anteprima solo
  // se il testo è il link da solo, altrimenti pubblica il testo lungo senza anteprima. La card
  // (foto, titolo, luogo e data dalla pagina bajuju.it) porta già tutte le informazioni.
  await Share.share({ title, message: eventLink });
}

export async function shareBajujuGroup(params: ShareGroupParams) {
  const name = params.name?.trim() || 'Gruppo Bajuju';
  const id = String(params.id || '').trim();
  const groupLink = id
    ? `${BAJUJU_GROUP_LINK}/group-detail?id=${encodeURIComponent(id)}`
    : BAJUJU_LINK;

  if (Platform.OS === 'ios') {
    // Su iPhone solo il link: "Copia" copia il link e basta.
    await Share.share({ message: groupLink });
    return;
  }

  // Come per gli eventi: su Android solo il link, così Facebook crea la card con foto e nome del gruppo.
  await Share.share({ title: name, message: groupLink });
}

export async function shareBajujuFlash(params: ShareExperienceParams) {
  const title = params.title?.trim() || 'Flash Bajuju';
  const place = [params.city, params.province].filter(Boolean).join(', ');
  const when = formatShareWhen(params.date, params.time);

  const lines = [
    `Flash Bajuju:`,
    title,
    place ? `Dove: ${place}` : null,
    when ? `Quando: ${when}` : null,
    '',
    'Tutto può iniziare in pochi minuti.',
    BAJUJU_LINK,
  ].filter((line) => line !== null);

  await Share.share({
    title,
    message: lines.join('\n'),
  });
}
