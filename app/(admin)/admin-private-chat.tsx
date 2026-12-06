import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { supabase } from '../../src/lib/supabase';
import { BAJUJU_COLORS, BAJUJU_FONTS, BAJUJU_SHADOW } from '../../src/theme/bajujuTheme';
import { BajujuBackButton, BajujuRoundIconButton } from '../../src/components/navigation/BajujuBackButton';
import { BajujuKeyboardAvoidingView } from '../../src/components/app/BajujuKeyboardProvider';
import { useAndroidKeyboardPad, useKeyboardOverlap } from '../../src/components/KeyboardAwareScrollView';
import { useChatLiveRefresh } from '../../src/hooks/useChatLiveRefresh';
import { useBajujuAdminIds } from '../../src/hooks/useBajujuAdminIds';
import { BajujuLinkText } from '../../src/components/chat/BajujuLinkText';
import { BajujuChatPhoto, BajujuChatPhotoButton } from '../../src/components/chat/BajujuChatPhoto';
import { useBajujuMessageReactions } from '../../src/hooks/useBajujuMessageReactions';
import { BajujuReactionChips, BajujuReactionPicker } from '../../src/components/chat/BajujuMessageReactions';
import { CHAT_PHOTO_PLACEHOLDER, chatPhotoCaption } from '../../src/lib/bajujuChatPhotos';
import { BajujuChatVoiceButton, BajujuChatVoiceMessage } from '../../src/components/chat/BajujuChatVoice';
import { CHAT_VOICE_PLACEHOLDER, chatVoiceCaption } from '../../src/lib/bajujuChatVoice';
import { effectiveAdminAsync } from '../../src/lib/adminViewMode';

type ChatMessage = {
  id: string;
  thread_id: string;
  sender_id: string;
  message: string;
  image_url?: string | null;
  audio_url?: string | null;
  audio_duration_ms?: number | null;
  created_at: string;
  read_at?: string | null;
};

const ADMIN_MESSAGE_COLUMNS = 'id,thread_id,sender_id,message,image_url,audio_url,audio_duration_ms,created_at,read_at';

function formatMessageTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminPrivateChatScreen() {
  const insets = useSafeAreaInsets();
  const screenRef = useRef<View | null>(null);
  const messagesRef = useRef<ScrollView | null>(null);
  const measuredOverlap = useKeyboardOverlap(screenRef);
  // Android: la tastiera copriva ancora il campo (calcolo per coordinate troppo corto su alcuni telefoni).
  // Usiamo anche l'altezza vera della tastiera, come nella chat della pagina evento, e teniamo il valore più alto.
  const androidKeyboard = useAndroidKeyboardPad();
  const keyboardOverlap = Platform.OS === 'android' ? Math.max(measuredOverlap, androidKeyboard.pad) : measuredOverlap;

  useEffect(() => {
    // Con la tastiera aperta l'ultimo messaggio resta visibile sopra il campo.
    if (keyboardOverlap > 0) requestAnimationFrame(() => messagesRef.current?.scrollToEnd({ animated: true }));
  }, [keyboardOverlap]);
  useEffect(() => {
    // Tastiera nuova (1.0.5): keyboardOverlap resta 0, quindi portiamo giù i messaggi all'apertura.
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      requestAnimationFrame(() => messagesRef.current?.scrollToEnd({ animated: true }));
    });
    return () => sub.remove();
  }, []);
  const params = useLocalSearchParams<{ userId?: string; threadId?: string }>();
  const requestedUserId = String(params.userId || '').trim();
  const requestedThreadId = String(params.threadId || '').trim();

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [currentUserId, setCurrentUserId] = useState('');
  const adminIds = useBajujuAdminIds();
  const [isAdmin, setIsAdmin] = useState(false);
  const [targetUserId, setTargetUserId] = useState('');
  const [targetName, setTargetName] = useState('Utente Bajuju');
  const [threadId, setThreadId] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');

  const loadMessages = useCallback(async (id: string) => {
    if (!id) {
      setMessages([]);
      return;
    }

    const result = await supabase
      .from('admin_private_messages')
      .select(ADMIN_MESSAGE_COLUMNS)
      .eq('thread_id', id)
      .order('created_at', { ascending: true })
      .limit(300);

    if (result.error) throw result.error;
    setMessages((result.data || []) as ChatMessage[]);

    const readResult = await supabase.rpc('mark_admin_private_thread_read' as any, {
      p_thread_id: id,
    });
    if (readResult.error) {
      console.log('Messaggi admin non marcati come letti:', readResult.error.message);
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const authResult = await supabase.auth.getUser();
      if (authResult.error) throw authResult.error;
      const userId = authResult.data.user?.id || '';
      if (!userId) {
        router.replace('/');
        return;
      }
      setCurrentUserId(userId);

      const myProfileResult = await supabase
        .from('profiles')
        .select('id,nickname,is_admin,is_deleted')
        .eq('id', userId)
        .maybeSingle();
      if (myProfileResult.error) throw myProfileResult.error;

      const admin = await effectiveAdminAsync(myProfileResult.data?.is_admin === true && myProfileResult.data?.is_deleted !== true);
      setIsAdmin(admin);

      let resolvedTargetUserId = admin && requestedUserId ? requestedUserId : userId;
      let resolvedThreadId = requestedThreadId;

      if (resolvedThreadId) {
        const byIdResult = await supabase
          .from('admin_private_threads')
          .select('id,user_id')
          .eq('id', resolvedThreadId)
          .maybeSingle();
        if (byIdResult.error) throw byIdResult.error;
        if (byIdResult.data?.user_id) {
          resolvedTargetUserId = String(byIdResult.data.user_id);
        } else {
          resolvedThreadId = '';
        }
      }

      setTargetUserId(resolvedTargetUserId);

      if (admin && resolvedTargetUserId !== userId) {
        const targetProfileResult = await supabase
          .from('profiles')
          .select('nickname')
          .eq('id', resolvedTargetUserId)
          .maybeSingle();
        if (!targetProfileResult.error) {
          setTargetName(String(targetProfileResult.data?.nickname || 'Utente Bajuju'));
        }
      } else {
        setTargetName('Bajuju');
      }

      if (!resolvedThreadId) {
        const threadResult = await supabase
          .from('admin_private_threads')
          .select('id,user_id')
          .eq('user_id', resolvedTargetUserId)
          .maybeSingle();
        if (threadResult.error) throw threadResult.error;
        resolvedThreadId = String(threadResult.data?.id || '');
      }

      setThreadId(resolvedThreadId);
      await loadMessages(resolvedThreadId);
    } catch (error: any) {
      console.log('Errore chat amministratore:', error);
      Alert.alert('Errore', String(error?.message || 'Non sono riuscito a caricare la chat.'));
    } finally {
      setLoading(false);
    }
  }, [loadMessages, requestedThreadId, requestedUserId]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  useEffect(() => {
    if (!threadId) return;

    // Nome univoco per istanza: evita di riusare un canale ancora aperto con lo stesso nome.
    const channel = supabase
      .channel(`admin-private-chat-${threadId}-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'admin_private_messages',
          filter: `thread_id=eq.${threadId}`,
        },
        () => {
          void loadMessages(threadId).catch(() => undefined);
        }
      )
      .subscribe((status) => {
        // Dopo una riconnessione recupera i messaggi arrivati mentre il canale era giù.
        if (status === 'SUBSCRIBED') void loadMessages(threadId).catch(() => undefined);
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadMessages, threadId]);

  useChatLiveRefresh(threadId ? () => void loadMessages(threadId).catch(() => undefined) : null);

  const [reactingTo, setReactingTo] = useState<string | null>(null);
  const reactions = useBajujuMessageReactions('support', threadId, currentUserId, Boolean(threadId));

  const canSend = useMemo(() => {
    const clean = draft.trim();
    if (!clean || clean.length > 2000 || sending) return false;
    if (threadId) return true;
    if (isAdmin) return Boolean(targetUserId) && targetUserId !== currentUserId;
    return Boolean(currentUserId);
  }, [currentUserId, draft, isAdmin, sending, targetUserId, threadId]);

  async function ensureThread() {
    if (threadId) return threadId;
    if (!currentUserId) {
      throw new Error('Utente non autenticato.');
    }

    if (!isAdmin) {
      const supportResult = await supabase.rpc('bajuju_get_or_create_support_thread' as any);
      if (supportResult.error || !supportResult.data) {
        throw supportResult.error || new Error('Conversazione Bajuju non creata.');
      }

      const createdId = String(supportResult.data);
      setThreadId(createdId);
      return createdId;
    }

    if (!targetUserId || targetUserId === currentUserId) {
      throw new Error('Seleziona un utente.');
    }

    const insertResult = await supabase
      .from('admin_private_threads')
      .insert({
        user_id: targetUserId,
        created_by_admin: currentUserId,
      })
      .select('id')
      .maybeSingle();

    if (!insertResult.error && insertResult.data?.id) {
      const createdId = String(insertResult.data.id);
      setThreadId(createdId);
      return createdId;
    }

    const existingResult = await supabase
      .from('admin_private_threads')
      .select('id')
      .eq('user_id', targetUserId)
      .maybeSingle();
    if (existingResult.error || !existingResult.data?.id) {
      throw insertResult.error || existingResult.error || new Error('Thread non creato.');
    }

    const existingId = String(existingResult.data.id);
    setThreadId(existingId);
    return existingId;
  }

  async function sendMessage(imageUrl?: string, voice?: { url: string; durationMs: number }) {
    const clean = voice
      ? CHAT_VOICE_PLACEHOLDER
      : draft.trim() || (imageUrl ? CHAT_PHOTO_PLACEHOLDER : '');
    if (!currentUserId || sending || !clean || (!imageUrl && !voice && !canSend)) return;
    setSending(true);

    try {
      const activeThreadId = await ensureThread();
      const insertResult = await supabase
        .from('admin_private_messages')
        .insert({
          thread_id: activeThreadId,
          sender_id: currentUserId,
          message: clean,
          ...(imageUrl ? { image_url: imageUrl } : {}),
          ...(voice ? { audio_url: voice.url, audio_duration_ms: Math.round(voice.durationMs) } : {}),
        })
        .select(ADMIN_MESSAGE_COLUMNS)
        .maybeSingle();

      if (insertResult.error || !insertResult.data?.id) {
        throw insertResult.error || new Error('Messaggio non inviato.');
      }

      if (!voice) setDraft('');
      await loadMessages(activeThreadId);

      const notifyResult = await supabase.functions.invoke('notify-admin-private-message', {
        body: {
          messageId: String(insertResult.data.id),
          threadId: activeThreadId,
          targetUserId: isAdmin ? targetUserId : undefined,
        },
      });
      if (notifyResult.error) {
        console.log('Notifica messaggio Bajuju non inviata:', notifyResult.error.message);
      }
    } catch (error: any) {
      Alert.alert('Invio non riuscito', String(error?.message || 'Riprova tra poco.'));
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={BAJUJU_COLORS.brightPink} />
        <Text style={styles.loadingText}>Carico i messaggi...</Text>
      </View>
    );
  }

  const adminViewingUser = isAdmin && targetUserId && targetUserId !== currentUserId;

  function openTargetProfile() {
    if (!targetUserId) return;
    router.push({ pathname: '/user-profile' as any, params: { userId: targetUserId } });
  }

  return (
    <BajujuKeyboardAvoidingView>
    <View ref={screenRef} onLayout={androidKeyboard.onLayout} style={[styles.screen, { paddingBottom: keyboardOverlap }]}>
      <View style={styles.header}>
        <BajujuBackButton onPress={() => router.back()} accessibilityLabel="Indietro" />
        {adminViewingUser ? (
          // Admin: tocco sul nome = profilo dell'utente con le azioni admin (scrivi, sospendi, elimina).
          <Pressable
            style={styles.headerCopy}
            onPress={openTargetProfile}
            accessibilityRole="button"
            accessibilityLabel={`Apri il profilo di ${targetName}`}
          >
            <Text style={styles.title} numberOfLines={1}>{targetName}</Text>
            <Text style={styles.subtitle}>Conversazione amministratore · Apri profilo ›</Text>
          </Pressable>
        ) : (
          <View style={styles.headerCopy}>
            <Text style={styles.title}>Bajuju</Text>
            <Text style={styles.subtitle}>Canale ufficiale · Amministratore</Text>
          </View>
        )}
        {adminViewingUser ? (
          <BajujuRoundIconButton icon="person-outline" accessibilityLabel="Profilo utente" onPress={openTargetProfile} />
        ) : null}
      </View>

      <ScrollView
        ref={messagesRef}
        style={styles.messages}
        contentContainerStyle={styles.messagesContent}
        keyboardShouldPersistTaps="handled"
      >
        {!threadId || messages.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              {adminViewingUser ? 'Scrivi il primo messaggio' : 'Nessun messaggio da Bajuju'}
            </Text>
            <Text style={styles.emptyText}>
              {adminViewingUser
                ? 'La conversazione verrà creata quando invii il primo messaggio.'
                : 'Scrivi qui direttamente a Bajuju. Il messaggio arriverà nella casella dell’amministratore.'}
            </Text>
          </View>
        ) : (
          messages.map((item) => {
            const mine = item.sender_id === currentUserId;
            const id = String(item.id || '');
            const openReactions = id ? () => setReactingTo(id) : undefined;
            return (
              <View key={item.id} style={[styles.messageRow, mine ? styles.mineRow : styles.otherRow]}>
                <Pressable
                  onLongPress={openReactions}
                  delayLongPress={350}
                  style={[styles.bubble, mine ? styles.mineBubble : styles.otherBubble]}
                >
                  <Text style={[styles.senderLabel, mine && styles.mineSenderLabel]}>
                    {mine
                      ? adminViewingUser
                        ? 'Bajuju · Amministratore'
                        : 'Tu'
                      : adminViewingUser
                        ? targetName
                        : 'Bajuju · Amministratore'}
                  </Text>
                  {item.image_url ? <BajujuChatPhoto uri={String(item.image_url)} onLongPress={openReactions} /> : null}
                  {item.audio_url ? (
                    <BajujuChatVoiceMessage
                      uri={String(item.audio_url)}
                      durationMs={item.audio_duration_ms}
                      mine={mine}
                      onLongPress={openReactions}
                    />
                  ) : null}
                  {chatVoiceCaption(chatPhotoCaption(item.message, item.image_url), item.audio_url) ? (
                    <BajujuLinkText
                      style={[styles.messageText, mine && styles.mineMessageText]}
                      text={chatVoiceCaption(chatPhotoCaption(item.message, item.image_url), item.audio_url)}
                      linksEnabled={adminIds.has(String(item.sender_id || ''))}
                    />
                  ) : null}
                  <Text style={[styles.messageTime, mine && styles.mineMessageTime]}>
                    {formatMessageTime(item.created_at)}
                  </Text>
                </Pressable>
                {id ? (
                  <BajujuReactionChips
                    reactions={reactions.byMessage[id]}
                    alignRight={mine}
                    onToggle={(emoji) => void reactions.toggleReaction(id, emoji)}
                  />
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      <BajujuReactionPicker
        visible={Boolean(reactingTo)}
        selected={reactingTo ? reactions.myReactionFor(reactingTo) : null}
        onClose={() => setReactingTo(null)}
        onSelect={(emoji) => {
          const target = reactingTo;
          setReactingTo(null);
          if (target) void reactions.toggleReaction(target, emoji);
        }}
      />

      <View
        style={[
          styles.composer,
          // A tastiera aperta la barra di sistema è sotto la tastiera: niente spazio extra.
          { paddingBottom: keyboardOverlap > 0 ? 12 : Math.max(12, insets.bottom) },
        ]}
      >
        <BajujuChatPhotoButton
          userId={currentUserId}
          disabled={sending}
          color={BAJUJU_COLORS.brightPink}
          background={BAJUJU_COLORS.palePink}
          onUploaded={(url) => sendMessage(url)}
        />
        <BajujuChatVoiceButton
          userId={currentUserId}
          disabled={sending}
          color={BAJUJU_COLORS.brightPink}
          background={BAJUJU_COLORS.palePink}
          onRecorded={(url, durationMs) => sendMessage(undefined, { url, durationMs })}
        />

        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={adminViewingUser ? 'Scrivi un messaggio ufficiale...' : 'Scrivi a Bajuju...'}
          placeholderTextColor={BAJUJU_COLORS.muted}
          multiline
          textAlignVertical="top"
          maxLength={2000}
          style={styles.input}
        />
        <Pressable
          style={[styles.sendButton, !canSend && styles.sendDisabled]}
          disabled={!canSend}
          onPress={() => { void sendMessage(); }}
        >
          <Text style={styles.sendText}>{sending ? 'Invio...' : 'Invia'}</Text>
        </Pressable>
      </View>
    </View>
    </BajujuKeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BAJUJU_COLORS.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: BAJUJU_COLORS.background, gap: 10 },
  loadingText: { color: BAJUJU_COLORS.muted, fontFamily: BAJUJU_FONTS.medium },
  header: { paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: BAJUJU_COLORS.line, backgroundColor: '#fff' },
  backButton: { minHeight: 42, paddingHorizontal: 13, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: BAJUJU_COLORS.palePink },
  backText: { color: BAJUJU_COLORS.brightPink, fontFamily: BAJUJU_FONTS.semiBold, fontSize: 13 },
  headerCopy: { flex: 1, minWidth: 0 },
  title: { color: BAJUJU_COLORS.plum, fontFamily: BAJUJU_FONTS.bold, fontSize: 21 },
  subtitle: { marginTop: 2, color: BAJUJU_COLORS.muted, fontFamily: BAJUJU_FONTS.medium, fontSize: 12 },
  messages: { flex: 1 },
  messagesContent: { padding: 18, paddingBottom: 26 },
  emptyCard: { marginTop: 24, padding: 20, borderRadius: 22, borderWidth: 1.5, borderColor: BAJUJU_COLORS.palePink, backgroundColor: '#fff', ...BAJUJU_SHADOW },
  emptyTitle: { color: BAJUJU_COLORS.plum, fontFamily: BAJUJU_FONTS.bold, fontSize: 18 },
  emptyText: { marginTop: 6, color: BAJUJU_COLORS.muted, fontFamily: BAJUJU_FONTS.medium, fontSize: 14, lineHeight: 20 },
  messageRow: { marginBottom: 11 },
  mineRow: { alignItems: 'flex-end' },
  otherRow: { alignItems: 'flex-start' },
  bubble: { maxWidth: '84%', paddingHorizontal: 14, paddingVertical: 11, borderRadius: 20 },
  mineBubble: { backgroundColor: BAJUJU_COLORS.brightPink, borderBottomRightRadius: 7 },
  otherBubble: { backgroundColor: '#fff', borderWidth: 1, borderColor: BAJUJU_COLORS.palePink, borderBottomLeftRadius: 7 },
  senderLabel: { marginBottom: 4, color: BAJUJU_COLORS.brightPink, fontFamily: BAJUJU_FONTS.bold, fontSize: 11 },
  mineSenderLabel: { color: '#fff' },
  messageText: { color: BAJUJU_COLORS.plum, fontFamily: BAJUJU_FONTS.medium, fontSize: 15, lineHeight: 20 },
  mineMessageText: { color: '#fff' },
  messageTime: { marginTop: 6, color: BAJUJU_COLORS.muted, fontFamily: BAJUJU_FONTS.regular, fontSize: 10 },
  mineMessageTime: { color: '#ffe2f1' },
  composer: { padding: 12, borderTopWidth: 1, borderTopColor: BAJUJU_COLORS.line, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'flex-end', gap: 9 },
  input: { flex: 1, minHeight: 48, maxHeight: 130, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, borderWidth: 1.5, borderColor: BAJUJU_COLORS.palePink, color: BAJUJU_COLORS.plum, backgroundColor: BAJUJU_COLORS.background, fontFamily: BAJUJU_FONTS.medium, fontSize: 15 },
  sendButton: { minHeight: 48, paddingHorizontal: 18, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: BAJUJU_COLORS.brightPink },
  sendDisabled: { opacity: 0.4 },
  sendText: { color: '#fff', fontFamily: BAJUJU_FONTS.bold, fontSize: 14 },
});
