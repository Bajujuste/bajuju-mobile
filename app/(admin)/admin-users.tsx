import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { supabase } from '../../src/lib/supabase';
import { getProfileCompletion } from '../../src/utils/profileCompletion';
import { KeyboardAwareScrollView } from '../../src/components/KeyboardAwareScrollView';
import { BajujuBackButton } from '../../src/components/navigation/BajujuBackButton';

type LooseRow = Record<string, any>;

type UserItem = {
  id: string;
  email: string;
  name: string;
  city: string;
  searchText: string;
  age: number | null;
  gender: string;
  status: string;
  createdAt: string;
  raw: LooseRow;
};

function firstText(row: LooseRow | null | undefined, keys: string[], fallback = '') {
  if (!row) return fallback;

  for (const key of keys) {
    const value = row[key];

    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
    if (typeof value === 'number') return String(value);
    if (typeof value === 'boolean') return value ? 'Sì' : 'No';
  }

  return fallback;
}

function firstValue(row: LooseRow | null | undefined, keys: string[]) {
  if (!row) return undefined;

  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null) return row[key];
  }

  return undefined;
}

function formatDate(value: any) {
  if (!value) return 'Data non disponibile';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  return date.toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function userCreatedAt(row: LooseRow) {
  return firstText(
    row,
    ['created_at', 'registered_at', 'signup_at'],
    ''
  );
}

function userName(row: LooseRow) {
  return firstText(
    row,
    ['nickname', 'username', 'display_name', 'full_name', 'name', 'nome', 'first_name', 'email'],
    'Utente Bajuju'
  );
}

function userEmail(row: LooseRow) {
  return firstText(row, ['email'], 'Email non disponibile');
}

function userId(row: LooseRow) {
  return String(firstValue(row, ['id', 'user_id', 'profile_id']) || '');
}

function userAge(row: LooseRow) {
  const value = firstValue(row, ['age', 'eta', 'età', 'user_age', 'age_range']);
  const number = Number(value);

  if (Number.isFinite(number)) return number;

  return null;
}

function userGender(row: LooseRow) {
  return firstText(row, ['gender', 'genere', 'sex'], 'non indicato').toLowerCase();
}

function isDeletedUser(row: LooseRow) {
  const deletedAt = firstText(row, ['deleted_at', 'eliminato_il', 'removed_at', 'archived_at'], '');

  if (deletedAt) return true;

  const rawStatus = firstText(row, ['status', 'stato', 'account_status'], '').toLowerCase().trim();

  if (['deleted', 'eliminato', 'eliminata', 'removed', 'archived', 'disattivato', 'disattivata'].includes(rawStatus)) {
    return true;
  }

  const deletedFlag = firstValue(row, ['is_deleted', 'deleted', 'is_removed', 'removed']);

  if (deletedFlag === true) return true;
  if (typeof deletedFlag === 'number' && deletedFlag === 1) return true;
  if (typeof deletedFlag === 'string' && ['true', '1', 'yes', 'si', 'sì'].includes(deletedFlag.toLowerCase().trim())) return true;

  return false;
}

function userStatus(row: LooseRow) {
  const suspendedUntil = firstText(row, ['suspended_until', 'sospeso_fino'], '');
  const blockedUntil = firstText(row, ['blocked_until', 'bloccato_fino'], '');
  const rawStatus = firstText(row, ['status', 'stato', 'account_status'], '');

  if (isDeletedUser(row)) return 'Eliminato / disattivato';
  if (suspendedUntil) return `Sospeso fino a ${formatDate(suspendedUntil)}`;
  if (blockedUntil) return `Bloccato fino a ${formatDate(blockedUntil)}`;
  if (!getProfileCompletion(row).complete) return 'Profilo incompleto';
  if (rawStatus) return rawStatus;

  return 'Attivo';
}

async function tryUpdateById(table: string, id: string, payloads: LooseRow[]) {
  for (const payload of payloads) {
    try {
      // Senza .select() un update filtrato da RLS risponde senza errore ma non modifica nulla.
      const result = await supabase.from(table).update(payload).eq('id', id).select('id');

      if (!result.error && (result.data || []).length > 0) return { ok: true, message: '' };
    } catch {
      // Prova payload successivo.
    }
  }

  return { ok: false, message: 'Aggiornamento non riuscito. Probabile policy Supabase o colonne mancanti.' };
}


async function trySoftDeleteUser(item: UserItem) {
  const realProfileId = String(firstValue(item.raw, ['id']) || item.id).trim();

  if (!realProfileId) {
    return {
      ok: false,
      message: 'ID profilo non disponibile.',
    };
  }

  const result = await supabase
    .from('profiles')
    .update({ is_deleted: true })
    .eq('id', realProfileId)
    .select('id,is_deleted')
    .maybeSingle();

  if (result.error) {
    return {
      ok: false,
      message: result.error.message || 'Errore Supabase durante eliminazione utente.',
    };
  }

  if (result.data?.is_deleted === true) {
    return { ok: true, message: '' };
  }

  return {
    ok: false,
    message: 'La riga è stata trovata, ma is_deleted non è diventato TRUE.',
  };
}

export default function AdminUsersScreen() {
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [genderFilter, setGenderFilter] = useState('tutti');
  const [ageFilter, setAgeFilter] = useState('tutte');
  const [signupStats, setSignupStats] = useState({
    day: 0,
    week: 0,
    month: 0,
  });

  const filteredUsers = useMemo(() => {
    const normalizedSearchQuery = searchQuery.trim().toLowerCase();

    return users.filter((item) => {
      const searchOk =
        !normalizedSearchQuery ||
        item.searchText.includes(normalizedSearchQuery);

      const genderOk =
        genderFilter === 'tutti' ||
        item.gender === genderFilter ||
        (genderFilter === 'non indicato' && (!item.gender || item.gender === 'non indicato'));

      const age = item.age || 0;

      const ageOk =
        ageFilter === 'tutte' ||
        (ageFilter === '18-25' && age >= 18 && age <= 25) ||
        (ageFilter === '26-35' && age >= 26 && age <= 35) ||
        (ageFilter === '36-50' && age >= 36 && age <= 50) ||
        (ageFilter === '51+' && age >= 51);

      return searchOk && genderOk && ageOk;
    });
  }, [ageFilter, genderFilter, searchQuery, users]);

  const loadUsers = useCallback(async () => {
    try {
      // Carica TUTTI i profili a pagine (prima c'era un limite di 250 e i
      // più vecchi non comparivano né in lista né nella ricerca).
      const PAGE_SIZE = 500;
      const profileRows: LooseRow[] = [];

      for (let from = 0; from < 20000; from += PAGE_SIZE) {
        const result = await supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (result.error) {
          throw result.error;
        }

        const page = (result.data || []) as LooseRow[];
        profileRows.push(...page);

        if (page.length < PAGE_SIZE) {
          break;
        }
      }

      const identityResult = await supabase.rpc('master_get_users_identity' as any);
      const emailById = new Map<string, string>();

      if (!identityResult.error && Array.isArray(identityResult.data)) {
        (identityResult.data as LooseRow[]).forEach((identity) => {
          const id = userId(identity);
          const email = firstText(identity, ['email'], '');

          if (id && email) {
            emailById.set(id, email);
          }
        });
      }

      const allRows = profileRows.map((row) => {
        const email = emailById.get(userId(row));
        return email ? { ...row, email } : row;
      });

      const now = new Date();

      const startOfDay = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate()
      );

      const startOfWeek = new Date(startOfDay);
      const dayOfWeek = startOfWeek.getDay();
      const daysFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      startOfWeek.setDate(startOfWeek.getDate() - daysFromMonday);

      const startOfMonth = new Date(
        now.getFullYear(),
        now.getMonth(),
        1
      );

      let dayCount = 0;
      let weekCount = 0;
      let monthCount = 0;

      allRows.forEach((row) => {
        const rawCreatedAt = userCreatedAt(row);
        if (!rawCreatedAt) return;

        const createdAt = new Date(rawCreatedAt);
        if (Number.isNaN(createdAt.getTime())) return;
        if (createdAt.getTime() > now.getTime()) return;

        if (createdAt >= startOfDay) {
          dayCount += 1;
        }

        if (createdAt >= startOfWeek) {
          weekCount += 1;
        }

        if (createdAt >= startOfMonth) {
          monthCount += 1;
        }
      });

      setSignupStats({
        day: dayCount,
        week: weekCount,
        month: monthCount,
      });

      const mapped = allRows
      .filter((row) => !isDeletedUser(row))
      .map((row) => ({
        id: userId(row),
        email: userEmail(row),
        name: userName(row),
        city: firstText(row, ['city', 'citta', 'comune', 'location_city'], 'Città non indicata'),
        searchText: [
          firstText(row, ['nickname', 'username', 'display_name', 'full_name', 'name', 'nome'], ''),
          firstText(row, ['email'], ''),
          firstText(row, ['city', 'citta', 'comune', 'location_city'], ''),
          firstText(row, ['age', 'eta', 'età', 'age_range'], ''),
          firstText(row, ['gender', 'genere', 'sex'], ''),
        ].join(' ').toLowerCase(),
        age: userAge(row),
        gender: userGender(row),
        status: userStatus(row),
        createdAt: userCreatedAt(row),
        raw: row,
      }))
        .filter((item) => Boolean(item.id));

      setUsers(mapped);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Non sono riuscito a caricare gli utenti.';

      setUsers([]);
      Alert.alert('Errore', message);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function start() {
      setLoading(true);

      try {
        await loadUsers();
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    start();

    return () => {
      mounted = false;
    };
  }, [loadUsers]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);

    try {
      await loadUsers();
    } finally {
      setRefreshing(false);
    }
  }, [loadUsers]);

  const suspendUser = useCallback(
    async (item: UserItem) => {
      Alert.alert('Sospendere utente', `Vuoi sospendere ${item.name}?`, [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Sospendi',
          style: 'destructive',
          onPress: async () => {
            try {
              const now = new Date().toISOString();
              const result = await tryUpdateById('profiles', item.id, [
                { status: 'suspended', suspended_at: now },
                { account_status: 'suspended', suspended_at: now },
                { stato: 'sospeso' },
              ]);

              if (!result.ok) {
                Alert.alert('Errore', result.message);
                return;
              }

              Alert.alert('Fatto', 'Utente sospeso.');
              await loadUsers();
            } catch (error: unknown) {
              const message =
                error instanceof Error
                  ? error.message
                  : 'Non è stato possibile sospendere l’utente.';

              Alert.alert('Errore', message);
            }
          },
        },
      ]);
    },
    [loadUsers]
  );

  const blockUserSevenDays = useCallback(
    async (item: UserItem) => {
      const blockedUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      Alert.alert('Bloccare utente', `Vuoi bloccare ${item.name} per una settimana?`, [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Blocca 7 giorni',
          style: 'destructive',
          onPress: async () => {
            try {
              const result = await tryUpdateById('profiles', item.id, [
                { blocked_until: blockedUntil, status: 'blocked' },
                { blocked_until: blockedUntil, account_status: 'blocked' },
                { is_blocked: true, blocked_until: blockedUntil },
                { bloccato_fino: blockedUntil, stato: 'bloccato' },
              ]);

              if (!result.ok) {
                Alert.alert('Errore', result.message);
                return;
              }

              Alert.alert('Fatto', 'Utente bloccato per 7 giorni.');
              await loadUsers();
            } catch (error: unknown) {
              const message =
                error instanceof Error
                  ? error.message
                  : 'Non è stato possibile bloccare l’utente.';

              Alert.alert('Errore', message);
            }
          },
        },
      ]);
    },
    [loadUsers]
  );

  const deleteUser = useCallback(
    async (item: UserItem) => {
      Alert.alert(
        'Disattivare utente',
        `Vuoi eliminare/disattivare ${item.name}?`,
        [
          { text: 'Annulla', style: 'cancel' },
          {
            text: 'Elimina',
            style: 'destructive',
              onPress: async () => {
                try {
                  const result = await trySoftDeleteUser(item);

                  if (result.ok === false) {
                    Alert.alert("Errore", result.message);
                    return;
                  }

                  Alert.alert("Fatto", "Utente disattivato.");
                  setUsers((current) => current.filter((user) => user.id !== item.id));
                  await loadUsers();
                } catch (error: unknown) {
                  const message =
                    error instanceof Error
                      ? error.message
                      : "Non è stato possibile disattivare l’utente.";

                  Alert.alert("Errore", message);
                }
              },
          },
        ]
      );
    },
    [loadUsers]
  );

  return (
    <KeyboardAwareScrollView
      contentContainerStyle={styles.page}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.headerCard}>
        <Text style={styles.kicker}>Area Admin</Text>
        <Text style={styles.title}>Iscritti attivi</Text>
        <Text style={styles.text}>Utenti attivi visibili: {filteredUsers.length}</Text>

        <BajujuBackButton onPress={() => router.push('/admin')} accessibilityLabel="Indietro" style={{ alignSelf: 'flex-start' }} />
      </View>

      <View style={styles.statsCard}>
        <Text style={styles.sectionTitle}>Nuove iscrizioni</Text>

        <View style={styles.statsGrid}>
          <View style={styles.statBox}>
            <Text style={styles.statNumber}>{signupStats.day}</Text>
            <Text style={styles.statLabel}>Oggi</Text>
          </View>

          <View style={styles.statBox}>
            <Text style={styles.statNumber}>{signupStats.week}</Text>
            <Text style={styles.statLabel}>Questa settimana</Text>
          </View>

          <View style={styles.statBox}>
            <Text style={styles.statNumber}>{signupStats.month}</Text>
            <Text style={styles.statLabel}>Questo mese</Text>
          </View>
        </View>
      </View>

      <View style={styles.filtersCard}>
        <Text style={styles.sectionTitle}>Filtri</Text>

        <View style={styles.searchBox}>
          <Text style={styles.searchLabel}>Cerca utente</Text>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Cerca per nome profilo, email o città"
            placeholderTextColor="#8D5E77"
            style={styles.searchInput}
            autoCapitalize="none"
          />
        </View>

        <Text style={styles.filterLabel}>Genere</Text>
        <View style={styles.filterRow}>
          {['tutti', 'maschio', 'femmina', 'preferisco_non_specificarlo', 'non indicato'].map((item) => (
            <Pressable
              key={item}
              style={[styles.filterChip, genderFilter === item && styles.filterChipActive]}
              onPress={() => setGenderFilter(item)}
            >
              <Text style={[styles.filterChipText, genderFilter === item && styles.filterChipTextActive]}>
                {item === 'preferisco_non_specificarlo' ? 'non specificato' : item}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.filterLabel}>Età</Text>
        <View style={styles.filterRow}>
          {['tutte', '18-25', '26-35', '36-50', '51+'].map((item) => (
            <Pressable
              key={item}
              style={[styles.filterChip, ageFilter === item && styles.filterChipActive]}
              onPress={() => setAgeFilter(item)}
            >
              <Text style={[styles.filterChipText, ageFilter === item && styles.filterChipTextActive]}>{item}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {loading ? (
        <View style={styles.card}>
          <ActivityIndicator />
          <Text style={styles.loadingText}>Carico utenti...</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Elenco iscritti attivi</Text>

        {filteredUsers.length === 0 ? (
          <Text style={styles.emptyText}>Nessun utente trovato con questi filtri.</Text>
        ) : (
          filteredUsers.map((item) => (
            <Pressable key={item.id} style={styles.listRow} onPress={() => router.push(`/admin-user-detail?id=${encodeURIComponent(item.id)}`)}>
              <View style={styles.listTextBox}>
                <Text style={styles.listTitle}>{item.name}</Text>
                <Text style={styles.listSubtitle}>{item.email}</Text>
                <Text style={styles.registrationDate}>
                  Iscritto il {item.createdAt ? formatDate(item.createdAt) : 'data non disponibile'}
                </Text>
                <Text style={styles.listSubtitle}>
                  {item.city} · {item.age || 'età n.d.'} · {item.gender} · {item.status}
                </Text>
              </View>
              <Text style={styles.openText}>Apri →</Text>
            </Pressable>
          ))
        )}
      </View>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    marginTop: 10,
    marginBottom: 14,
    padding: 12,
    borderRadius: 18,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#F3C6DC',
    width: '100%',
  },
  searchLabel: {
    marginBottom: 8,
    color: '#4B0C2D',
    fontSize: 13,
    fontFamily: 'FredokaBold',
  },
  searchInput: {
    borderWidth: 1,
    borderColor: '#F3C6DC',
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 13,
    backgroundColor: '#FFF9FC',
    color: '#4a1230',
    fontSize: 15,
    fontFamily: 'FredokaBold',
  },
  page: {
    flexGrow: 1,
    backgroundColor: '#FFF9FC',
    padding: 18,
    paddingBottom: 40,
    gap: 14,
  },
  headerCard: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: '#F3C6DC',
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F3C6DC',
  },
  detailCard: {
    backgroundColor: '#fff3f9',
    borderColor: '#E43F98',
  },
  statsCard: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F3C6DC',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statBox: {
    flexGrow: 1,
    flexBasis: 90,
    minHeight: 92,
    borderRadius: 18,
    backgroundColor: '#FFF0F7',
    borderWidth: 1,
    borderColor: '#F3C6DC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },
  statNumber: {
    color: '#E43F98',
    fontSize: 28,
    fontFamily: 'FredokaBold',
  },
  statLabel: {
    color: '#8D5E77',
    fontSize: 12,
    lineHeight: 16,
    fontFamily: 'FredokaBold',
    textAlign: 'center',
    marginTop: 4,
  },
  filtersCard: {
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F3C6DC',
  },
  kicker: {
    color: '#E43F98',
    fontSize: 14,
    fontFamily: 'FredokaBold',
    marginBottom: 8,
  },
  title: {
    color: '#E43F98',
    fontSize: 29,
    fontFamily: 'FredokaBold',
    marginBottom: 8,
  },
  text: {
    color: '#4B0C2D',
    fontSize: 15,
    lineHeight: 22,
    fontFamily: 'FredokaBold',
    marginBottom: 14,
  },
  backButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFF0F7',
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#F3C6DC',
  },
  backButtonText: {
    color: '#4B0C2D',
    fontSize: 14,
    fontFamily: 'FredokaBold',
  },
  sectionTitle: {
    color: '#4B0C2D',
    fontSize: 21,
    fontFamily: 'FredokaBold',
    marginBottom: 12,
  },
  filterLabel: {
    color: '#4B0C2D',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    marginTop: 8,
    marginBottom: 8,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  filterChip: {
    minHeight: 34,
    backgroundColor: '#FFF9FC',
    borderWidth: 1,
    borderColor: '#F3C6DC',
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: '#E43F98',
    borderColor: '#E43F98',
  },
  filterChipText: {
    color: '#8D5E77',
    fontSize: 12,
    fontFamily: 'FredokaBold',
    textAlign: 'center',
  },
  filterChipTextActive: {
    color: '#ffffff',
  },
  loadingText: {
    color: '#8D5E77',
    fontFamily: 'FredokaBold',
    marginTop: 8,
  },
  emptyText: {
    color: '#8D5E77',
    fontSize: 15,
    lineHeight: 21,
    fontFamily: 'FredokaBold',
    backgroundColor: '#FFF9FC',
    padding: 14,
    borderRadius: 16,
  },
  listRow: {
    backgroundColor: '#FFF9FC',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  listTextBox: {
    flex: 1,
  },
  listTitle: {
    color: '#4B0C2D',
    fontSize: 16,
    fontFamily: 'FredokaBold',
    marginBottom: 4,
  },
  registrationDate: {
    color: '#E43F98',
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'FredokaBold',
    marginBottom: 2,
  },
  listSubtitle: {
    color: '#8D5E77',
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'FredokaBold',
  },
  openText: {
    color: '#E43F98',
    fontFamily: 'FredokaBold',
    fontSize: 13,
  },
  detailRow: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    marginBottom: 8,
  },
  detailLabel: {
    color: '#4B0C2D',
    fontFamily: 'FredokaBold',
    fontSize: 12,
    marginBottom: 4,
  },
  detailValue: {
    color: '#4B0C2D',
    fontFamily: 'FredokaBold',
    fontSize: 14,
    lineHeight: 20,
  },
  actionGrid: {
    gap: 10,
    marginTop: 10,
  },
  warningButton: {
    backgroundColor: '#4B0C2D',
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: 'center',
  },
  dangerButton: {
    backgroundColor: '#b00020',
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#ffffff',
    fontFamily: 'FredokaBold',
    fontSize: 15,
  },
  ghostButton: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E43F98',
  },
  ghostButtonText: {
    color: '#E43F98',
    fontFamily: 'FredokaBold',
    fontSize: 15,
  },
});
