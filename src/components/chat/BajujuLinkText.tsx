import React from 'react';
import { Linking, StyleProp, Text, TextStyle } from 'react-native';
import { BajujuEventLinkCard } from './BajujuEventLinkCard';

// Link nei messaggi di chat: tappabili SOLO se il messaggio è di un admin.
// Per gli utenti normali il testo resta com'è (link non cliccabili).
// Eccezione per TUTTI: i link a un evento Bajuju non si vedono come indirizzo,
// diventano una piccola scheda di anteprima che apre l'evento.
const LINK_PATTERN = /((?:https?:\/\/|bajuju:\/\/|www\.)[^\s<>"']+)/gi;
const CANDIDATE_PATTERN = /((?:https?:\/\/|bajuju:\/\/|www\.)[^\s<>"']+|\bbajuju\.it\/experience-detail[^\s<>"']*)/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}»"']+$/;
const MAX_EVENT_CARDS = 3;

function openChatLink(raw: string) {
  const url = /^www\./i.test(raw) ? `https://${raw}` : raw;
  void Linking.openURL(url).catch(() => console.log('Link non disponibile.'));
}

// https://bajuju.it/experience-detail?id=… (anche www., senza https, o bajuju://experience-detail?id=…)
export function bajujuEventIdFromLink(raw: string): string | null {
  const link = raw.trim();
  const isEventPath =
    /^(?:https?:\/\/)?(?:www\.)?bajuju\.it\/experience-detail\/?(?:[?#]|$)/i.test(link) ||
    /^bajuju:\/\/\/?experience-detail\/?(?:[?#]|$)/i.test(link);
  if (!isEventPath) return null;
  const match = link.match(/[?&]id=([A-Za-z0-9-]+)/);
  return match ? match[1] : null;
}

type Props = {
  text: string;
  linksEnabled: boolean;
  style?: StyleProp<TextStyle>;
  linkStyle?: StyleProp<TextStyle>;
  numberOfLines?: number;
};

// Toglie dal testo i link evento e restituisce gli id degli eventi trovati.
function extractEventLinks(text: string): { rest: string; eventIds: string[] } {
  const eventIds: string[] = [];
  CANDIDATE_PATTERN.lastIndex = 0;
  const rest = text.replace(CANDIDATE_PATTERN, (found) => {
    const trailing = found.match(TRAILING_PUNCTUATION)?.[0] || '';
    const link = trailing ? found.slice(0, found.length - trailing.length) : found;
    const id = bajujuEventIdFromLink(link);
    if (!id) return found;
    if (!eventIds.includes(id)) eventIds.push(id);
    return trailing.replace(/^[.,;:!?]+/, '');
  });
  const cleaned = rest
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { rest: cleaned, eventIds: eventIds.slice(0, MAX_EVENT_CARDS) };
}

function LinkedText({ text, linksEnabled, style, linkStyle, numberOfLines }: Props) {
  if (!linksEnabled || !text) return <Text style={style} numberOfLines={numberOfLines}>{text}</Text>;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  LINK_PATTERN.lastIndex = 0;

  while ((match = LINK_PATTERN.exec(text)) !== null) {
    let link = match[0];
    const trailing = link.match(TRAILING_PUNCTUATION)?.[0] || '';
    if (trailing) link = link.slice(0, link.length - trailing.length);
    const start = match.index;
    if (start > lastIndex) parts.push(text.slice(lastIndex, start));
    if (link.length > 0) {
      parts.push(
        <Text
          key={`link-${start}`}
          style={[{ textDecorationLine: 'underline', fontWeight: '700' }, linkStyle]}
          onPress={() => openChatLink(link)}
          suppressHighlighting={false}
          accessibilityRole="link"
        >
          {link}
        </Text>
      );
    }
    lastIndex = start + link.length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));

  return <Text style={style} numberOfLines={numberOfLines}>{parts}</Text>;
}

export function BajujuLinkText(props: Props) {
  const { text } = props;
  if (!text) return <LinkedText {...props} />;

  const { rest, eventIds } = extractEventLinks(text);
  if (eventIds.length === 0) return <LinkedText {...props} />;

  return (
    <>
      {rest ? <LinkedText {...props} text={rest} /> : null}
      {eventIds.map((id) => (
        <BajujuEventLinkCard key={id} eventId={id} />
      ))}
    </>
  );
}
