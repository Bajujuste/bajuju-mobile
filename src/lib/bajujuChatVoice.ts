import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import { supabase } from './supabase';

/**
 * Messaggi vocali nelle chat (evento, Flash, gruppi, Chiedi a Bajuju).
 *
 * Il modulo nativo expo-audio c'è solo dalla build 1.0.5. Le build 1.0.3/1.0.4
 * ricevono lo stesso JS via OTA ma senza modulo: lì non si registra (tasto nascosto)
 * e al posto del lettore compare "aggiorna l'app per ascoltarlo".
 * Per questo expo-audio si carica SOLO con require() dopo aver visto il modulo nativo.
 */

/** Testo salvato con il vocale (serve ai controlli DB, alle notifiche e alle app vecchie). */
export const CHAT_VOICE_PLACEHOLDER = '🎤 Messaggio vocale';
export const CHAT_VOICE_BUCKET = 'chat-audio';
/** Durata massima di un vocale: allo scadere si ferma e si invia. */
export const CHAT_VOICE_MAX_MS = 3 * 60 * 1000;
/** Vocali più corti di così sono tocchi per sbaglio: non si mandano. */
export const CHAT_VOICE_MIN_MS = 800;

let cachedAudio: any | null | undefined;

/** Restituisce expo-audio se il modulo nativo è presente in questa build, altrimenti null. */
export function getExpoAudio(): any | null {
  if (cachedAudio !== undefined) return cachedAudio;
  cachedAudio = null;
  if (Platform.OS === 'web') return cachedAudio;
  try {
    if (requireOptionalNativeModule('ExpoAudio')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      cachedAudio = require('expo-audio');
    }
  } catch {
    cachedAudio = null;
  }
  return cachedAudio;
}

/**
 * Le build 1.0.5 Android 18 e iOS 13 hanno expo-audio ma SENZA permesso microfono
 * (expo-image-picker con microphonePermission:false lo toglieva dal manifest e da Info.plist).
 * Lì si può ascoltare ma non registrare: il tasto microfono compare da Android 19 / iOS 14.
 */
const FIRST_BUILD_WITH_MICROPHONE = { android: 19, ios: 14 } as const;

let cachedCanRecord: boolean | undefined;

export function canRecordChatVoice(): boolean {
  if (cachedCanRecord !== undefined) return cachedCanRecord;
  cachedCanRecord = false;
  if (!getExpoAudio()) return cachedCanRecord;
  try {
    const app: any = requireOptionalNativeModule('ExpoApplication');
    const build = Number.parseInt(String(app?.nativeBuildVersion ?? ''), 10);
    const min = Platform.OS === 'ios' ? FIRST_BUILD_WITH_MICROPHONE.ios : FIRST_BUILD_WITH_MICROPHONE.android;
    cachedCanRecord = Number.isFinite(build) && build >= min;
  } catch {
    cachedCanRecord = false;
  }
  return cachedCanRecord;
}

export function isChatVoiceAvailable() {
  return Boolean(getExpoAudio());
}

/** Il testo del messaggio non si mostra sotto un vocale se è solo il segnaposto. */
export function chatVoiceCaption(message: string | null | undefined, audioUrl: string | null | undefined) {
  const text = String(message || '');
  if (audioUrl && text.trim() === CHAT_VOICE_PLACEHOLDER) return '';
  return text;
}

export function formatVoiceDuration(ms: number | null | undefined) {
  const total = Math.max(0, Math.round(Number(ms || 0) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Registrazione: AAC in contenitore m4a, mono 64 kbps (circa 0,5 MB al minuto). */
export const CHAT_VOICE_RECORDING_OPTIONS = {
  extension: '.m4a',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 64000,
  android: { outputFormat: 'mpeg4', audioEncoder: 'aac' },
  ios: {
    outputFormat: 'aac ',
    audioQuality: 64, // AudioQuality.MEDIUM
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: { mimeType: 'audio/webm', bitsPerSecond: 64000 },
};

/** Carica il file registrato su Supabase Storage e restituisce l'indirizzo pubblico. */
export async function uploadChatVoice(userId: string, localUri: string): Promise<string> {
  const response = await fetch(localUri);
  const buffer = await response.arrayBuffer();
  if (!buffer || buffer.byteLength < 200) throw new Error('Registrazione vuota, riprova.');

  const filePath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.m4a`;
  const upload = await supabase.storage
    .from(CHAT_VOICE_BUCKET)
    .upload(filePath, buffer, { contentType: 'audio/mp4', upsert: false });
  if (upload.error) throw upload.error;

  const publicUrl = supabase.storage.from(CHAT_VOICE_BUCKET).getPublicUrl(filePath).data.publicUrl;
  if (!publicUrl) throw new Error('Vocale caricato ma indirizzo non disponibile.');
  return publicUrl;
}

/** Modalità audio per riprodurre dall'altoparlante anche col silenzioso (iOS). */
export async function setPlaybackAudioMode() {
  const audio = getExpoAudio();
  if (!audio) return;
  try {
    await audio.setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, shouldPlayInBackground: false, interruptionMode: 'duckOthers' });
  } catch {
    // non bloccante
  }
}

export async function setRecordingAudioMode() {
  const audio = getExpoAudio();
  if (!audio) return;
  await audio.setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true, shouldPlayInBackground: false, interruptionMode: 'duckOthers' });
}
