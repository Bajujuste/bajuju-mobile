import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { supabase } from '../../lib/supabase';

import type { BajujuReactionSummary } from '../../hooks/useBajujuMessageReactions';
import { BAJUJU_COLORS, BAJUJU_FONTS } from '../../theme/bajujuTheme';
import { BajujuAvatarImage } from '../profile/BajujuAvatarImage';

export const BAJUJU_REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '🎉'];

const PINK = BAJUJU_COLORS.brightPink;
const PALE_PINK = BAJUJU_COLORS.palePink;
const PLUM = BAJUJU_COLORS.plum;

/** Pallini sotto al messaggio: emoji + quante persone. Tocco = metti/togli la stessa emoji. Tieni premuto = chi ha reagito. */
export function BajujuReactionChips({
  reactions,
  alignRight,
  onToggle,
  style,
}: {
  reactions?: BajujuReactionSummary[];
  alignRight?: boolean;
  onToggle: (emoji: string) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [whoEmoji, setWhoEmoji] = useState<string | null>(null);
  if (!reactions || reactions.length === 0) return null;

  return (
    <View style={[styles.chipsRow, alignRight ? styles.chipsRight : styles.chipsLeft, style]}>
      <BajujuReactionWhoModal reactions={reactions} focusEmoji={whoEmoji} onClose={() => setWhoEmoji(null)} />
      {reactions.map((reaction) => (
        <Pressable
          key={reaction.emoji}
          onPress={() => onToggle(reaction.emoji)}
          onLongPress={() => setWhoEmoji(reaction.emoji)}
          delayLongPress={350}
          hitSlop={4}
          style={[styles.chip, reaction.mine && styles.chipMine]}
          accessibilityRole="button"
          accessibilityLabel={`${reaction.emoji} ${reaction.count}`}
        >
          <Text style={styles.chipEmoji}>{reaction.emoji}</Text>
          {reaction.count > 1 || !reaction.mine ? <Text style={styles.chipCount}>{reaction.count}</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

function reactionProfileName(profile: Record<string, any> | undefined) {
  const value =
    profile?.full_name ||
    profile?.display_name ||
    profile?.name ||
    profile?.nome ||
    profile?.username ||
    profile?.first_name ||
    profile?.nickname ||
    '';
  return value ? String(value).trim() : 'Utente Bajuju';
}

function reactionProfilePhoto(profile: Record<string, any> | undefined) {
  return String(
    profile?.avatar_url ||
      profile?.photo_url ||
      profile?.profile_photo_url ||
      profile?.profile_image_url ||
      profile?.image_url ||
      profile?.foto ||
      ''
  ).trim();
}

/** Elenco di chi ha reagito al messaggio (nome + foto), aperto tenendo premuto un pallino. */
function BajujuReactionWhoModal({
  reactions,
  focusEmoji,
  onClose,
}: {
  reactions: BajujuReactionSummary[];
  focusEmoji: string | null;
  onClose: () => void;
}) {
  const visible = Boolean(focusEmoji);
  const [profiles, setProfiles] = useState<Record<string, Record<string, any>>>({});
  const [loading, setLoading] = useState(false);

  // L'emoji tenuta premuta va in cima, poi le altre.
  const rows = useMemo(() => {
    const ordered = [...reactions].sort((a, b) => (a.emoji === focusEmoji ? -1 : b.emoji === focusEmoji ? 1 : 0));
    return ordered.flatMap((reaction) => (reaction.userIds || []).map((userId) => ({ userId, emoji: reaction.emoji })));
  }, [focusEmoji, reactions]);

  const idsKey = useMemo(() => [...new Set(rows.map((row) => row.userId))].sort().join(','), [rows]);

  useEffect(() => {
    if (!visible || !idsKey) return;
    const ids = idsKey.split(',').filter((id) => !(id in profiles));
    if (ids.length === 0) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      const result = await supabase.from('profiles').select('*').in('id', ids);
      if (cancelled) return;
      setLoading(false);
      if (result.error) return;
      setProfiles((previous) => {
        const next = { ...previous };
        ids.forEach((id) => {
          if (!(id in next)) next[id] = {};
        });
        ((result.data || []) as Record<string, any>[]).forEach((profile) => {
          if (profile?.id) next[String(profile.id)] = profile;
        });
        return next;
      });
    })();
    return () => {
      cancelled = true;
      setLoading(false);
    };
    // profiles escluso apposta: chi è già caricato non si ricarica.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.title}>Chi ha reagito</Text>
          <ScrollView style={styles.whoList} contentContainerStyle={styles.whoListContent}>
            {rows.map((row) => {
              const profile = profiles[row.userId];
              const name = profile ? reactionProfileName(profile) : '';
              const photo = reactionProfilePhoto(profile);
              return (
                <Pressable
                  key={`${row.emoji}-${row.userId}`}
                  style={styles.whoRow}
                  onPress={() => {
                    onClose();
                    router.push({ pathname: '/user-profile' as any, params: { userId: row.userId } });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${name || 'Utente'} ha reagito con ${row.emoji}`}
                >
                  {photo ? (
                    <BajujuAvatarImage uri={photo} style={styles.whoAvatar} />
                  ) : (
                    <View style={[styles.whoAvatar, styles.whoAvatarEmpty]}>
                      <Text style={styles.whoInitial}>{(name || '?').charAt(0).toUpperCase()}</Text>
                    </View>
                  )}
                  <Text style={styles.whoName} numberOfLines={1}>
                    {name || (loading ? 'Carico…' : 'Utente Bajuju')}
                  </Text>
                  <Text style={styles.whoEmoji}>{row.emoji}</Text>
                </Pressable>
              );
            })}
            {loading && rows.length === 0 ? <ActivityIndicator color={PINK} /> : null}
          </ScrollView>
          <Pressable onPress={onClose} hitSlop={6} style={styles.closeButton}>
            <Text style={styles.closeText}>Chiudi</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Finestrella con le emoji che si apre tenendo premuto un messaggio. */
export function BajujuReactionPicker({
  visible,
  selected,
  onSelect,
  onClose,
  onReport,
  extraAction,
}: {
  visible: boolean;
  selected?: string | null;
  onSelect: (emoji: string) => void;
  onClose: () => void;
  /** Se presente, mostra in fondo il tasto rosso "Segnala messaggio". */
  onReport?: () => void;
  /** Azione in più sotto le emoji (es. "Fissa in chat"). */
  extraAction?: { label: string; onPress: () => void } | null;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.title}>Reagisci al messaggio</Text>
          <View style={styles.emojiGrid}>
            {BAJUJU_REACTION_EMOJIS.map((emoji) => (
              <Pressable
                key={emoji}
                onPress={() => onSelect(emoji)}
                style={[styles.emojiButton, selected === emoji && styles.emojiButtonSelected]}
                accessibilityRole="button"
                accessibilityLabel={`Reagisci con ${emoji}`}
              >
                <Text style={styles.emojiText}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
          {selected ? (
            <Pressable onPress={() => onSelect(selected)} hitSlop={6} style={styles.removeButton}>
              <Text style={styles.removeText}>Togli la mia reazione</Text>
            </Pressable>
          ) : null}
          {extraAction ? (
            <Pressable onPress={extraAction.onPress} hitSlop={6} style={styles.extraButton} accessibilityRole="button">
              <Text style={styles.extraText}>{extraAction.label}</Text>
            </Pressable>
          ) : null}
          {onReport ? (
            <Pressable
              onPress={onReport}
              hitSlop={6}
              style={styles.reportButton}
              accessibilityRole="button"
              accessibilityLabel="Segnala messaggio"
            >
              <Text style={styles.reportText}>🚩 Segnala messaggio</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onClose} hitSlop={6} style={styles.closeButton}>
            <Text style={styles.closeText}>Annulla</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -4, maxWidth: '84%' },
  chipsRight: { alignSelf: 'flex-end', justifyContent: 'flex-end', marginRight: 6 },
  chipsLeft: { alignSelf: 'flex-start', marginLeft: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALE_PINK,
    backgroundColor: '#fff',
  },
  chipMine: { borderColor: PINK, backgroundColor: '#FFF0F7' },
  chipEmoji: { fontSize: 13 },
  chipCount: { color: PLUM, fontSize: 11, fontFamily: BAJUJU_FONTS.bold },
  backdrop: { flex: 1, backgroundColor: 'rgba(30,0,15,0.35)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 360, borderRadius: 24, backgroundColor: '#fff', paddingVertical: 18, paddingHorizontal: 14, alignItems: 'center' },
  title: { color: PLUM, fontSize: 15, fontFamily: BAJUJU_FONTS.bold, marginBottom: 12 },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  emojiButton: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF5FA' },
  emojiButtonSelected: { backgroundColor: PALE_PINK, borderWidth: 2, borderColor: PINK },
  emojiText: { fontSize: 28 },
  removeButton: { marginTop: 14 },
  removeText: { color: PINK, fontSize: 13, fontFamily: BAJUJU_FONTS.bold, textDecorationLine: 'underline' },
  reportButton: {
    marginTop: 16,
    alignSelf: 'stretch',
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#D92D20',
    backgroundColor: '#FEF3F2',
    alignItems: 'center',
  },
  reportText: { color: '#D92D20', fontSize: 14, fontFamily: BAJUJU_FONTS.bold },
  extraButton: {
    marginTop: 14,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: PINK,
  },
  extraText: { color: '#fff', fontSize: 14, fontFamily: BAJUJU_FONTS.bold },
  closeButton: { marginTop: 12 },
  whoList: { alignSelf: 'stretch', maxHeight: 360 },
  whoListContent: { gap: 4 },
  whoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 6 },
  whoAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: PALE_PINK },
  whoAvatarEmpty: { alignItems: 'center', justifyContent: 'center' },
  whoInitial: { color: PLUM, fontSize: 16, fontFamily: BAJUJU_FONTS.bold },
  whoName: { flex: 1, color: PLUM, fontSize: 15, fontFamily: BAJUJU_FONTS.semiBold },
  whoEmoji: { fontSize: 22 },
  closeText: { color: BAJUJU_COLORS.muted, fontSize: 13, fontFamily: BAJUJU_FONTS.semiBold },
});
