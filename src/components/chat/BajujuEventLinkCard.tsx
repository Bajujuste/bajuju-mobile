import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { eventThumbUrl } from '../../lib/eventCards';
import { experienceDateLabel } from '../../utils/experienceDateLabel';
import { splitMeetingPlace } from '../../utils/meetingPlace';
import { BAJUJU_COLORS, BAJUJU_FONTS } from '../../theme/bajujuTheme';

// Anteprima di un evento Bajuju linkato in chat: al posto dell'indirizzo
// si vede una piccola scheda (foto, titolo, data, luogo) che apre l'evento.

type EventPreview = {
  id: string;
  title: string;
  photoUrl: string;
  when: string;
  place: string;
  unavailable: boolean;
};

const GONE_STATUSES = ['deleted', 'eliminato', 'eliminata', 'removed', 'cancelled', 'canceled', 'annullato', 'annullata', 'archived', 'closed'];

// Stesso evento linkato più volte (o chat che si ricarica): lo carichiamo una volta sola.
const previewCache = new Map<string, Promise<EventPreview | null>>();

async function fetchEventPreview(id: string): Promise<EventPreview | null> {
  const result = await supabase
    .from('activities')
    .select('id,title,photo_url,activity_date,activity_time,city,meeting_place,deleted_at,status')
    .eq('id', id)
    .maybeSingle();
  if (result.error) throw result.error;
  const row = result.data as Record<string, any> | null;
  if (!row) return null;

  const moment = row.activity_date ? new Date(`${row.activity_date}T${row.activity_time || '00:00'}`) : null;
  const { name, address } = splitMeetingPlace(row.meeting_place);
  const city = String(row.city || '').trim();
  const place = [name || address, city].filter(Boolean).join(' · ');

  return {
    id,
    title: String(row.title || '').trim() || 'Evento Bajuju',
    photoUrl: eventThumbUrl(row.photo_url, 240),
    when: moment && !Number.isNaN(moment.getTime()) ? experienceDateLabel(moment, Boolean(row.activity_time)) : '',
    place,
    unavailable: Boolean(row.deleted_at) || GONE_STATUSES.includes(String(row.status || '').trim().toLowerCase()),
  };
}

function loadEventPreview(id: string) {
  let pending = previewCache.get(id);
  if (!pending) {
    pending = fetchEventPreview(id).catch((error) => {
      // Errore di rete: la prossima volta si riprova.
      previewCache.delete(id);
      throw error;
    });
    previewCache.set(id, pending);
  }
  return pending;
}

export function BajujuEventLinkCard({ eventId }: { eventId: string }) {
  const [preview, setPreview] = useState<EventPreview | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    let alive = true;
    setState('loading');
    loadEventPreview(eventId)
      .then((value) => {
        if (!alive) return;
        setPreview(value);
        setState(value ? 'ready' : 'missing');
      })
      .catch(() => {
        if (alive) setState('missing');
      });
    return () => {
      alive = false;
    };
  }, [eventId]);

  const openEvent = () => {
    router.push({ pathname: '/experience-detail', params: { id: eventId } } as any);
  };

  const unavailable = state === 'ready' && preview?.unavailable;

  return (
    <Pressable
      onPress={openEvent}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      accessibilityRole="button"
      accessibilityLabel={preview ? `Apri evento ${preview.title}` : 'Apri evento Bajuju'}
    >
      <View style={styles.thumb}>
        {state === 'loading' ? (
          <ActivityIndicator color={BAJUJU_COLORS.pink} />
        ) : preview?.photoUrl ? (
          <Image source={{ uri: preview.photoUrl }} style={styles.thumbImage} resizeMode="cover" />
        ) : (
          <Text style={styles.thumbFallback}>🐼</Text>
        )}
      </View>
      <View style={styles.info}>
        <Text style={styles.kicker}>EVENTO BAJUJU</Text>
        <Text style={styles.title} numberOfLines={2}>
          {state === 'loading' ? 'Carico l’evento…' : preview?.title || 'Evento Bajuju'}
        </Text>
        {unavailable ? (
          <Text style={styles.detail} numberOfLines={1}>Evento non più disponibile</Text>
        ) : state === 'ready' && preview ? (
          <>
            {preview.when ? <Text style={styles.detail} numberOfLines={1}>📅 {preview.when}</Text> : null}
            {preview.place ? <Text style={styles.detail} numberOfLines={1}>📍 {preview.place}</Text> : null}
          </>
        ) : state === 'missing' ? (
          <Text style={styles.detail} numberOfLines={1}>Tocca per aprire</Text>
        ) : null}
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    minWidth: 230,
    marginVertical: 4,
    padding: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BAJUJU_COLORS.line,
    backgroundColor: BAJUJU_COLORS.white,
  },
  cardPressed: {
    opacity: 0.8,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BAJUJU_COLORS.softPink,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbFallback: {
    fontSize: 28,
  },
  info: {
    flex: 1,
    marginLeft: 10,
    minWidth: 0,
  },
  kicker: {
    fontFamily: BAJUJU_FONTS.semiBold,
    fontSize: 10,
    letterSpacing: 0.6,
    color: BAJUJU_COLORS.pink,
  },
  title: {
    fontFamily: BAJUJU_FONTS.bold,
    fontSize: 15,
    lineHeight: 19,
    color: BAJUJU_COLORS.plum,
  },
  detail: {
    marginTop: 1,
    fontFamily: BAJUJU_FONTS.regular,
    fontSize: 12,
    color: BAJUJU_COLORS.muted,
  },
  chevron: {
    marginLeft: 6,
    fontFamily: BAJUJU_FONTS.bold,
    fontSize: 24,
    color: BAJUJU_COLORS.pink,
  },
});
