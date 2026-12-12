import { Platform } from 'react-native';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { supabase } from '../lib/supabase';
import { installedVersion } from './appUpdatePrompt';

export type BajujuNotificationKind =
  | 'new_experience'
  | 'new_flash'
  | 'new_participant'
  | 'experience_join_request'
  | 'experience_join_accepted'
  | 'experience_join_rejected'
  | 'contact_request'
  | 'contact_accepted'
  | 'contact_rejected'
  | 'experience_cancelled'
  | 'experience_reminder';

const BAJUJU_PINK = '#e43f98';

let notificationsModule: any = null;
let notificationHandlerReady = false;

function isRunningInExpoGo() {
  return Constants.appOwnership === 'expo';
}

async function getNotificationsModule() {
  if (Platform.OS === 'web') return null;

  if (isRunningInExpoGo()) {
    return null;
  }

  try {
    if (!notificationsModule) {
      notificationsModule = await import('expo-notifications');
    }

    if (!notificationHandlerReady) {
      notificationsModule.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });

      notificationHandlerReady = true;
    }

    return notificationsModule;
  } catch (error) {
    console.log('expo-notifications non disponibile in questo ambiente.');
    return null;
  }
}

function getProjectId() {
  return (
    Constants.easConfig?.projectId ||
    Constants.expoConfig?.extra?.eas?.projectId ||
    Constants.manifest2?.extra?.eas?.projectId
  );
}

async function savePushToken(userId: string, token: string) {
  const upsertResult = await supabase.rpc('claim_push_token_for_current_user' as any, {
    p_token: token,
    p_platform: Platform.OS,
  });

  if (!upsertResult.error) {
    // Versione della build installata (1.0.3, 1.0.4, 1.0.5...): serve per avvisare solo chi ha l'app vecchia.
    const appVersion = installedVersion();
    if (appVersion) {
      await supabase
        .from('push_tokens')
        .update({ app_version: appVersion })
        .eq('user_id', userId)
        .eq('expo_push_token', token)
        .then(() => undefined, () => undefined);
    }

    const existingPreferencesResult = await supabase
      .from('notification_preferences')
      .select('enabled,notify_new_experience,notify_new_flash,notify_new_participant,notify_contact_request,notify_contact_accepted,notify_experience_cancelled,notify_experience_reminder,notify_chat_messages')
      .eq('user_id', userId)
      .maybeSingle();

    if (existingPreferencesResult.error) {
      // Senza le preferenze attuali l'upsert sotto le riporterebbe tutte a true,
      // riattivando notifiche che l'utente aveva spento. Il token è già salvato.
      console.log('Preferenze notifiche non lette: non vengono modificate.');
      return { ok: true, table: 'push_tokens' };
    }

    const existingPreferences = existingPreferencesResult.data;

    const preferencesUpsertResult = await supabase
      .from('notification_preferences')
      .upsert(
        {
          user_id: userId,
          enabled: existingPreferences?.enabled ?? true,
          notify_new_experience: existingPreferences?.notify_new_experience ?? true,
          notify_new_flash: existingPreferences?.notify_new_flash ?? true,
          notify_new_participant: existingPreferences?.notify_new_participant ?? true,
          notify_contact_request: existingPreferences?.notify_contact_request ?? true,
          notify_contact_accepted: existingPreferences?.notify_contact_accepted ?? true,
          notify_experience_cancelled: existingPreferences?.notify_experience_cancelled ?? true,
          notify_experience_reminder: existingPreferences?.notify_experience_reminder ?? true,
          notify_chat_messages: existingPreferences?.notify_chat_messages ?? true,
        },
        {
          onConflict: 'user_id',
        }
      );

    if (preferencesUpsertResult.error) {
      console.log('Preferenze notifiche non salvate.');

      return {
        ok: false,
        table: 'notification_preferences',
      };
    }

    return { ok: true, table: 'push_tokens' };
  }

  // Fallback provvisorio: se la tabella non è ancora stata creata in Supabase,
  // proviamo a salvare su profiles solo se esiste una colonna compatibile.
  const attempts = [
    { expo_push_token: token },
    { push_token: token },
    { notification_token: token },
  ];

  for (const update of attempts) {
    const result = await supabase
      .from('profiles')
      .update(update)
      .eq('id', userId)
      .select('id')
      .maybeSingle();

    if (!result.error && result.data) {
      return { ok: true, table: 'profiles', column: Object.keys(update)[0] };
    }
  }

  console.log('Token notifiche non salvato. Crea prima la tabella push_tokens in Supabase.');
  return {
    ok: false,
    table: '',
  };
}

export async function registerForBajujuPushNotifications(userId?: string | null) {
  if (Platform.OS === 'web') {
    return {
      ok: false,
      reason: 'Le notifiche push sono pensate per app installata, non per web.',
    };
  }

  if (isRunningInExpoGo()) {
    return {
      ok: false,
      reason: 'Expo Go non supporta le notifiche push Android. Funzioneranno in APK/development build.',
    };
  }

  if (!Device.isDevice) {
    return {
      ok: false,
      reason: 'Serve un telefono fisico per testare le notifiche push.',
    };
  }

  if (__DEV__) {
    return {
      ok: false,
      reason: "Notifiche push disattivate nella Development Build.",
    };
  }

  const Notifications = await getNotificationsModule();

  if (!Notifications) {
    return {
      ok: false,
      reason: 'Modulo notifiche non disponibile in questo ambiente.',
    };
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('bajuju-important', {
      name: 'Bajuju',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: BAJUJU_PINK,
      sound: 'default',
    });
  }

  const existingPermission = await Notifications.getPermissionsAsync();
  let finalStatus = existingPermission.status;

  if (existingPermission.status !== 'granted') {
    const requestedPermission = await Notifications.requestPermissionsAsync();
    finalStatus = requestedPermission.status;
  }

  if (finalStatus !== 'granted') {
    return {
      ok: false,
      reason: 'Permesso notifiche non concesso.',
    };
  }

  const projectId = getProjectId();

  if (!projectId) {
    return {
      ok: false,
      reason: 'Project ID Expo/EAS non trovato.',
    };
  }

  const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
  const token = tokenResult.data;

  if (userId) {
    const saveResult = await savePushToken(userId, token);

    if (!saveResult.ok) {
      return {
        ok: false,
        reason: 'Token ottenuto, ma salvataggio su Supabase non riuscito.',
        token,
      };
    }
  }

  return {
    ok: true,
    token,
  };
}

export async function refreshBajujuPushRegistrationIfAuthorized(userId?: string | null) {
  if (Platform.OS === 'web' || isRunningInExpoGo() || !Device.isDevice || __DEV__) {
    return { ok: false, reason: 'Ambiente non compatibile con push produzione.' };
  }

  const Notifications = await getNotificationsModule();
  if (!Notifications) return { ok: false, reason: 'Modulo notifiche non disponibile.' };

  const permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') {
    return { ok: false, reason: 'Permesso notifiche non concesso.' };
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('bajuju-important', {
      name: 'Bajuju',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: BAJUJU_PINK,
      sound: 'default',
    });
  }

  const projectId = getProjectId();
  if (!projectId) return { ok: false, reason: 'Project ID Expo/EAS non trovato.' };

  const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
  const token = tokenResult.data;

  if (userId) {
    const saveResult = await savePushToken(userId, token);
    if (!saveResult.ok) {
      return { ok: false, reason: 'Token ottenuto, ma salvataggio su Supabase non riuscito.', token };
    }
  }

  return { ok: true, token };
}

export function isChatNotificationAllowed() {
  return false;
}

export function isBajujuNotificationAllowed(kind: BajujuNotificationKind | string) {
  return kind !== 'new_message' && kind !== 'chat_message' && kind !== 'activity_message';
}


// Il client passa solo il tipo e gli id di riferimento:
// titolo, testo e destinatari vengono ricostruiti e verificati dalla funzione send-bajuju-push.
export type SendBajujuPushInput = {
  type: BajujuNotificationKind;
  targetUserId?: string | null;
  activityId?: string | null;
  requestId?: string | null;
};

export async function sendBajujuPushNotification(input: SendBajujuPushInput) {
  if (!isBajujuNotificationAllowed(input.type)) {
    console.log('Notifica Bajuju bloccata.');
    return {
      ok: false,
      blocked: true,
      reason: 'Tipo notifica non consentito.',
    };
  }

  const result = await supabase.functions.invoke('send-bajuju-push', {
    body: input,
  });

  if (result.error) {
    console.log('Errore invio notifica Bajuju.');
    return {
      ok: false,
      error: result.error,
    };
  }

  return {
    ok: true,
    data: result.data,
  };
}

// Stato del permesso notifiche del telefono, senza chiederlo.
export async function getBajujuPushPermission() {
  if (Platform.OS === 'web' || isRunningInExpoGo() || !Device.isDevice || __DEV__) return null;
  const Notifications = await getNotificationsModule();
  if (!Notifications) return null;
  const permission = await Notifications.getPermissionsAsync();
  return { granted: permission.status === 'granted', canAskAgain: permission.canAskAgain !== false };
}
