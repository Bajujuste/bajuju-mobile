import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Platform, TurboModuleRegistry } from 'react-native';

import { supabase } from './supabase';

/**
 * Gestione tastiera "nuova" con react-native-keyboard-controller.
 *
 * Il modulo nativo c'è solo dalla build 1.0.5: sulle 1.0.3/1.0.4 non va nemmeno caricato
 * (le sue viste native non esistono e l'app si chiuderebbe), quindi lo carichiamo solo se il
 * modulo nativo risponde.
 *
 * Si accende da app_settings, chiave keyboard_controller_mode:
 *   ''/assente/'off' = spenta (tastiera come prima)
 *   'all'            = accesa per tutti (con build 1.0.5 o successive)
 *   'id1,id2,...'    = accesa solo per questi utenti (prova)
 * La scelta viene letta all'avvio dalla copia salvata sul telefono e resta fissa finché l'app
 * è aperta; il valore aggiornato dal server vale dall'avvio successivo.
 */

const CACHE_KEY = 'bajuju-keyboard-controller-mode-v1';
const SETTING_KEY = 'keyboard_controller_mode';

type KeyboardControllerLib = typeof import('react-native-keyboard-controller');

function loadNativeLib(): KeyboardControllerLib | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    if (!TurboModuleRegistry.get('KeyboardController')) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-keyboard-controller') as KeyboardControllerLib;
  } catch {
    return null;
  }
}

export const keyboardControllerLib: KeyboardControllerLib | null = loadNativeLib();

let decided = false;
let enabled = false;
const readyListeners = new Set<() => void>();

function markDecided(value: boolean) {
  if (decided) return;
  decided = true;
  enabled = value && keyboardControllerLib != null;
  readyListeners.forEach((listener) => listener());
  readyListeners.clear();
}

/** true se in questa sessione si usa la gestione tastiera nuova. Fisso dopo l'avvio. */
export function isNewKeyboardEnabled() {
  return enabled;
}

function modeAllows(mode: string, userId: string | null) {
  const value = mode.trim();
  if (!value || value === 'off') return false;
  if (value === 'all') return true;
  if (!userId) return false;
  return value
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .includes(userId);
}

async function refreshFromServer() {
  try {
    const [settingResult, sessionResult] = await Promise.all([
      supabase.from('app_settings').select('setting_value').eq('setting_key', SETTING_KEY).maybeSingle(),
      supabase.auth.getSession(),
    ]);
    if (settingResult.error) return;
    const mode = String((settingResult.data as { setting_value?: string | null } | null)?.setting_value ?? '');
    const userId = sessionResult.data.session?.user?.id ?? null;
    await AsyncStorage.setItem(CACHE_KEY, modeAllows(mode, userId) ? '1' : '0');
  } catch {
    // Nessun problema: si riprova al prossimo avvio.
  }
}

let started = false;

function startDeciding() {
  if (started) return;
  started = true;
  if (!keyboardControllerLib) {
    markDecided(false);
    return;
  }
  // Se la lettura tarda, si parte con la tastiera di prima.
  const fallback = setTimeout(() => markDecided(false), 1500);
  AsyncStorage.getItem(CACHE_KEY)
    .then((cached) => markDecided(cached === '1'))
    .catch(() => markDecided(false))
    .finally(() => {
      clearTimeout(fallback);
      void refreshFromServer();
    });
}

/** Da usare nella radice: true quando la scelta è fatta e si può mostrare l'app. */
export function useKeyboardModeReady() {
  const [ready, setReady] = useState(decided);
  useEffect(() => {
    startDeciding();
    if (decided) {
      setReady(true);
      return;
    }
    const listener = () => setReady(true);
    readyListeners.add(listener);
    return () => {
      readyListeners.delete(listener);
    };
  }, []);
  return ready;
}
