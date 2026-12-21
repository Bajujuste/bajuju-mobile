export const EXPERIENCE_CATEGORIES = [
  'Tutti',
  'Cena',
  'Aperitivo',
  'Camminata',
  'Trekking',
  'Sport',
  'Cultura',
  'Musica',
  'Cinema/Teatro',
  'Gita',
  'Giochi',
  'Ballo',
  'Feste e serate',
  'Corsi e laboratori',
  'Volontariato',
  'Viaggi',
  'Fotografia',
  'Libri',
  'Serata',
  'Online',
  'Benessere',
  'Altro',
];

export const EXPERIENCE_CREATION_CATEGORIES = [
  'Cena',
  'Aperitivo',
  'Camminata',
  'Trekking',
  'Sport',
  'Cultura',
  'Musica',
  'Cinema/Teatro',
  'Gita',
  'Giochi',
  'Ballo',
  'Feste e serate',
  'Corsi e laboratori',
  'Volontariato',
  'Viaggi',
  'Fotografia',
  'Libri',
  'Serata',
  'Online',
  'Benessere',
  'Altro',
];

export function normalizeExperienceCategory(value: string | null | undefined) {
  const clean = String(value || '').trim().toLowerCase();

  if (!clean) return 'Altro';

  // Categorie aggiunte il 21/12/2026: controllate per prime ("serata" non deve finire in Feste e serate).
  if (clean === 'serata') return 'Serata';
  if (clean === 'online') return 'Online';
  if (clean.includes('benessere')) return 'Benessere';
  // Categorie aggiunte a dicembre 2026: controllate per prime per non finire in Gita o Altro.
  if (clean.includes('ballo')) return 'Ballo';
  if (clean.includes('feste') || clean.includes('serate')) return 'Feste e serate';
  if (clean.includes('corsi') || clean.includes('laboratori')) return 'Corsi e laboratori';
  if (clean.includes('volontariato')) return 'Volontariato';
  if (clean === 'viaggi') return 'Viaggi';
  if (clean.includes('fotografia')) return 'Fotografia';
  if (clean.includes('libri')) return 'Libri';
  if (clean.includes('cena')) return 'Cena';
  if (clean.includes('aperitivo')) return 'Aperitivo';
  if (clean.includes('trekking') || clean.includes('escursion')) return 'Trekking';
  if (clean.includes('camminata') || clean.includes('passeggiata')) return 'Camminata';
  if (clean.includes('sport') || clean.includes('calcetto') || clean.includes('tennis') || clean.includes('padel')) return 'Sport';
  if (clean.includes('cultura') || clean.includes('museo') || clean.includes('mostra')) return 'Cultura';
  if (clean.includes('musica') || clean.includes('concerto')) return 'Musica';
  if (clean.includes('cinema') || clean.includes('teatro')) return 'Cinema/Teatro';
  if (clean.includes('gita') || clean.includes('vacanza') || clean.includes('viaggio')) return 'Gita';
  if (clean.includes('giochi') || clean.includes('gioco')) return 'Giochi';
  if (clean.includes('altro')) return 'Altro';

  return value ? String(value).trim() : 'Altro';
}

export function getExperienceCategoryIcon(value: string | null | undefined) {
  const category = normalizeExperienceCategory(value);

  switch (category) {
    case 'Cena':
      return '🍝';
    case 'Aperitivo':
      return '🍹';
    case 'Camminata':
      return '🥾';
    case 'Trekking':
      return '⛰️';
    case 'Sport':
      return '⚽';
    case 'Cultura':
      return '🎭';
    case 'Musica':
      return '🎵';
    case 'Cinema/Teatro':
      return '🎬';
    case 'Gita':
      return '🧭';
    case 'Giochi':
      return '🎲';
    case 'Ballo':
      return '💃';
    case 'Feste e serate':
      return '🎉';
    case 'Corsi e laboratori':
      return '🎨';
    case 'Volontariato':
      return '🤝';
    case 'Viaggi':
      return '✈️';
    case 'Fotografia':
      return '📷';
    case 'Libri':
      return '📚';
    case 'Serata':
      return '🌙';
    case 'Online':
      return '💻';
    case 'Benessere':
      return '🧘';
    default:
      return '✨';
  }
}

// "Vediamoci in cammino" (distanza tra i partecipanti) si può accendere solo per queste categorie.
export const WALK_TOGETHER_CATEGORIES = ['Camminata', 'Trekking', 'Gita', 'Sport'];

export function categoryAllowsWalkTogether(value: string | null | undefined) {
  return WALK_TOGETHER_CATEGORIES.includes(normalizeExperienceCategory(value));
}

// "Lista della spesa" (chi porta cosa) si può accendere solo per queste categorie.
export const BRING_LIST_CATEGORIES = ['Cena'];

export function categoryAllowsBringList(value: string | null | undefined) {
  return BRING_LIST_CATEGORIES.includes(normalizeExperienceCategory(value));
}
