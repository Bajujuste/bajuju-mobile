import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';

import { supabase } from '../lib/supabase';
import { hasCompleteRequiredProfile } from './profileCompletion';

// Versione minima consigliata, gestita da remoto in app_settings (una riga per piattaforma):
//   min_app_version_android = 1.0.4
//   min_app_version_ios     = 1.0.4
// Senza la riga l'avviso non compare mai. L'avviso non blocca l'app.
const MIN_VERSION_KEYS = {
  android: 'min_app_version_android',
  ios: 'min_app_version_ios',
} as const;

const ANDROID_PACKAGE = 'it.bajuju.mobile';
const IOS_APP_STORE_ID = '6790152821';

function parseVersion(value: string) {
  return value
    .trim()
    .split('.')
    .map((part) => Number.parseInt(part, 10))
    .map((part) => (Number.isFinite(part) ? part : 0));
}

export function isVersionLower(current: string, minimum: string) {
  const a = parseVersion(current);
  const b = parseVersion(minimum);
  const length = Math.max(a.length, b.length);

  for (let index = 0; index < length; index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    if (left !== right) return left < right;
  }
  return false;
}

// runtimeVersion usa la policy appVersion: coincide con la versione della build installata
// dallo store, anche quando il codice JS arriva da un aggiornamento OTA.
export function installedVersion() {
  const runtime = String(Updates.runtimeVersion || '').trim();
  return /^\d+(\.\d+)*$/.test(runtime) ? runtime : '';
}

export async function openStore() {
  if (Platform.OS === 'android') {
    try {
      await Linking.openURL(`market://details?id=${ANDROID_PACKAGE}`);
    } catch {
      await Linking.openURL(`https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`).catch(() => {});
    }
    return;
  }

  try {
    await Linking.openURL(`itms-apps://apps.apple.com/app/id${IOS_APP_STORE_ID}`);
  } catch {
    await Linking.openURL(`https://apps.apple.com/app/id${IOS_APP_STORE_ID}`).catch(() => {});
  }
}

// L'avviso compare UNA volta sola per dispositivo per ogni versione minima impostata
// (se in app_settings si alza la versione minima, compare di nuovo una volta).
const SHOWN_STORAGE_KEY = 'bajuju-update-prompt-shown-min-version-v2';
// Schermate in cui l'avviso non deve mai comparire: accesso, registrazione, recupero password
// e completamento profilo. Compare solo quando l'utente è dentro l'app con il profilo completo.
const BLOCKED_PATHS = new Set([
  '/', '/login', '/register', '/forgot-password', '/reset-password',
  '/auth/callback', '/profile', '/privacy', '/rules',
]);
const SETTLE_DELAY_MS = 4000;

let currentPathname = '';
let checkRunning = false;
let alreadyHandled = false;

function isBlockedPath(pathname: string) {
  return !pathname || BLOCKED_PATHS.has(pathname) || pathname.startsWith('/auth');
}

async function readShownVersion() {
  try {
    return (await AsyncStorage.getItem(SHOWN_STORAGE_KEY)) || '';
  } catch {
    return '';
  }
}

async function checkForRequiredUpdate() {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
  if (alreadyHandled || checkRunning) return;
  if (isBlockedPath(currentPathname)) return;

  const current = installedVersion();
  if (!current) return;

  checkRunning = true;
  try {
    const sessionResult = await supabase.auth.getSession();
    const userId = sessionResult.data.session?.user?.id;
    if (!userId) return;

    const result = await supabase
      .from('app_settings')
      .select('setting_value')
      .eq('setting_key', MIN_VERSION_KEYS[Platform.OS])
      .maybeSingle();

    const minimum = String(result.data?.setting_value || '').trim();
    if (result.error || !minimum || !isVersionLower(current, minimum)) return;

    if ((await readShownVersion()) === minimum) {
      alreadyHandled = true;
      return;
    }

    const profileResult = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (profileResult.error || !hasCompleteRequiredProfile(profileResult.data)) return;

    // Ricontrollo: nel frattempo l'utente potrebbe essere andato su login/profilo.
    if (isBlockedPath(currentPathname) || alreadyHandled) return;

    // Segnato come già mostrato PRIMA di aprirlo: anche se l'app si ricarica (OTA) o l'utente
    // esce e rientra, non ricompare più.
    alreadyHandled = true;
    await AsyncStorage.setItem(SHOWN_STORAGE_KEY, minimum).catch(() => {});

    const storeName = Platform.OS === 'ios' ? "l'App Store" : 'il Play Store';

    Alert.alert(
      'Nuova versione di Bajuju',
      `È disponibile un aggiornamento con novità e correzioni. Aggiorna l'app da ${storeName}.`,
      [
        { text: 'Più tardi', style: 'cancel' },
        { text: 'Aggiorna', onPress: () => void openStore() },
      ],
      { cancelable: true }
    );
  } finally {
    checkRunning = false;
  }
}

// Controlla quando l'utente arriva in una schermata dell'app (non login/registrazione/recupero
// password/profilo) e al ritorno in primo piano, aspettando qualche secondo che la schermata si assesti.
export function useAppUpdatePrompt(pathname: string) {
  currentPathname = pathname;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (alreadyHandled || isBlockedPath(pathname)) return;

    const timer = setTimeout(() => {
      checkForRequiredUpdate().catch(() => {
        console.log('Controllo aggiornamento app non disponibile.');
      });
    }, SETTLE_DELAY_MS);

    return () => clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || alreadyHandled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        checkForRequiredUpdate().catch(() => {});
      }, SETTLE_DELAY_MS);
    });

    return () => {
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, []);
}
