/**
 * Le 18 copertine Bajuju (una per categoria) che si possono scegliere
 * al posto di una foto della galleria in Crea/Modifica esperienza.
 * Incluse nell'app (arrivano con l'OTA): una volta scelta, l'immagine
 * passa dallo stesso ritaglio e caricamento di una foto normale.
 */
export type CategoryCover = { category: string; source: number };

export const CATEGORY_COVERS: CategoryCover[] = [
  { category: 'Cena', source: require('../../assets/images/copertine/cena.jpg') },
  { category: 'Aperitivo', source: require('../../assets/images/copertine/aperitivo.jpg') },
  { category: 'Camminata', source: require('../../assets/images/copertine/camminata.jpg') },
  { category: 'Trekking', source: require('../../assets/images/copertine/trekking.jpg') },
  { category: 'Sport', source: require('../../assets/images/copertine/sport.jpg') },
  { category: 'Cultura', source: require('../../assets/images/copertine/cultura.jpg') },
  { category: 'Musica', source: require('../../assets/images/copertine/musica.jpg') },
  { category: 'Cinema/Teatro', source: require('../../assets/images/copertine/cinema.jpg') },
  { category: 'Gita', source: require('../../assets/images/copertine/gita.jpg') },
  { category: 'Giochi', source: require('../../assets/images/copertine/giochi.jpg') },
  { category: 'Ballo', source: require('../../assets/images/copertine/ballo.jpg') },
  { category: 'Feste e serate', source: require('../../assets/images/copertine/feste.jpg') },
  { category: 'Corsi e laboratori', source: require('../../assets/images/copertine/corsi.jpg') },
  { category: 'Volontariato', source: require('../../assets/images/copertine/volontariato.jpg') },
  { category: 'Viaggi', source: require('../../assets/images/copertine/viaggi.jpg') },
  { category: 'Fotografia', source: require('../../assets/images/copertine/fotografia.jpg') },
  { category: 'Libri', source: require('../../assets/images/copertine/libri.jpg') },
  { category: 'Altro', source: require('../../assets/images/copertine/altro.jpg') },
];
