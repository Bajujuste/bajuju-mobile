import { supabase } from './supabase';

// Eventi promozionali Bajuju: id elencati (separati da virgola) in app_settings.promoted_event_ids.
// Solo il database li può cambiare: gli utenti possono solo leggerli.
// Questi eventi compaiono per primi a tutti, a prescindere dalla distanza, con cornice dorata.
export const PROMO_GOLD = '#D4A62A';
export const PROMO_LABEL = '⭐ Evento promozionale Bajuju';

// Negli eventi promozionali il numero di iscritti resta nascosto (lo vedono solo organizzatore e admin).
export async function loadPromotedEventIds(): Promise<Set<string>> {
  try {
    const result = await supabase.from('app_settings').select('setting_value').eq('setting_key', 'promoted_event_ids').maybeSingle();
    const raw = String(result.data?.setting_value || '');
    return new Set(raw.split(/[\s,]+/).map((id) => id.trim()).filter(Boolean));
  } catch {
    return new Set();
  }
}

// Eventi premium che restano "normali": cornice dorata e in cima, ma con chat, partecipanti e numero iscritti.
// Id elencati (separati da virgola) in app_settings.premium_full_features_event_ids.
export async function loadPremiumFullFeatureEventIds(): Promise<Set<string>> {
  try {
    const result = await supabase.from('app_settings').select('setting_value').eq('setting_key', 'premium_full_features_event_ids').maybeSingle();
    const raw = String(result.data?.setting_value || '');
    return new Set(raw.split(/[\s,]+/).map((id) => id.trim()).filter(Boolean));
  } catch {
    return new Set();
  }
}

// Solo admin: aggiunge (o toglie) un evento dagli eventi premium/promozionali.
export async function setEventPromoted(activityId: string, promoted: boolean) {
  const result = await supabase.rpc('admin_set_event_promoted', {
    target_activity_id: activityId,
    promoted,
  });
  if (result.error) throw result.error;
  return String(result.data || '');
}
