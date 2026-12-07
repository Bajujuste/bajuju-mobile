import { EXPERIENCE_CREATION_CATEGORIES, getExperienceCategoryIcon } from '../../src/constants/experienceCategories';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { useBajujuPhotoPicker } from '../../src/components/useBajujuPhotoPicker';
import {
    ActivityIndicator,
    Alert,
    Image,
    Platform,
    Pressable,
    RefreshControl,
    StyleSheet,
    Switch,
    Text,
    TextInput,
    View,
} from 'react-native';
import { ProfileAdminChatRow } from '../../src/components/admin/AdminPrivateChatEntry';
import { setAdminViewingAsUser, useAdminViewingAsUser } from '../../src/lib/adminViewMode';
import { loadBajujuLocation, LOCATION_COLOR, LOCATION_COLOR_SOFT } from '../../src/lib/bajujuLocations';
import { tidyCityName } from '../../src/utils/cityName';
import { supabase } from '../../src/lib/supabase';
import { BAJUJU_COLORS, BAJUJU_FONTS } from '../../src/theme/bajujuTheme';
import { refreshBajujuNotificationLocation } from '../../src/utils/bajujuNotificationLocation';
import { getProfileCompletion, hasCompleteRequiredProfile } from '../../src/utils/profileCompletion';
import {
  registerForBajujuPushNotifications,
  sendBajujuPushNotification,
} from '../../src/utils/bajujuNotifications';
import { KeyboardAwareScrollView } from '../../src/components/KeyboardAwareScrollView';
import { BajujuActionBar, BajujuButton } from '../../src/components/BajujuActionBar';
import { BajujuBottomNav } from '../../src/components/navigation/BajujuBottomNav';

const bajujuLogo = require('../../assets/brand/bajuju-logo.png');

const LOCATION_OPTIONS = [
  'Bergamo',
  'Milano',
  'Lecco',
  'Monza e Brianza',
  'Verona',
];

const BAJUJU_CREATOR_EMAIL = 'royaleventi@gmail.com';
const BAJUJU_PINK = '#E43F98';

type LooseRow = Record<string, any>;

type ContactItem = {
  id: string;
  table: string;
  raw: LooseRow;
  title: string;
  subtitle: string;
  status: string;
};

type InviteItem = {
  id: string;
  table: string;
  raw: LooseRow;
  title: string;
  subtitle: string;
  status: string;
};

type ActivityItem = {
  id: string;
  title: string;
  subtitle: string;
  raw: LooseRow;
};

const PROFILE_DRAFT_KEY = 'bajuju-profile-draft-v1';

const BIO_MAX = 160;
const INTEREST_OPTIONS = EXPERIENCE_CREATION_CATEGORIES.filter((item) => item !== 'Altro');

const GENDER_OPTIONS = [
  { value: 'maschio', label: 'Uomo' },
  { value: 'femmina', label: 'Donna' },
  { value: 'non_binario', label: 'Non binario' },
];

const PROFILE_TABLE = 'profiles';
const CHEVRON_COLOR = '#B98AA3';
const MOBILE_PROFILE_PAST_ACTIVITY_VISIBILITY_MS = 30 * 24 * 60 * 60 * 1000;

function firstText(row: LooseRow | null | undefined, keys: string[], fallback = '') {
  if (!row) return fallback;
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
    if (typeof value === 'number') return String(value);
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

function firstKey(row: LooseRow | null | undefined, keys: string[], fallback: string) {
  if (!row) return fallback;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(row, key)) return key;
  }
  return fallback;
}

function booleanFromRow(row: LooseRow | null | undefined, keys: string[], fallback = false) {
  const value = firstValue(row, keys);
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.toLowerCase().trim();
    if (['true', '1', 'yes', 'si', 'sì', 'attivo', 'active'].includes(normalized)) return true;
    if (['false', '0', 'no', 'non attivo', 'inactive'].includes(normalized)) return false;
  }
  if (typeof value === 'number') return value === 1;
  return fallback;
}

function formatDate(value: any) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function activityTitle(row: LooseRow) {
  return firstText(row, ['title', 'titolo', 'name', 'nome', 'activity_title'], 'Esperienza Bajuju');
}

function activitySubtitle(row: LooseRow) {
  const city = firstText(row, ['city', 'citta', 'comune', 'location_city', 'province'], '');
  const date = firstText(row, ['start_at', 'starts_at', 'date_time', 'activity_date', 'data_ora', 'date', 'data'], '');
  const formattedDate = date ? formatDate(date) : '';
  return [city, formattedDate].filter(Boolean).join(' · ') || 'Dettagli non disponibili';
}

function normalizeMobileProfileDate(value: any) {
  if (!value) return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }

  if (typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;

    const direct = new Date(trimmed);
    if (!Number.isNaN(direct.getTime())) return direct;

    const italianDate = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2}))?/);
    if (italianDate) {
      const [, day, month, year, hour = '0', minute = '0'] = italianDate;
      const parsed = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
  }

  return null;
}

function getMobileProfileActivityDate(row: LooseRow) {
  const value = firstValue(row, [
    'start_at',
    'starts_at',
    'start_time',
    'event_start_at',
    'activity_start_at',
    'scheduled_at',
    'date_time',
    'activity_date',
    'event_date',
    'data_ora',
    'date',
    'data',
    'day',
    'giorno',
  ]);

  return normalizeMobileProfileDate(value);
}

function isMobileProfileActivityDeleted(row: LooseRow) {
  const deletedValue = firstValue(row, [
    'deleted_at',
    'removed_at',
    'cancelled_at',
    'canceled_at',
    'archived_at',
  ]);

  if (deletedValue) return true;

  if (
    booleanFromRow(
      row,
      [
        'is_deleted',
        'deleted',
        'is_removed',
        'removed',
        'is_cancelled',
        'is_canceled',
        'cancelled',
        'canceled',
        'archived',
        'hidden',
      ],
      false
    )
  ) {
    return true;
  }

  const status = firstText(row, ['status', 'stato', 'state', 'activity_status', 'event_status'], '').toLowerCase().trim();

  return [
    'deleted',
    'eliminato',
    'eliminata',
    'removed',
    'cancellato',
    'cancellata',
    'cancelled',
    'canceled',
    'annullato',
    'annullata',
    'archived',
    'archiviato',
    'archiviata',
    'closed',
    'chiuso',
    'chiusa',
  ].includes(status);
}

function isActivityOrganizedByUser(row: LooseRow, userId: string) {
  const organizerId = firstValue(row, ['creator_id', 'organizer_id', 'created_by', 'user_id', 'profile_id']);
  return organizerId ? String(organizerId) === String(userId) : false;
}

function isActivityVisibleInMobileProfile(row: LooseRow) {
  if (isMobileProfileActivityDeleted(row)) return false;

  const activityDate = getMobileProfileActivityDate(row);
  if (!activityDate) return false;

  const nowTime = Date.now();
  const activityTime = activityDate.getTime();

  if (activityTime >= nowTime) return true;

  return nowTime - activityTime <= MOBILE_PROFILE_PAST_ACTIVITY_VISIBILITY_MS;
}

function sortMobileProfileActivities(rows: LooseRow[]) {
  return rows
    .filter(isActivityVisibleInMobileProfile)
    .sort((a, b) => {
      const dateA = getMobileProfileActivityDate(a)?.getTime() || 0;
      const dateB = getMobileProfileActivityDate(b)?.getTime() || 0;
      return dateA - dateB;
    })
    .slice(0, 20);
}

function contactTitle(row: LooseRow) {
  return firstText(
    row,
    ['from_nickname', 'sender_nickname', 'requester_nickname', 'nickname', 'from_name', 'sender_name'],
    'Richiesta contatto'
  );
}

async function blockedUserIdsForCurrentUser(currentUserId: string) {
  const [blockedByMeResult, blockedMeResult] = await Promise.all([
    supabase
      .from('user_blocks')
      .select('blocked_id')
      .eq('blocker_id', currentUserId),
    supabase
      .from('user_blocks')
      .select('blocker_id')
      .eq('blocked_id', currentUserId),
  ]);

  if (blockedByMeResult.error) {
    throw blockedByMeResult.error;
  }

  if (blockedMeResult.error) {
    throw blockedMeResult.error;
  }

  const blockedIds = new Set<string>();

  (blockedByMeResult.data || []).forEach((row: any) => {
    if (row.blocked_id) blockedIds.add(String(row.blocked_id));
  });

  (blockedMeResult.data || []).forEach((row: any) => {
    if (row.blocker_id) blockedIds.add(String(row.blocker_id));
  });

  return blockedIds;
}

function contactOtherUserId(row: LooseRow) {
  return String(
    firstValue(row, ['requester_id', 'from_user_id', 'sender_id', 'created_by', 'creator_id', 'user_id']) || ''
  ).trim();
}

function inviteOtherUserId(row: LooseRow) {
  return String(
    firstValue(row, ['requester_id', 'from_user_id', 'sender_id', 'created_by', 'creator_id', 'user_id', 'inviter_id']) || ''
  ).trim();
}

function inviteTitle(row: LooseRow) {
  return firstText(row, ['activity_title', 'title', 'titolo', 'name', 'nome'], 'Invito a uscire');
}

function getRowId(row: LooseRow) {
  const id = firstValue(row, ['id', 'request_id', 'invite_id']);

  if (id) {
    return String(id);
  }

  return [
    firstValue(row, ['user_id', 'requester_id', 'sender_id']),
    firstValue(row, ['activity_id', 'flash_id']),
    firstValue(row, ['created_at']),
  ]
    .map((value) => String(value || ''))
    .join('-');
}

async function tryReadOneProfile(userId: string) {
  const byId = await supabase.from(PROFILE_TABLE).select('*').eq('id', userId).maybeSingle();
  if (!byId.error && byId.data) return byId.data as LooseRow;

  return null;
}

async function safeSelectRows(table: string, userColumns: string[], userId: string, maxRows = 10) {
  for (const column of userColumns) {
    try {
      let result = await supabase
        .from(table)
        .select('*')
        .eq(column, userId)
        .order('created_at', { ascending: false })
        .limit(maxRows);

      if (result.error) {
        result = await supabase
          .from(table)
          .select('*')
          .eq(column, userId)
          .limit(maxRows);
      }

      if (!result.error && Array.isArray(result.data)) {
        return { table, rows: result.data as LooseRow[] };
      }
    } catch {
      // Prova la combinazione successiva senza bloccare il profilo.
    }
  }

  return { table, rows: [] as LooseRow[] };
}

async function safeUpdateStatus(table: string, id: string, status: string) {
  const attempts = [
    { status },
    { stato: status },
    { request_status: status },
  ];

  for (const payload of attempts) {
    try {
      const result = await supabase
        .from(table)
        .update(payload)
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (!result.error && result.data) return true;
    } catch {
      // Prova il prossimo nome campo.
    }
  }

  return false;
}

export default function ProfileScreen() {
  const { pickPhoto, photoPickerModal } = useBajujuPhotoPicker();
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string }>();
  const scrollRef = useRef<any>(null);
  const [flashInvitesOffsetY, setFlashInvitesOffsetY] = useState<number | null>(null);
  const [dateInvitesOffsetY, setDateInvitesOffsetY] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState<LooseRow | null>(null);
  const [profile, setProfile] = useState<LooseRow | null>(null);
  // null = non è una Location; '' = Location senza pagina del locale; altrimenti il nome del locale.
  const [myLocationName, setMyLocationName] = useState<string | null>(null);
  // Per chi non è Location: null = nessuna richiesta, altrimenti stato della richiesta "Diventa Location".
  const [myLocationRequest, setMyLocationRequest] = useState<'pending' | 'rejected' | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const cleanUserEmail = (user?.email || '').trim().toLowerCase();
  const isCreatorApp = cleanUserEmail === BAJUJU_CREATOR_EMAIL;
  // Admin vero (serve per mostrare l'interruttore anche quando sta guardando da utente).
  const isRealAdminOrCreator = isAdmin || isCreatorApp;
  const viewingAsUser = useAdminViewingAsUser();
  const isAdminOrCreator = isRealAdminOrCreator && !viewingAsUser;

  const [profileName, setProfileName] = useState('');
  const [province, setProvince] = useState('');
  const [homeCity, setHomeCity] = useState('');
  // Facoltativi: due parole su di sé e fino a 5 interessi, visibili nel profilo pubblico.
  const [bio, setBio] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  // Iscrizione a passi (1 di 3, 2 di 3, 3 di 3, poi "Registrazione completata").
  // 0 = pagina profilo normale. Parte solo se il profilo è incompleto al primo caricamento.
  const [wizardStep, setWizardStep] = useState(0);
  const wizardStartedRef = useRef(false);
  const wizardScrollRef = useRef<any>(null);
  const [ageRange, setAgeRange] = useState('');
  const [gender, setGender] = useState('');
  const [directContactsEnabled, setDirectContactsEnabled] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [chatNotificationsEnabled, setChatNotificationsEnabled] = useState(true);
  const [photoLoadError, setPhotoLoadError] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [contactRequests, setContactRequests] = useState<ContactItem[]>([]);
  const [flashInvites, setFlashInvites] = useState<ContactItem[]>([]);
  const [invites, setInvites] = useState<InviteItem[]>([]);
  const [organizedActivities, setOrganizedActivities] = useState<ActivityItem[]>([]);
  const [, setParticipatedActivities] = useState<ActivityItem[]>([]);

  const name = useMemo(() => {
    return firstText(profile, ['nickname', 'username', 'display_name', 'full_name', 'name', 'nome'], user?.email || 'Profilo Bajuju');
  }, [profile, user]);

  // Il nome utente si può cambiare: il database rifiuta solo i nomi già usati da altri.
  const savedProfileName = firstText(profile, ['nickname', 'username', 'display_name', 'full_name', 'name', 'nome'], '');

  const photoUrl = useMemo(() => {
    return firstText(profile, ['avatar_url', 'photo_url', 'profile_photo_url', 'profile_image_url', 'image_url', 'foto'], '');
  }, [profile]);

  const shouldShowProfilePhoto = Boolean(photoUrl) && !photoLoadError;
  const profileCompletion = useMemo(() => getProfileCompletion(profile), [profile]);
  const profileComplete = profileCompletion.complete;
  // Avviso "vecchie fasce d'età" solo per chi aveva già tutto il resto (non per i nuovi iscritti).
  const preciseAgeRequired =
    profileCompletion.missing.length === 1 && profileCompletion.missing[0] === 'età';
  const imageBlockOffsetY = useRef(0);

  // Cosa manca ancora, calcolato da quello che l'utente ha scritto (anche se non ancora salvato).
  const missingNow = useMemo(() => {
    const missing: string[] = [];
    const numericAge = Number(ageRange.trim());
    if (!homeCity.trim()) missing.push('di dove sei');
    if (!Number.isInteger(numericAge) || numericAge < 18 || numericAge > 80) missing.push('l’età');
    if (!GENDER_OPTIONS.some((option) => option.value === gender)) missing.push('il genere');
    if (interests.length === 0) missing.push('a quali eventi parteciperesti');
    if (!photoUrl) missing.push('l’immagine profilo');
    return missing;
  }, [ageRange, gender, homeCity, interests.length, photoUrl]);

  useEffect(() => {
    if (loading || wizardStartedRef.current) return;
    wizardStartedRef.current = true;
    if (!profileComplete) setWizardStep(1);
  }, [loading, profileComplete]);

  // Finché il profilo non è completo teniamo una bozza di quello che l'utente scrive:
  // caricare la foto, aprire un'altra pagina o aggiornare ricaricano il profilo dal database
  // e prima cancellavano città, età e genere non ancora salvati.
  useEffect(() => {
    if (loading || !user?.id || profileComplete) return;
    const draft = {
      homeCity,
      ageRange,
      gender,
      interests,
      profileName: savedProfileName ? '' : profileName,
    };
    AsyncStorage.setItem(`${PROFILE_DRAFT_KEY}:${user.id}`, JSON.stringify(draft)).catch(() => {});
  }, [ageRange, gender, homeCity, interests, loading, profileComplete, profileName, savedProfileName, user?.id]);

  const profileIdField = useMemo(() => {
    return 'id';
  }, []);

  const profileIdValue = useMemo(() => {
    return profile?.id || user?.id;
  }, [profile, user]);
  useEffect(() => {
    if (params.section !== "flash-invites" || flashInvitesOffsetY === null || loading) return;

    const timeout = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, flashInvitesOffsetY - 12), animated: true });
    }, 100);

    return () => clearTimeout(timeout);
  }, [flashInvitesOffsetY, loading, params.section]);
  useEffect(() => {
    if (params.section !== "date-invites" || dateInvitesOffsetY === null || loading) return;

    const timeout = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, dateInvitesOffsetY - 12), animated: true });
    }, 100);

    return () => clearTimeout(timeout);
  }, [dateInvitesOffsetY, loading, params.section]);

  // Solo profiles.is_admin è affidabile: è protetto dal trigger protect_admin_managed_profile_fields.
  // user_metadata e colonne come role/master possono essere modificati dall'utente stesso.
  const checkAdmin = useCallback(async (currentProfile: LooseRow | null) => {
    if (currentProfile?.is_admin === true) return true;

    try {
      const result = await supabase.rpc('is_current_user_admin' as any);
      return !result.error && result.data === true;
    } catch {
      return false;
    }
  }, []);

  const loadContactRequests = useCallback(async (userId: string) => {
    const blockedIds = await blockedUserIdsForCurrentUser(userId);
    const tables = ['direct_contact_requests'];
    const columns = ['receiver_id'];
    const collected: ContactItem[] = [];

    for (const table of tables) {
      const result = await safeSelectRows(table, columns, userId, 20);
      const mapped = result.rows
        .filter((row) => {
          const status = firstText(row, ['status', 'stato', 'request_status'], 'pending').toLowerCase();
          const otherUserId = contactOtherUserId(row);
          const isFlashInvite =
            result.table === 'direct_contact_requests' &&
            (firstText(row, ['contact_type', 'type'], '').toLowerCase() === 'flash_invite' || firstText(row, ['message'], '').toLowerCase().includes('bajuju flash'));

          if (blockedIds.has(otherUserId)) return false;
          if (['archived', 'archiviato', 'archiviata', 'deleted', 'eliminato', 'eliminata'].includes(status)) return false;

          if (isFlashInvite) {
            return ['pending', 'in_attesa', 'attesa', 'new', 'nuova', 'accepted', 'rejected', 'declined'].includes(status);
          }

          return ['pending', 'in_attesa', 'attesa', 'new', 'nuova'].includes(status);
        })
        .map((row) => ({
          id: getRowId(row),
          table: result.table,
          raw: row,
          title:
            result.table === 'direct_contact_requests'
              ? (firstText(row, ['contact_type', 'type'], '').toLowerCase() === 'flash_invite' || firstText(row, ['message'], '').toLowerCase().includes('bajuju flash'))
                ? 'Invito Bajuju Flash'
                : 'Invito a uscire'
              : contactTitle(row),
          subtitle: firstText(
            row,
            ['message', 'messaggio', 'note'],
            result.table === 'direct_contact_requests'
              ? 'Una persona ti ha invitato perché ti sei reso disponibile su Bajuju Flash.'
              : 'Una persona conosciuta in una esperienza Bajuju vuole restare in contatto con te.'
          ),
          status: firstText(row, ['status', 'stato', 'request_status'], 'pending'),
        }));
      collected.push(...mapped);
    }

    const unique = new Map<string, ContactItem>();
    for (const item of collected) unique.set(`${item.table}-${item.id}`, item);

    const allContactItems = Array.from(unique.values());
    const flashItems = allContactItems.filter(
      (item) =>
        item.table === 'direct_contact_requests' &&
        (firstText(item.raw, ['contact_type', 'type'], '').toLowerCase() === 'flash_invite' || firstText(item.raw, ['message'], '').toLowerCase().includes('bajuju flash'))
    );

    const regularItems = allContactItems.filter(
      (item) =>
        !(
          item.table === 'direct_contact_requests' &&
          (['flash_invite', 'experience_invite'].includes(firstText(item.raw, ['contact_type', 'type'], '').toLowerCase()) || firstText(item.raw, ['message'], '').toLowerCase().includes('bajuju flash'))
        )
    );

    setFlashInvites(flashItems);
    setContactRequests(regularItems);
  }, []);

  const loadInvites = useCallback(async (userId: string) => {
    const blockedIds = await blockedUserIdsForCurrentUser(userId);
    const tables = ['direct_contact_requests'];
    const columns = ['receiver_id'];
    const collected: InviteItem[] = [];

    for (const table of tables) {
      const result = await safeSelectRows(table, columns, userId, 20);
      const mapped = result.rows
        .filter((row) => {
          const status = firstText(row, ['status', 'stato', 'invite_status'], 'pending').toLowerCase();
          const otherUserId = inviteOtherUserId(row);
          if (result.table === 'direct_contact_requests' && firstText(row, ['contact_type', 'type'], '').toLowerCase() !== 'experience_invite') return false;
          return ['pending', 'in_attesa', 'attesa', 'invited', 'new', 'nuova'].includes(status) && !blockedIds.has(otherUserId);
        })
        .map((row) => ({
          id: getRowId(row),
          table: result.table,
          raw: row,
          title: inviteTitle(row),
          subtitle: firstText(row, ['message', 'messaggio', 'note'], 'Vorrebbe invitarti a uscire fuori dall’esperienza.'),
          status: firstText(row, ['status', 'stato', 'invite_status'], 'pending'),
        }));
      collected.push(...mapped);
    }

    const unique = new Map<string, InviteItem>();
    for (const item of collected) unique.set(`${item.table}-${item.id}`, item);
    setInvites(Array.from(unique.values()));
  }, []);

  const loadActivities = useCallback(async (userId: string) => {
    const organizerColumns = ['creator_id', 'organizer_id', 'created_by', 'user_id', 'profile_id'];
    let organizedRows: LooseRow[] = [];

    for (const column of organizerColumns) {
      try {
        const result = await supabase
          .from('activities')
          .select('*')
          .eq(column, userId)
          .neq('is_flash', true)
          .is('deleted_at', null)
          .limit(80);

        if (!result.error && Array.isArray(result.data)) {
          organizedRows = result.data as LooseRow[];
          break;
        }
      } catch {
        // Prova il prossimo campo.
      }
    }

    const visibleOrganizedRows = sortMobileProfileActivities(organizedRows);

    setOrganizedActivities(
      visibleOrganizedRows.map((row) => ({
        id: String(
          firstValue(row, ['id', 'activity_id']) ||
            [activityTitle(row), activitySubtitle(row)]
              .map((value) => String(value || ''))
              .join('-')
        ),
        title: activityTitle(row),
        subtitle: activitySubtitle(row),
        raw: row,
      }))
    );

    const participantTables = ['activity_participants'];
    const participantColumns = ['user_id'];
    let participationRows: LooseRow[] = [];

    for (const table of participantTables) {
      const result = await safeSelectRows(table, participantColumns, userId, 80);
      if (result.rows.length > 0) {
        participationRows = result.rows;
        break;
      }
    }

    const activityIds = Array.from(
      new Set(
        participationRows
          .filter((row) => {
            const status = firstText(row, ['status', 'stato', 'participant_status'], '').toLowerCase().trim();
            return ![
              'rejected',
              'rifiutato',
              'declined',
              'annullato',
              'annullata',
              'deleted',
              'eliminato',
              'eliminata',
              'removed',
              'cancellato',
              'cancellata',
            ].includes(status);
          })
          .map((row) => firstValue(row, ['activity_id', 'event_id', 'experience_id']))
          .filter(Boolean)
          .map(String)
      )
    );

    if (activityIds.length === 0) {
      setParticipatedActivities([]);
      return;
    }

    try {
      const result = await supabase
        .from('activities')
        .select('*')
        .in('id', activityIds)
        .neq('is_flash', true)
        .is('deleted_at', null)
        .limit(80);

      if (!result.error && Array.isArray(result.data)) {
        const visibleParticipatedRows = sortMobileProfileActivities(result.data as LooseRow[]).filter(
          (row) => !isActivityOrganizedByUser(row, userId)
        );

        setParticipatedActivities(
          visibleParticipatedRows.map((row) => ({
            id: String(
              firstValue(row, ['id', 'activity_id']) ||
                [activityTitle(row), activitySubtitle(row)]
                  .map((value) => String(value || ''))
                  .join('-')
            ),
            title: activityTitle(row),
            subtitle: activitySubtitle(row),
            raw: row,
          }))
        );
        return;
      }
    } catch {
      // Se activities non risponde, non mostro partecipazioni grezze.
    }

    setParticipatedActivities([]);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);

    try {
      const authResult = await supabase.auth.getUser();
      const currentUser = authResult.data.user as LooseRow | null;

      if (!currentUser) {
        setUser(null);
        setProfile(null);
        setLoading(false);
        Alert.alert('Accesso richiesto', 'Devi fare login per vedere il profilo.');
        router.replace('/');
        return;
      }

      setUser(currentUser);

      const currentProfile = await tryReadOneProfile(String(currentUser.id));
      setProfile(currentProfile);
      setPhotoLoadError(false);
      const myLocation = await loadBajujuLocation(String(currentUser.id)).catch(() => null);
      if (currentProfile?.is_location_organizer === true) {
        setMyLocationName(myLocation?.name || '');
        setMyLocationRequest(null);
      } else {
        setMyLocationName(null);
        setMyLocationRequest(
          myLocation?.requestStatus === 'pending' || myLocation?.requestStatus === 'rejected'
            ? myLocation.requestStatus
            : null
        );
      }

      setProfileName(firstText(currentProfile, ['nickname', 'username', 'display_name', 'full_name', 'name', 'nome'], ''));
      const loadedProvince = firstText(currentProfile, ['province', 'provincia', 'location_province', 'preferred_province'], '');

      setProvince(loadedProvince);
      setHomeCity(
        firstText(
          currentProfile,
          ['city', 'citta', 'comune', 'location_city'],
          ''
        ).slice(0, 25)
      );
      setBio(typeof currentProfile?.bio === 'string' ? currentProfile.bio.slice(0, BIO_MAX) : '');
      setInterests(Array.isArray(currentProfile?.interests)
        ? (currentProfile.interests as unknown[]).map(String).filter((item) => INTEREST_OPTIONS.includes(item))
        : []);
      const loadedAgeText = firstText(currentProfile, ['age', 'eta', 'età', 'user_age', 'age_range', 'fascia_eta', 'age_band', 'eta_range'], '');
      const loadedAgeNumber = Number(loadedAgeText);
      setAgeRange(
        Number.isInteger(loadedAgeNumber) && loadedAgeNumber >= 18 && loadedAgeNumber <= 80
          ? String(loadedAgeNumber)
          : ''
      );
      setGender(firstText(currentProfile, ['gender', 'genere', 'sex'], ''));
      setDirectContactsEnabled(
        booleanFromRow(
          currentProfile,
          ['allow_direct_contacts', 'direct_contacts_enabled', 'receive_direct_contacts', 'ricevi_contatti_diretti'],
          true
        )
      );

      setNotificationsEnabled(false);

      try {
        const notificationPreferencesResult = await supabase
          .from('notification_preferences')
          .select('enabled, notify_chat_messages, preferred_province')
          .eq('user_id', String(currentUser.id))
          .maybeSingle();

        if (!notificationPreferencesResult.error && notificationPreferencesResult.data) {
          setNotificationsEnabled(notificationPreferencesResult.data.enabled === true);

          if (Platform.OS !== 'web') {
            setChatNotificationsEnabled(
              notificationPreferencesResult.data.notify_chat_messages !== false
            );
          }

          const preferredProvince = notificationPreferencesResult.data.preferred_province;
          if (
            !loadedProvince &&
            typeof preferredProvince === 'string' &&
            preferredProvince.trim()
          ) {
            setProvince(preferredProvince.trim());
          }
        }
      } catch {
        // Se la tabella non è disponibile, manteniamo il valore predefinito.
      }

      if (!hasCompleteRequiredProfile(currentProfile)) {
        try {
          const rawDraft = await AsyncStorage.getItem(`${PROFILE_DRAFT_KEY}:${currentUser.id}`);
          const draft = rawDraft ? JSON.parse(rawDraft) : null;
          if (draft && typeof draft === 'object') {
            if (typeof draft.homeCity === 'string' && draft.homeCity.trim()) setHomeCity(draft.homeCity.slice(0, 25));
            if (typeof draft.ageRange === 'string' && draft.ageRange.trim()) setAgeRange(draft.ageRange.slice(0, 2));
            if (typeof draft.gender === 'string' && draft.gender.trim()) setGender(draft.gender);
            if (Array.isArray(draft.interests)) {
              const draftInterests = (draft.interests as unknown[]).map(String).filter((item) => INTEREST_OPTIONS.includes(item));
              if (draftInterests.length > 0) setInterests(draftInterests);
            }
            const savedName = firstText(currentProfile, ['nickname', 'username', 'display_name', 'full_name', 'name', 'nome'], '');
            if (!savedName && typeof draft.profileName === 'string' && draft.profileName.trim()) {
              setProfileName(draft.profileName);
            }
          }
        } catch {
          // Bozza non leggibile: restano i dati del database.
        }
      }

      const admin = await checkAdmin(currentProfile);
      setIsAdmin(admin);

      await Promise.all([
        loadContactRequests(String(currentUser.id)),
        loadInvites(String(currentUser.id)),
        loadActivities(String(currentUser.id)),
      ]);
    } catch (error: unknown) {
      console.log('Errore salvataggio profilo:', error);

      const message =
        error instanceof Error
          ? error.message
          : "Errore imprevisto durante il caricamento del profilo.";

      Alert.alert("Errore profilo", message);
    } finally {
      setLoading(false);
    }
  }, [checkAdmin, loadActivities, loadContactRequests, loadInvites, router]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  }, [loadAll]);

  const uploadProfilePhoto = useCallback(async () => {
    if (!user) {
      Alert.alert('Accesso richiesto', 'Devi fare login per caricare l’immagine profilo.');
      return;
    }

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert('Permesso necessario', 'Per scegliere l’immagine profilo devi autorizzare l’accesso alle immagini.');
        return;
      }

      const picked = await pickPhoto({ aspect: [1, 1], quality: 0.78 });
      if (!picked) return;

      setUploadingPhoto(true);

      const asset = picked;
      const response = await fetch(asset.uri);
      const arrayBuffer = await response.arrayBuffer();

      const extensionFromUri = asset.uri.split('.').pop()?.split('?')[0]?.toLowerCase();
      const extension = extensionFromUri && extensionFromUri.length <= 5 ? extensionFromUri : 'jpg';
      const contentType = extension === 'png' ? 'image/png' : 'image/jpeg';
      const filePath = `${user.id}/profile-${Date.now()}.${extension}`;

      const uploadResult = await supabase.storage
        .from('avatars')
        .upload(filePath, arrayBuffer, {
          contentType,
          upsert: true,
        });

      if (uploadResult.error) {
        throw uploadResult.error;
      }

      const publicUrlResult = supabase.storage.from('avatars').getPublicUrl(filePath);
      const publicUrl = publicUrlResult.data.publicUrl;

      if (!publicUrl) {
        throw new Error('URL foto non disponibile.');
      }

      const photoField = firstKey(
        profile,
        ['avatar_url', 'photo_url', 'profile_photo_url', 'profile_image_url', 'image_url', 'foto'],
        'avatar_url'
      );

      const payload: LooseRow = {
        [photoField]: publicUrl,
        avatar_url: publicUrl,
      };

      if (profile && Object.prototype.hasOwnProperty.call(profile, 'updated_at')) {
        payload.updated_at = new Date().toISOString();
      }

      if (profile) {
        const updateResult = await supabase
          .from(PROFILE_TABLE)
          .update(payload)
          .eq(profileIdField, profileIdValue);

        if (updateResult.error) throw updateResult.error;
      } else {
        const insertPayload: LooseRow = {
          id: user.id,
          email: user.email,
          ...payload,
        };

        const upsertResult = await supabase.from(PROFILE_TABLE).upsert(insertPayload);
        if (upsertResult.error) throw upsertResult.error;
      }

      setPhotoLoadError(false);
      Alert.alert('Immagine aggiornata', 'L’immagine profilo è stata caricata correttamente.');
      await loadAll();
    } catch (error: unknown) {
      console.log('Errore salvataggio profilo:', error);

      const message =
        error instanceof Error
          ? error.message
          : 'Non sono riuscito a caricare la foto. Controlla che in Supabase esista il bucket Storage chiamato avatars.';

      Alert.alert('Errore immagine profilo', message);
    } finally {
      setUploadingPhoto(false);
    }
  }, [loadAll, pickPhoto, profile, profileIdField, profileIdValue, user]);

  // wizardStep: passo dell'iscrizione a passi che si sta salvando (1, 2 o 3).
  // Senza wizardStep è il salvataggio normale della pagina profilo.
  const saveProfile = useCallback(async (wizardStepToSave?: number): Promise<boolean> => {
    if (!user) return false;
    const inWizard = typeof wizardStepToSave === 'number' && wizardStepToSave > 0;

    const cleanProvince = province.trim();
    const cleanHomeCity = tidyCityName(homeCity).slice(0, 25);
    const cleanAge = ageRange.trim();
    const cleanProfileName = profileName.trim();

    if (cleanProfileName.length < 3) {
      Alert.alert('Nome non valido', 'Il nome utente deve contenere almeno 3 caratteri.');
      return false;
    }

    if (!cleanHomeCity) {
      Alert.alert('Dato obbligatorio', 'Inserisci da dove vieni.');
      return false;
    }

    if (!cleanAge) {
      Alert.alert('Dati mancanti', 'Inserisci la tua età.');
      return false;
    }

    const numericAge = Number(cleanAge);

    if (!Number.isInteger(numericAge) || numericAge < 18 || numericAge > 80) {
      Alert.alert('Età non valida', 'Inserisci la tua età precisa, da 18 a 80 anni.');
      return false;
    }

    if (!['maschio', 'femmina', 'non_binario'].includes(gender)) {
      Alert.alert('Sesso obbligatorio', 'Seleziona Uomo, Donna oppure Non binario.');
      return false;
    }

    // Obbligatoria per chi completa il profilo adesso (nuovi iscritti), dal passo 2.
    const requireInterests = inWizard ? (wizardStepToSave ?? 0) >= 2 : !profileComplete;
    if (requireInterests && interests.length === 0) {
      Alert.alert('Manca una risposta', 'Scegli almeno un tipo di evento a cui parteciperesti.');
      return false;
    }

    if (inWizard && (wizardStepToSave ?? 0) >= 3 && !photoUrl) {
      Alert.alert('Manca l’immagine profilo', 'Carica un’immagine profilo per finire l’iscrizione.');
      return false;
    }

    setSaving(true);

    const provinceField = firstKey(profile, ['province', 'provincia', 'location_province'], 'province');
    const cityField = firstKey(profile, ['city', 'citta', 'comune', 'location_city'], 'city');
    const ageField = firstKey(profile, ['age', 'eta', 'età', 'user_age', 'age_range', 'fascia_eta', 'age_band', 'eta_range'], 'age');
    const genderField = firstKey(profile, ['gender', 'genere', 'sex'], 'gender');
    const nameField = firstKey(
      profile,
      ['nickname', 'username', 'display_name', 'full_name', 'name', 'nome'],
      'username'
    );
    const directContactsField = firstKey(
      profile,
      ['allow_direct_contacts', 'direct_contacts_enabled', 'receive_direct_contacts', 'ricevi_contatti_diretti'],
      'allow_direct_contacts'
    );

    const payload: LooseRow = {
      [nameField]: cleanProfileName,
      [ageField]: numericAge,
      age: numericAge,
      age_range: String(numericAge),
      [genderField]: gender,
      allow_direct_contacts: directContactsEnabled,
      bio: bio.trim().slice(0, BIO_MAX) || null,
      interests,
    };

    payload[provinceField] = cleanProvince;
    payload[cityField] = cleanHomeCity;

    if (profile && Object.prototype.hasOwnProperty.call(profile, directContactsField)) {
      payload[directContactsField] = directContactsEnabled;
    }

    if (profile && Object.prototype.hasOwnProperty.call(profile, 'updated_at')) {
      payload.updated_at = new Date().toISOString();
    }

    try {
      if (profile) {
        const updateResult = await supabase.from(PROFILE_TABLE).update(payload).eq(profileIdField, profileIdValue);
        if (updateResult.error) throw updateResult.error;
      } else {
        const insertPayload: LooseRow = {
          id: user.id,
          email: user.email,
          ...payload,
        };
        const upsertResult = await supabase.from(PROFILE_TABLE).upsert(insertPayload);
        if (upsertResult.error) throw upsertResult.error;
      }

      // Nei primi passi dell'iscrizione salviamo solo i dati: notifiche e push alla fine.
      if (inWizard && (wizardStepToSave ?? 0) < 3) {
        await AsyncStorage.removeItem(`${PROFILE_DRAFT_KEY}:${user.id}`).catch(() => {});
        await loadAll();
        return true;
      }

      const notificationChoiceKey = `bajuju-notification-choice-v2:${user.id}`;

      const preferencesResult = await supabase
        .from('notification_preferences')
        .upsert(
          {
            user_id: user.id,
            enabled: notificationsEnabled,
            ...(Platform.OS !== 'web'
              ? { notify_chat_messages: chatNotificationsEnabled }
              : {}),
            preferred_province: cleanProvince,
            updated_at: new Date().toISOString(),
          },
          {
            onConflict: 'user_id',
          }
        );

      if (preferencesResult.error) {
        console.warn('Preferenze notifiche non salvate.', preferencesResult.error);
        Alert.alert(
          'Notifiche non salvate',
          'Il profilo è stato aggiornato, ma non sono riuscito a salvare la preferenza notifiche.'
        );
      } else {
        try {
          await AsyncStorage.setItem(
            notificationChoiceKey,
            notificationsEnabled ? 'accepted' : 'declined'
          );
        } catch (error) {
          console.log('Scelta notifiche locale non aggiornata.', error);
        }

        if (notificationsEnabled) {
          try {
            const notificationResult =
              await registerForBajujuPushNotifications(String(user.id));

            if (!notificationResult.ok) {
              Alert.alert(
                'Notifiche salvate',
                notificationResult.reason ||
                  'La preferenza è attiva, ma la registrazione push del dispositivo non è ancora riuscita.'
              );
            }
          } catch (error) {
            console.log('Registrazione push non completata.', error);
          }

          try {
            const locationResult = await refreshBajujuNotificationLocation(String(user.id));
            if (!locationResult.ok) {
              console.log('Posizione notifiche non aggiornata:', locationResult.reason);
            }
          } catch (error) {
            console.log('Posizione notifiche non aggiornata.', error);
          }
        }
      }

      await AsyncStorage.removeItem(`${PROFILE_DRAFT_KEY}:${user.id}`).catch(() => {});
      await loadAll();

      if (inWizard) return true;

      // Città, età e genere sono salvati anche senza immagine: manca solo quella.
      if (!photoUrl) {
        scrollRef.current?.scrollTo({ y: Math.max(0, imageBlockOffsetY.current - 12), animated: true });
        Alert.alert(
          'Manca solo l’immagine profilo',
          'I tuoi dati sono salvati. Carica un’immagine profilo per entrare in Bajuju.'
        );
        return true;
      }

      router.replace('/home');
      return true;
    } catch (error: unknown) {
      console.log('Errore salvataggio profilo:', error);

      const rawError = error as { code?: string; message?: string } | null;
      const nameTaken =
        rawError?.code === '23505' || String(rawError?.message || '').includes('profiles_nickname_unique');

      if (nameTaken) {
        Alert.alert('Nome già usato', 'Questo nome utente è già usato da un’altra persona. Scegline un altro.');
        return false;
      }

      const message =
        error instanceof Error
          ? error.message
          : String(rawError?.message || 'Non sono riuscito a salvare il profilo.');

      Alert.alert('Errore salvataggio', message);
      return false;
    } finally {
      setSaving(false);
    }
  }, [ageRange, bio, chatNotificationsEnabled, directContactsEnabled, gender, homeCity, interests, loadAll, notificationsEnabled, photoUrl, profile, profileComplete, profileIdField, profileIdValue, profileName, province, user]);

  const answerItemUnlocked = useCallback(
    async (item: ContactItem | InviteItem, status: 'accepted' | 'rejected') => {
      const ok = await safeUpdateStatus(item.table, item.id, status);
      if (!ok) {
        Alert.alert('Errore', 'Non sono riuscito ad aggiornare questa richiesta.');
        return;
      }

      if (status === 'accepted') {
        const updatedResult = await supabase.from(item.table).select('*').eq('id', item.id).maybeSingle();

        if (updatedResult.error) {
          Alert.alert('Errore', 'La richiesta è stata aggiornata, ma non sono riuscito a rileggerne i dettagli.');
          await loadAll();
          return;
        }

        const row = updatedResult.data || {};
        const targetUserId = String(
          firstValue(row, ['requester_id', 'from_user_id', 'sender_id', 'created_by', 'creator_id', 'user_id']) || ''
        );
        const flashActivityId = String(firstValue(row, ['activity_id', 'event_id', 'experience_id', 'flash_id']) || '').trim();
        const isFlashInvite =
          item.table === 'direct_contact_requests' &&
          (firstText(row, ['contact_type', 'type'], '').toLowerCase() === 'flash_invite' || firstText(row, ['message'], '').toLowerCase().includes('bajuju flash'));

        if (isFlashInvite && flashActivityId && user?.id) {
          const existingParticipantResult = await supabase
            .from('activity_participants')
            .select('id')
            .eq('activity_id', flashActivityId)
            .eq('user_id', user.id)
            .limit(1);

          if (existingParticipantResult.error) {
            Alert.alert(
              'Invito accettato',
              'Invito accettato, ma non sono riuscito a verificare la tua partecipazione al Flash.'
            );
            await loadAll();
            return;
          }

          if (!existingParticipantResult.data || existingParticipantResult.data.length === 0) {
            const participantResult = await supabase.from('activity_participants').insert({
              activity_id: flashActivityId,
              user_id: user.id,
              status: 'partecipo',
            });

            if (participantResult.error) {
              Alert.alert('Invito accettato', 'Invito accettato, ma non sono riuscito ad aggiungerti automaticamente al Flash.');
              return;
            }
          }
        }

        if (targetUserId && targetUserId !== user?.id) {
          await sendBajujuPushNotification({
            type: 'contact_accepted',
            targetUserId,
            requestId: item.id,
          }).catch((error) => {
            console.log('Errore notifica contatto accettato.');
          });
        }
        if (isFlashInvite && flashActivityId) {
          await loadAll();
          router.push({ pathname: "/flash-detail", params: { id: flashActivityId } });
          return;
        }
      }

      await loadAll();
    },
    [loadAll, router, user?.id]
  );

  // Lock sincrono contro il doppio tap su Accetta/Rifiuta: senza, la seconda chiamata parte prima
  // che la prima finisca, con doppio inserimento tra i partecipanti e doppia notifica.
  const answeringItemIdsRef = useRef<Set<string>>(new Set());
  const answerItem = useCallback(
    async (item: ContactItem | InviteItem, status: 'accepted' | 'rejected') => {
      if (answeringItemIdsRef.current.has(item.id)) return;
      answeringItemIdsRef.current.add(item.id);

      try {
        await answerItemUnlocked(item, status);
      } finally {
        answeringItemIdsRef.current.delete(item.id);
      }
    },
    [answerItemUnlocked]
  );

  const removeItemFromList = useCallback(
    async (item: ContactItem | InviteItem) => {
      const ok = await safeUpdateStatus(item.table, item.id, 'archived');

      if (!ok) {
        Alert.alert('Errore', 'Non sono riuscito a eliminare questo elemento dall’elenco.');
        return;
      }

      await loadAll();
    },
    [loadAll]
  );

  const requestProfileDeletion = useCallback(() => {
    if (!user) return;

    Alert.alert(
      'Eliminazione account',
      'Questa operazione eliminerà definitivamente il tuo account Bajuju e non potrà essere annullata.',
      [
        {
          text: 'Annulla',
          style: 'cancel',
        },
        {
          text: 'Continua',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Conferma definitiva',
              'Sei sicuro di voler eliminare definitivamente il tuo account?',
              [
                {
                  text: 'No, mantieni account',
                  style: 'cancel',
                },
                {
                  text: 'Elimina definitivamente',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      const result = await supabase.functions.invoke(
                        'delete-bajuju-account',
                        {
                          body: {},
                        }
                      );

                      if (result.error) {
                        console.log('Errore eliminazione account.');
                        Alert.alert(
                          'Eliminazione non riuscita',
                          'Non è stato possibile eliminare l’account. Riprova più tardi.'
                        );
                        return;
                      }

                      if (!result.data?.ok) {
                        console.log('Eliminazione account rifiutata dalla funzione.');
                        Alert.alert(
                          'Eliminazione non riuscita',
                          result.data?.error ||
                            'Non è stato possibile eliminare l’account.'
                        );
                        return;
                      }

                      await supabase.auth.signOut();
                      router.replace('/');
                    } catch (error) {
                      console.log('Errore eliminazione account.');
                      Alert.alert(
                        'Eliminazione non riuscita',
                        'Si è verificato un errore durante l’eliminazione dell’account.'
                      );
                    }
                  },
                },
              ]
            );
          },
        },
      ]
    );
  }, [router, user]);

  const logout = useCallback(async () => {
    try {
      const result = await supabase.auth.signOut();

      if (result.error) {
        throw result.error;
      }

      router.replace('/');
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Non sono riuscito a effettuare il logout.';

      Alert.alert('Errore logout', message);
    }
  }, [router]);

  if (wizardStep > 0) {
    const goToStep = (step: number) => {
      setWizardStep(step);
      wizardScrollRef.current?.scrollTo?.({ y: 0, animated: false });
    };
    const nextStep = async () => {
      if (saving) return;
      const ok = await saveProfile(wizardStep);
      if (ok) goToStep(wizardStep + 1);
    };
    const stepTitles: Record<number, { title: string; subtitle: string }> = {
      1: { title: 'Chi sei', subtitle: 'Due informazioni per presentarti agli altri.' },
      2: { title: 'A quali eventi parteciperesti?', subtitle: 'Scegli tutti quelli che ti piacciono. Ci aiuta a proporti gli eventi giusti.' },
      3: { title: 'La tua immagine profilo', subtitle: 'Così chi partecipa con te ti riconosce.' },
    };
    const header = stepTitles[wizardStep];

    return (
      <View style={styles.screen}>
        <KeyboardAwareScrollView
          ref={wizardScrollRef}
          style={styles.page}
          contentContainerStyle={styles.content}
        >
          {photoPickerModal}
          {header ? (
            <View style={styles.wizardHeader}>
              <Text style={styles.wizardStepText}>{wizardStep} di 3</Text>
              <View style={styles.wizardBarTrack}>
                <View style={[styles.wizardBarFill, { width: `${Math.round((wizardStep / 3) * 100)}%` }]} />
              </View>
              <Text style={styles.wizardTitle}>{header.title}</Text>
              <Text style={styles.wizardSubtitle}>{header.subtitle}</Text>
            </View>
          ) : null}

          {wizardStep === 1 ? (
            <View style={styles.card}>
              <Text style={styles.fieldLabel}>Nome utente</Text>
              <TextInput
                value={profileName}
                onChangeText={setProfileName}
                placeholder="Scegli il tuo nome utente"
                placeholderTextColor={BAJUJU_COLORS.muted}
                maxLength={30}
                style={styles.fieldInput}
                autoCapitalize="words"
              />

              <View style={styles.fieldRow}>
                <View style={styles.fieldRowWide}>
                  <Text style={styles.fieldLabel}>Di dove sei</Text>
                  <TextInput
                    value={homeCity}
                    onChangeText={(value) => setHomeCity(value.slice(0, 25))}
                    placeholder="Es. Bergamo"
                    placeholderTextColor={BAJUJU_COLORS.muted}
                    style={styles.fieldInput}
                    maxLength={25}
                    autoCapitalize="words"
                    autoCorrect={false}
                  />
                </View>
                <View style={styles.fieldRowNarrow}>
                  <Text style={styles.fieldLabel}>Età</Text>
                  <TextInput
                    value={ageRange}
                    onChangeText={(value) => setAgeRange(value.replace(/[^0-9]/g, '').slice(0, 2))}
                    placeholder="Età"
                    placeholderTextColor={BAJUJU_COLORS.muted}
                    style={styles.fieldInput}
                    keyboardType="numeric"
                  />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Genere</Text>
              <View style={styles.segment}>
                {GENDER_OPTIONS.map((option) => {
                  const selected = gender === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      style={[styles.segmentButton, selected && styles.segmentButtonSelected]}
                      onPress={() => setGender(option.value)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{option.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {wizardStep === 2 ? (
            <View style={styles.card}>
              <View style={styles.wizardChipWrap}>
                {INTEREST_OPTIONS.map((option) => {
                  const selected = interests.includes(option);
                  return (
                    <Pressable
                      key={option}
                      style={[styles.wizardChip, selected && styles.interestChipSelected]}
                      onPress={() => setInterests((current) => (
                        current.includes(option)
                          ? current.filter((item) => item !== option)
                          : [...current, option]
                      ))}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Text style={styles.wizardChipIcon}>{getExperienceCategoryIcon(option)}</Text>
                      <Text style={[styles.wizardChipText, selected && styles.interestChipTextSelected]}>{option}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.wizardCountText}>
                {interests.length === 0
                  ? 'Scegline almeno uno'
                  : interests.length === 1 ? '1 scelto' : `${interests.length} scelti`}
              </Text>
            </View>
          ) : null}

          {wizardStep === 3 ? (
            <View style={styles.card}>
              <View style={styles.wizardPhotoCenter}>
                <View style={[styles.photoBox, styles.photoBoxBase, styles.wizardPhotoBox]}>
                  {shouldShowProfilePhoto ? (
                    <Image source={{ uri: photoUrl }} style={styles.photo} onError={() => setPhotoLoadError(true)} />
                  ) : (
                    <Image source={bajujuLogo} style={styles.photo} />
                  )}
                </View>
                <Pressable
                  style={[styles.photoButton, styles.wizardPhotoButton, uploadingPhoto && styles.profileBackButtonDisabled]}
                  onPress={uploadProfilePhoto}
                  disabled={uploadingPhoto}
                  accessibilityRole="button"
                >
                  <Text style={styles.photoButtonText}>
                    {uploadingPhoto ? 'Caricamento...' : photoUrl ? 'Cambia immagine' : 'Carica immagine'}
                  </Text>
                </Pressable>
                {photoLoadError ? (
                  <Text style={styles.photoErrorText}>
                    Non sono riuscito a caricare la tua immagine profilo. Riprova a caricarla.
                  </Text>
                ) : null}
              </View>

              <Text style={styles.fieldLabel}>Due parole su di te (facoltativo)</Text>
              <TextInput
                value={bio}
                onChangeText={(value) => setBio(value.slice(0, BIO_MAX))}
                placeholder="Es. Mi piacciono le camminate e gli aperitivi in compagnia"
                placeholderTextColor={BAJUJU_COLORS.muted}
                style={[styles.fieldInput, styles.bioInput]}
                maxLength={BIO_MAX}
                multiline
              />
              <Text style={styles.bioCounter}>{bio.length}/{BIO_MAX}</Text>
            </View>
          ) : null}

          {wizardStep >= 4 ? (
            <View style={styles.wizardDoneCard}>
              <View style={[styles.photoBox, styles.photoBoxBase, styles.wizardPhotoBox]}>
                {shouldShowProfilePhoto ? (
                  <Image source={{ uri: photoUrl }} style={styles.photo} onError={() => setPhotoLoadError(true)} />
                ) : (
                  <Image source={bajujuLogo} style={styles.photo} />
                )}
              </View>
              <Text style={styles.wizardDoneTitle}>Registrazione completata!</Text>
              <Text style={styles.wizardDoneText}>
                {gender === 'femmina' ? 'Benvenuta' : 'Benvenuto'} su Bajuju{profileName.trim() ? `, ${profileName.trim()}` : ''}. Ora scopri gli eventi vicino a te o creane uno tu.
              </Text>
            </View>
          ) : null}

          {wizardStep === 1 ? (
            <Pressable style={styles.wizardLogout} onPress={logout} accessibilityRole="button">
              <Text style={styles.wizardLogoutText}>Esci</Text>
            </Pressable>
          ) : null}
        </KeyboardAwareScrollView>
        <BajujuActionBar>
          {wizardStep >= 4 ? (
            <BajujuButton
              label="Entra in Bajuju"
              onPress={() => {
                setWizardStep(0);
                router.replace('/home');
              }}
            />
          ) : (
            <>
              {wizardStep > 1 ? (
                <BajujuButton label="Indietro" variant="secondary" onPress={() => goToStep(wizardStep - 1)} disabled={saving} />
              ) : null}
              <BajujuButton
                label={saving ? 'Salvataggio...' : wizardStep === 3 ? 'Fine' : 'Avanti'}
                onPress={() => { void nextStep(); }}
                disabled={saving || uploadingPhoto}
              />
            </>
          )}
        </BajujuActionBar>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
        <Text style={styles.loadingText}>Carico il profilo...</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
    <KeyboardAwareScrollView
      ref={scrollRef}
      style={styles.page}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {photoPickerModal}
      <View style={styles.topBar}>
        <Pressable
          style={[styles.topBackButton, !profileComplete && styles.profileBackButtonDisabled]}
          onPress={() => {
            if (profileComplete) router.push('/home');
          }}
          disabled={!profileComplete}
          accessibilityRole="button"
          accessibilityLabel="Torna alla home"
        >
          <Ionicons name="chevron-back" size={20} color={BAJUJU_COLORS.plum} />
        </Pressable>
        <Text style={styles.topTitle}>Profilo</Text>
      </View>
      {!profileComplete ? (
        <Text style={styles.completeFirstText}>Completa prima il profilo per tornare alla home.</Text>
      ) : null}

      {profileComplete ? (
      <>
      <View style={styles.profileHeroCard}>
        <View style={styles.profileHeroTop}>
          <View>
            <View
              style={[
                styles.photoBox,
                isAdminOrCreator
                  ? styles.photoBoxAdmin
                  : organizedActivities.length > 20
                    ? styles.photoBoxGold
                    : organizedActivities.length > 10
                      ? styles.photoBoxStrong
                      : organizedActivities.length > 5
                        ? styles.photoBoxGreen
                        : styles.photoBoxBase,
              ]}
            >
              {shouldShowProfilePhoto ? (
                <Image source={{ uri: photoUrl }} style={styles.photo} onError={() => setPhotoLoadError(true)} />
              ) : (
                <Image source={bajujuLogo} style={styles.photo} />
              )}
            </View>
            <Pressable
              style={[styles.photoCameraButton, uploadingPhoto && styles.profileBackButtonDisabled]}
              onPress={uploadProfilePhoto}
              disabled={uploadingPhoto}
              accessibilityRole="button"
              accessibilityLabel={photoUrl ? 'Cambia foto profilo' : 'Carica foto profilo'}
            >
              {uploadingPhoto ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="camera-outline" size={17} color="#fff" />
              )}
            </Pressable>
          </View>

          <View style={styles.profileIdentityBox}>
            <Text style={styles.profileNameText} numberOfLines={2}>
              {name}
            </Text>
            {homeCity.trim() || ageRange ? (
              <Text style={styles.profileMetaText} numberOfLines={1}>
                {[homeCity.trim(), ageRange ? `${ageRange} anni` : ''].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
            <Text style={styles.email} numberOfLines={1}>
              {user?.email}
            </Text>
            {isAdminOrCreator ? (
              <Text style={styles.profileRolePill}>Admin Bajuju</Text>
            ) : null}
          </View>
        </View>

        {!photoUrl ? (
          <Pressable style={styles.photoButton} onPress={uploadProfilePhoto} disabled={uploadingPhoto}>
            <Text style={styles.photoButtonText}>
              {uploadingPhoto ? 'Caricamento...' : 'Carica immagine profilo'}
            </Text>
          </Pressable>
        ) : null}

        {!photoUrl ? (
          <Text style={styles.photoRequiredText}>
            L’immagine profilo è obbligatoria per completare il profilo Bajuju.
          </Text>
        ) : null}

        {photoLoadError ? (
          <Text style={styles.photoErrorText}>
            Non sono riuscito a caricare la tua foto profilo. Controlla il link o ricarica la foto.
          </Text>
        ) : null}
      </View>

      {myLocationName !== null ? (
        <Pressable
          style={({ pressed }) => [styles.locationRow, pressed && styles.rowPressed]}
          onPress={() => router.push('/my-location' as any)}
          accessibilityRole="button"
        >
          <Ionicons name="home-outline" size={22} color="#ffffff" />
          <View style={styles.locationRowCopy}>
            <Text style={styles.adminRowText}>Il mio locale</Text>
            <Text style={styles.locationRowHint} numberOfLines={1}>
              {myLocationName ? myLocationName : 'Da completare: compila nome, indirizzo e foto'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#ffffff" />
        </Pressable>
      ) : (
        <Pressable
          style={({ pressed }) => [styles.becomeLocationRow, pressed && styles.rowPressed]}
          onPress={() => router.push('/my-location' as any)}
          accessibilityRole="button"
        >
          <Ionicons name="storefront-outline" size={22} color={LOCATION_COLOR} />
          <View style={styles.locationRowCopy}>
            <Text style={styles.becomeLocationTitle}>
              {myLocationRequest === 'pending' ? 'Richiesta Location inviata' : 'Diventa Location'}
            </Text>
            <Text style={styles.becomeLocationHint} numberOfLines={2}>
              {myLocationRequest === 'pending'
                ? 'Bajuju la sta controllando'
                : myLocationRequest === 'rejected'
                  ? 'Non approvata: controlla i dati e reinviala'
                  : 'Hai un locale? Mettilo sulla mappa di Bajuju, gratis'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={LOCATION_COLOR} />
        </Pressable>
      )}

      {isRealAdminOrCreator ? (
        <View style={styles.viewModeCard}>
          <Text style={styles.viewModeTitle}>Vedi Bajuju come</Text>
          <View style={styles.viewModeSwitch}>
            {([
              { key: 'user', label: 'Utente', asUser: true },
              { key: 'admin', label: 'Admin', asUser: false },
            ] as const).map((option) => {
              const selected = viewingAsUser === option.asUser;
              return (
                <Pressable
                  key={option.key}
                  style={({ pressed }) => [
                    styles.viewModeOption,
                    selected && styles.viewModeOptionSelected,
                    pressed && styles.rowPressed,
                  ]}
                  onPress={() => { void setAdminViewingAsUser(option.asUser); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.viewModeOptionText, selected && styles.viewModeOptionTextSelected]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.viewModeHint}>
            {viewingAsUser
              ? 'Vedi l’app come un iscritto normale: le funzioni da admin sono nascoste.'
              : 'Vedi tutte le funzioni da admin.'}
          </Text>
        </View>
      ) : null}

      {isAdminOrCreator ? (
        <Pressable
          style={({ pressed }) => [styles.adminRow, pressed && styles.rowPressed]}
          onPress={() => router.push('/admin')}
          accessibilityRole="button"
        >
          <Ionicons name="shield-outline" size={22} color="#FFB8DA" />
          <Text style={styles.adminRowText}>Area admin</Text>
          <Ionicons name="chevron-forward" size={20} color="#FFB8DA" />
        </Pressable>
      ) : null}
      </>
      ) : null}

      {!profileComplete && missingNow.length > 0 ? (
        <View style={styles.missingNotice}>
          <Text style={styles.requiredAgeNoticeTitle}>Completa il profilo per entrare in Bajuju</Text>
          <Text style={styles.requiredAgeNoticeText}>
            Ti mancano: {missingNow.join(', ')}. Compilali qui sotto, poi tocca Continua.
          </Text>
        </View>
      ) : null}

      <View style={styles.card}>
        {preciseAgeRequired ? (
          <View style={styles.requiredAgeNotice}>
            <Text style={styles.requiredAgeNoticeTitle}>Inserisci la tua età per continuare a usare Bajuju</Text>
            <Text style={styles.requiredAgeNoticeText}>
              Le vecchie fasce d’età non sono più valide. Inserisci la tua età precisa, da 18 a 80 anni.
            </Text>
          </View>
        ) : null}

        <Text style={styles.cardTitle}>I tuoi dati</Text>

        <Text style={styles.fieldLabel}>Nome utente</Text>
        <TextInput
          value={profileName}
          onChangeText={setProfileName}
          placeholder="Scegli il tuo nome utente"
          placeholderTextColor={BAJUJU_COLORS.muted}
          maxLength={30}
          style={styles.fieldInput}
          autoCapitalize="words"
        />

        <View style={styles.fieldRow}>
          <View style={styles.fieldRowWide}>
            <Text style={styles.fieldLabel}>Di dove sei</Text>
            <TextInput
              value={homeCity}
              onChangeText={(value) => setHomeCity(value.slice(0, 25))}
              placeholder="Es. Bergamo"
              placeholderTextColor={BAJUJU_COLORS.muted}
              style={styles.fieldInput}
              maxLength={25}
              autoCapitalize="words"
              autoCorrect={false}
            />
          </View>
          <View style={styles.fieldRowNarrow}>
            <Text style={styles.fieldLabel}>Età</Text>
            <TextInput
              value={ageRange}
              onChangeText={(value) => setAgeRange(value.replace(/[^0-9]/g, '').slice(0, 2))}
              placeholder="Età"
              placeholderTextColor={BAJUJU_COLORS.muted}
              style={styles.fieldInput}
              keyboardType="numeric"
            />
          </View>
        </View>

        <Text style={styles.fieldLabel}>Genere</Text>
        <View style={styles.segment}>
          {GENDER_OPTIONS.map((option) => {
            const selected = gender === option.value;
            return (
              <Pressable
                key={option.value}
                style={[styles.segmentButton, selected && styles.segmentButtonSelected]}
                onPress={() => setGender(option.value)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.fieldLabel}>A quali eventi parteciperesti?</Text>
        <Text style={styles.interestHint}>Scegli tutti quelli che ti piacciono</Text>
        <View style={styles.interestWrap}>
          {INTEREST_OPTIONS.map((option) => {
            const selected = interests.includes(option);
            return (
              <Pressable
                key={option}
                style={[styles.interestChip, selected && styles.interestChipSelected]}
                onPress={() => setInterests((current) => (
                  current.includes(option)
                    ? current.filter((item) => item !== option)
                    : [...current, option]
                ))}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.interestChipText, selected && styles.interestChipTextSelected]}>{option}</Text>
              </Pressable>
            );
          })}
        </View>

        {!profileComplete ? (
          <View onLayout={(event) => { imageBlockOffsetY.current = event.nativeEvent.layout.y; }}>
            <Text style={styles.fieldLabel}>Immagine profilo</Text>
            <View style={styles.imageFieldRow}>
              <View style={[styles.photoBox, styles.photoBoxBase]}>
                {shouldShowProfilePhoto ? (
                  <Image source={{ uri: photoUrl }} style={styles.photo} onError={() => setPhotoLoadError(true)} />
                ) : (
                  <Image source={bajujuLogo} style={styles.photo} />
                )}
              </View>
              <Pressable
                style={[styles.photoButton, styles.imageFieldButton, uploadingPhoto && styles.profileBackButtonDisabled]}
                onPress={uploadProfilePhoto}
                disabled={uploadingPhoto}
                accessibilityRole="button"
              >
                <Text style={styles.photoButtonText}>
                  {uploadingPhoto ? 'Caricamento...' : photoUrl ? 'Cambia immagine' : 'Carica immagine'}
                </Text>
              </Pressable>
            </View>
            {photoLoadError ? (
              <Text style={styles.photoErrorText}>
                Non sono riuscito a caricare la tua immagine profilo. Riprova a caricarla.
              </Text>
            ) : null}
          </View>
        ) : null}

        <Text style={styles.fieldLabel}>Due parole su di te (facoltativo)</Text>
        <TextInput
          value={bio}
          onChangeText={(value) => setBio(value.slice(0, BIO_MAX))}
          placeholder="Es. Mi piacciono le camminate e gli aperitivi in compagnia"
          placeholderTextColor={BAJUJU_COLORS.muted}
          style={[styles.fieldInput, styles.bioInput]}
          maxLength={BIO_MAX}
          multiline
        />
        <Text style={styles.bioCounter}>{bio.length}/{BIO_MAX}</Text>

      </View>

      {profileComplete ? (
      <>
      <View style={styles.listCard}>
        <Text style={styles.listCardTitle}>Notifiche</Text>
        <View style={styles.switchRow}>
          <View style={styles.switchTextBox}>
            <Text style={styles.listRowText}>Ricevere notifiche</Text>
          </View>
          <Switch
            value={notificationsEnabled}
            onValueChange={setNotificationsEnabled}
            trackColor={{ false: '#F3D3E3', true: BAJUJU_PINK }}
            thumbColor="#ffffff"
          />
        </View>

        {Platform.OS !== 'web' ? (
          <View style={styles.switchRow}>
            <View style={styles.switchTextBox}>
              <Text style={styles.listRowText}>Notifiche chat</Text>
              {!notificationsEnabled ? (
                <Text style={styles.listRowHint}>Attiva prima le notifiche</Text>
              ) : null}
            </View>
            <Switch
              value={notificationsEnabled && chatNotificationsEnabled}
              onValueChange={setChatNotificationsEnabled}
              disabled={!notificationsEnabled}
              trackColor={{ false: '#F3D3E3', true: BAJUJU_PINK }}
              thumbColor="#ffffff"
            />
          </View>
        ) : null}

        <View style={[styles.switchRow, styles.listRowLast]}>
          <View style={styles.switchTextBox}>
            <Text style={styles.listRowText}>Contatti diretti</Text>
          </View>
          <Switch
            value={directContactsEnabled}
            onValueChange={setDirectContactsEnabled}
            trackColor={{ false: '#F3D3E3', true: BAJUJU_PINK }}
            thumbColor="#ffffff"
          />
        </View>
      </View>

      <View
        style={styles.listCard}
        onLayout={(event) => {
          setFlashInvitesOffsetY(event.nativeEvent.layout.y);
          setDateInvitesOffsetY(event.nativeEvent.layout.y);
        }}
      >
        <Text style={styles.listCardTitle}>Inviti e contatti</Text>

        <View style={[styles.listRow, flashInvites.length === 0 && styles.listRowDivider]}>
          <Ionicons name="flash-outline" size={22} color={BAJUJU_PINK} />
          <Text style={styles.listRowText}>Inviti Flash ricevuti</Text>
          {flashInvites.length > 0 ? (
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{flashInvites.length}</Text>
            </View>
          ) : (
            <Text style={styles.listRowHint}>Nessuno</Text>
          )}
        </View>

        {flashInvites.length > 0 ? (
          <View style={styles.flashInviteList}>
            {flashInvites.map((item) => {
              const status = item.status.toLowerCase();
              const isClosed = ['accepted', 'rejected', 'declined', 'archived'].includes(status);

              return (
                <View key={`${item.table}-${item.id}`} style={styles.itemBox}>
                  <Text style={styles.itemTitle}>{item.title}</Text>
                  <Text style={styles.itemSubtitle}>{item.subtitle}</Text>
                  <Text style={styles.flashInviteStatus}>
                    Stato: {status === 'accepted' ? 'Accettato' : status === 'rejected' || status === 'declined' ? 'Rifiutato' : status === 'archived' ? 'Eliminato dall’elenco' : 'In attesa'}
                  </Text>

                  {isClosed ? (
                    <View style={styles.rowButtons}>
                      <Pressable style={styles.smallButtonGhost} onPress={() => removeItemFromList(item)}>
                        <Text style={styles.smallButtonGhostText}>Elimina dall’elenco</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <View style={styles.rowButtons}>
                      <Pressable style={styles.smallButton} onPress={() => answerItem(item, 'accepted')}>
                        <Text style={styles.smallButtonText}>Accetta</Text>
                      </Pressable>
                      <Pressable style={styles.smallButtonGhost} onPress={() => answerItem(item, 'rejected')}>
                        <Text style={styles.smallButtonGhostText}>Rifiuta</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        ) : null}

        <Pressable
          style={({ pressed }) => [styles.listRow, styles.listRowDivider, pressed && styles.rowPressed]}
          onPress={() => router.push('/date-invites' as any)}
          accessibilityRole="button"
        >
          <Ionicons name="mail-outline" size={22} color={BAJUJU_PINK} />
          <Text style={styles.listRowText}>Inviti a uscire</Text>
          {invites.length > 0 ? (
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{invites.length}</Text>
            </View>
          ) : null}
          <Ionicons name="chevron-forward" size={18} color={CHEVRON_COLOR} />
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.listRow, pressed && styles.rowPressed]}
          onPress={() => router.push('/direct-contacts' as any)}
          accessibilityRole="button"
        >
          <Ionicons name="call-outline" size={22} color={BAJUJU_PINK} />
          <Text style={styles.listRowText}>Contatti diretti</Text>
          {contactRequests.length > 0 ? (
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{contactRequests.length}</Text>
            </View>
          ) : null}
          <Ionicons name="chevron-forward" size={18} color={CHEVRON_COLOR} />
        </Pressable>
      </View>

      <View style={styles.listCard}>
        <Text style={styles.listCardTitle}>Account</Text>
        <ProfileAdminChatRow
          rowStyle={[styles.listRow, styles.listRowDivider]}
          iconColor={BAJUJU_PINK}
          labelStyle={styles.listRowText}
          chevronColor={CHEVRON_COLOR}
        />
        <Pressable
          style={({ pressed }) => [styles.listRow, styles.listRowDivider, pressed && styles.rowPressed]}
          onPress={() => router.push('/privacy')}
          accessibilityRole="button"
        >
          <Ionicons name="lock-closed-outline" size={22} color={BAJUJU_PINK} />
          <Text style={styles.listRowText}>Privacy Policy</Text>
          <Ionicons name="chevron-forward" size={18} color={CHEVRON_COLOR} />
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.listRow, styles.listRowDivider, pressed && styles.rowPressed]}
          onPress={() => router.push('/rules')}
          accessibilityRole="button"
        >
          <Ionicons name="document-text-outline" size={22} color={BAJUJU_PINK} />
          <Text style={styles.listRowText}>Regole community</Text>
          <Ionicons name="chevron-forward" size={18} color={CHEVRON_COLOR} />
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.listRow, styles.listRowDivider, pressed && styles.rowPressed]}
          onPress={() => router.push('/blocked-users' as any)}
          accessibilityRole="button"
        >
          <Ionicons name="ban-outline" size={22} color={BAJUJU_PINK} />
          <Text style={styles.listRowText}>Utenti bloccati</Text>
          <Ionicons name="chevron-forward" size={18} color={CHEVRON_COLOR} />
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.listRow, styles.listRowDivider, pressed && styles.rowPressed]}
          onPress={() => router.push('/blacklist' as any)}
          accessibilityRole="button"
        >
          <Ionicons name="book" size={22} color="#111111" />
          <Text style={styles.listRowText}>Blacklist</Text>
          <Ionicons name="chevron-forward" size={18} color={CHEVRON_COLOR} />
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.listRow, pressed && styles.rowPressed]}
          onPress={logout}
          accessibilityRole="button"
        >
          <Ionicons name="log-out-outline" size={22} color={BAJUJU_PINK} />
          <Text style={styles.listRowText}>Esci</Text>
        </Pressable>
      </View>

      <Pressable style={styles.deleteTextButton} onPress={requestProfileDeletion} accessibilityRole="button">
        <Text style={styles.deleteTextButtonText}>Elimina definitivamente account</Text>
      </Pressable>
      </>
      ) : (
        <View style={styles.listCard}>
          <Pressable
            style={({ pressed }) => [styles.listRow, pressed && styles.rowPressed]}
            onPress={logout}
            accessibilityRole="button"
          >
            <Ionicons name="log-out-outline" size={22} color={BAJUJU_PINK} />
            <Text style={styles.listRowText}>Esci</Text>
          </Pressable>
        </View>
      )}
    </KeyboardAwareScrollView>
    <BajujuActionBar withBottomNav={profileComplete}>
      <BajujuButton label={saving ? 'Salvataggio...' : profileComplete ? 'Salva modifiche' : 'Continua'} onPress={() => { void saveProfile(); }} disabled={saving} />
    </BajujuActionBar>
    {profileComplete ? <BajujuBottomNav active="profile" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  topBackButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: BAJUJU_COLORS.line,
  },
  topTitle: {
    flex: 1,
    color: BAJUJU_COLORS.plum,
    fontFamily: BAJUJU_FONTS.bold,
    fontSize: 28,
  },
  completeFirstText: {
    marginTop: -8,
    color: BAJUJU_COLORS.muted,
    fontFamily: BAJUJU_FONTS.medium,
    fontSize: 13,
  },
  photoCameraButton: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: '#ffffff',
    backgroundColor: BAJUJU_PINK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileMetaText: {
    color: 'rgba(255,255,255,0.85)',
    fontFamily: BAJUJU_FONTS.medium,
    fontSize: 15,
  },
  adminRow: {
    minHeight: 56,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: '#3A1029',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  viewModeCard: {
    padding: 14,
    borderRadius: 18,
    backgroundColor: '#3A1029',
    gap: 10,
  },
  viewModeTitle: {
    color: '#ffffff',
    fontFamily: BAJUJU_FONTS.semiBold,
    fontSize: 16,
  },
  viewModeSwitch: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  viewModeOption: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewModeOptionSelected: {
    backgroundColor: '#FFB8DA',
  },
  viewModeOptionText: {
    color: '#ffffff',
    fontFamily: BAJUJU_FONTS.semiBold,
    fontSize: 15,
  },
  viewModeOptionTextSelected: {
    color: '#3A1029',
  },
  viewModeHint: {
    color: '#FFD6EA',
    fontFamily: BAJUJU_FONTS.regular,
    fontSize: 13,
    lineHeight: 18,
  },
  adminRowText: {
    flex: 1,
    color: '#ffffff',
    fontFamily: BAJUJU_FONTS.semiBold,
    fontSize: 16,
  },
  rowPressed: {
    opacity: 0.72,
  },
  locationRow: {
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: LOCATION_COLOR,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  locationRowCopy: { flex: 1, minWidth: 0 },
  becomeLocationRow: {
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#D9C2F2',
    backgroundColor: LOCATION_COLOR_SOFT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  becomeLocationTitle: {
    color: LOCATION_COLOR,
    fontFamily: BAJUJU_FONTS.bold,
    fontSize: 16,
  },
  becomeLocationHint: {
    marginTop: 2,
    color: BAJUJU_COLORS.plum,
    fontFamily: BAJUJU_FONTS.medium,
    fontSize: 13,
  },
  locationRowHint: {
    marginTop: 2,
    color: '#F3EAFC',
    fontFamily: BAJUJU_FONTS.medium,
    fontSize: 13,
  },
  cardTitle: {
    marginBottom: 10,
    color: BAJUJU_COLORS.plum,
    fontFamily: BAJUJU_FONTS.bold,
    fontSize: 19,
  },
  fieldLabel: {
    marginBottom: 6,
    color: '#8D5E77',
    fontFamily: BAJUJU_FONTS.semiBold,
    fontSize: 14,
  },
  fieldInput: {
    minHeight: 50,
    marginBottom: 14,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: BAJUJU_COLORS.line,
    backgroundColor: BAJUJU_COLORS.background,
    color: BAJUJU_COLORS.plum,
    fontFamily: BAJUJU_FONTS.medium,
    fontSize: 16,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: 10,
  },
  fieldRowWide: {
    flex: 2,
  },
  fieldRowNarrow: {
    flex: 1,
  },
  bioInput: { minHeight: 70, textAlignVertical: 'top', paddingTop: 10 },
  bioCounter: { alignSelf: 'flex-end', marginTop: 4, fontFamily: 'FredokaMedium', fontSize: 11, color: BAJUJU_COLORS.muted },
  wizardHeader: { marginTop: 8, marginBottom: 4 },
  wizardStepText: { color: BAJUJU_COLORS.pink, fontFamily: BAJUJU_FONTS.bold, fontSize: 14, marginBottom: 8 },
  wizardBarTrack: { height: 8, borderRadius: 4, backgroundColor: BAJUJU_COLORS.palePink, overflow: 'hidden' },
  wizardBarFill: { height: 8, borderRadius: 4, backgroundColor: BAJUJU_COLORS.pink },
  wizardTitle: { marginTop: 16, color: BAJUJU_COLORS.plum, fontFamily: BAJUJU_FONTS.bold, fontSize: 24, lineHeight: 30 },
  wizardSubtitle: { marginTop: 4, color: BAJUJU_COLORS.muted, fontFamily: BAJUJU_FONTS.medium, fontSize: 15, lineHeight: 21 },
  wizardChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  wizardChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, borderWidth: 1.5, borderColor: BAJUJU_COLORS.line, backgroundColor: '#FFFFFF' },
  wizardChipIcon: { fontSize: 16 },
  wizardChipText: { fontFamily: BAJUJU_FONTS.semiBold, fontSize: 15, color: BAJUJU_COLORS.plum },
  wizardCountText: { marginTop: 14, color: BAJUJU_COLORS.muted, fontFamily: BAJUJU_FONTS.medium, fontSize: 13 },
  wizardPhotoCenter: { alignItems: 'center', gap: 12, marginBottom: 16 },
  wizardPhotoButton: { alignSelf: 'center' },
  wizardPhotoBox: { width: 120, height: 120, borderRadius: 60 },
  wizardDoneCard: { marginTop: 40, alignItems: 'center', gap: 12, padding: 24, borderRadius: 26, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BAJUJU_COLORS.line },
  wizardDoneTitle: { color: BAJUJU_COLORS.pink, fontFamily: BAJUJU_FONTS.bold, fontSize: 26, textAlign: 'center' },
  wizardDoneText: { color: BAJUJU_COLORS.plum, fontFamily: BAJUJU_FONTS.medium, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  wizardLogout: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 20 },
  wizardLogoutText: { color: BAJUJU_COLORS.muted, fontFamily: BAJUJU_FONTS.semiBold, fontSize: 14, textDecorationLine: 'underline' },
  interestHint: { fontFamily: BAJUJU_FONTS.regular, fontSize: 13, color: BAJUJU_COLORS.muted, marginTop: -4, marginBottom: 8 },
  interestWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  interestChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: BAJUJU_COLORS.line, backgroundColor: '#FFFFFF' },
  interestChipSelected: { backgroundColor: BAJUJU_COLORS.pink, borderColor: BAJUJU_COLORS.pink },
  interestChipText: { fontFamily: 'FredokaMedium', fontSize: 13, color: BAJUJU_COLORS.plum },
  interestChipTextSelected: { color: '#FFFFFF' },
  segment: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 999,
    backgroundColor: BAJUJU_COLORS.softPink,
  },
  segmentButton: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: 4,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentButtonSelected: {
    backgroundColor: BAJUJU_PINK,
  },
  segmentText: {
    color: '#7A3C5E',
    fontFamily: BAJUJU_FONTS.medium,
    fontSize: 14,
  },
  segmentTextSelected: {
    color: '#ffffff',
    fontFamily: BAJUJU_FONTS.semiBold,
  },
  listCard: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 4,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: BAJUJU_COLORS.line,
    backgroundColor: '#ffffff',
  },
  listCardTitle: {
    marginBottom: 2,
    color: BAJUJU_COLORS.plum,
    fontFamily: BAJUJU_FONTS.bold,
    fontSize: 19,
  },
  listRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  listRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#FBE3EF',
  },
  listRowLast: {
    borderBottomWidth: 0,
  },
  listRowText: {
    flex: 1,
    color: BAJUJU_COLORS.plum,
    fontFamily: BAJUJU_FONTS.medium,
    fontSize: 16,
  },
  listRowHint: {
    color: BAJUJU_COLORS.muted,
    fontFamily: BAJUJU_FONTS.regular,
    fontSize: 13,
  },
  switchRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#FBE3EF',
  },
  switchTextBox: {
    flex: 1,
  },
  countBadge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BAJUJU_PINK,
  },
  countBadgeText: {
    color: '#ffffff',
    fontFamily: BAJUJU_FONTS.semiBold,
    fontSize: 13,
  },
  flashInviteList: {
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#FBE3EF',
  },
  saveButton: {
    minHeight: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BAJUJU_PINK,
  },
  saveButtonText: {
    color: '#ffffff',
    fontFamily: BAJUJU_FONTS.bold,
    fontSize: 17,
  },
  deleteTextButton: {
    alignSelf: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  deleteTextButtonText: {
    color: '#B4233C',
    fontFamily: BAJUJU_FONTS.semiBold,
    fontSize: 15,
  },
  profileBackButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFF0F7',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  profileBackButtonDisabled: {
    opacity: 0.6,
  },
  profileBackText: {
    color: '#E43F98',
    fontSize: 14,
    fontFamily: 'FredokaBold',
  },
  page: {
    flex: 1,
    backgroundColor: '#FFF9FC',
  },
  content: {
    paddingTop: 56,
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF9FC',
  },
  loadingText: {
    marginTop: 12,
    color: '#5f2148',
    fontFamily: 'FredokaBold',
  },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: '#ffd6ea',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 2,
  },
  profileHeroCard: {
    backgroundColor: '#4B0C2D',
    borderRadius: 28,
    padding: 20,
    borderWidth: 0,
    borderColor: 'transparent',
    gap: 12,
    overflow: 'hidden',
  },
  profileHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    width: '100%',
  },
  profileIdentityBox: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  profileNameText: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 32,
    fontFamily: BAJUJU_FONTS.bold,
    flexShrink: 1,
  },
  profileRolePill: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#FFF0F7',
    color: '#C2287A',
    fontSize: 12,
    fontFamily: BAJUJU_FONTS.semiBold,
    overflow: 'hidden',
  },
  imageFieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  imageFieldButton: {
    flex: 1,
    alignSelf: 'center',
    alignItems: 'center',
  },
  photoButton: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: '#E43F98',
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 15,
  },
  photoButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    textAlign: 'center',
  },
  photoBox: {
    width: 86,
    height: 86,
    borderRadius: 43,
    padding: 4,
    backgroundColor: '#ffffff',
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  photoBoxBase: {
    borderColor: '#F3C6DC',
  },
  photoBoxGreen: {
    borderColor: '#2fb36d',
  },
  photoBoxStrong: {
    borderColor: '#E43F98',
  },
  photoBoxAdmin: {
    borderColor: '#E43F98',
  },
  photoBoxGold: {
    borderColor: '#d6a100',
  },
  photo: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    resizeMode: 'cover',
  },
  photoFallback: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    resizeMode: 'contain',
  },
  headerText: {
    flex: 1,
    marginLeft: 14,
  },
  name: {
    color: '#48172f',
    fontSize: 27,
    fontFamily: 'FredokaBold',
    marginTop: 14,
    textAlign: 'center',
  },
  email: {
    color: '#FF9FD0',
    fontSize: 13,
    lineHeight: 18,
    fontFamily: BAJUJU_FONTS.medium,
    flexShrink: 1,
  },
  changePhotoButton: {
    marginTop: 12,
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: '#E43F98',
  },
  changePhotoButtonDisabled: {
    opacity: 0.65,
  },
  changePhotoButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    textAlign: 'center',
  },
  photoRequiredText: {
    color: '#4B0C2D',
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'FredokaBold',
    backgroundColor: '#FFF9FC',
    borderRadius: 14,
    padding: 10,
  },
  photoErrorText: {
    color: '#4B0C2D',
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'FredokaBold',
    backgroundColor: '#FFF0F7',
    borderRadius: 14,
    padding: 10,
  },
  organizerBadge: {
    marginTop: 8,
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    overflow: 'hidden',
    fontSize: 12,
    fontFamily: 'FredokaBold',
  },
  organizerBadgeBase: {
    backgroundColor: '#ffffff',
    color: '#4B0C2D',
    borderWidth: 1,
    borderColor: '#F3C6DC',
  },
  organizerBadgeGreen: {
    backgroundColor: '#e9f8ee',
    color: '#287a3e',
    borderWidth: 1,
    borderColor: '#9bd8aa',
  },
  organizerBadgeStrong: {
    backgroundColor: '#FFF0F7',
    color: '#E43F98',
    borderWidth: 1,
    borderColor: '#E43F98',
  },
  organizerBadgeAdmin: {
    backgroundColor: '#ffe3f0',
    borderColor: BAJUJU_PINK,
  },
  organizerBadgeGold: {
    backgroundColor: '#fff6ce',
    color: '#8a6700',
    borderWidth: 1,
    borderColor: '#d8a600',
  },
  adminBadge: {
    marginTop: 8,
    alignSelf: 'flex-start',
    backgroundColor: '#E43F98',
    color: '#ffffff',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    fontFamily: 'FredokaBold',
    overflow: 'hidden',
  },
  adminButton: {
    marginTop: 14,
    backgroundColor: '#311028',
    borderRadius: 18,
    padding: 15,
    alignItems: 'center',
  },
  adminButtonText: {
    color: '#ffffff',
    fontFamily: 'FredokaBold',
    fontSize: 16,
  },
  card: {
    backgroundColor: '#F7EEF3',
    borderRadius: 26,
    padding: 18,
    borderWidth: 0,
    borderColor: 'transparent',
    width: '100%',
    overflow: 'hidden',
  },
  flashInviteCard: {
    borderColor: '#E43F98',
    backgroundColor: '#ffffff',
  },
  flashInviteIconBubble: {
    backgroundColor: '#E43F98',
  },
  flashInviteStatus: {
    color: '#4B0C2D',
    fontSize: 12,
    fontFamily: 'FredokaBold',
    marginTop: 8,
  },
  contactCard: {
    backgroundColor: '#ffffff',
    borderColor: '#ffc7df',
  },
  dateInviteCard: {
    borderColor: '#E43F98',
    backgroundColor: '#ffffff',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 8,
  },
  sectionHeaderText: {
    flex: 1,
  },
  sectionIconBubble: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  contactIconBubble: {
    backgroundColor: '#f0328b',
    borderRadius: 18,
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateInviteIconBubble: {
    backgroundColor: '#ffe3f1',
    borderColor: '#E43F98',
  },
  sectionIconText: {
    fontFamily: 'FredokaRegular',
    fontSize: 20,
  },
  locationInfoBox: {
    borderRadius: 18,
    padding: 14,
    backgroundColor: '#FFF9FC',
    borderWidth: 1,
    borderColor: '#F3C6DC',
    marginBottom: 16,
  },
  locationInfoTitle: {
    color: '#E43F98',
    fontSize: 16,
    fontFamily: 'FredokaBold',
    marginBottom: 5,
  },
  locationInfoText: {
    color: '#8D5E77',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    lineHeight: 19,
  },
  optionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  locationOption: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    backgroundColor: '#ffffff',
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  locationHint: {
    color: '#4B0C2D',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    marginBottom: 16,
  },
  genderGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  genderOption: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ffd6ea',
    backgroundColor: '#FFF9FC',
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: 'center',
  },
  genderOptionSmall: {
    marginTop: 8,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#ffd6ea',
    backgroundColor: '#FFF9FC',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  genderOptionSmallText: {
    fontSize: 12,
    fontFamily: 'FredokaBold',
    color: '#8D5E77',
  },
  missingNotice: {
    marginBottom: 14,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#E43F98',
    backgroundColor: '#FFF0F7',
    padding: 15,
  },
  requiredAgeNotice: {
    marginBottom: 18,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#E43F98',
    backgroundColor: '#FFF0F7',
    padding: 15,
  },
  requiredAgeNoticeTitle: {
    color: '#4B0C2D',
    fontSize: 17,
    fontFamily: 'FredokaBold',
    lineHeight: 22,
  },
  requiredAgeNoticeText: {
    marginTop: 6,
    color: '#8D5E77',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    lineHeight: 19,
  },
  sectionTitle: {
    fontSize: 19,
    fontFamily: 'FredokaBold',
    color: '#311028',
    marginBottom: 6,
  },
  sectionHint: {
    marginTop: 4,
    color: '#8D5E77',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    lineHeight: 18,
  },
  sectionCounter: {
    color: '#4B0C2D',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    marginBottom: 12,
  },
  label: {
    marginTop: 10,
    marginBottom: 7,
    color: '#5f2148',
    fontFamily: 'FredokaBold',
  },
  inputDisabled: {
    opacity: 0.65,
  },
  input: {
    borderWidth: 0,
    borderColor: 'transparent',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#311028',
    backgroundColor: '#FFFFFF',
    fontFamily: 'FredokaBold',
  },
  optionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionsColumn: {
    gap: 8,
  },
  option: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    backgroundColor: '#FFF9FC',
  },
  optionWide: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    backgroundColor: '#FFF9FC',
  },
  optionActive: {
    backgroundColor: '#E43F98',
    borderColor: '#E43F98',
  },
  optionText: {
    color: '#5f2148',
    fontFamily: 'FredokaBold',
  },
  optionTextActive: {
    color: '#ffffff',
  },
  toggleRow: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFF9FC',
  },
  toggleRowActive: {
    borderColor: '#E43F98',
  },
  toggleTitle: {
    color: '#311028',
    fontFamily: 'FredokaBold',
  },
  toggleSubtitle: {
    color: '#8D5E77',
    marginTop: 2,
  },
  toggleValue: {
    color: '#E43F98',
    fontFamily: 'FredokaBold',
    fontSize: 16,
  },
  primaryButton: {
    marginTop: 16,
    backgroundColor: '#E43F98',
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#ffffff',
    fontFamily: 'FredokaBold',
    fontSize: 16,
  },
  emptyText: {
    backgroundColor: '#FFF9FC',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#FFDDEB',
    color: '#8d315f',
    fontSize: 14,
    fontFamily: 'FredokaBold',
    lineHeight: 20,
    marginTop: 10,
    padding: 14,
    textAlign: 'center',
  },
  itemBox: {
    borderWidth: 1,
    borderColor: '#F3C6DC',
    borderRadius: 16,
    padding: 13,
    marginBottom: 10,
    backgroundColor: '#FFF9FC',
  },
  itemTitle: {
    color: '#48172f',
    fontSize: 15,
    fontFamily: 'FredokaBold',
    lineHeight: 20,
  },
  itemSubtitle: {
    color: '#8d315f',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    lineHeight: 18,
    marginTop: 4,
  },
  openDetailText: {
    color: '#E43F98',
    fontSize: 12,
    fontFamily: 'FredokaBold',
    marginTop: 6,
  },
  rowButtons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  smallButton: {
    flex: 1,
    backgroundColor: '#E43F98',
    paddingVertical: 11,
    borderRadius: 13,
    alignItems: 'center',
  },
  smallButtonText: {
    color: '#ffffff',
    fontFamily: 'FredokaBold',
  },
  smallButtonGhost: {
    flex: 1,
    backgroundColor: '#ffffff',
    paddingVertical: 11,
    borderRadius: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E43F98',
  },
  smallButtonGhostText: {
    color: '#E43F98',
    fontFamily: 'FredokaBold',
  },
  activityRow: {
    backgroundColor: '#FFF9FC',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FFDDEB',
    marginTop: 10,
    padding: 14,
  },
  linkButton: {
    borderWidth: 1,
    borderColor: '#E43F98',
    borderRadius: 15,
    paddingVertical: 13,
    alignItems: 'center',
    marginBottom: 10,
    backgroundColor: '#FFF9FC',
  },
  linkButtonText: {
    color: '#E43F98',
    fontFamily: 'FredokaBold',
  },
  deleteButton: {
    borderRadius: 15,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: '#fff0f3',
    borderWidth: 1,
    borderColor: '#ff6b8a',
  },
  deleteButtonText: {
    color: '#b00020',
    fontFamily: 'FredokaBold',
  },
  logoutButton: {
    marginTop: 18,
    alignItems: 'center',
    paddingVertical: 14,
  },
  logoutButtonText: {
    color: '#8D5E77',
    fontFamily: 'FredokaBold',
  },
});
