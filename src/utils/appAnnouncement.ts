import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { Alert, AppState, Platform } from 'react-native';

import { supabase } from '../lib/supabase';

// Avviso a tutti gli utenti, mostrato UNA volta sola per dispositivo, gestito da app_settings:
//   app_announcement_id    = identificativo dell'avviso (cambiarlo per mostrarne uno nuovo)
//   app_announcement_title = titolo
//   app_announcement_body  = testo
// Senza app_announcement_id (o con valore vuoto) non compare nulla.
const SEEN_STORAGE_KEY = 'bajuju-app-announcement-seen-id-v1';
const MIN_CHECK_INTERVAL_MS = 5 * 60 * 1000;

let alertVisible = false;
let lastCheckAt = 0;

async function checkAnnouncement() {
  if (alertVisible) return;
  if (Date.now() - lastCheckAt < MIN_CHECK_INTERVAL_MS) return;
  lastCheckAt = Date.now();

  const result = await supabase
    .from('app_settings')
    .select('setting_key, setting_value')
    .in('setting_key', ['app_announcement_id', 'app_announcement_title', 'app_announcement_body']);
  if (result.error || !result.data) return;

  const values: Record<string, string> = {};
  for (const row of result.data as { setting_key: string; setting_value: string | null }[]) {
    values[row.setting_key] = String(row.setting_value || '').trim();
  }

  const id = values.app_announcement_id;
  const body = values.app_announcement_body;
  if (!id || !body) return;

  let seenId = '';
  try {
    seenId = (await AsyncStorage.getItem(SEEN_STORAGE_KEY)) || '';
  } catch {
    seenId = '';
  }
  if (seenId === id) return;

  alertVisible = true;
  const markSeen = () => {
    alertVisible = false;
    void AsyncStorage.setItem(SEEN_STORAGE_KEY, id).catch(() => {});
  };

  Alert.alert(values.app_announcement_title || 'Bajuju', body, [{ text: 'Ok', onPress: markSeen }], {
    cancelable: true,
    onDismiss: markSeen,
  });
}

// Controlla all'avvio e quando l'app torna in primo piano.
export function useAppAnnouncement() {
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const run = () => {
      checkAnnouncement().catch(() => {
        alertVisible = false;
      });
    };

    const timer = setTimeout(run, 8000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });

    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);
}
