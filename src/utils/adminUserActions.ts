import { Alert } from 'react-native';

import { supabase } from '../lib/supabase';

// Azioni admin su un utente, usate dal profilo pubblico (stesse scritture della scheda admin).

const FAR_FUTURE = '2099-12-31T23:59:59.000Z';

async function updateProfile(userId: string, payloads: Record<string, unknown>[]) {
  for (const payload of payloads) {
    try {
      // Senza .select() un update filtrato da RLS risponde senza errore ma non modifica nulla.
      const result = await supabase.from('profiles').update(payload as any).eq('id', userId).select('id');
      if (!result.error && (result.data || []).length > 0) return true;
    } catch {
      // Prova il payload successivo.
    }
  }
  return false;
}

export function isProfileSuspended(profile: Record<string, unknown> | null) {
  const until = String(profile?.suspended_until || '');
  if (!until) return false;
  const time = new Date(until).getTime();
  return Number.isFinite(time) && time > Date.now();
}

export function confirmSuspendUser(userId: string, name: string, onDone: () => void) {
  Alert.alert('Sospendere utente', `Vuoi sospendere ${name}? Non potrà più usare Bajuju finché non lo riattivi.`, [
    { text: 'Annulla', style: 'cancel' },
    {
      text: 'Sospendi',
      style: 'destructive',
      onPress: async () => {
        const ok = await updateProfile(userId, [
          { suspended_until: FAR_FUTURE, status: 'suspended' },
          { suspended_until: FAR_FUTURE },
        ]);
        if (!ok) {
          Alert.alert('Errore', 'Sospensione non riuscita. Riprova.');
          return;
        }
        Alert.alert('Fatto', `${name} è sospeso.`);
        onDone();
      },
    },
  ]);
}

export function confirmReactivateUser(userId: string, name: string, onDone: () => void) {
  Alert.alert('Riattivare utente', `Vuoi togliere la sospensione a ${name}?`, [
    { text: 'Annulla', style: 'cancel' },
    {
      text: 'Riattiva',
      onPress: async () => {
        const ok = await updateProfile(userId, [
          { suspended_until: null, blocked_until: null, status: 'active', is_blocked: false },
          { suspended_until: null, blocked_until: null },
          { suspended_until: null },
        ]);
        if (!ok) {
          Alert.alert('Errore', 'Riattivazione non riuscita. Riprova.');
          return;
        }
        Alert.alert('Fatto', `${name} è di nuovo attivo.`);
        onDone();
      },
    },
  ]);
}

export function confirmDeleteUser(userId: string, name: string, onDone: () => void) {
  Alert.alert(
    'Eliminare utente',
    `Stai per eliminare definitivamente ${name}. L’account e la sua email verranno rimossi e non si potranno recuperare.`,
    [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Continua',
        style: 'destructive',
        onPress: () => {
          Alert.alert('Conferma definitiva', `Confermi l’eliminazione definitiva di ${name}?`, [
            { text: 'No', style: 'cancel' },
            {
              text: 'Elimina definitivamente',
              style: 'destructive',
              onPress: async () => {
                try {
                  const result = await supabase.functions.invoke('delete-bajuju-account', {
                    body: { target_user_id: userId },
                  });
                  if (result.error || result.data?.ok !== true) {
                    const message = result.error?.message
                      || String(result.data?.error || result.data?.details || 'Eliminazione non riuscita.');
                    Alert.alert('Errore eliminazione', message);
                    return;
                  }
                  Alert.alert('Utente eliminato', `${name} è stato eliminato.`);
                  onDone();
                } catch (error: unknown) {
                  Alert.alert('Errore eliminazione', error instanceof Error ? error.message : 'Eliminazione non riuscita.');
                }
              },
            },
          ]);
        },
      },
    ]
  );
}
