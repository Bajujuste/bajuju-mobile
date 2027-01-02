import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  addBringItem,
  BringItem,
  BringListState,
  deleteBringItem,
  EMPTY_BRING_LIST,
  loadBringList,
  setBringListEnabled,
} from '../../lib/bringList';
import { BAJUJU_COLORS, BAJUJU_FONTS } from '../../theme/bajujuTheme';

type Props = {
  activityId: string;
  currentUserId: string;
  // Cambia quando arriva un messaggio in chat: ricarica anche la lista.
  refreshKey?: number;
};

const ITEM_MAX_LENGTH = 80;

// Lista della spesa negli eventi Cena: ognuno scrive cosa porta ("Mattia84 porta un salame").
// Non è una chat: solo righe, raggruppate per persona.
export function BajujuBringList({ activityId, currentUserId, refreshKey = 0 }: Props) {
  const [state, setState] = useState<BringListState>(EMPTY_BRING_LIST);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!activityId || !currentUserId) return;
    const next = await loadBringList(activityId);
    setState(next);
    setLoaded(true);
  }, [activityId, currentUserId]);

  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  // Una riga per persona, nell'ordine in cui hanno scritto la prima cosa.
  const groups = useMemo(() => {
    const map = new Map<string, { userId: string; nickname: string; items: BringItem[] }>();
    for (const item of state.items) {
      const group = map.get(item.userId) || { userId: item.userId, nickname: item.nickname, items: [] };
      group.items.push(item);
      map.set(item.userId, group);
    }
    return Array.from(map.values());
  }, [state.items]);

  async function enable(enabled: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await setBringListEnabled(activityId, enabled);
      await reload();
    } catch (error) {
      Alert.alert('Lista della spesa', error instanceof Error ? error.message : 'Riprova tra poco.');
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const item = draft.trim();
    if (!item || busy) return;
    setBusy(true);
    try {
      await addBringItem(activityId, item);
      setDraft('');
      await reload();
    } catch (error) {
      Alert.alert('Non aggiunto', error instanceof Error ? error.message : 'Riprova tra poco.');
    } finally {
      setBusy(false);
    }
  }

  function remove(item: BringItem) {
    Alert.alert('Togliere dalla lista?', item.item, [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Togli',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await deleteBringItem(item.id);
              await reload();
            } catch (error) {
              Alert.alert('Non tolto', error instanceof Error ? error.message : 'Riprova tra poco.');
            }
          })();
        },
      },
    ]);
  }

  function manage() {
    Alert.alert('Lista della spesa', 'Vuoi disattivarla? Quello che hanno scritto resta salvato se la riattivi.', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Disattiva', style: 'destructive', onPress: () => { void enable(false); } },
    ]);
  }

  if (!loaded) return null;

  // Non attiva: la vede solo l'organizzatore (o un admin), con il tasto per attivarla.
  if (!state.enabled) {
    if (!state.canManage) return null;
    return (
      <View style={styles.card}>
        <Text style={styles.eyebrow}>🛒 LISTA DELLA SPESA</Text>
        <Text style={styles.subtitle}>Qui mettiamo chi porta cosa</Text>
        <Text style={styles.text}>Vuoi attivare la lista della spesa? Ognuno scrive cosa porta alla cena.</Text>
        <Pressable
          style={[styles.primaryButton, busy && styles.disabled]}
          disabled={busy}
          onPress={() => { void enable(true); }}
          accessibilityRole="button"
        >
          <Text style={styles.primaryButtonText}>{busy ? 'Attivo...' : 'Sì, attiva'}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>🛒 LISTA DELLA SPESA</Text>
        {state.canManage ? (
          <Pressable onPress={manage} hitSlop={8} accessibilityRole="button" accessibilityLabel="Gestisci lista della spesa">
            <Ionicons name="ellipsis-horizontal" size={18} color={BAJUJU_COLORS.muted} />
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.subtitle}>Qui mettiamo chi porta cosa</Text>

      {groups.length === 0 ? (
        <Text style={styles.empty}>Ancora nessuno ha scritto cosa porta.</Text>
      ) : (
        groups.map((group) => {
          const mine = group.userId === currentUserId;
          return (
            <View key={group.userId} style={styles.group}>
              <Text style={styles.groupTitle}>
                <Text
                  style={styles.name}
                  onPress={() => router.push({ pathname: '/user-profile' as any, params: { userId: group.userId } })}
                >
                  {mine ? 'Tu' : group.nickname}
                </Text>
                {mine ? ' porti' : ' porta'}
              </Text>
              {group.items.map((item) => (
                <View key={item.id} style={styles.itemRow}>
                  <Text style={styles.itemText}>• {item.item}</Text>
                  {item.canDelete ? (
                    <Pressable onPress={() => remove(item)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Togli ${item.item}`}>
                      <Ionicons name="close-circle" size={18} color={BAJUJU_COLORS.muted} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
          );
        })
      )}

      {state.canAdd ? (
        <View style={styles.addRow}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            maxLength={ITEM_MAX_LENGTH}
            style={styles.input}
            placeholder="Cosa porti? Es. un salame"
            placeholderTextColor={BAJUJU_COLORS.muted}
            returnKeyType="done"
            onSubmitEditing={() => { void add(); }}
          />
          <Pressable
            style={[styles.addButton, (!draft.trim() || busy) && styles.disabled]}
            disabled={!draft.trim() || busy}
            onPress={() => { void add(); }}
            accessibilityRole="button"
            accessibilityLabel="Aggiungi alla lista"
          >
            {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.addButtonText}>Aggiungi</Text>}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14, padding: 15, borderRadius: 22, borderWidth: 3, borderColor: BAJUJU_COLORS.brightPink, backgroundColor: '#fff' },
  subtitle: { marginTop: 4, color: BAJUJU_COLORS.plum, fontFamily: BAJUJU_FONTS.bold, fontSize: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: BAJUJU_COLORS.brightPink, fontFamily: BAJUJU_FONTS.bold, fontSize: 11, letterSpacing: 0.8 },
  text: { marginTop: 6, color: BAJUJU_COLORS.plum, fontFamily: BAJUJU_FONTS.medium, fontSize: 14, lineHeight: 20 },
  empty: { marginTop: 8, color: BAJUJU_COLORS.muted, fontFamily: BAJUJU_FONTS.regular, fontSize: 13 },
  group: { marginTop: 10 },
  groupTitle: { color: BAJUJU_COLORS.plum, fontFamily: BAJUJU_FONTS.medium, fontSize: 14 },
  name: { fontFamily: BAJUJU_FONTS.bold },
  itemRow: { marginTop: 3, paddingLeft: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemText: { flex: 1, color: BAJUJU_COLORS.plum, fontFamily: BAJUJU_FONTS.regular, fontSize: 14, lineHeight: 20 },
  addRow: { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minHeight: 46, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1.5, borderColor: BAJUJU_COLORS.palePink, color: BAJUJU_COLORS.plum, backgroundColor: BAJUJU_COLORS.white, fontFamily: BAJUJU_FONTS.medium, fontSize: 14 },
  addButton: { minHeight: 46, minWidth: 92, paddingHorizontal: 14, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: BAJUJU_COLORS.brightPink },
  addButtonText: { color: '#fff', fontFamily: BAJUJU_FONTS.bold, fontSize: 14 },
  primaryButton: { minHeight: 44, marginTop: 12, alignSelf: 'flex-start', paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: BAJUJU_COLORS.brightPink },
  primaryButtonText: { color: '#fff', fontFamily: BAJUJU_FONTS.bold, fontSize: 14 },
  disabled: { opacity: 0.5 },
});
