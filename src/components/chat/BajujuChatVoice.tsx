import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  CHAT_VOICE_MAX_MS,
  CHAT_VOICE_MIN_MS,
  CHAT_VOICE_RECORDING_OPTIONS,
  canRecordChatVoice,
  formatVoiceDuration,
  getExpoAudio,
  setPlaybackAudioMode,
  setRecordingAudioMode,
  uploadChatVoice,
} from '../../lib/bajujuChatVoice';

const PINK = '#F32189';
const PLUM = '#3B1E54';

/* ------------------------------------------------------------------ */
/* Ascolto                                                             */
/* ------------------------------------------------------------------ */

// Un solo vocale alla volta: se ne parte un altro, quello prima si ferma.
let activeStop: (() => void) | null = null;

/** Vocale dentro un messaggio: tasto play/pausa, barra di avanzamento e durata. */
export function BajujuChatVoiceMessage({
  uri,
  durationMs,
  mine,
  onLongPress,
}: {
  uri: string;
  durationMs?: number | null;
  mine?: boolean;
  onLongPress?: () => void;
}) {
  const audio = getExpoAudio();
  const playerRef = useRef<any>(null);
  const subscriptionRef = useRef<any>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(Math.max(0, Number(durationMs || 0)) / 1000);

  const stopRef = useRef<() => void>(() => {});
  stopRef.current = () => {
    try {
      playerRef.current?.pause();
    } catch {
      // ignorato
    }
    setPlaying(false);
  };

  useEffect(() => {
    return () => {
      if (activeStop === stopRef.current) activeStop = null;
      try {
        subscriptionRef.current?.remove?.();
        playerRef.current?.release?.();
      } catch {
        // ignorato
      }
      playerRef.current = null;
    };
  }, []);

  if (!audio) {
    // Build 1.0.3/1.0.4: niente modulo audio, si può solo avvisare.
    return (
      <View style={[styles.voiceBox, mine && styles.voiceBoxMine]}>
        <Ionicons name="mic" size={18} color={mine ? '#FFFFFF' : PINK} />
        <Text style={[styles.oldAppText, mine && styles.textMine]}>
          Messaggio vocale. Aggiorna l’app per ascoltarlo.
        </Text>
      </View>
    );
  }

  async function togglePlay() {
    try {
      if (playing) {
        stopRef.current();
        return;
      }
      if (activeStop && activeStop !== stopRef.current) activeStop();
      activeStop = stopRef.current;

      await setPlaybackAudioMode();

      if (!playerRef.current) {
        setLoading(true);
        const player = audio.createAudioPlayer({ uri }, { updateInterval: 200 });
        playerRef.current = player;
        subscriptionRef.current = player.addListener('playbackStatusUpdate', (status: any) => {
          if (status?.duration && Number.isFinite(status.duration) && status.duration > 0) {
            setDuration(status.duration);
          }
          setPosition(Number(status?.currentTime || 0));
          if (status?.isLoaded) setLoading(false);
          if (status?.didJustFinish) {
            setPlaying(false);
            setPosition(0);
            try {
              player.pause();
              void player.seekTo(0);
            } catch {
              // ignorato
            }
          }
        });
      }

      playerRef.current.play();
      setPlaying(true);
    } catch (error: any) {
      setLoading(false);
      setPlaying(false);
      Alert.alert('Vocale non disponibile', String(error?.message || 'Riprova tra poco.'));
    }
  }

  const progress = duration > 0 ? Math.min(1, position / duration) : 0;
  const shownTime = playing || position > 0 ? position * 1000 : duration * 1000;

  return (
    <Pressable
      onPress={() => { void togglePlay(); }}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={[styles.voiceBox, mine && styles.voiceBoxMine]}
      accessibilityRole="button"
      accessibilityLabel={playing ? 'Metti in pausa il vocale' : 'Ascolta il vocale'}
    >
      <View style={[styles.playCircle, mine && styles.playCircleMine]}>
        {loading && playing ? (
          <ActivityIndicator size="small" color={mine ? PINK : '#FFFFFF'} />
        ) : (
          <Ionicons name={playing ? 'pause' : 'play'} size={18} color={mine ? PINK : '#FFFFFF'} style={playing ? undefined : styles.playIcon} />
        )}
      </View>
      <View style={styles.trackWrap}>
        <View style={[styles.track, mine && styles.trackMine]}>
          <View style={[styles.trackFill, mine && styles.trackFillMine, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
        <Text style={[styles.timeText, mine && styles.textMine]}>{formatVoiceDuration(shownTime)}</Text>
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Registrazione                                                       */
/* ------------------------------------------------------------------ */

/**
 * Tasto microfono. Si vede solo nelle build con il modulo audio (dalla 1.0.5).
 * Tocco = parte la registrazione in un pannello con Annulla / Invia.
 */
export function BajujuChatVoiceButton({
  userId,
  disabled,
  onRecorded,
  color = PINK,
  background = '#FFDDEB',
}: {
  userId: string;
  disabled?: boolean;
  onRecorded: (audioUrl: string, durationMs: number) => Promise<void> | void;
  color?: string;
  background?: string;
}) {
  const audio = getExpoAudio();
  const [open, setOpen] = useState(false);
  const [starting, setStarting] = useState(false);

  if (!audio || !userId || !canRecordChatVoice()) return null;

  async function handlePress() {
    if (disabled || starting || open) return;
    setStarting(true);
    try {
      const permission = await audio.requestRecordingPermissionsAsync();
      if (!permission?.granted) {
        Alert.alert(
          'Microfono non autorizzato',
          'Per mandare un vocale consenti a Bajuju di usare il microfono nelle impostazioni del telefono.',
          [
            { text: 'Annulla', style: 'cancel' },
            { text: 'Impostazioni', onPress: () => { void Linking.openSettings(); } },
          ]
        );
        return;
      }
      await setRecordingAudioMode();
      setOpen(true);
    } catch (error: any) {
      Alert.alert('Microfono non disponibile', String(error?.message || 'Riprova tra poco.'));
    } finally {
      setStarting(false);
    }
  }

  return (
    <>
      <Pressable
        onPress={() => { void handlePress(); }}
        disabled={disabled || starting}
        style={[styles.button, { backgroundColor: background }, (disabled || starting) && styles.disabled]}
        accessibilityRole="button"
        accessibilityLabel="Registra un messaggio vocale"
        hitSlop={4}
      >
        {starting ? <ActivityIndicator size="small" color={color} /> : <Ionicons name="mic" size={21} color={color} />}
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => { /* gestito dal pannello */ }}>
        {open ? (
          <VoiceRecorderPanel
            userId={userId}
            onDone={() => {
              setOpen(false);
              void setPlaybackAudioMode();
            }}
            onRecorded={onRecorded}
          />
        ) : null}
      </Modal>
    </>
  );
}

function VoiceRecorderPanel({
  userId,
  onDone,
  onRecorded,
}: {
  userId: string;
  onDone: () => void;
  onRecorded: (audioUrl: string, durationMs: number) => Promise<void> | void;
}) {
  const audio = getExpoAudio();
  const recorder = audio.useAudioRecorder(CHAT_VOICE_RECORDING_OPTIONS);
  const [elapsed, setElapsed] = useState(0);
  const [phase, setPhase] = useState<'starting' | 'recording' | 'sending'>('starting');
  const startedAtRef = useRef(0);
  const finishedRef = useRef(false);

  async function stopRecorder() {
    try {
      if (recorder.isRecording || recorder.getStatus?.().isRecording) await recorder.stop();
    } catch {
      // ignorato
    }
  }

  async function cancel() {
    if (finishedRef.current) return;
    finishedRef.current = true;
    await stopRecorder();
    onDone();
  }

  async function send() {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const durationMs = startedAtRef.current ? Date.now() - startedAtRef.current : 0;
    setPhase('sending');
    try {
      await stopRecorder();
      const uri = recorder.uri;
      if (!uri) throw new Error('Registrazione non trovata, riprova.');
      if (durationMs < CHAT_VOICE_MIN_MS) {
        onDone();
        return;
      }
      const url = await uploadChatVoice(userId, uri);
      await onRecorded(url, Math.min(durationMs, CHAT_VOICE_MAX_MS));
      onDone();
    } catch (error: any) {
      onDone();
      Alert.alert('Vocale non inviato', String(error?.message || 'Riprova tra poco.'));
    }
  }

  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await recorder.prepareToRecordAsync();
        if (cancelled || finishedRef.current) return;
        recorder.record();
        startedAtRef.current = Date.now();
        setPhase('recording');
      } catch (error: any) {
        if (!finishedRef.current) {
          finishedRef.current = true;
          onDone();
          Alert.alert('Registrazione non partita', String(error?.message || 'Riprova tra poco.'));
        }
      }
    })();
    return () => {
      cancelled = true;
      if (!finishedRef.current) {
        finishedRef.current = true;
        void stopRecorder();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase !== 'recording') return undefined;
    const timer = setInterval(() => {
      const ms = Date.now() - startedAtRef.current;
      setElapsed(ms);
      if (ms >= CHAT_VOICE_MAX_MS) void sendRef.current();
    }, 250);
    return () => clearInterval(timer);
  }, [phase]);

  return (
    <View style={styles.backdrop}>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>
          {phase === 'sending' ? 'Invio del vocale…' : phase === 'starting' ? 'Preparo il microfono…' : 'Sto registrando'}
        </Text>
        <View style={styles.recRow}>
          {phase === 'recording' ? <View style={styles.recDot} /> : <ActivityIndicator size="small" color={PINK} />}
          <Text style={styles.recTime}>{formatVoiceDuration(elapsed)}</Text>
        </View>
        <Text style={styles.panelHint}>Massimo {Math.round(CHAT_VOICE_MAX_MS / 60000)} minuti</Text>
        <View style={styles.panelButtons}>
          <Pressable
            onPress={() => { void cancel(); }}
            disabled={phase === 'sending'}
            style={[styles.cancelButton, phase === 'sending' && styles.disabled]}
            accessibilityRole="button"
          >
            <Ionicons name="trash-outline" size={18} color={PLUM} />
            <Text style={styles.cancelText}>Annulla</Text>
          </Pressable>
          <Pressable
            onPress={() => { void send(); }}
            disabled={phase !== 'recording'}
            style={[styles.sendButton, phase !== 'recording' && styles.disabled]}
            accessibilityRole="button"
          >
            {phase === 'sending' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="send" size={17} color="#FFFFFF" />
                <Text style={styles.sendText}>Invia</Text>
              </>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.5 },

  voiceBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 200,
    paddingVertical: 4,
    marginTop: 2,
    marginBottom: 4,
  },
  voiceBoxMine: {},
  playCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
  playCircleMine: { backgroundColor: '#FFFFFF' },
  playIcon: { marginLeft: 2 },
  trackWrap: { flex: 1, gap: 4 },
  track: { height: 4, borderRadius: 2, backgroundColor: '#F3218933', overflow: 'hidden' },
  trackMine: { backgroundColor: '#FFFFFF55' },
  trackFill: { height: 4, backgroundColor: PINK },
  trackFillMine: { backgroundColor: '#FFFFFF' },
  timeText: { fontSize: 12, color: PLUM, opacity: 0.75 },
  textMine: { color: '#FFFFFF' },
  oldAppText: { flexShrink: 1, fontSize: 13, color: PLUM },

  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000055' },
  panel: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 22,
    paddingBottom: 40,
    alignItems: 'center',
    gap: 10,
  },
  panelTitle: { fontSize: 17, fontWeight: '700', color: PLUM },
  recRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  recDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#E5383B' },
  recTime: { fontSize: 32, fontWeight: '700', color: PLUM, fontVariant: ['tabular-nums'] },
  panelHint: { fontSize: 12, color: PLUM, opacity: 0.6 },
  panelButtons: { flexDirection: 'row', gap: 12, marginTop: 10, alignSelf: 'stretch' },
  cancelButton: {
    flex: 1,
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: '#E8DDEB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  cancelText: { fontSize: 16, fontWeight: '600', color: PLUM },
  sendButton: {
    flex: 1,
    height: 50,
    borderRadius: 25,
    backgroundColor: PINK,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  sendText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
});
