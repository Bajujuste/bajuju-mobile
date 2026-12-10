import AsyncStorage from '@react-native-async-storage/async-storage';

// Evento aperto da un link quando la persona non era ancora collegata:
// dopo login/iscrizione la Home lo riapre una volta sola.
const KEY = 'bajuju-pending-event-link';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export async function savePendingEventLink(id: string): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify({ id, at: Date.now() }));
  } catch {}
}

export async function consumePendingEventLink(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(KEY);
    const parsed = JSON.parse(raw) as { id?: string; at?: number };
    if (!parsed?.id || !parsed.at || Date.now() - parsed.at > MAX_AGE_MS) return null;
    return parsed.id;
  } catch {
    return null;
  }
}
