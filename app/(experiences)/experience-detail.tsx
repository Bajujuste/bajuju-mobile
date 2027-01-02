import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { posterDateFromIso } from '../../src/components/events/PosterCard';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBajujuPhotoPicker } from '../../src/components/useBajujuPhotoPicker';
import {
  Alert,
  Linking,
  Image,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { supabase } from '../../src/lib/supabase';
import {
  BajujuLocation,
  LOCATION_COLOR,
  LOCATION_COLOR_SOFT,
  loadBajujuLocation,
  locationAddressLine,
  withLocationIdentity,
} from '../../src/lib/bajujuLocations';
import { shareBajujuExperience } from '../../src/utils/shareBajuju';
import { addToGoogleCalendar } from '../../src/utils/googleCalendar';
import { categoryAllowsBringList, categoryAllowsWalkTogether, getExperienceCategoryIcon, normalizeExperienceCategory } from '@/constants/experienceCategories';
import { sendBajujuPushNotification } from '../../src/utils/bajujuNotifications';
import { enableBajujuNotificationsFromPrompt, shouldAskBajujuNotificationsAfterJoin } from '../../src/utils/bajujuNotificationPrompt';
import { BAJUJU_COLORS, BAJUJU_FONTS, BAJUJU_SHADOW } from '../../src/theme/bajujuTheme';
import { KeyboardAwareScrollView, useAndroidKeyboardHeight } from '../../src/components/KeyboardAwareScrollView';
import { useChatLiveRefresh } from '../../src/hooks/useChatLiveRefresh';
import { BajujuProfileButton } from '../../src/components/navigation/BajujuProfileButton';
import { BajujuAdminRing } from '../../src/components/profile/BajujuAdminRing';
import { useBajujuAdminIds } from '../../src/hooks/useBajujuAdminIds';
import { chatJoinLeaveKind, chatJoinLeaveText } from '../../src/utils/chatJoinLeave';
import { BajujuLinkText } from '../../src/components/chat/BajujuLinkText';
import { BajujuChatPhoto, BajujuChatPhotoButton } from '../../src/components/chat/BajujuChatPhoto';
import { useBajujuMessageReactions } from '../../src/hooks/useBajujuMessageReactions';
import { BajujuReactionChips, BajujuReactionPicker } from '../../src/components/chat/BajujuMessageReactions';
import { BajujuReportMessageModal } from '../../src/components/chat/BajujuReportMessageModal';
import { BajujuPhotoViewer } from '../../src/components/chat/BajujuPhotoViewer';
import { CHAT_PHOTO_PLACEHOLDER, chatPhotoCaption } from '../../src/lib/bajujuChatPhotos';
import { loadPremiumFullFeatureEventIds, loadPromotedEventIds } from '../../src/lib/promotedEvents';
import { useBajujuAuthorProfiles } from '../../src/hooks/useBajujuAuthorProfiles';
import { BajujuCancelEventModal } from '../../src/components/experiences/BajujuCancelEventModal';
import { BajujuLeaveEventModal } from '../../src/components/experiences/BajujuLeaveEventModal';
import { BajujuWalkTogetherCard } from '../../src/components/experiences/BajujuWalkTogetherCard';
import { BajujuRemoveParticipantModal } from '../../src/components/experiences/BajujuRemoveParticipantModal';
import { BajujuEventPolls } from '../../src/components/experiences/BajujuEventPolls';
import { BajujuBringList } from '../../src/components/experiences/BajujuBringList';
import { ADMIN_AS_BAJUJU_HINT, sendChatAsBajuju, sendVoiceAsBajuju } from '../../src/utils/sendChatAsBajuju';
import { BajujuChatVoiceButton, BajujuChatVoiceMessage } from '../../src/components/chat/BajujuChatVoice';
import { CHAT_VOICE_PLACEHOLDER, chatVoiceCaption } from '../../src/lib/bajujuChatVoice';
import { effectiveAdminAsync } from '../../src/lib/adminViewMode';
import { savePendingEventLink } from '../../src/lib/pendingEventLink';
import { loadEventGroupNames } from '../../src/lib/eventCards';
import { meetingPlaceOneLine, splitMeetingPlace } from '../../src/utils/meetingPlace';

const bajujuLogo = require('../../assets/brand/bajuju-logo.png');


const PREMIUM_CHAT_OPEN_DAYS_BEFORE = 7;
const PREMIUM_CHAT_LOCKED_TEXT =
  'La Chat verrà attivata 7 giorni prima dell’evento per evitare l’arrivo di notifiche indesiderate.\n\nPer qualsiasi info sull’evento utilizza il tasto Chiedi a Bajuju presente in home';

type ActivityRow = {
  id?: string;
  creator_id?: string | null;
  organizer_id?: string | null;
  created_by?: string | null;
  user_id?: string | null;
  profile_id?: string | null;
  title?: string | null;
  category?: string | null;
  city?: string | null;
  province?: string | null;
  activity_date?: string | null;
  activity_time?: string | null;
  description?: string | null;
  meeting_place?: string | null;
  max_participants?: number | null;
  // Persone senza Bajuju aggiunte dall'organizzatore: occupano posti come i partecipanti.
  external_guests?: number | null;
  join_approval_required?: boolean | null;
  min_age?: number | null;
  max_age?: number | null;
  budget_amount?: number | null;
  image_url?: string | null;
  photo_url?: string | null;
  cover_url?: string | null;
  activity_image_url?: string | null;
  location_owner_id?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
};

type ParticipantRow = {
  activity_id?: string | null;
  user_id?: string | null;
  status?: string | null;
};

type ActivityJoinState = 'none' | 'owner' | 'joined' | 'pending' | 'approved' | 'rejected';

type ActivityJoinRequest = {
  user_id?: string | null;
  nickname?: string | null;
  avatar_url?: string | null;
  age_range?: string | null;
  gender?: string | null;
  origin?: string | null;
  requested_at?: string | null;
};

// Persona in lista d'attesa (visibile solo all'organizzatore e agli admin).
type ActivityWaitlistEntry = {
  user_id?: string | null;
  nickname?: string | null;
  avatar_url?: string | null;
  age_range?: string | null;
  gender?: string | null;
  origin?: string | null;
  joined_at?: string | null;
};

type ProfileRow = {
  id?: string;
  user_id?: string;
  full_name?: string | null;
  display_name?: string | null;
  name?: string | null;
  nome?: string | null;
  username?: string | null;
  first_name?: string | null;
  nickname?: string | null;
  email?: string | null;
  avatar_url?: string | null;
  photo_url?: string | null;
  profile_photo_url?: string | null;
  profile_image_url?: string | null;
  image_url?: string | null;
  foto?: string | null;
  age?: number | null;
};

type AlbumPhotoRow = {
  id?: string | number;
  activity_id?: string | null;
  event_id?: string | null;
  user_id?: string | null;
  profile_id?: string | null;
  photo_url?: string | null;
  image_url?: string | null;
  url?: string | null;
  created_at?: string | null;
};

type MessageRow = {
  id?: string;
  activity_id?: string | null;
  user_id?: string | null;
  sender_id?: string | null;
  message?: string | null;
  content?: string | null;
  body?: string | null;
  image_url?: string | null;
  audio_url?: string | null;
  audio_duration_ms?: number | null;
  created_at?: string | null;
  deleted_at?: string | null;
};

function formatDateItalian(value: string | null | undefined) {
  if (!value) return 'Data da definire';

  const parts = value.split('-');
  if (parts.length !== 3) return value;

  const [year, month, day] = parts;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (Number.isNaN(date.getTime())) return `${day}/${month}/${year}`;
  const weekdays = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
  const months = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  return `${weekdays[date.getDay()]} ${date.getDate()} ${months[date.getMonth()]}`;
}

function participantIsActive(row: ParticipantRow) {
  const status = String(row.status || '').toLowerCase().trim();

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
}

function getExperienceCreatorId(experience: ActivityRow | null) {
  return String(
    experience?.creator_id ||
      experience?.organizer_id ||
      experience?.created_by ||
      experience?.user_id ||
      experience?.profile_id ||
      ''
  ).trim();
}

function profileName(profile: ProfileRow | undefined, index: number) {
  if (!profile) return `Partecipante ${index + 1}`;

  const value =
    profile.full_name ||
    profile.display_name ||
    profile.name ||
    profile.nome ||
    profile.username ||
    profile.first_name ||
    profile.nickname ||
    '';

  return value ? String(value).trim() : `Partecipante ${index + 1}`;
}

// Nome di chi ha scritto in chat: mai "Partecipante N".
function authorName(profile: ProfileRow | undefined) {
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

function profilePhotoUrl(profile: ProfileRow | undefined) {
  return (
    profile?.avatar_url ||
    profile?.photo_url ||
    profile?.profile_photo_url ||
    profile?.profile_image_url ||
    profile?.image_url ||
    profile?.foto ||
    ''
  );
}

function experiencePhotoUrl(experience: ActivityRow | null) {
  return (
    experience?.image_url ||
    experience?.photo_url ||
    experience?.cover_url ||
    experience?.activity_image_url ||
    ''
  );
}

function albumPhotoUrl(row: AlbumPhotoRow) {
  return String(row.photo_url || row.image_url || row.url || '').trim();
}

function albumPhotoOwnerId(row: AlbumPhotoRow) {
  return String(row.user_id || row.profile_id || '').trim();
}

function messageText(row: MessageRow) {
  return row.message || row.content || row.body || '';
}

function formatMessageTime(value: string | null | undefined) {
  if (!value) return '';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return date.toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function canInviteOutAfterExperience(experience: ActivityRow | null) {
  if (!experience?.activity_date || !experience?.activity_time) return false;

  const activityMoment = new Date(`${experience.activity_date}T${experience.activity_time}`);

  if (Number.isNaN(activityMoment.getTime())) return false;

  const oneMinuteAfter = activityMoment.getTime() + 60 * 1000;

  return Date.now() >= oneMinuteAfter;
}

export default function ExperienceDetailScreen() {
  const { pickPhoto, photoPickerModal } = useBajujuPhotoPicker();
  // SafeAreaView di react-native copre solo iOS: su Android la barra di navigazione
  // di sistema si sovrappone alla barra fissa in basso, quindi aggiungiamo l'inset a mano.
  const safeAreaInsets = useSafeAreaInsets();
  const androidBottomInset = Platform.OS === 'android' ? safeAreaInsets.bottom : 0;
  const pageScrollRef = useRef<any>(null);
  // Sondaggio aperto: avviso "Rispondi al sondaggio" in fondo alla chat; il tocco riporta su al sondaggio.
  const [openPollQuestion, setOpenPollQuestion] = useState<string | null>(null);
  const pageScrollYRef = useRef(0);
  const pollsAnchorRef = useRef<View | null>(null);
  const scrollToPolls = useCallback(() => {
    pollsAnchorRef.current?.measureInWindow((_x, y) => {
      const target = Math.max(0, pageScrollYRef.current + y - 120);
      pageScrollRef.current?.scrollTo({ y: target, animated: true });
    });
  }, []);
  const chatAutoScrollDoneRef = useRef(false);
  // Riquadro chat ad altezza fissa: scorre al suo interno e si apre sull'ultimo messaggio.
  const chatScrollRef = useRef<ScrollView | null>(null);
  const chatAtBottomRef = useRef(true);
  const [chatAtBottom, setChatAtBottom] = useState(true);

  // Android: la tastiera si sovrapponeva al campo della chat. Invece di calcolare dove sta la tastiera
  // (coordinate che cambiano da telefono a telefono), alziamo tutta la schermata della sua altezza vera,
  // letta da Reanimated. Se il sistema ha già rimpicciolito la schermata, togliamo quella parte.
  // Con la gestione tastiera nuova (build 1.0.5+) vale sempre 0: il campo lo porta su KeyboardAwareScrollView.
  const androidKeyboardHeight = useAndroidKeyboardHeight();
  const [screenHeight, setScreenHeight] = useState(0);
  const fullScreenHeightRef = useRef(0);
  const systemShrink = Math.max(0, fullScreenHeightRef.current - screenHeight);
  const androidKeyboardPad =
    Platform.OS === 'android' && androidKeyboardHeight > 0 ? Math.max(0, androidKeyboardHeight - systemShrink) : 0;
  const params = useLocalSearchParams<{ id?: string; section?: string }>();
  const experienceId = params.id;
  const requestedSection = params.section;

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const adminIds = useBajujuAdminIds();
  const [isCurrentUserAdmin, setIsCurrentUserAdmin] = useState(false);
  const [experience, setExperience] = useState<ActivityRow | null>(null);
  // Ultima versione dell'evento, per ricaricare i partecipanti da realtime/focus senza ricreare i listener.
  const experienceRef = useRef<ActivityRow | null>(null);
  experienceRef.current = experience;
  const [eventLocation, setEventLocation] = useState<BajujuLocation | null>(null);
  const [participants, setParticipants] = useState<ParticipantRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ProfileRow>>({});
  const [messages, setMessages] = useState<MessageRow[]>([]);
  // Messaggio fissato dall'organizzatore (o da un admin): resta sempre visibile sotto la chat.
  const [pinnedMessage, setPinnedMessage] = useState<MessageRow | null>(null);
  const [pinnedExpanded, setPinnedExpanded] = useState(false);
  // Profili di chi ha scritto in chat ma non è più tra i partecipanti (es. ha lasciato l'evento).
  const messageAuthorIds = useMemo(
    () => messages.map((item) => String(item.user_id || item.sender_id || '')).filter(Boolean),
    [messages]
  );
  const loadedProfileIds = useMemo(() => Object.keys(profiles), [profiles]);
  const authorProfiles = useBajujuAuthorProfiles(messageAuthorIds, loadedProfileIds);
  const [albumPhotos, setAlbumPhotos] = useState<AlbumPhotoRow[]>([]);
  const [selectedAlbumPhotoIndex, setSelectedAlbumPhotoIndex] = useState<number | null>(null);
  const [coverPhotoOpen, setCoverPhotoOpen] = useState(false);
  const [uploadingAlbumPhoto, setUploadingAlbumPhoto] = useState(false);
  const albumUploadLockRef = useRef(false);
  const [updatingCoverPhoto, setUpdatingCoverPhoto] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [joinState, setJoinState] = useState<ActivityJoinState>('none');
  const [joinRequests, setJoinRequests] = useState<ActivityJoinRequest[]>([]);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [waitlistEntries, setWaitlistEntries] = useState<ActivityWaitlistEntry[]>([]);
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [waitlistBusyUserId, setWaitlistBusyUserId] = useState('');
  const [reviewBusyUserId, setReviewBusyUserId] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'gallery'>('chat');
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [externalGuestsOpen, setExternalGuestsOpen] = useState(false);
  const [externalGuestsDraft, setExternalGuestsDraft] = useState(0);
  const [savingExternalGuests, setSavingExternalGuests] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatFocused, setChatFocused] = useState(false);

  const activeParticipants = useMemo(() => {
    const seen = new Set<string>();
    const rows: ParticipantRow[] = [];

    participants.filter(participantIsActive).forEach((participant) => {
      const userId = String(participant.user_id || '').trim();

      if (!userId || seen.has(userId)) return;

      seen.add(userId);
      rows.push(participant);
    });

    return rows;
  }, [participants]);

  const displayedParticipants = useMemo(() => {
    const creatorId = getExperienceCreatorId(experience);
    const seen = new Set<string>();
    const rows: ParticipantRow[] = [];

    if (creatorId && (creatorId === String(currentUserId || '') || Boolean(profiles[creatorId]))) {
      seen.add(creatorId);
      rows.push({ activity_id: experience?.id || null, user_id: creatorId, status: 'creator' });
    }

    activeParticipants.forEach((item) => {
      const userId = String(item.user_id || '').trim();

      if (!userId || seen.has(userId)) return;

      seen.add(userId);
      rows.push(item);
    });

    return rows;
  }, [activeParticipants, currentUserId, experience, profiles]);

  const isOrganizer =
    Boolean(currentUserId) &&
    Boolean(getExperienceCreatorId(experience)) &&
    String(currentUserId) === getExperienceCreatorId(experience);

  const isParticipant = activeParticipants.some(
    (item) => String(item.user_id || '') === String(currentUserId || '')
  );

  const canEditExperience = isOrganizer || isCurrentUserAdmin;
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{ userId: string; name: string } | null>(null);
  // Evento promozionale Bajuju: il numero di iscritti non si mostra (solo organizzatore e admin lo vedono).
  const [isPromoted, setIsPromoted] = useState(false);
  // Premium "normale" (app_settings.premium_full_features_event_ids): resta premium ma con chat e partecipanti come un evento normale.
  const [promotedFullFeatures, setPromotedFullFeatures] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadPromotedEventIds().then((ids) => { if (alive) setIsPromoted(Boolean(experienceId && ids.has(String(experienceId)))); });
    void loadPremiumFullFeatureEventIds().then((ids) => { if (alive) setPromotedFullFeatures(Boolean(experienceId && ids.has(String(experienceId)))); });
    return () => { alive = false; };
  }, [experienceId]);
  // Evento creato da un gruppo: come organizzatore si mostra il nome del gruppo.
  const [groupOrganizerName, setGroupOrganizerName] = useState('');
  useEffect(() => {
    let alive = true;
    if (!experienceId) return;
    void loadEventGroupNames([String(experienceId)])
      .then((names) => { if (alive) setGroupOrganizerName(names[String(experienceId)] || ''); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [experienceId]);
  const promotedRestricted = isPromoted && !promotedFullFeatures;
  const hideParticipantCount = promotedRestricted && !canEditExperience;
  const canManageJoinRequests = isOrganizer || isCurrentUserAdmin;

  // Utenti esterni (senza Bajuju) aggiunti dall'organizzatore: contano nel numero e nei posti.
  const externalGuests = Math.max(Number(experience?.external_guests || 0), 0);
  const participantCount = displayedParticipants.length + externalGuests;
  // Età media dei partecipanti (organizzatore compreso): conta solo chi ha l'età nel profilo.
  const averageAge = useMemo(() => {
    const ages = displayedParticipants
      .map((participant) => Number(profiles[String(participant.user_id || '')]?.age))
      .filter((age) => Number.isFinite(age) && age >= 14 && age <= 100);
    if (ages.length === 0) return null;
    return Math.round(ages.reduce((sum, age) => sum + age, 0) / ages.length);
  }, [displayedParticipants, profiles]);
  const userAlbumPhotoCount = albumPhotos.filter((photo) => albumPhotoOwnerId(photo) === String(currentUserId || '')).length;
  const canUseAlbum = Boolean(currentUserId && (isOrganizer || isParticipant));
  const albumIsFull = albumPhotos.length >= 15;
  const userAlbumLimitReached = userAlbumPhotoCount >= 3;

  const visibleAlbumPhotos = albumPhotos.filter((photo) => !!albumPhotoUrl(photo));
  const selectedAlbumPhoto =
    selectedAlbumPhotoIndex !== null ? visibleAlbumPhotos[selectedAlbumPhotoIndex] : null;
  const selectedAlbumPhotoUrl = selectedAlbumPhoto ? albumPhotoUrl(selectedAlbumPhoto) : '';

  function openAlbumPhoto(index: number) {
    setSelectedAlbumPhotoIndex(index);
  }

  function closeAlbumPhoto() {
    setSelectedAlbumPhotoIndex(null);
  }

  function showPreviousAlbumPhoto() {
    if (selectedAlbumPhotoIndex === null || visibleAlbumPhotos.length === 0) return;
    setSelectedAlbumPhotoIndex(
      selectedAlbumPhotoIndex === 0 ? visibleAlbumPhotos.length - 1 : selectedAlbumPhotoIndex - 1
    );
  }

  function showNextAlbumPhoto() {
    if (selectedAlbumPhotoIndex === null || visibleAlbumPhotos.length === 0) return;
    setSelectedAlbumPhotoIndex(
      selectedAlbumPhotoIndex >= visibleAlbumPhotos.length - 1 ? 0 : selectedAlbumPhotoIndex + 1
    );
  }

  const maxParticipants = Number(experience?.max_participants || 0);
  const isFull = maxParticipants > 0 && participantCount >= maxParticipants;
  const approvalRequired = experience?.join_approval_required === true;

  // Gli admin leggono e scrivono in tutte le chat; dove non partecipano scrivono come "Bajuju".
  const writesAsBajuju = isCurrentUserAdmin && !isOrganizer && !isParticipant;
  const canUseChat = isOrganizer || isParticipant || isCurrentUserAdmin;
  const canShowInviteOut = canUseChat && canInviteOutAfterExperience(experience);
  // Eventi premium (promozionali): la chat c'è, ma gli utenti possono scrivere solo dagli ultimi 7 giorni
  // prima dell'evento (meno notifiche indesiderate). Gli admin scrivono sempre. Blocco anche in DB (policy RLS).
  const premiumChatOpensAt = useMemo(() => {
    if (!experience?.activity_date) return null;
    const time = experience.activity_time ? String(experience.activity_time).slice(0, 8) : '00:00:00';
    const start = new Date(`${experience.activity_date}T${time}`);
    if (Number.isNaN(start.getTime())) return null;
    return start.getTime() - PREMIUM_CHAT_OPEN_DAYS_BEFORE * 24 * 60 * 60 * 1000;
  }, [experience?.activity_date, experience?.activity_time]);
  // Prima dei 7 giorni: la scritta resta come ultimo messaggio in fondo alla chat (per tutti) e sparisce da sola a 7 giorni.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (premiumChatOpensAt === null || nowTick >= premiumChatOpensAt) return;
    const timer = setTimeout(() => setNowTick(Date.now()), Math.min(premiumChatOpensAt - nowTick + 1000, 60 * 60 * 1000));
    return () => clearTimeout(timer);
  }, [premiumChatOpensAt, nowTick]);
  const premiumChatBeforeOpen = isPromoted && premiumChatOpensAt !== null && nowTick < premiumChatOpensAt;
  // Organizzatore e admin scrivono sempre; gli altri solo dagli ultimi 7 giorni.
  const premiumChatLocked = premiumChatBeforeOpen && !isCurrentUserAdmin && !isOrganizer;
  const chatHidden = false;
  const visibleTab: 'chat' | 'gallery' = chatHidden ? 'gallery' : activeTab;

  useChatLiveRefresh(
    experienceId && canUseChat && !chatHidden
      ? () => {
          void loadMessages(experienceId);
          void loadPinnedMessage(experienceId);
        }
      : null
  );

  const [reactingTo, setReactingTo] = useState<string | null>(null);
  const [reportingMessage, setReportingMessage] = useState<MessageRow | null>(null);
  const reactions = useBajujuMessageReactions('activity', experienceId, currentUserId, canUseChat && !chatHidden);
  // "Segnala messaggio" sta nel menù che si apre tenendo premuto, solo sui messaggi degli altri.
  const reportTarget = reactingTo
    ? messages.find((m) => {
        const authorId = String(m.user_id || m.sender_id || '');
        return String(m.id || '') === reactingTo && !m.deleted_at && Boolean(authorId) && authorId !== currentUserId;
      })
    : undefined;

  useEffect(() => {
    chatAutoScrollDoneRef.current = false;
  }, [experienceId, requestedSection]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (requestedSection !== 'chat') return;
    if (loading || !canUseChat || chatAutoScrollDoneRef.current) return;

    const timeout = setTimeout(() => {
      pageScrollRef.current?.scrollToEnd({ animated: true });
      chatAutoScrollDoneRef.current = true;
    }, 350);

    return () => clearTimeout(timeout);
  }, [canUseChat, loading, messages.length, requestedSection]);

  // Quando la schermata si è alzata sopra la tastiera, il campo della chat (in fondo alla pagina) torna visibile.
  useEffect(() => {
    if (Platform.OS !== 'android' || !chatFocused || androidKeyboardPad <= 0) return;
    const timeout = setTimeout(() => pageScrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(timeout);
  }, [androidKeyboardPad, chatFocused]);

  const loadParticipants = useCallback(async (activityId: string, loadedExperience?: ActivityRow | null) => {
    const participantsResult = await supabase
      .from('activity_participants')
      .select('activity_id,user_id,status')
      .eq('activity_id', activityId)
      .limit(200);

    // In caso di errore (es. rete assente) si tiene l'elenco già mostrato.
    if (participantsResult.error) return;

    // La RLS nasconde già i partecipanti bloccati in entrambe le direzioni.
    const rows = ((participantsResult.data || []) as ParticipantRow[]).filter(participantIsActive);
    setParticipants(rows);

    const userIds = rows
      .map((item) => String(item.user_id || ''))
      .filter(Boolean);

    const sourceExperience = loadedExperience ?? null;
    const creatorId = getExperienceCreatorId(sourceExperience);

    if (creatorId && !userIds.includes(creatorId)) {
      userIds.push(creatorId);
    }

    const uniqueUserIds = [...new Set(userIds)];

    if (uniqueUserIds.length === 0) {
      setProfiles({});
      return;
    }

    const nextProfiles: Record<string, ProfileRow> = {};

    const profilesResult = await supabase
      .from('profiles')
      .select('*')
      .in('id', uniqueUserIds);

    const loadedProfiles = await withLocationIdentity((profilesResult.data || []) as ProfileRow[], {
      idKey: 'id',
      nameKeys: ['full_name', 'nickname'],
      avatarKey: 'avatar_url',
    });

    loadedProfiles.forEach((profile) => {
      const id = String(profile.id || '');
      if (id) nextProfiles[id] = profile;
    });

    setProfiles(nextProfiles);
  }, []);

  const loadMessages = useCallback(async (activityId: string) => {
    const messagesResult = await supabase
      .from('activity_messages')
      .select('*')
      .eq('activity_id', activityId)
      // Ultimi 100 messaggi: ordine decrescente per il limite, poi invertito per mostrarli dal più vecchio.
      .order('created_at', { ascending: false })
      .limit(100);

    // In caso di errore (es. rete assente) si tengono i messaggi già mostrati.
    if (messagesResult.error) return;

    setMessages(((messagesResult.data || []) as MessageRow[]).reverse());
  }, []);

  const loadPinnedMessage = useCallback(async (activityId: string) => {
    const pinResult = await supabase
      .from('activity_pinned_messages')
      .select('message_id')
      .eq('activity_id', activityId)
      .maybeSingle();
    if (pinResult.error) return;
    const messageId = pinResult.data?.message_id ? String(pinResult.data.message_id) : '';
    if (!messageId) {
      setPinnedMessage(null);
      return;
    }
    const messageResult = await supabase
      .from('activity_messages')
      .select('*')
      .eq('id', messageId)
      .maybeSingle();
    if (messageResult.error) return;
    const row = (messageResult.data || null) as MessageRow | null;
    setPinnedMessage(row && !row.deleted_at ? row : null);
  }, []);

  const loadJoinApprovalState = useCallback(async (
    activityId: string,
    userId: string | null,
    loadedExperience: ActivityRow | null,
    isAdmin = false
  ) => {
    if (!userId) {
      setJoinState('none');
      setJoinRequests([]);
      setWaitlistEntries([]);
      return;
    }

    const organizerId = getExperienceCreatorId(loadedExperience);
    // Gli admin gestiscono le richieste di qualsiasi evento, senza diventare organizzatori visibili.
    const canManageRequests = organizerId === userId || isAdmin;

    const [stateResult, requestsResult, waitlistResult] = await Promise.all([
      supabase.rpc('get_activity_join_state' as any, { p_activity_id: activityId }),
      canManageRequests
        ? supabase.rpc('get_activity_join_requests' as any, { p_activity_id: activityId })
        : Promise.resolve({ data: [], error: null } as any),
      canManageRequests
        ? supabase.rpc('get_activity_waitlist' as any, { p_activity_id: activityId })
        : Promise.resolve({ data: [], error: null } as any),
    ]);

    if (!waitlistResult.error && Array.isArray(waitlistResult.data)) {
      setWaitlistEntries(await withLocationIdentity(waitlistResult.data as ActivityWaitlistEntry[], {
        idKey: 'user_id',
        nameKeys: ['nickname'],
        avatarKey: 'avatar_url',
      }));
    } else {
      setWaitlistEntries([]);
    }

    if (!stateResult.error) {
      setJoinState(String(stateResult.data || 'none') as ActivityJoinState);
    } else {
      setJoinState('none');
    }

    if (!requestsResult.error && Array.isArray(requestsResult.data)) {
      setJoinRequests(await withLocationIdentity(requestsResult.data as ActivityJoinRequest[], {
        idKey: 'user_id',
        nameKeys: ['nickname'],
        avatarKey: 'avatar_url',
      }));
    } else {
      setJoinRequests([]);
    }
  }, []);

  const loadExperience = useCallback(async () => {
    if (!experienceId) {
      setErrorMessage('Esperienza non trovata.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    const authResult = await supabase.auth.getUser();
    const userId = authResult.data.user?.id || null;
    setCurrentUserId(userId);
    setNeedsLogin(false);

    // Chi apre il link di un evento senza essere collegato non può leggerlo (RLS):
    // invece di "non disponibile" gli chiediamo di accedere e poi lo riapriamo.
    if (!userId) {
      await savePendingEventLink(String(experienceId));
      setExperience(null);
      setNeedsLogin(true);
      setErrorMessage('Per vedere questo evento accedi o iscriviti a Bajuju. È gratis!');
      setLoading(false);
      return;
    }

    let userIsAdmin = false;

    if (userId) {
      const profileResult = await supabase
        .from('profiles')
        .select('is_admin,is_deleted')
        .eq('id', userId)
        .maybeSingle();

      userIsAdmin = await effectiveAdminAsync(
        !profileResult.error &&
        profileResult.data?.is_admin === true &&
        profileResult.data?.is_deleted !== true
      );
      setIsCurrentUserAdmin(userIsAdmin);
    } else {
      setIsCurrentUserAdmin(false);
    }

    const result = await supabase
      .from('activities')
      .select('*')
      .eq('id', experienceId)
      .single();

    if (result.error) {
      setExperience(null);
      setParticipants([]);
      setProfiles({});
      setMessages([]);
      setAlbumPhotos([]);
      setErrorMessage('Esperienza non disponibile.');
      setLoading(false);
      return;
    }

    const loadedExperience = result.data as ActivityRow;

    setExperience(loadedExperience);

    const locationOwnerId = String(loadedExperience.location_owner_id || '').trim();
    setEventLocation(
      locationOwnerId ? await loadBajujuLocation(locationOwnerId).catch(() => null) : null
    );

    await Promise.all([
      loadParticipants(experienceId, loadedExperience),
      loadMessages(experienceId),
      loadJoinApprovalState(experienceId, userId, loadedExperience, userIsAdmin),
    ]);

    setLoading(false);
  }, [experienceId, loadJoinApprovalState, loadMessages, loadParticipants]);

  useEffect(() => {
    loadExperience();
  }, [loadExperience]);

  // Quando si torna su questa pagina (es. dopo "Modifica evento") ricarica in silenzio
  // titolo, descrizione e dati dell'evento, senza rotella di caricamento.
  const detailFocusedOnceRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!detailFocusedOnceRef.current) {
        detailFocusedOnceRef.current = true;
        return;
      }
      if (!experienceId) return;
      let cancelled = false;
      void (async () => {
        const refreshed = await supabase
          .from('activities')
          .select('*')
          .eq('id', experienceId)
          .maybeSingle();
        if (!cancelled && !refreshed.error && refreshed.data) {
          setExperience(refreshed.data as ActivityRow);
          // Anche i partecipanti: chi è uscito o entrato nel frattempo deve sparire/apparire.
          void loadParticipants(experienceId, refreshed.data as ActivityRow);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [experienceId, loadParticipants])
  );

  useEffect(() => {
    if (requestedSection === 'requests' && joinRequests.length > 0) {
      setRequestsOpen(true);
    }
  }, [joinRequests.length, requestedSection]);

  useEffect(() => {
    if (requestedSection === 'waitlist' && waitlistEntries.length > 0) {
      setWaitlistOpen(true);
    }
  }, [waitlistEntries.length, requestedSection]);

  useEffect(() => {
    if (!experienceId) return;

    // Nome univoco per istanza: supabase.channel() riusa un canale con lo stesso nome ancora aperto
    // (es. schermata aperta due volte da una push) e registrare postgres_changes su un canale già
    // collegato genera un errore.
    const channel = supabase
      .channel(`experience-messages-${experienceId}-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'activity_messages',
          filter: `activity_id=eq.${experienceId}`,
        },
        () => {
          void loadMessages(experienceId);
          void loadPinnedMessage(experienceId);
          // Iscrizione, uscita e rimozione scrivono sempre una nuvoletta in chat:
          // ricarico anche i partecipanti, così chi esce sparisce subito dall'elenco.
          void loadParticipants(experienceId, experienceRef.current);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'activity_pinned_messages',
          filter: `activity_id=eq.${experienceId}`,
        },
        () => {
          void loadPinnedMessage(experienceId);
        }
      )
      .subscribe((status) => {
        // Dopo una riconnessione recupera i messaggi arrivati mentre il canale era giù.
        if (status === 'SUBSCRIBED') {
          void loadMessages(experienceId);
          void loadPinnedMessage(experienceId);
          if (experienceRef.current) void loadParticipants(experienceId, experienceRef.current);
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [experienceId, loadMessages, loadParticipants, loadPinnedMessage]);

  function showJoinNotificationAsk(title: string, message: string, userId: string) {
    Alert.alert(title, message, [
      { text: 'Più tardi', style: 'cancel' },
      {
        text: 'Attiva notifiche',
        onPress: () => {
          void enableBajujuNotificationsFromPrompt(userId)
            .catch(() => console.log('Attivazione notifiche dopo Partecipa non riuscita.'));
        },
      },
    ]);
  }

  async function joinExperience() {
    if (!experienceId || joining) return;

    if (!currentUserId) {
      Alert.alert('Login richiesto', 'Devi essere collegato per partecipare.');
      return;
    }

    if (isOrganizer) {
      Alert.alert('La organizzi tu', 'Questa esperienza l’hai creata tu.');
      return;
    }

    if (isParticipant) {
      Alert.alert('Sei già dentro', 'Stai già partecipando a questa esperienza.');
      return;
    }

    if (isFull) {
      router.push({
        pathname: '/experience-waitlist' as any,
        params: { id: experienceId },
      });
      return;
    }

    setJoining(true);

    try {
      const result = await supabase.rpc('request_activity_join' as any, {
        p_activity_id: experienceId,
      });

      if (result.error) throw result.error;
      const data = result.data as any;

      if (data?.ok !== true) {
        const reason = String(data?.reason || '');

        if (reason === 'FULL') {
          Alert.alert(
            'Esperienza al completo',
            'Nel frattempo l’ultimo posto è stato occupato. Puoi entrare in lista d’attesa.',
            [
              { text: 'Chiudi', style: 'cancel' },
              {
                text: 'Lista d’attesa',
                onPress: () =>
                  router.push({
                    pathname: '/experience-waitlist' as any,
                    params: { id: experienceId },
                  }),
              },
            ]
          );
        } else if (reason === 'RESERVED') {
          Alert.alert(
            'Posto riservato',
            'Il posto libero è temporaneamente riservato a chi è prima in lista d’attesa.',
            [
              { text: 'Chiudi', style: 'cancel' },
              {
                text: 'Apri lista',
                onPress: () =>
                  router.push({
                    pathname: '/experience-waitlist' as any,
                    params: { id: experienceId },
                  }),
              },
            ]
          );
        } else if (reason === 'PROFILE_AGE_REQUIRED') {
          Alert.alert(
            'Età richiesta',
            'Inserisci la tua età precisa nel profilo prima di partecipare a un evento.',
            [
              { text: 'Annulla', style: 'cancel' },
              { text: 'Apri profilo', onPress: () => router.push('/profile' as any) },
            ]
          );
        } else if (reason === 'AGE_RESTRICTED') {
          Alert.alert('Evento riservato per età', 'La tua età non rientra nella fascia prevista per questo evento.');
        } else if (reason === 'BLOCKED') {
          Alert.alert('Non disponibile', 'Non puoi partecipare a questa esperienza.');
        } else if (reason === 'PAST' || reason === 'UNAVAILABLE') {
          Alert.alert('Esperienza non disponibile', 'Non è più possibile partecipare a questa esperienza.');
        } else {
          Alert.alert('Non disponibile', 'Non è possibile partecipare in questo momento.');
        }
        return;
      }

      if (String(data?.status || '') === 'already_joined') {
        setJoinState('joined');
        await loadParticipants(experienceId, experience);
        Alert.alert('Sei già dentro', 'Risulti già partecipante a questa esperienza.');
        return;
      }

      if (String(data?.status || '') === 'pending') {
        setJoinState('pending');
        const organizerId = getExperienceCreatorId(experience);
        // Se il server ha già avvisato l'organizzatore non mandiamo un secondo avviso.
        if (organizerId && organizerId !== currentUserId && data?.notified !== true) {
          await sendBajujuPushNotification({
            type: 'experience_join_request',
            targetUserId: organizerId,
            activityId: experienceId,
          }).catch(() => {
            console.log('Errore notifica richiesta partecipazione.');
          });
        }
        const requestText = data?.notified === true
          ? (approvalRequired
            ? 'Abbiamo chiesto all’organizzatore l’autorizzazione per la tua iscrizione.'
            : 'La tua richiesta è stata inviata. Entrerai nell’evento appena l’organizzatore ti accetta.')
          : 'L’organizzatore vedrà la tua richiesta direttamente dentro l’esperienza.';
        // Evento a ingresso libero ma il server ha messo la persona in attesa (blacklist
        // dell'organizzatore): avviso chiaro senza rivelare il motivo.
        const requestTitle = data?.notified === true && !approvalRequired
          ? 'Devi attendere l’ok dell’organizzatore'
          : 'Richiesta inviata';
        // Solo a chi non ha le notifiche attive: un unico avviso con il tasto per attivarle.
        if (await shouldAskBajujuNotificationsAfterJoin(currentUserId)) {
          showJoinNotificationAsk(requestTitle, `${requestText}\n\nAttiva le notifiche per sapere subito quando ti accettano.`, currentUserId);
        } else {
          Alert.alert(requestTitle, requestText);
        }
        return;
      }

      const organizerId = getExperienceCreatorId(experience);
      if (organizerId && organizerId !== currentUserId) {
        await sendBajujuPushNotification({
          type: 'new_participant',
          targetUserId: organizerId,
          activityId: experienceId,
        }).catch(() => {
          console.log('Errore notifica nuovo partecipante.');
        });
      }

      setJoinState('joined');
      await loadParticipants(experienceId, experience);
      await loadMessages(experienceId);
      if (await shouldAskBajujuNotificationsAfterJoin(currentUserId)) {
        showJoinNotificationAsk('Ci sei!', 'Partecipazione registrata.\n\nAttiva le notifiche per ricevere il promemoria e gli aggiornamenti dell’evento.', currentUserId);
      } else {
        Alert.alert('Ci sei!', 'Partecipazione registrata.');
      }
    } catch (error: unknown) {
      console.log('Errore partecipazione esperienza.');
      Alert.alert(
        'Errore partecipazione',
        error instanceof Error
          ? error.message
          : 'Non sono riuscito a registrare la partecipazione. Riprova tra poco.'
      );
    } finally {
      setJoining(false);
    }
  }

  async function cancelJoinRequest() {
    if (!experienceId || !currentUserId || joining) return;

    setJoining(true);
    try {
      const result = await supabase.rpc('cancel_activity_join_request' as any, {
        p_activity_id: experienceId,
      });
      if (result.error) throw result.error;
      setJoinState('none');
      Alert.alert('Richiesta annullata', 'La richiesta di partecipazione è stata annullata.');
    } catch (error: unknown) {
      Alert.alert(
        'Errore',
        error instanceof Error ? error.message : 'Non sono riuscito ad annullare la richiesta.'
      );
    } finally {
      setJoining(false);
    }
  }

  // Organizzatore/admin fa entrare (o toglie) una persona dalla lista d'attesa.
  // Se l'evento è pieno, il database aumenta di 1 i posti in automatico.
  async function reviewWaitlistEntry(entryUserId: string, accept: boolean) {
    if (!experienceId || !currentUserId || !canManageJoinRequests || !entryUserId || waitlistBusyUserId) return;

    setWaitlistBusyUserId(entryUserId);
    try {
      const result = await supabase.rpc('review_activity_waitlist' as any, {
        p_activity_id: experienceId,
        p_user_id: entryUserId,
        p_accept: accept,
      });
      if (result.error) throw result.error;
      const data = (result.data || {}) as any;

      if (accept && data?.capacityRaised && Number(data?.maxParticipants) > 0) {
        const newMax = Number(data.maxParticipants);
        setExperience((current) => (current ? ({ ...current, max_participants: newMax } as ActivityRow) : current));
      }

      const refreshed = await supabase.from('activities').select('*').eq('id', experienceId).maybeSingle();
      const latestExperience = (!refreshed.error && refreshed.data ? (refreshed.data as ActivityRow) : experience);
      if (!refreshed.error && refreshed.data) setExperience(refreshed.data as ActivityRow);

      await Promise.all([
        loadParticipants(experienceId, latestExperience),
        loadJoinApprovalState(experienceId, currentUserId, latestExperience, isCurrentUserAdmin),
      ]);

      if (accept && data?.capacityRaised) {
        Alert.alert('Fatto', `Persona aggiunta. I posti sono saliti a ${Number(data?.maxParticipants) || 'uno in più'}.`);
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String((error as any)?.message || error || '');
      if (message.includes('BAJUJU_PROFILE_AGE_REQUIRED')) {
        Alert.alert('Età mancante', 'Questo utente deve inserire la sua età precisa prima di poter essere accettato.');
      } else if (message.includes('BAJUJU_AGE_RESTRICTED')) {
        Alert.alert('Fuori fascia', 'Questo utente non rientra nella fascia d’età impostata per l’evento.');
      } else if (message.includes('BAJUJU_WAITLIST_NOT_FOUND')) {
        Alert.alert('Lista d’attesa', 'Questa persona non è più in lista d’attesa.');
        void loadJoinApprovalState(experienceId, currentUserId, experience, isCurrentUserAdmin);
      } else {
        Alert.alert('Errore', message || 'Non sono riuscito a gestire la lista d’attesa.');
      }
    } finally {
      setWaitlistBusyUserId('');
    }
  }

  async function reviewJoinRequest(requestUserId: string, accept: boolean) {
    if (!experienceId || !currentUserId || !canManageJoinRequests || !requestUserId || reviewBusyUserId) return;

    setReviewBusyUserId(requestUserId);
    try {
      const result = await supabase.rpc('review_activity_join_request' as any, {
        p_activity_id: experienceId,
        p_user_id: requestUserId,
        p_accept: accept,
      });
      if (result.error) throw result.error;

      await Promise.all([
        loadParticipants(experienceId, experience),
        loadJoinApprovalState(experienceId, currentUserId, experience, isCurrentUserAdmin),
      ]);

      await sendBajujuPushNotification({
        type: accept ? 'experience_join_accepted' : 'experience_join_rejected',
        targetUserId: requestUserId,
        activityId: experienceId,
      }).catch(() => {
        console.log('Errore notifica esito richiesta partecipazione.');
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error || '');
      if (message.includes('BAJUJU_EVENT_FULL') || message.includes('BAJUJU_SPOT_RESERVED')) {
        Alert.alert('Evento al completo', 'Non ci sono posti disponibili in questo momento. La richiesta resta in attesa.');
      } else if (message.includes('BAJUJU_PROFILE_AGE_REQUIRED')) {
        Alert.alert('Età mancante', 'Questo utente deve inserire la sua età precisa prima di poter essere accettato.');
      } else if (message.includes('BAJUJU_AGE_RESTRICTED')) {
        Alert.alert('Fuori fascia', 'Questo utente non rientra più nella fascia d’età impostata per l’evento. La richiesta resta in attesa.');
      } else {
        Alert.alert('Errore richiesta', message || 'Non sono riuscito a gestire la richiesta.');
      }
    } finally {
      setReviewBusyUserId('');
    }
  }

  // Apre le indicazioni di Google Maps dalla posizione attuale al luogo dell'esperienza
  // (stesso link del tasto "Guidami" della mappa).
  function openDirections() {
    if (!experience) return;
    const lat = Number(eventLocation ? eventLocation.latitude : experience.latitude);
    const lng = Number(eventLocation ? eventLocation.longitude : experience.longitude);
    // Number(null) = 0: la posizione finta 0,0 viene scartata.
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
    const destination = hasCoords
      ? `${lat},${lng}`
      : [
          eventLocation ? locationAddressLine(eventLocation) : meetingPlaceOneLine(experience.meeting_place),
          eventLocation ? null : experience.city,
        ]
          .filter(Boolean)
          .join(', ');
    if (!destination) {
      Alert.alert('Indirizzo mancante', 'Questa esperienza non ha un indirizzo da raggiungere.');
      return;
    }
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
    void Linking.openURL(url).catch(() => Alert.alert('Google Maps', 'Non riesco ad aprire Google Maps.'));
  }

  async function leaveExperience(goodbye: string) {
    if (!experienceId || !currentUserId || leaving || isOrganizer) return;

    setLeaving(true);

    try {
      // Prima il saluto in chat (dopo l'uscita non si può più scrivere).
      const cleanGoodbye = goodbye.trim();
      const sent = await supabase.from('activity_messages').insert({
        activity_id: experienceId,
        sender_id: currentUserId,
        message: cleanGoodbye,
      });

      if (sent.error) {
        Alert.alert('Messaggio non inviato', sent.error.message);
        return;
      }

      if (Platform.OS !== 'web') {
        void supabase.functions
          .invoke('send-bajuju-chat-push', { body: { activityId: experienceId, message: cleanGoodbye } })
          .catch(() => {
            console.log('Push chat non disponibile.');
          });
      }

      const result = await supabase
        .from('activity_participants')
        .delete()
        .eq('activity_id', experienceId)
        .eq('user_id', currentUserId);

      if (result.error) {
        if (typeof window !== 'undefined') {
          window.alert(`Errore abbandono esperienza: ${result.error.message}`);
        }
        return;
      }

      setLeaveModalOpen(false);
      await loadParticipants(experienceId, experience);
      await loadMessages(experienceId);

      if (typeof window !== 'undefined') {
        window.alert('Hai abbandonato questa esperienza.');
      }
    } catch (error: any) {
      console.log('Errore abbandono esperienza.');

      if (typeof window !== 'undefined') {
        window.alert(
          error?.message ||
            'Non sono riuscito ad abbandonare l’esperienza. Riprova tra poco.'
        );
      }
    } finally {
      setLeaving(false);
    }
  }

  function cancelExperience() {
    if (!experienceId || !currentUserId || !canEditExperience) return;
    setCancelModalOpen(true);
  }

  async function sendChatMessage(imageUrl?: string, voice?: { url: string; durationMs: number }) {
    if (!experienceId || sendingMessage) return;

    const cleanMessage = voice
      ? CHAT_VOICE_PLACEHOLDER
      : newMessage.trim() || (imageUrl ? CHAT_PHOTO_PLACEHOLDER : '');

    if (!cleanMessage) return;

    if (!currentUserId) {
      if (typeof window !== 'undefined') {
        window.alert('Devi essere collegato per scrivere in chat.');
      }
      return;
    }

    if (!canUseChat) {
      if (typeof window !== 'undefined') {
        window.alert('Devi partecipare all’esperienza per scrivere in chat.');
      }
      return;
    }

    if (premiumChatLocked) return;

    setSendingMessage(true);

    try {
      const insertError = writesAsBajuju
        ? voice
          ? (await sendVoiceAsBajuju('activity', experienceId, voice.url, voice.durationMs)).error
          : (await sendChatAsBajuju('activity', experienceId, cleanMessage, imageUrl)).error
        : (
            await supabase.from('activity_messages').insert({
              activity_id: experienceId,
              sender_id: currentUserId,
              message: cleanMessage,
              ...(imageUrl ? { image_url: imageUrl } : {}),
              ...(voice ? { audio_url: voice.url, audio_duration_ms: Math.round(voice.durationMs) } : {}),
            })
          ).error?.message || null;

      if (insertError) {
        if (typeof window !== 'undefined') {
          window.alert(`Errore invio messaggio: ${insertError}`);
        }
        return;
      }

      // Un vocale non consuma il testo eventualmente già scritto nel campo.
      if (!voice) setNewMessage('');
      // Dopo l'invio si torna in fondo al riquadro per vedere il proprio messaggio.
      chatAtBottomRef.current = true;
      setChatAtBottom(true);
      await loadMessages(experienceId);

      if (Platform.OS !== 'web') {
        void supabase.functions
          .invoke('send-bajuju-chat-push', {
            body: {
              activityId: experienceId,
              message: cleanMessage,
              ...(writesAsBajuju ? { asBajuju: true } : {}),
            },
          })
          .then(({ error }) => {
            if (error) {
              console.log('Push chat non inviata.');
            }
          })
          .catch(() => {
            console.log('Push chat non disponibile.');
          });
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Errore imprevisto durante l’invio del messaggio.';

      Alert.alert('Errore invio messaggio', message);
    } finally {
      setSendingMessage(false);
    }
  }

  async function reportMessage(item: MessageRow, reason: string) {
    if (!experienceId || !currentUserId) {
      Alert.alert('Segnalazione', 'Devi essere collegato per segnalare un messaggio.');
      return;
    }

    const messageId = item.id;
    const reportedUserId = String(item.user_id || item.sender_id || '').trim();

    if (!messageId || !reportedUserId) {
      Alert.alert('Segnalazione', 'Non riesco a identificare questo messaggio.');
      return;
    }

    if (reportedUserId === currentUserId) {
      return;
    }

    try {
      const result = await supabase.from('message_reports').insert({
        message_id: messageId,
        activity_id: experienceId,
        event_id: experienceId,
        experience_id: experienceId,
        reporter_id: currentUserId,
        reported_by: currentUserId,
        user_id: reportedUserId,
        sender_id: reportedUserId,
        reported_user_id: reportedUserId,
        reason: `Messaggio chat segnalato: ${reason}`,
        message: messageText(item),
        content: messageText(item),
        body: messageText(item),
        text: messageText(item),
        status: 'open',
        report_status: 'open',
        reported_at: new Date().toISOString(),
      });

      if (result.error) {
        Alert.alert('Errore segnalazione', result.error.message);
        return;
      }

      Alert.alert('Messaggio segnalato', 'Grazie, lo controlleremo.');
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Errore imprevisto durante la segnalazione del messaggio.';

      Alert.alert('Errore segnalazione', message);
    }
  }

  function confirmReportMessage(item: MessageRow) {
    // Aspetta che il menù del tieni premuto si chiuda: su iOS due finestre insieme non si aprono.
    setTimeout(() => setReportingMessage(item), 400);
  }

  function canPinMessage(item: MessageRow | undefined) {
    if (!item || item.deleted_at || !item.id) return false;
    if (chatJoinLeaveKind(messageText(item))) return false;
    if (isCurrentUserAdmin) return true;
    const senderId = String(item.user_id || item.sender_id || '');
    return isOrganizer && Boolean(currentUserId) && senderId === String(currentUserId);
  }

  async function setChatPinnedMessage(messageId: string | null) {
    if (!experienceId) return;
    const previous = pinnedMessage;
    if (!messageId) setPinnedMessage(null);
    const { error } = await supabase.rpc('bajuju_set_pinned_message', {
      p_activity_id: experienceId,
      p_message_id: messageId,
    });
    if (error) {
      setPinnedMessage(previous);
      Alert.alert('Non riuscito', error.message || 'Non è stato possibile aggiornare il messaggio fissato.');
      return;
    }
    setPinnedExpanded(false);
    await loadPinnedMessage(experienceId);
  }

  function confirmUnpinMessage() {
    Alert.alert('Togli messaggio fissato', 'Il messaggio resta in chat, ma non sarà più fissato in basso.', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Togli', style: 'destructive', onPress: () => void setChatPinnedMessage(null) },
    ]);
  }

  function confirmDeleteMessage(item: MessageRow) {
    const messageId = String(item.id || '').trim();
    const authorId = String(item.user_id || item.sender_id || '').trim();
    if (!experienceId || !messageId || item.deleted_at || !currentUserId || authorId !== currentUserId) return;

    Alert.alert('Eliminare il messaggio?', 'Al suo posto resterà la scritta “Messaggio eliminato”.', [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Elimina',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const result = await supabase.rpc('bajuju_delete_my_message', { p_chat: 'activity', p_message_id: messageId });
            if (result.error) {
              Alert.alert('Messaggio non eliminato', 'Riprova tra poco.');
              return;
            }
            await loadMessages(experienceId);
          })();
        },
      },
    ]);
  }

  const loadAlbumPhotos = useCallback(async () => {
    if (!experienceId) {
      setAlbumPhotos([]);
      return;
    }

    try {
      const result = await supabase
        .from('event_album_photos')
        .select('*')
        .eq('activity_id', experienceId)
        .order('created_at', { ascending: false })
        .limit(15);

      if (!result.error && Array.isArray(result.data)) {
        setAlbumPhotos(result.data as AlbumPhotoRow[]);
        return;
      }

      const fallback = await supabase
        .from('event_album_photos')
        .select('*')
        .eq('event_id', experienceId)
        .order('created_at', { ascending: false })
        .limit(15);

      if (!fallback.error && Array.isArray(fallback.data)) {
        setAlbumPhotos(fallback.data as AlbumPhotoRow[]);
        return;
      }

      setAlbumPhotos([]);
    } catch {
      setAlbumPhotos([]);
    }
  }, [experienceId]);

  useFocusEffect(
    useCallback(() => {
      void loadAlbumPhotos();
    }, [loadAlbumPhotos])
  );

  const uploadAlbumPhoto = useCallback(async () => {
    if (!experienceId || !currentUserId || uploadingAlbumPhoto || albumUploadLockRef.current) return;

    if (!canUseAlbum) {
      window.alert('Solo organizzatore e partecipanti possono caricare foto nella galleria evento.');
      return;
    }

    if (albumIsFull) {
      window.alert('La galleria è piena: massimo 15 foto totali per evento.');
      return;
    }

    if (userAlbumLimitReached) {
      window.alert('Hai già caricato 3 foto per questo evento.');
      return;
    }

    albumUploadLockRef.current = true;
    setUploadingAlbumPhoto(true);

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        window.alert('Autorizza l’accesso alle immagini per caricare una foto.');
        return;
      }

      const picked = await pickPhoto({ quality: 0.78 });
      if (!picked) return;

      const asset = picked;
      const response = await fetch(asset.uri);
      const arrayBuffer = await response.arrayBuffer();

      const extensionFromUri = asset.uri.split('.').pop()?.split('?')[0]?.toLowerCase();
      const extension = extensionFromUri && extensionFromUri.length <= 5 ? extensionFromUri : 'jpg';
      const contentType = extension === 'png' ? 'image/png' : 'image/jpeg';
      const filePath = `${experienceId}/${currentUserId}-${Date.now()}.${extension}`;

      const uploadResult = await supabase.storage
        .from('event-photos')
        .upload(filePath, arrayBuffer, {
          contentType,
          upsert: true,
        });

      if (uploadResult.error) throw uploadResult.error;

      const publicUrlResult = supabase.storage.from('event-photos').getPublicUrl(filePath);
      const publicUrl = publicUrlResult.data.publicUrl;

      if (!publicUrl) throw new Error('URL foto non disponibile.');

      const insertResult = await supabase.from('event_album_photos').insert({
        activity_id: experienceId,
        event_id: experienceId,
        user_id: currentUserId,
        profile_id: currentUserId,
        photo_url: publicUrl,
        image_url: publicUrl,
        created_at: new Date().toISOString(),
      });

      if (insertResult.error) throw insertResult.error;

      window.alert('Foto caricata nella galleria.');
      await loadAlbumPhotos();
    } catch (error: unknown) {
      console.warn('[Galleria] caricamento foto non riuscito', error);
      window.alert('Non è stato possibile caricare la foto. Controlla la connessione e riprova tra poco.');
    } finally {
      albumUploadLockRef.current = false;
      setUploadingAlbumPhoto(false);
    }
  }, [
    albumIsFull,
    canUseAlbum,
    currentUserId,
    experienceId,
    loadAlbumPhotos,
    pickPhoto,
    uploadingAlbumPhoto,
    userAlbumLimitReached,
  ]);

  const updateCoverPhoto = useCallback(async () => {
    if (!experienceId || !currentUserId || !isOrganizer || updatingCoverPhoto) return;

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permesso richiesto", "Autorizza l’accesso alle immagini per scegliere la foto copertina.");
        return;
      }

      const picked = await pickPhoto({ aspect: [16, 9], quality: 0.8, fitWhole: true });
      if (!picked) return;

      setUpdatingCoverPhoto(true);

      const asset = picked;
      const response = await fetch(asset.uri);
      const arrayBuffer = await response.arrayBuffer();
      const filePath = `${experienceId}/${currentUserId}-cover-${Date.now()}.jpg`;

      const uploadResult = await supabase.storage
        .from("event-photos")
        .upload(filePath, arrayBuffer, {
          contentType: "image/jpeg",
          upsert: true,
        });

      if (uploadResult.error) throw uploadResult.error;

      const publicUrlResult = supabase.storage
        .from("event-photos")
        .getPublicUrl(filePath);

      const publicUrl = publicUrlResult.data.publicUrl;

      if (!publicUrl) throw new Error("URL pubblico della foto non disponibile.");

      const updateResult = await supabase
        .from("activities")
        .update({ photo_url: publicUrl })
        .eq("id", experienceId)
        .eq("creator_id", currentUserId);

      if (updateResult.error) throw updateResult.error;

      setExperience((current) =>
        current ? { ...current, photo_url: publicUrl } : current
      );

      Alert.alert("Foto aggiornata", "La foto copertina dell’evento è stata aggiornata.");
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : "Non sono riuscito ad aggiornare la foto copertina.";

      Alert.alert("Errore foto", message);
    } finally {
      setUpdatingCoverPhoto(false);
    }
  }, [currentUserId, experienceId, isOrganizer, pickPhoto, updatingCoverPhoto]);

  const shareExperience = () => {
    if (!experience) return;
    shareBajujuExperience({
      id: experienceId,
      title: experience.title,
      category: experience.category,
      city: experience.city,
      province: experience.province,
      date: experience.activity_date,
      time: experience.activity_time,
    });
  };

  const openEditExperience = () => {
    setMenuOpen(false);
    router.push({
      pathname: '/edit-experience' as any,
      params: { id: experienceId || '' },
    });
  };

  const openParticipantProfile = (userId: string) => {
    setParticipantsOpen(false);
    router.push({
      pathname: '/user-profile' as any,
      params: {
        userId,
        activityId: experienceId || '',
        postEvent: canShowInviteOut ? '1' : '0',
      },
    });
  };

  const creatorId = getExperienceCreatorId(experience);
  const creatorIndex = displayedParticipants.findIndex(
    (participant) => String(participant.user_id || '') === creatorId
  );
  const organizerName = groupOrganizerName || (creatorIndex >= 0 ? profileName(profiles[creatorId], creatorIndex) : '');
  const freeSpots = maxParticipants > 0 ? Math.max(maxParticipants - participantCount, 0) : null;
  const description = experience?.description || 'Descrizione non ancora disponibile.';
  const showBottomBar = !!experience && !loading && !errorMessage && !chatFocused;

  const isOfficialLocationEvent = Boolean(
    eventLocation && experience?.creator_id && experience.creator_id === eventLocation.ownerId
  );

  const meetingPlaceParts = splitMeetingPlace(experience?.meeting_place);

  const infoTiles: Array<{ label: string; value: string; subValue?: string; detail: string; valueStyle?: any }> = experience
    ? [
        {
          label: 'Quando',
          value: formatDateItalian(experience.activity_date),
          detail: experience.activity_time ? `ore ${String(experience.activity_time).slice(0, 5)}` : 'Ora da definire',
        },
        {
          label: eventLocation ? 'Dove' : 'Ritrovo',
          // Ritrovo in un locale: nome (es. Batik), sotto l'indirizzo, sotto Comune · Provincia.
          value: eventLocation?.name || meetingPlaceParts.name || meetingPlaceParts.address || experience.city || 'Non indicato',
          subValue: !eventLocation && meetingPlaceParts.name ? meetingPlaceParts.address : '',
          detail: `${experience.city || 'Comune'} · ${experience.province || 'Provincia'}`,
        },
        {
          label: 'Ingresso',
          value: approvalRequired ? 'Su richiesta' : 'Libero',
          valueStyle: approvalRequired ? styles.infoValueRequest : styles.infoValueFree,
          detail:
            experience.min_age !== null && experience.min_age !== undefined &&
            experience.max_age !== null && experience.max_age !== undefined
              ? `${experience.min_age}–${experience.max_age} anni`
              : 'Aperto a tutti',
        },
        {
          label: 'Budget',
          value:
            experience.budget_amount !== null && experience.budget_amount !== undefined
              ? `${experience.budget_amount} €`
              : 'Non indicato',
          // Con una cifra precisa si mostra solo la cifra (niente "Max" né "indicativo").
          detail:
            experience.budget_amount !== null && experience.budget_amount !== undefined
              ? ''
              : 'indicativo',
        },
      ]
    : [];

  function openExternalGuests() {
    setExternalGuestsDraft(externalGuests);
    setParticipantsOpen(false);
    setExternalGuestsOpen(true);
  }

  async function saveExternalGuests() {
    if (!experienceId || !canEditExperience || savingExternalGuests) return;
    setSavingExternalGuests(true);
    try {
      const result = await supabase.rpc('set_activity_external_guests' as any, {
        p_activity_id: experienceId,
        p_count: externalGuestsDraft,
      });
      if (result.error) throw result.error;
      const data = (result.data || {}) as any;
      if (!data?.ok) {
        if (data?.reason === 'NOT_ENOUGH_SPOTS') {
          const free = Number(data?.freeSpots || 0);
          Alert.alert(
            'Posti non sufficienti',
            free === 0
              ? 'L’evento è pieno. Aumenta i posti da Modifica evento per aggiungere utenti esterni.'
              : `Ci sono solo ${free} ${free === 1 ? 'posto libero' : 'posti liberi'}. Aumenta i posti da Modifica evento per aggiungerne di più.`
          );
        } else {
          Alert.alert('Non riuscito', 'Non è stato possibile salvare gli utenti esterni. Riprova.');
        }
        return;
      }
      setExperience((current) => (current ? ({ ...current, external_guests: externalGuestsDraft } as ActivityRow) : current));
      setExternalGuestsOpen(false);
    } catch {
      Alert.alert('Non riuscito', 'Non è stato possibile salvare gli utenti esterni. Riprova.');
    } finally {
      setSavingExternalGuests(false);
    }
  }

  const renderExternalGuestsRow = () =>
    externalGuests > 0 ? (
      <Pressable
        key="external-guests"
        style={styles.participantRow}
        disabled={!canEditExperience}
        onPress={openExternalGuests}
      >
        <View style={[styles.participantPhoto, styles.externalGuestsIcon]}>
          <Ionicons name="people-outline" size={22} color={BAJUJU_COLORS.plum} />
        </View>
        <View style={styles.participantInfo}>
          <Text style={styles.participantName} numberOfLines={1}>
            {externalGuests === 1 ? '1 utente esterno' : `${externalGuests} utenti esterni`}
          </Text>
          <Text style={[styles.participantRoleBadge, styles.normalRoleBadge]}>Senza Bajuju</Text>
        </View>
        {canEditExperience ? <Text style={styles.peopleLink}>Modifica</Text> : null}
      </Pressable>
    ) : null;

  const renderParticipantRow = (participant: ParticipantRow, index: number) => {
    const userId = String(participant.user_id || '');
    const isCreator = userId === creatorId;
    const profile = profiles[userId];
    const name = profileName(profile, index);
    const photo = profilePhotoUrl(profile);

    return (
      <Pressable
        key={`${userId}-${index}`}
        style={styles.participantRow}
        onPress={() => openParticipantProfile(userId)}
      >
        <BajujuAdminRing size={44} isAdmin={adminIds.has(userId)} userId={userId}>
          <Image
            source={photo ? { uri: photo } : bajujuLogo}
            style={[styles.participantPhoto, isCreator && styles.participantPhotoOrganizer]}
            resizeMode="cover"
          />
        </BajujuAdminRing>

        <View style={styles.participantInfo}>
          <Text style={styles.participantName} numberOfLines={1}>{name}</Text>
          <Text
            style={[
              styles.participantRoleBadge,
              isCreator ? styles.organizerRoleBadge : styles.normalRoleBadge,
            ]}
          >
            {isCreator ? 'Organizzatore' : 'Partecipante'}
          </Text>
        </View>

        {canEditExperience && !isCreator && userId !== String(currentUserId || '') ? (
          <Pressable
            style={styles.removeParticipantButton}
            accessibilityLabel={`Rimuovi ${name}`}
            onPress={(event) => {
              event.stopPropagation();
              setParticipantsOpen(false);
              setRemoveTarget({ userId, name });
            }}
          >
            <Text style={styles.removeParticipantButtonText}>Rimuovi</Text>
          </Pressable>
        ) : null}

        {canShowInviteOut && userId !== String(currentUserId || '') ? (
          <Pressable
            style={styles.inviteOutButton}
            onPress={(event) => {
              event.stopPropagation();
              setParticipantsOpen(false);
              router.push({
                pathname: '/user-profile' as any,
                params: {
                  userId,
                  activityId: experienceId || '',
                  postEvent: '1',
                },
              });
            }}
          >
            <Text style={styles.inviteOutButtonText}>Interagisci</Text>
          </Pressable>
        ) : null}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {photoPickerModal}
      <View
        style={{ flex: 1, paddingBottom: androidKeyboardPad }}
        onLayout={(event) => {
          const height = Math.round(event.nativeEvent.layout.height);
          if (androidKeyboardHeight === 0) fullScreenHeightRef.current = Math.max(fullScreenHeightRef.current, height);
          setScreenHeight(height);
        }}
      >
        <KeyboardAwareScrollView
          ref={pageScrollRef}
          scrollEventThrottle={100}
          onScroll={(event) => {
            pageScrollYRef.current = event.nativeEvent.contentOffset.y;
          }}
          contentContainerStyle={[
            styles.container,
            showBottomBar && { paddingBottom: 110 + androidBottomInset },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        >
          {loading || errorMessage || !experience ? (
            <View style={styles.stateBox}>
              <Pressable style={styles.stateBackButton} onPress={() => router.replace('/all-events' as any)}>
                <Ionicons name="chevron-back" size={16} color={C.plum} />
                <Text style={styles.stateBackText}>Tutti gli eventi</Text>
              </Pressable>
              <Text style={styles.messageText}>
                {loading ? 'Caricamento esperienza...' : errorMessage || 'Esperienza non trovata.'}
              </Text>
              {!loading && needsLogin ? (
                <View style={{ gap: 10 }}>
                  <Pressable style={styles.loginButton} onPress={() => router.push('/login' as any)}>
                    <Text style={styles.loginButtonText}>Accedi</Text>
                  </Pressable>
                  <Pressable style={[styles.loginButton, styles.registerButton]} onPress={() => router.push('/register' as any)}>
                    <Text style={[styles.loginButtonText, styles.registerButtonText]}>Iscriviti gratis</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : (
            <>
              <View style={styles.hero}>
                {experiencePhotoUrl(experience) ? (
                  <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={() => setCoverPhotoOpen(true)}
                    accessibilityRole="imagebutton"
                    accessibilityLabel="Vedi la foto intera"
                  >
                    {/* Sfondo sfocato + foto intera sopra: la foto non viene mai tagliata. */}
                    <Image
                      source={{ uri: experiencePhotoUrl(experience) }}
                      style={styles.heroImage}
                      resizeMode="cover"
                      blurRadius={18}
                    />
                    <Image
                      source={{ uri: experiencePhotoUrl(experience) }}
                      style={styles.heroImage}
                      resizeMode="contain"
                    />
                  </Pressable>
                ) : (
                  <Image source={bajujuLogo} style={styles.heroImage} resizeMode="cover" />
                )}
                <LinearGradient
                  colors={['rgba(20,4,12,0.1)', 'rgba(20,4,12,0.35)', 'rgba(20,4,12,0.95)']}
                  locations={[0, 0.45, 1]}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />

                <View style={styles.heroTopBar}>
                  <Pressable
                    style={styles.heroIconButton}
                    onPress={() => router.replace('/all-events' as any)}
                    accessibilityLabel="Torna a Trova esperienza"
                  >
                    <Ionicons name="chevron-back" size={20} color={BAJUJU_COLORS.plum} />
                  </Pressable>

                  <View style={styles.heroTopActions}>
                    <Pressable
                      style={styles.heroIconButton}
                      onPress={shareExperience}
                      accessibilityLabel="Condividi esperienza"
                    >
                      <Ionicons name="share-outline" size={19} color={BAJUJU_COLORS.plum} />
                    </Pressable>

                    {canEditExperience ? (
                      <Pressable
                        style={styles.heroIconButton}
                        onPress={() => setMenuOpen(true)}
                        accessibilityLabel="Gestisci esperienza"
                      >
                        <Ionicons name="ellipsis-horizontal" size={19} color={BAJUJU_COLORS.plum} />
                      </Pressable>
                    ) : null}

                    <BajujuProfileButton size={38} />
                  </View>
                </View>

                <View style={styles.heroText}>
                  {isOfficialLocationEvent && eventLocation ? (
                    <View style={styles.officialBadge}>
                      <Ionicons name="home" size={13} color={C.white} />
                      <Text style={styles.officialBadgeText} numberOfLines={1}>
                        Evento ufficiale · {eventLocation.name}
                      </Text>
                    </View>
                  ) : null}
                  {posterDateFromIso(experience.activity_date) ? (
                    <View style={styles.heroDate}>
                      <Text style={styles.heroDateDay}>{posterDateFromIso(experience.activity_date)?.day}</Text>
                      <Text style={styles.heroDateMonth}>{posterDateFromIso(experience.activity_date)?.month}</Text>
                    </View>
                  ) : null}
                  <Text style={styles.category}>
                    {getExperienceCategoryIcon(experience.category)} {normalizeExperienceCategory(experience.category).toUpperCase()}{experience.activity_time ? `  ·  ORE ${String(experience.activity_time).slice(0, 5)}` : ''}
                  </Text>
                  <Text style={styles.title} numberOfLines={3}>
                    {experience.title || 'Esperienza senza titolo'}
                  </Text>
                </View>
              </View>

              <View style={styles.content}>
                <View style={styles.infoGrid}>
                  {infoTiles.map((tile) => (
                    <View key={tile.label} style={styles.infoTile}>
                      <Text style={styles.infoLabel}>{tile.label}</Text>
                      <Text style={[styles.infoValue, tile.valueStyle]} numberOfLines={1}>{tile.value}</Text>
                      {tile.subValue ? <Text style={styles.infoSubValue} numberOfLines={1}>{tile.subValue}</Text> : null}
                      <Text style={styles.infoDetail} numberOfLines={1}>{tile.detail}</Text>
                    </View>
                  ))}
                </View>

                {experience?.activity_date ? (
                  <Pressable
                    style={styles.calendarButton}
                    onPress={() =>
                      void addToGoogleCalendar({
                        id: experienceId,
                        title: experience.title,
                        date: experience.activity_date,
                        time: experience.activity_time,
                        place: [
                          eventLocation ? `${eventLocation.name}, ${locationAddressLine(eventLocation)}` : meetingPlaceOneLine(experience.meeting_place),
                          eventLocation ? null : experience.city,
                        ]
                          .filter(Boolean)
                          .join(', '),
                        description: experience.description,
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Aggiungi a Google Calendar"
                  >
                    <Ionicons name="calendar-outline" size={18} color={BAJUJU_COLORS.pink} />
                    <Text style={styles.calendarButtonText}>Aggiungi a Google Calendar</Text>
                  </Pressable>
                ) : null}

                {currentUserId && experienceId && categoryAllowsWalkTogether(experience.category) ? (
                  <BajujuWalkTogetherCard
                    activityId={String(experienceId)}
                    currentUserId={String(currentUserId)}
                    getPerson={(userId) => ({
                      name: authorName(profiles[userId]),
                      photo: profilePhotoUrl(profiles[userId]),
                    })}
                  />
                ) : null}

                {eventLocation ? (
                  <Pressable
                    style={[styles.locationCard, isOfficialLocationEvent && styles.locationCardOfficial]}
                    onPress={() => router.push({ pathname: '/user-profile' as any, params: { userId: eventLocation.ownerId } })}
                    accessibilityRole="button"
                    accessibilityLabel={`Apri la pagina di ${eventLocation.name}`}
                  >
                    {eventLocation.photos[0] ? (
                      <Image
                        source={{ uri: eventLocation.photos[0] }}
                        style={[styles.locationCardPhoto, isOfficialLocationEvent && styles.locationCardPhotoOfficial]}
                        resizeMode="cover"
                      />
                    ) : null}
                    <View style={styles.locationCardCopy}>
                      <Text style={[styles.locationCardKicker, isOfficialLocationEvent && styles.locationCardTextOfficial]}>
                        {isOfficialLocationEvent ? 'Organizzato da' : 'Si svolge da'}
                      </Text>
                      <Text style={[styles.locationCardName, isOfficialLocationEvent && styles.locationCardTextOfficial]} numberOfLines={1}>
                        {eventLocation.name}
                      </Text>
                      <Text style={[styles.locationCardMeta, isOfficialLocationEvent && styles.locationCardMetaOfficial]} numberOfLines={1}>
                        {eventLocation.category} · {locationAddressLine(eventLocation)}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={isOfficialLocationEvent ? C.white : LOCATION_COLOR} />
                  </Pressable>
                ) : null}

                <Pressable onPress={() => setDescriptionExpanded((current) => !current)}>
                  <Text style={styles.description} numberOfLines={descriptionExpanded ? undefined : 3}>
                    {description}
                  </Text>
                  {description.length > 140 ? (
                    <Text style={styles.readMore}>{descriptionExpanded ? 'Mostra meno' : 'Leggi tutto'}</Text>
                  ) : null}
                </Pressable>

                <Pressable
                  style={styles.peopleRow}
                  disabled={hideParticipantCount}
                  onPress={() => {
                    // Evento premium: la lista non si apre, così non si possono contare i partecipanti.
                    if (!hideParticipantCount) setParticipantsOpen(true);
                  }}
                >
                  {displayedParticipants.length > 0 ? (
                    <View style={styles.peopleTop}>
                      <View style={styles.avatarStack}>
                        {displayedParticipants.slice(0, 5).map((participant, index) => {
                          const userId = String(participant.user_id || '');
                          const photo = profilePhotoUrl(profiles[userId]);
                          const isAdminUser = adminIds.has(userId);
                          return (
                            <BajujuAdminRing
                              key={`${userId}-${index}`}
                              size={34}
                              isAdmin={isAdminUser}
                              userId={userId}
                              style={[index > 0 && styles.stackAvatarOverlap, isAdminUser && styles.stackAvatarAdmin]}
                            >
                              <Image
                                source={photo ? { uri: photo } : bajujuLogo}
                                style={[
                                  styles.stackAvatar,
                                  userId === creatorId && styles.stackAvatarOrganizer,
                                ]}
                                resizeMode="cover"
                              />
                            </BajujuAdminRing>
                          );
                        })}
                      </View>
                      {hideParticipantCount ? null : <Text style={styles.peopleLink}>Vedi tutti ›</Text>}
                    </View>
                  ) : null}

                  <View style={styles.peopleCopy}>
                    <Text style={styles.peopleCount} numberOfLines={1}>
                      {hideParticipantCount ? 'Partecipanti' : `${participantCount}${maxParticipants > 0 ? ` / ${maxParticipants}` : ''} partecipanti`}
                    </Text>
                    <Text style={styles.peopleMeta}>
                      {displayedParticipants.length === 0
                        ? isOrganizer
                          ? 'Ancora nessuno, li vedrai qui'
                          : 'Puoi essere tu il primo'
                        : organizerName
                          ? `Organizza ${organizerName}`
                          : 'Guarda chi partecipa'}
                    </Text>
                    {externalGuests > 0 && !hideParticipantCount ? (
                      <Text style={styles.peopleMeta}>
                        {externalGuests === 1 ? 'di cui 1 utente esterno' : `di cui ${externalGuests} utenti esterni`}
                      </Text>
                    ) : null}
                    {averageAge !== null && !hideParticipantCount ? (
                      <Text style={styles.peopleMeta}>Età media {averageAge} anni</Text>
                    ) : null}
                  </View>
                </Pressable>

                {canEditExperience && !hideParticipantCount ? (
                  <Pressable style={styles.externalGuestsButton} onPress={openExternalGuests}>
                    <Ionicons name="person-add-outline" size={18} color={BAJUJU_COLORS.pink} />
                    <Text style={styles.externalGuestsButtonText}>
                      {externalGuests > 0 ? 'Modifica utenti esterni' : 'Aggiungi utenti esterni'}
                    </Text>
                  </Pressable>
                ) : null}

                {canManageJoinRequests && joinRequests.length > 0 ? (
                  <View style={styles.requestsCard}>
                    <Pressable
                      style={styles.requestsHeader}
                      onPress={() => setRequestsOpen((current) => !current)}
                    >
                      <Text style={styles.requestsTitle}>
                        {joinRequests.length === 1 ? '1 richiesta in attesa' : `${joinRequests.length} richieste in attesa`}
                      </Text>
                      <Ionicons
                        name={requestsOpen ? 'chevron-up' : 'chevron-down'}
                        size={18}
                        color={BAJUJU_COLORS.plum}
                      />
                    </Pressable>

                    {requestsOpen ? (
                      <View style={styles.requestsList}>
                        {joinRequests.map((request, index) => {
                          const requestUserId = String(request.user_id || '').trim();
                          const avatarUrl = String(request.avatar_url || '').trim();
                          const requestBusy = reviewBusyUserId === requestUserId;
                          return (
                            <View
                              key={requestUserId || String(index)}
                              style={[styles.requestRow, index > 0 && styles.requestBorder]}
                            >
                              <Pressable
                                onPress={() => {
                                  if (!requestUserId) return;
                                  router.push({ pathname: '/user-profile' as any, params: { userId: requestUserId } });
                                }}
                              >
                                <BajujuAdminRing size={44} isAdmin={adminIds.has(requestUserId)} userId={requestUserId}>
                                  <Image
                                    source={avatarUrl ? { uri: avatarUrl } : bajujuLogo}
                                    style={styles.requestAvatar}
                                    resizeMode="cover"
                                  />
                                </BajujuAdminRing>
                              </Pressable>

                              <View style={styles.requestMain}>
                                <Pressable
                                  disabled={!requestUserId}
                                  onPress={() => {
                                    if (!requestUserId) return;
                                    router.push({ pathname: '/user-profile' as any, params: { userId: requestUserId } });
                                  }}
                                >
                                  <Text style={styles.requestName}>{request.nickname || 'Utente Bajuju'}</Text>
                                  <Text style={styles.requestMeta}>
                                    {[
                                      request.gender || '',
                                      request.age_range ? `${request.age_range} anni` : '',
                                      request.origin || '',
                                    ].filter(Boolean).join(' · ') || 'Apri il profilo per vedere i dettagli'}
                                  </Text>
                                </Pressable>

                                <View style={styles.requestActions}>
                                  <Pressable
                                    style={[styles.rejectRequestButton, requestBusy && styles.buttonDisabled]}
                                    disabled={requestBusy}
                                    onPress={() => { void reviewJoinRequest(requestUserId, false); }}
                                  >
                                    <Text style={styles.rejectRequestText}>Rifiuta</Text>
                                  </Pressable>
                                  <Pressable
                                    style={[styles.acceptRequestButton, requestBusy && styles.buttonDisabled]}
                                    disabled={requestBusy}
                                    onPress={() => { void reviewJoinRequest(requestUserId, true); }}
                                  >
                                    <Text style={styles.acceptRequestText}>{requestBusy ? '...' : 'Accetta'}</Text>
                                  </Pressable>
                                </View>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {canManageJoinRequests && waitlistEntries.length > 0 ? (
                  <View style={styles.requestsCard}>
                    <Pressable
                      style={styles.requestsHeader}
                      onPress={() => setWaitlistOpen((current) => !current)}
                    >
                      <Text style={styles.requestsTitle}>
                        {waitlistEntries.length === 1 ? '1 persona in lista d’attesa' : `${waitlistEntries.length} persone in lista d’attesa`}
                      </Text>
                      <Ionicons
                        name={waitlistOpen ? 'chevron-up' : 'chevron-down'}
                        size={18}
                        color={BAJUJU_COLORS.plum}
                      />
                    </Pressable>

                    {waitlistOpen ? (
                      <View style={styles.requestsList}>
                        {isFull ? (
                          <Text style={styles.requestMeta}>
                            L’evento è pieno: se accetti qualcuno, i posti aumentano di 1.
                          </Text>
                        ) : null}
                        {waitlistEntries.map((entry, index) => {
                          const entryUserId = String(entry.user_id || '').trim();
                          const avatarUrl = String(entry.avatar_url || '').trim();
                          const entryBusy = waitlistBusyUserId === entryUserId;
                          const openProfile = () => {
                            if (!entryUserId) return;
                            router.push({ pathname: '/user-profile' as any, params: { userId: entryUserId } });
                          };
                          return (
                            <View
                              key={entryUserId || String(index)}
                              style={[styles.requestRow, (index > 0 || isFull) && styles.requestBorder]}
                            >
                              <Pressable onPress={openProfile}>
                                <BajujuAdminRing size={44} isAdmin={adminIds.has(entryUserId)} userId={entryUserId}>
                                  <Image
                                    source={avatarUrl ? { uri: avatarUrl } : bajujuLogo}
                                    style={styles.requestAvatar}
                                    resizeMode="cover"
                                  />
                                </BajujuAdminRing>
                              </Pressable>

                              <View style={styles.requestMain}>
                                <Pressable disabled={!entryUserId} onPress={openProfile}>
                                  <Text style={styles.requestName}>
                                    {`${index + 1}. ${entry.nickname || 'Utente Bajuju'}`}
                                  </Text>
                                  <Text style={styles.requestMeta}>
                                    {[
                                      entry.gender || '',
                                      entry.age_range ? `${entry.age_range} anni` : '',
                                      entry.origin || '',
                                    ].filter(Boolean).join(' · ') || 'Apri il profilo per vedere i dettagli'}
                                  </Text>
                                </Pressable>

                                <View style={styles.requestActions}>
                                  <Pressable
                                    style={[styles.rejectRequestButton, entryBusy && styles.buttonDisabled]}
                                    disabled={entryBusy}
                                    onPress={() => { void reviewWaitlistEntry(entryUserId, false); }}
                                  >
                                    <Text style={styles.rejectRequestText}>Rifiuta</Text>
                                  </Pressable>
                                  <Pressable
                                    style={[styles.acceptRequestButton, entryBusy && styles.buttonDisabled]}
                                    disabled={entryBusy}
                                    onPress={() => { void reviewWaitlistEntry(entryUserId, true); }}
                                  >
                                    <Text style={styles.acceptRequestText}>{entryBusy ? '...' : 'Accetta'}</Text>
                                  </Pressable>
                                </View>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {canUseChat && currentUserId && experienceId && categoryAllowsBringList(experience.category) ? (
                  <BajujuBringList
                    activityId={String(experienceId)}
                    currentUserId={String(currentUserId)}
                    refreshKey={messages.length}
                  />
                ) : null}

                <View style={styles.tabs}>
                  {!chatHidden ? (
                    <Pressable
                      style={[styles.tab, visibleTab === 'chat' && styles.tabActive]}
                      onPress={() => setActiveTab('chat')}
                    >
                      <Text style={[styles.tabText, visibleTab === 'chat' && styles.tabTextActive]}>
                        Chat{canUseChat && messages.length > 0 ? ` · ${messages.length}` : ''}
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    style={[styles.tab, visibleTab === 'gallery' && styles.tabActive]}
                    onPress={() => setActiveTab('gallery')}
                  >
                    <Text style={[styles.tabText, visibleTab === 'gallery' && styles.tabTextActive]}>
                      Galleria{albumPhotos.length > 0 ? ` · ${albumPhotos.length}` : ''}
                    </Text>
                  </Pressable>
                </View>

                {visibleTab === 'chat' ? (
                  !canUseChat ? (
                    <Text style={styles.emptySmallText}>
                      La chat si sblocca quando partecipi all’esperienza. L’organizzatore può sempre scrivere.
                    </Text>
                  ) : (
                    <View>
                      <View ref={pollsAnchorRef} collapsable={false}>
                        <BajujuEventPolls
                          activityId={String(experienceId || '')}
                          currentUserId={String(currentUserId || '')}
                          canSeePolls={canUseChat}
                          canCreate={canEditExperience}
                          refreshKey={messages.length}
                          onOpenPollChange={setOpenPollQuestion}
                        />
                      </View>
                      {!premiumChatBeforeOpen && messages.length === 0 ? (
                        <Text style={styles.emptySmallText}>Ancora nessun messaggio.</Text>
                      ) : (
                        <View style={styles.chatBox}>
                        <ScrollView
                          ref={chatScrollRef}
                          style={styles.chatViewport}
                          contentContainerStyle={styles.messagesList}
                          nestedScrollEnabled
                          showsVerticalScrollIndicator
                          keyboardShouldPersistTaps="handled"
                          scrollEventThrottle={50}
                          onScroll={(event) => {
                            const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
                            const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
                            const nextAtBottom = distanceFromBottom < 48;
                            chatAtBottomRef.current = nextAtBottom;
                            if (nextAtBottom !== chatAtBottom) setChatAtBottom(nextAtBottom);
                          }}
                          onContentSizeChange={() => {
                            // All'apertura e ai nuovi messaggi resta in fondo, se l'utente non sta leggendo più su.
                            if (chatAtBottomRef.current) {
                              chatScrollRef.current?.scrollToEnd({ animated: false });
                            }
                          }}
                        >
                          {messages.map((item, index) => {
                            const userId = String(item.user_id || item.sender_id || '');
                            const isMine = currentUserId && userId === currentUserId;
                            const name = isMine
                              ? 'Tu'
                              : authorName(profiles[userId] || authorProfiles[userId]);
                            const deleted = Boolean(item.deleted_at);
                            const id = String(item.id || '');
                            const openReactions = deleted || !id ? undefined : () => setReactingTo(id);
                            const joinLeave = deleted ? null : chatJoinLeaveKind(messageText(item));

                            if (joinLeave === 'red') {
                              return (
                                <View key={item.id || `${userId}-${index}`} style={[styles.joinLeaveBubble, styles.redBubble]}>
                                  <Text style={styles.joinLeaveText}>{chatJoinLeaveText(messageText(item))}</Text>
                                </View>
                              );
                            }

                            if (joinLeave) {
                              return (
                                <Pressable
                                  key={item.id || `${userId}-${index}`}
                                  // Tocco sulla nuvoletta "si è iscritto"/"si è disiscritto": apre il profilo della persona
                                  // (anche se ha lasciato l'evento), da cui si può metterla in blacklist.
                                  onPress={userId ? () => openParticipantProfile(userId) : undefined}
                                  disabled={!userId}
                                  accessibilityRole="button"
                                  style={({ pressed }) => [
                                    styles.joinLeaveBubble,
                                    joinLeave === 'join' ? styles.joinBubble : styles.leaveBubble,
                                    pressed && { opacity: 0.7 },
                                  ]}
                                >
                                  <Text style={styles.joinLeaveText}>{chatJoinLeaveText(messageText(item))}</Text>
                                </Pressable>
                              );
                            }

                            return (
                              <React.Fragment key={item.id || `${userId}-${index}`}>
                              <Pressable
                                onLongPress={openReactions}
                                delayLongPress={350}
                                style={[
                                  styles.messageBubble,
                                  isMine && styles.messageBubbleMine,
                                ]}
                              >
                                <Text style={[styles.messageAuthor, isMine && styles.messageAuthorMine]}>{name}</Text>
                                {!deleted && item.image_url ? <BajujuChatPhoto uri={String(item.image_url)} onLongPress={openReactions} /> : null}
                                {!deleted && item.audio_url ? (
                                  <BajujuChatVoiceMessage
                                    uri={String(item.audio_url)}
                                    durationMs={item.audio_duration_ms}
                                    mine={Boolean(isMine)}
                                    onLongPress={openReactions}
                                  />
                                ) : null}
                                {deleted || chatVoiceCaption(chatPhotoCaption(messageText(item), item.image_url), item.audio_url) ? (
                                  <BajujuLinkText
                                    style={[styles.messageBody, isMine && styles.messageBodyMine, deleted && styles.messageBodyDeleted]}
                                    text={deleted ? 'Messaggio eliminato' : chatVoiceCaption(chatPhotoCaption(messageText(item), item.image_url), item.audio_url)}
                                    linksEnabled={!deleted && adminIds.has(userId)}
                                  />
                                ) : null}
                                <View style={styles.messageFooter}>
                                  <Text style={[styles.messageTime, isMine && styles.messageTimeMine]}>
                                    {formatMessageTime(item.created_at)}
                                  </Text>
                                  {isMine && !deleted ? (
                                    <Pressable onPress={() => confirmDeleteMessage(item)} hitSlop={8} accessibilityLabel="Elimina messaggio">
                                      <Text style={[styles.reportMessageText, styles.deleteMessageTextMine]}>Elimina</Text>
                                    </Pressable>
                                  ) : null}
                                </View>
                              </Pressable>
                              {!deleted && id ? (
                                <BajujuReactionChips
                                  reactions={reactions.byMessage[id]}
                                  alignRight={Boolean(isMine)}
                                  onToggle={(emoji) => void reactions.toggleReaction(id, emoji)}
                                />
                              ) : null}
                              </React.Fragment>
                            );
                          })}
                          {premiumChatBeforeOpen ? (
                            <View style={styles.premiumChatLockedBox}>
                              <Ionicons name="lock-closed" size={20} color={BAJUJU_COLORS.brightPink} />
                              <Text style={styles.premiumChatLockedText}>{PREMIUM_CHAT_LOCKED_TEXT}</Text>
                            </View>
                          ) : null}
                        </ScrollView>
                        {!chatAtBottom ? (
                          <Pressable
                            style={styles.chatJumpButton}
                            onPress={() => {
                              chatAtBottomRef.current = true;
                              setChatAtBottom(true);
                              chatScrollRef.current?.scrollToEnd({ animated: true });
                            }}
                            accessibilityLabel="Vai agli ultimi messaggi"
                          >
                            <Text style={styles.chatJumpButtonText}>↓ Ultimi</Text>
                          </Pressable>
                        ) : null}
                        </View>
                      )}

                      {pinnedMessage ? (() => {
                        const pinnedUserId = String(pinnedMessage.user_id || pinnedMessage.sender_id || '');
                        const pinnedName = currentUserId && pinnedUserId === currentUserId
                          ? 'Tu'
                          : authorName(profiles[pinnedUserId] || authorProfiles[pinnedUserId]);
                        const pinnedText = chatVoiceCaption(
                          chatPhotoCaption(messageText(pinnedMessage), pinnedMessage.image_url),
                          pinnedMessage.audio_url
                        );
                        return (
                          <Pressable
                            style={styles.pinnedBox}
                            onPress={() => setPinnedExpanded((value) => !value)}
                            accessibilityLabel="Messaggio fissato"
                          >
                            <View style={styles.pinnedHeader}>
                              <Text style={styles.pinnedLabel}>📌 Messaggio fissato · {pinnedName}</Text>
                              {canPinMessage(pinnedMessage) ? (
                                <Pressable onPress={confirmUnpinMessage} hitSlop={8} accessibilityLabel="Togli messaggio fissato">
                                  <Text style={styles.pinnedRemove}>Togli</Text>
                                </Pressable>
                              ) : null}
                            </View>
                            {pinnedMessage.image_url ? <BajujuChatPhoto uri={String(pinnedMessage.image_url)} /> : null}
                            {pinnedMessage.audio_url ? (
                              <BajujuChatVoiceMessage
                                uri={String(pinnedMessage.audio_url)}
                                durationMs={pinnedMessage.audio_duration_ms}
                                mine={false}
                              />
                            ) : null}
                            {pinnedText ? (
                              <BajujuLinkText
                                style={styles.pinnedText}
                                text={pinnedText}
                                linksEnabled={adminIds.has(pinnedUserId)}
                                numberOfLines={pinnedExpanded ? undefined : 4}
                              />
                            ) : null}
                          </Pressable>
                        );
                      })() : null}

                      {openPollQuestion ? (
                        <Pressable
                          style={styles.pinnedBox}
                          onPress={scrollToPolls}
                          accessibilityRole="button"
                          accessibilityLabel="Rispondi al sondaggio"
                        >
                          <Text style={styles.pinnedLabel}>📊 Rispondi al sondaggio</Text>
                          <Text style={styles.pinnedText} numberOfLines={3}>{openPollQuestion}</Text>
                        </Pressable>
                      ) : null}

                      {writesAsBajuju ? (
                        <Text style={styles.emptySmallText}>{ADMIN_AS_BAJUJU_HINT}</Text>
                      ) : null}


                      <BajujuReactionPicker
                        visible={Boolean(reactingTo)}
                        selected={reactingTo ? reactions.myReactionFor(reactingTo) : null}
                        onClose={() => setReactingTo(null)}
                        extraAction={(() => {
                          const target = reactingTo ? messages.find((m) => String(m.id || '') === reactingTo) : undefined;
                          if (!target || !canPinMessage(target)) return null;
                          const alreadyPinned = Boolean(pinnedMessage && String(pinnedMessage.id) === reactingTo);
                          return {
                            label: alreadyPinned ? 'Togli messaggio fissato' : '📌 Fissa in chat',
                            onPress: () => {
                              const id = reactingTo;
                              setReactingTo(null);
                              void setChatPinnedMessage(alreadyPinned ? null : id);
                            },
                          };
                        })()}
                        onSelect={(emoji) => {
                          const target = reactingTo;
                          setReactingTo(null);
                          if (target) void reactions.toggleReaction(target, emoji);
                        }}
                        onReport={reportTarget ? () => {
                          setReactingTo(null);
                          confirmReportMessage(reportTarget);
                        } : undefined}
                      />

                      <BajujuReportMessageModal
                        visible={Boolean(reportingMessage)}
                        messagePreview={reportingMessage ? messageText(reportingMessage) : undefined}
                        onClose={() => setReportingMessage(null)}
                        onConfirm={async (reason) => {
                          const target = reportingMessage;
                          if (!target) return;
                          await reportMessage(target, reason);
                          setReportingMessage(null);
                        }}
                      />

                      {!premiumChatLocked ? (
                      <View style={styles.chatInputRow}>
                        {currentUserId ? (
                          <BajujuChatPhotoButton
                            userId={currentUserId}
                            disabled={sendingMessage}
                            color={BAJUJU_COLORS.brightPink}
                            background={BAJUJU_COLORS.palePink}
                            onUploaded={(url) => sendChatMessage(url)}
                          />
                        ) : null}
                        {currentUserId ? (
                          <BajujuChatVoiceButton
                            userId={currentUserId}
                            disabled={sendingMessage}
                            color={BAJUJU_COLORS.brightPink}
                            background={BAJUJU_COLORS.palePink}
                            onRecorded={(url, durationMs) => sendChatMessage(undefined, { url, durationMs })}
                          />
                        ) : null}

                        <TextInput
                          value={newMessage}
                          onChangeText={setNewMessage}
                          placeholder="Scrivi un messaggio..."
                          placeholderTextColor={BAJUJU_COLORS.muted}
                          style={styles.chatInput}
                          multiline
                          onFocus={() => {
                            setChatFocused(true);
                            setTimeout(() => {
                              pageScrollRef.current?.scrollToEnd({ animated: true });
                            }, 250);
                          }}
                          onBlur={() => setChatFocused(false)}
                        />

                        <Pressable
                          style={[
                            styles.sendButton,
                            (!newMessage.trim() || sendingMessage) && styles.buttonDisabled,
                          ]}
                          onPress={() => { void sendChatMessage(); }}
                          disabled={!newMessage.trim() || sendingMessage}
                          accessibilityLabel="Invia messaggio"
                        >
                          {sendingMessage ? (
                            <Text style={styles.sendButtonText}>...</Text>
                          ) : (
                            <Ionicons name="send" size={17} color={BAJUJU_COLORS.white} />
                          )}
                        </Pressable>
                      </View>
                      ) : null}
                    </View>
                  )
                ) : (
                  <View>
                    <View style={styles.albumHeaderRow}>
                      <Text style={styles.albumSubtitle}>
                        {albumPhotos.length}/15 foto · massimo 3 a testa
                      </Text>

                      {canUseAlbum ? (
                        <Pressable
                          style={[
                            styles.albumUploadButton,
                            (uploadingAlbumPhoto || albumIsFull || userAlbumLimitReached) && styles.buttonDisabled,
                          ]}
                          onPress={uploadAlbumPhoto}
                          disabled={uploadingAlbumPhoto || albumIsFull || userAlbumLimitReached}
                        >
                          <Text style={styles.albumUploadButtonText}>
                            {uploadingAlbumPhoto ? 'Carico...' : '+ Aggiungi foto'}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>

                    {!canUseAlbum ? (
                      <Text style={styles.albumHint}>
                        La galleria è visibile soltanto a organizzatore e partecipanti.
                      </Text>
                    ) : userAlbumLimitReached ? (
                      <Text style={styles.albumHint}>
                        Hai raggiunto il limite di 3 foto per questo evento.
                      </Text>
                    ) : albumIsFull ? (
                      <Text style={styles.albumHint}>
                        La galleria ha raggiunto il limite di 15 foto.
                      </Text>
                    ) : null}

                    {!canUseAlbum ? null : albumPhotos.length === 0 ? (
                      <Text style={styles.emptySmallText}>
                        Nessuna foto ancora. Le foto dei partecipanti appariranno qui.
                      </Text>
                    ) : (
                      <View style={styles.albumGrid}>
                        {visibleAlbumPhotos.map((photo, index) => {
                          const url = albumPhotoUrl(photo);

                          return (
                            <Pressable
                              key={String(photo.id || `${url}-${index}`)}
                              style={styles.albumPhotoCard}
                              onPress={() => openAlbumPhoto(index)}
                            >
                              <Image source={{ uri: url }} style={styles.albumPhoto} resizeMode="cover" />
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </View>
                )}
                <Pressable
                  style={styles.directionsButton}
                  onPress={openDirections}
                  accessibilityRole="button"
                  accessibilityLabel="Guidami all’esperienza"
                >
                  <Ionicons name="navigate" size={18} color={C.white} />
                  <Text style={styles.directionsButtonText}>Guidami all’esperienza</Text>
                </Pressable>
              </View>
            </>
          )}
        </KeyboardAwareScrollView>

        {showBottomBar ? (
          <View style={[styles.bottomBar, androidBottomInset > 0 && { paddingBottom: 14 + androidBottomInset }]}>
            {isOrganizer ? (
              <>
                <View style={styles.statusPill}>
                  <Text style={styles.statusPillText}>Organizzi tu</Text>
                </View>
                <Pressable style={styles.primaryButton} onPress={openEditExperience}>
                  <Text style={styles.primaryButtonText}>Modifica evento</Text>
                </Pressable>
              </>
            ) : isParticipant ? (
              <>
                <View style={styles.statusPill}>
                  <Text style={styles.statusPillText}>Ci sei anche tu</Text>
                </View>
                <Pressable
                  style={[styles.secondaryButton, leaving && styles.buttonDisabled]}
                  onPress={() => setLeaveModalOpen(true)}
                  disabled={leaving}
                >
                  <Text style={styles.secondaryButtonText}>
                    {leaving ? 'Abbandono...' : 'Non partecipo più'}
                  </Text>
                </Pressable>
              </>
            ) : joinState === 'pending' ? (
              <>
                <View style={styles.statusPill}>
                  <Text style={styles.statusPillText}>{approvalRequired ? 'Richiesta inviata' : 'Attendi l’ok dell’organizzatore'}</Text>
                </View>
                <Pressable
                  style={[styles.secondaryButton, joining && styles.buttonDisabled]}
                  onPress={cancelJoinRequest}
                  disabled={joining}
                >
                  <Text style={styles.secondaryButtonText}>
                    {joining ? 'Annullamento...' : 'Annulla richiesta'}
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                {hideParticipantCount ? null : (
                  <View style={styles.spotsBox}>
                    <Text style={styles.spotsValue}>
                      {freeSpots === null ? participantCount : freeSpots}
                    </Text>
                    <Text style={styles.spotsLabel}>
                      {freeSpots === null ? 'iscritti' : freeSpots === 1 ? 'posto libero' : 'posti liberi'}
                    </Text>
                  </View>
                )}

                {isFull ? (
                  <Pressable
                    style={styles.primaryButton}
                    onPress={() =>
                      router.push({
                        pathname: '/experience-waitlist' as any,
                        params: { id: experienceId || '' },
                      })
                    }
                  >
                    <Text style={styles.primaryButtonText}>Lista d’attesa</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    style={[styles.primaryButton, joining && styles.buttonDisabled]}
                    onPress={joinExperience}
                    disabled={joining}
                  >
                    <Text style={styles.primaryButtonText}>
                      {joining
                        ? approvalRequired ? 'Invio richiesta...' : 'Registrazione...'
                        : approvalRequired ? (joinState === 'rejected' ? 'Richiedi di nuovo' : 'Richiedi di partecipare') : 'Partecipa ora'}
                    </Text>
                  </Pressable>
                )}
              </>
            )}
          </View>
        ) : null}
      </View>

      <Modal visible={participantsOpen} transparent animationType="slide" onRequestClose={() => setParticipantsOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setParticipantsOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>Persone nell’esperienza</Text>
          {hideParticipantCount ? null : (
            <Text style={styles.sheetSubtitle}>
              {participantCount}{maxParticipants > 0 ? ` / ${maxParticipants}` : ''} partecipanti
            </Text>
          )}
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.participantsList}>
            {displayedParticipants.map(renderParticipantRow)}
            {hideParticipantCount ? null : renderExternalGuestsRow()}
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={externalGuestsOpen} transparent animationType="slide" onRequestClose={() => setExternalGuestsOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setExternalGuestsOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>Utenti esterni</Text>
          <Text style={styles.sheetSubtitle}>
            Persone che vengono all’evento ma non sono ancora su Bajuju. Occupano un posto e si vedono tra i partecipanti.
          </Text>
          <View style={styles.externalGuestsStepper}>
            <Pressable
              style={[styles.externalGuestsStepButton, externalGuestsDraft <= 0 && styles.buttonDisabled]}
              disabled={externalGuestsDraft <= 0}
              onPress={() => setExternalGuestsDraft((current) => Math.max(current - 1, 0))}
              accessibilityLabel="Togli un utente esterno"
            >
              <Ionicons name="remove" size={26} color={BAJUJU_COLORS.pink} />
            </Pressable>
            <Text style={styles.externalGuestsValue}>{externalGuestsDraft}</Text>
            <Pressable
              style={[styles.externalGuestsStepButton, externalGuestsDraft >= 50 && styles.buttonDisabled]}
              disabled={externalGuestsDraft >= 50}
              onPress={() => setExternalGuestsDraft((current) => Math.min(current + 1, 50))}
              accessibilityLabel="Aggiungi un utente esterno"
            >
              <Ionicons name="add" size={26} color={BAJUJU_COLORS.pink} />
            </Pressable>
          </View>
          <View style={styles.externalGuestsActions}>
            <Pressable style={styles.secondaryButton} onPress={() => setExternalGuestsOpen(false)}>
              <Text style={styles.secondaryButtonText}>Annulla</Text>
            </Pressable>
            <Pressable
              style={[styles.primaryButton, savingExternalGuests && styles.buttonDisabled]}
              disabled={savingExternalGuests}
              onPress={() => void saveExternalGuests()}
            >
              <Text style={styles.primaryButtonText}>{savingExternalGuests ? 'Salvataggio...' : 'Salva'}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setMenuOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>Gestisci esperienza</Text>

          <Pressable style={styles.menuItem} onPress={openEditExperience}>
            <Ionicons name="create-outline" size={20} color={BAJUJU_COLORS.pink} />
            <Text style={styles.menuItemText}>
              {isOrganizer ? 'Modifica evento' : 'Modifica evento · Admin'}
            </Text>
          </Pressable>

          {isOrganizer ? (
            <Pressable
              style={[styles.menuItem, updatingCoverPhoto && styles.buttonDisabled]}
              disabled={updatingCoverPhoto}
              onPress={() => {
                setMenuOpen(false);
                void updateCoverPhoto();
              }}
            >
              <Ionicons name="image-outline" size={20} color={BAJUJU_COLORS.pink} />
              <Text style={styles.menuItemText}>
                {updatingCoverPhoto ? 'Caricamento...' : 'Cambia foto copertina'}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            style={styles.menuItem}
            onPress={() => {
              setMenuOpen(false);
              cancelExperience();
            }}
          >
            <Ionicons name="trash-outline" size={20} color={BAJUJU_COLORS.plum} />
            <Text style={[styles.menuItemText, styles.menuItemDanger]}>
              {isOrganizer ? 'Elimina evento' : 'Elimina evento · Admin'}
            </Text>
          </Pressable>
        </View>
      </Modal>

      <BajujuRemoveParticipantModal
        visible={!!removeTarget}
        activityId={experienceId || null}
        userId={removeTarget?.userId || null}
        userName={removeTarget?.name || ''}
        onClose={() => setRemoveTarget(null)}
        onRemoved={() => {
          if (!experienceId) return;
          void loadParticipants(experienceId, experience);
          void loadMessages(experienceId);
        }}
      />

      <BajujuLeaveEventModal
        visible={leaveModalOpen}
        saving={leaving}
        onClose={() => setLeaveModalOpen(false)}
        onConfirm={(message) => void leaveExperience(message)}
      />

      <BajujuCancelEventModal
        visible={cancelModalOpen}
        activityId={experienceId || null}
        eventTitle={experience?.title || ''}
        onClose={() => setCancelModalOpen(false)}
        onDeleted={() => router.replace('/all-events' as any)}
      />

      <BajujuPhotoViewer
        uri={coverPhotoOpen && experience && experiencePhotoUrl(experience) ? experiencePhotoUrl(experience) : null}
        onClose={() => setCoverPhotoOpen(false)}
      />

      <Modal visible={!!selectedAlbumPhotoUrl} transparent animationType="fade" onRequestClose={closeAlbumPhoto}>
        <View style={styles.photoModalBackdrop}>
          <Pressable style={styles.photoModalClose} onPress={closeAlbumPhoto}>
            <Text style={styles.photoModalCloseText}>Chiudi</Text>
          </Pressable>

          {selectedAlbumPhotoUrl ? (
            <Image source={{ uri: selectedAlbumPhotoUrl }} style={styles.photoModalImage} resizeMode="contain" />
          ) : null}

          {visibleAlbumPhotos.length > 1 ? (
            <View style={styles.photoModalControls}>
              <Pressable style={styles.photoModalArrow} onPress={showPreviousAlbumPhoto}>
                <Ionicons name="chevron-back" size={28} color={BAJUJU_COLORS.plum} />
              </Pressable>

              <Text style={styles.photoModalCounter}>
                {(selectedAlbumPhotoIndex ?? 0) + 1}/{visibleAlbumPhotos.length}
              </Text>

              <Pressable style={styles.photoModalArrow} onPress={showNextAlbumPhoto}>
                <Ionicons name="chevron-forward" size={28} color={BAJUJU_COLORS.plum} />
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const C = BAJUJU_COLORS;
const F = BAJUJU_FONTS;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  container: {
    paddingBottom: 24,
    backgroundColor: C.background,
  },
  stateBox: {
    padding: 18,
    gap: 18,
  },
  stateBackButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
  },
  stateBackText: {
    fontFamily: F.semiBold,
    fontSize: 14,
    color: C.plum,
  },
  loginButton: {
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: C.plum,
  },
  loginButtonText: {
    fontFamily: F.semiBold,
    fontSize: 16,
    color: C.white,
  },
  registerButton: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.plum,
  },
  registerButtonText: {
    color: C.plum,
  },
  messageText: {
    fontFamily: F.medium,
    color: C.muted,
    fontSize: 15,
    textAlign: 'center',
  },

  hero: {
    height: 380,
    backgroundColor: C.plum,
    overflow: 'hidden',
  },
  heroImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  heroTopBar: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  heroTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 44,
    gap: 4,
  },
  heroDate: { width: 58, paddingVertical: 6, marginBottom: 8, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center' },
  heroDateDay: { color: '#4B0C2D', fontFamily: 'FredokaBold', fontSize: 26, lineHeight: 28 },
  heroDateMonth: { color: '#E43F98', fontFamily: 'FredokaBold', fontSize: 12, letterSpacing: 1 },
  category: {
    alignSelf: 'flex-start',
    color: '#FFB3D9',
    fontFamily: F.bold,
    fontSize: 12,
    letterSpacing: 1.2,
  },
  title: {
    fontFamily: F.bold,
    fontSize: 30,
    lineHeight: 33,
    letterSpacing: -0.6,
    color: C.white,
  },

  content: {
    marginTop: -28,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 18,
    gap: 14,
  },
  locationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 18,
    backgroundColor: LOCATION_COLOR_SOFT,
    borderWidth: 1,
    borderColor: '#E4D2F5',
  },
  locationCardOfficial: { backgroundColor: LOCATION_COLOR, borderColor: LOCATION_COLOR },
  locationCardPhoto: { width: 54, height: 54, borderRadius: 14 },
  locationCardPhotoOfficial: { borderWidth: 2, borderColor: C.white },
  locationCardTextOfficial: { color: C.white },
  locationCardMetaOfficial: { color: 'rgba(255,255,255,0.85)' },
  officialBadge: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: LOCATION_COLOR,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: C.white,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  officialBadgeText: { flexShrink: 1, fontFamily: F.semiBold, fontSize: 13, color: C.white },
  locationCardCopy: { flex: 1, minWidth: 0 },
  locationCardKicker: {
    fontFamily: F.semiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: LOCATION_COLOR,
  },
  locationCardName: { marginTop: 1, fontFamily: F.bold, fontSize: 16, color: C.plum },
  locationCardMeta: { marginTop: 1, fontFamily: F.medium, fontSize: 12, color: C.muted },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 14,
    padding: 16,
    borderRadius: 24,
    backgroundColor: '#4B0C2D',
  },
  calendarButton: {
    marginTop: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F7EEF3',
    borderRadius: 999,
    paddingVertical: 13,
  },
  directionsButton: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: BAJUJU_COLORS.pink,
    borderRadius: 18,
    paddingVertical: 13,
  },
  directionsButtonText: {
    color: C.white,
    fontFamily: BAJUJU_FONTS.bold,
    fontSize: 15,
  },
  calendarButtonText: {
    color: BAJUJU_COLORS.pink,
    fontFamily: BAJUJU_FONTS.bold,
    fontSize: 14,
  },
  infoTile: {
    flexBasis: '50%',
    minWidth: 0,
    paddingRight: 8,
  },
  infoLabel: {
    fontFamily: F.bold,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: '#FF9FD0',
  },
  infoValue: {
    marginTop: 2,
    fontFamily: F.bold,
    fontSize: 17,
    color: '#FFFFFF',
  },
  infoValueFree: {
    color: '#7CF0B4',
  },
  infoValueRequest: {
    color: '#FFD36B',
  },
  infoSubValue: {
    fontFamily: F.regular,
    fontSize: 13,
    color: 'rgba(255,255,255,0.9)',
  },
  infoDetail: {
    fontFamily: F.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
  },
  description: {
    fontFamily: F.regular,
    fontSize: 15,
    lineHeight: 22,
    color: C.plum,
  },
  readMore: {
    marginTop: 4,
    fontFamily: F.semiBold,
    fontSize: 14,
    color: C.pink,
  },

  peopleRow: {
    gap: 10,
    backgroundColor: '#F7EEF3',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stackAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: C.white,
    backgroundColor: C.softPink,
  },
  stackAvatarOverlap: {
    marginLeft: -10,
  },
  stackAvatarOrganizer: {
    borderColor: C.pink,
  },
  stackAvatarAdmin: {
    zIndex: 1,
  },
  peopleTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  peopleCopy: {
    gap: 2,
  },
  peopleCount: {
    fontFamily: F.semiBold,
    fontSize: 16,
    color: C.plum,
  },
  peopleMeta: {
    fontFamily: F.regular,
    fontSize: 14,
    color: C.muted,
  },
  peopleLink: {
    fontFamily: F.semiBold,
    fontSize: 13,
    color: C.pink,
  },

  requestsCard: {
    backgroundColor: C.softPink,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  requestsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  requestsTitle: {
    fontFamily: F.semiBold,
    fontSize: 14,
    color: C.plum,
  },
  requestsList: { marginTop: 8 },
  requestRow: {
    flexDirection: 'row',
    gap: 11,
    paddingVertical: 10,
  },
  requestBorder: {
    borderTopWidth: 1,
    borderTopColor: C.palePink,
  },
  requestAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: C.brightPink,
    backgroundColor: C.white,
  },
  requestMain: { flex: 1, minWidth: 0 },
  requestName: {
    fontFamily: F.semiBold,
    color: C.plum,
    fontSize: 15,
  },
  requestMeta: {
    marginTop: 2,
    fontFamily: F.regular,
    color: C.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  requestActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  rejectRequestButton: {
    flex: 1,
    minHeight: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.pink,
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectRequestText: {
    fontFamily: F.semiBold,
    color: C.pink,
    fontSize: 13,
  },
  acceptRequestButton: {
    flex: 1,
    minHeight: 36,
    borderRadius: 18,
    backgroundColor: C.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptRequestText: {
    fontFamily: F.semiBold,
    color: C.white,
    fontSize: 13,
  },

  tabs: {
    flexDirection: 'row',
    backgroundColor: C.softPink,
    borderRadius: 999,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 999,
  },
  tabActive: {
    backgroundColor: C.white,
    ...BAJUJU_SHADOW,
  },
  tabText: {
    fontFamily: F.semiBold,
    fontSize: 14,
    color: C.muted,
  },
  tabTextActive: {
    color: C.pink,
  },

  emptySmallText: {
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.palePink,
    color: C.muted,
    fontFamily: F.regular,
    fontSize: 14,
    lineHeight: 20,
    padding: 14,
    textAlign: 'center',
  },
  premiumChatLockedBox: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: C.white,
    borderColor: C.line,
    borderRadius: 20,
    borderWidth: 1,
    gap: 8,
    marginTop: 4,
    maxWidth: '92%',
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  premiumChatLockedText: {
    color: C.plum,
    fontFamily: F.regular,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  chatBox: {
    borderRadius: 24,
    borderWidth: 0,
    backgroundColor: '#F7EEF3',
    overflow: 'hidden',
  },
  chatViewport: {
    maxHeight: 360,
  },
  pinnedBox: {
    marginTop: 8,
    padding: 12,
    gap: 6,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: C.brightPink,
    backgroundColor: '#FFF0F7',
  },
  pinnedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pinnedLabel: {
    flex: 1,
    color: C.brightPink,
    fontSize: 12,
    fontFamily: F.bold,
  },
  pinnedRemove: {
    color: C.muted,
    fontSize: 12,
    fontFamily: F.semiBold,
    textDecorationLine: 'underline',
  },
  pinnedText: {
    color: C.plum,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: F.semiBold,
  },
  messagesList: {
    gap: 8,
    padding: 10,
  },
  chatJumpButton: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.palePink,
  },
  chatJumpButtonText: {
    color: C.brightPink,
    fontFamily: BAJUJU_FONTS.bold,
    fontSize: 12,
  },
  messageBubble: {
    alignSelf: 'flex-start',
    backgroundColor: C.white,
    borderRadius: 18,
    borderBottomLeftRadius: 6,
    borderWidth: 0,
    borderColor: 'transparent',
    maxWidth: '85%',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  joinLeaveBubble: {
    alignSelf: 'center',
    borderRadius: 18,
    maxWidth: '85%',
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  joinBubble: {
    backgroundColor: '#2E9E5B',
  },
  leaveBubble: {
    backgroundColor: '#8E8E93',
  },
  redBubble: {
    backgroundColor: '#D93025',
  },
  joinLeaveText: {
    fontFamily: F.semiBold,
    color: C.white,
    fontSize: 13,
    textAlign: 'center',
  },
  messageBubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: C.pink,
    borderColor: C.pink,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 6,
  },
  messageAuthor: {
    fontFamily: F.semiBold,
    color: C.pink,
    fontSize: 12,
    marginBottom: 2,
  },
  messageAuthorMine: {
    color: C.palePink,
  },
  messageBody: {
    fontFamily: F.regular,
    color: C.plum,
    fontSize: 15,
    lineHeight: 20,
  },
  messageBodyMine: {
    color: C.white,
  },
  messageBodyDeleted: {
    fontStyle: 'italic',
    opacity: 0.75,
  },
  messageFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  messageTime: {
    fontFamily: F.regular,
    color: C.muted,
    fontSize: 11,
  },
  messageTimeMine: {
    color: C.white,
    opacity: 0.85,
  },
  reportMessageText: {
    fontFamily: F.medium,
    color: C.muted,
    fontSize: 11,
    textDecorationLine: 'underline',
  },
  deleteMessageTextMine: {
    color: C.white,
    opacity: 0.85,
  },
  chatInputRow: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  chatInput: {
    backgroundColor: C.white,
    borderColor: C.line,
    borderRadius: 22,
    borderWidth: 1,
    color: C.plum,
    flex: 1,
    fontFamily: F.regular,
    fontSize: 15,
    minHeight: 44,
    maxHeight: 130,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonText: {
    fontFamily: F.bold,
    color: C.white,
    fontSize: 14,
  },

  albumHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  albumSubtitle: {
    flex: 1,
    fontFamily: F.medium,
    color: C.muted,
    fontSize: 13,
  },
  albumUploadButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: C.pink,
  },
  albumUploadButtonText: {
    fontFamily: F.semiBold,
    color: C.white,
    fontSize: 13,
  },
  albumHint: {
    fontFamily: F.regular,
    color: C.muted,
    fontSize: 13,
    marginBottom: 10,
  },
  albumGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  albumPhotoCard: {
    width: '32%',
    aspectRatio: 1,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: C.softPink,
  },
  albumPhoto: {
    width: '100%',
    height: '100%',
  },

  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 8 : 14,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  spotsBox: {
    minWidth: 64,
  },
  spotsValue: {
    fontFamily: F.bold,
    fontSize: 20,
    lineHeight: 22,
    color: C.plum,
  },
  spotsLabel: {
    fontFamily: F.regular,
    fontSize: 11,
    color: C.muted,
  },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#4B0C2D',
  },
  statusPillText: {
    fontFamily: F.semiBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  primaryButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: C.pink,
    alignItems: 'center',
    justifyContent: 'center',
    ...BAJUJU_SHADOW,
  },
  primaryButtonText: {
    fontFamily: F.bold,
    fontSize: 16,
    color: C.white,
  },
  secondaryButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.pink,
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontFamily: F.semiBold,
    fontSize: 15,
    color: C.pink,
  },
  buttonDisabled: {
    opacity: 0.55,
  },

  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(75,12,45,0.35)',
  },
  sheet: {
    maxHeight: '75%',
    backgroundColor: C.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 34,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: C.line,
    marginBottom: 14,
  },
  sheetTitle: {
    fontFamily: F.bold,
    fontSize: 20,
    color: C.plum,
  },
  sheetSubtitle: {
    marginTop: 2,
    marginBottom: 12,
    fontFamily: F.regular,
    fontSize: 13,
    color: C.muted,
  },
  sheetScroll: {
    flexGrow: 0,
  },
  participantsList: {
    gap: 8,
    paddingBottom: 6,
  },
  participantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.palePink,
    padding: 10,
  },
  participantPhoto: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.softPink,
    borderWidth: 2,
    borderColor: C.palePink,
  },
  externalGuestsIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  externalGuestsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.pink,
    backgroundColor: C.white,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  externalGuestsButtonText: {
    fontFamily: F.semiBold,
    fontSize: 14,
    color: C.pink,
  },
  externalGuestsStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
    paddingVertical: 18,
  },
  externalGuestsStepButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: C.pink,
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  externalGuestsValue: {
    minWidth: 48,
    textAlign: 'center',
    fontFamily: F.bold,
    fontSize: 32,
    color: C.plum,
  },
  externalGuestsActions: {
    flexDirection: 'row',
    gap: 10,
    paddingBottom: 8,
  },
  participantPhotoOrganizer: {
    borderColor: C.pink,
  },
  participantInfo: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  participantName: {
    fontFamily: F.semiBold,
    fontSize: 15,
    color: C.plum,
  },
  participantRoleBadge: {
    alignSelf: 'flex-start',
    overflow: 'hidden',
    borderRadius: 999,
    fontFamily: F.medium,
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  organizerRoleBadge: {
    backgroundColor: C.pink,
    color: C.white,
  },
  normalRoleBadge: {
    backgroundColor: C.softPink,
    color: C.muted,
  },
  inviteOutButton: {
    borderRadius: 999,
    backgroundColor: C.pink,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  removeParticipantButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.hotPink,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 6,
  },
  removeParticipantButtonText: {
    fontFamily: F.semiBold,
    color: C.hotPink,
    fontSize: 12,
  },
  inviteOutButtonText: {
    fontFamily: F.semiBold,
    color: C.white,
    fontSize: 12,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.palePink,
  },
  menuItemText: {
    fontFamily: F.semiBold,
    fontSize: 16,
    color: C.plum,
  },
  menuItemDanger: {
    color: C.hotPink,
  },

  photoModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(40, 10, 28, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  photoModalClose: {
    position: 'absolute',
    top: 48,
    right: 18,
    zIndex: 2,
    borderRadius: 999,
    paddingHorizontal: 15,
    paddingVertical: 9,
    backgroundColor: C.white,
  },
  photoModalCloseText: {
    fontFamily: F.semiBold,
    color: C.plum,
    fontSize: 14,
  },
  photoModalImage: {
    width: '100%',
    height: '72%',
    borderRadius: 22,
  },
  photoModalControls: {
    position: 'absolute',
    bottom: 42,
    left: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  photoModalArrow: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoModalCounter: {
    fontFamily: F.semiBold,
    color: C.white,
    fontSize: 15,
  },
});
