import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

// Interruttore "Utente / Admin" del profilo (solo per gli admin).
// Su "Utente" l'app nasconde tutte le funzioni da admin e si comporta come per un iscritto normale.
// È solo una scelta di visualizzazione salvata sul telefono: i permessi nel database restano.
const STORAGE_KEY = 'bajuju:admin-view-mode';

let viewAsUser = false;
const listeners = new Set<(value: boolean) => void>();

const ready: Promise<void> = AsyncStorage.getItem(STORAGE_KEY)
  .then((value) => {
    viewAsUser = value === 'user';
  })
  .catch(() => {});

export function adminViewModeReady() {
  return ready;
}

export function isAdminViewingAsUser() {
  return viewAsUser;
}

export async function setAdminViewingAsUser(value: boolean) {
  viewAsUser = value;
  listeners.forEach((listener) => listener(value));
  try {
    await AsyncStorage.setItem(STORAGE_KEY, value ? 'user' : 'admin');
  } catch {
    // Se il salvataggio fallisce la scelta vale comunque finché l'app resta aperta.
  }
}

// Da usare ovunque l'app decide se l'utente collegato è admin.
export function effectiveAdmin(realAdmin: boolean) {
  return realAdmin && !viewAsUser;
}

export async function effectiveAdminAsync(realAdmin: boolean) {
  await ready;
  return effectiveAdmin(realAdmin);
}

export function subscribeAdminViewMode(listener: (value: boolean) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAdminViewingAsUser() {
  const [value, setValue] = useState(viewAsUser);
  useEffect(() => {
    let active = true;
    void ready.then(() => {
      if (active) setValue(viewAsUser);
    });
    const unsubscribe = subscribeAdminViewMode((next) => setValue(next));
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return value;
}
