import { supabase } from './supabase';

// "Lista della spesa" (chi porta cosa) negli eventi Cena.
// Tutto passa dalle funzioni *_activity_bring_* su Supabase, che controllano chi partecipa.

export type BringItem = {
  id: string;
  userId: string;
  nickname: string;
  item: string;
  canDelete: boolean;
};

export type BringListState = {
  enabled: boolean;
  canManage: boolean;
  canAdd: boolean;
  items: BringItem[];
};

export const EMPTY_BRING_LIST: BringListState = { enabled: false, canManage: false, canAdd: false, items: [] };

function errorText(error: { message?: string } | null, fallback: string) {
  return new Error(error?.message || fallback);
}

export async function loadBringList(activityId: string): Promise<BringListState> {
  const { data, error } = await supabase.rpc('get_activity_bring_list' as any, { p_activity_id: activityId });
  if (error || !data) return EMPTY_BRING_LIST;
  const row = data as Record<string, unknown>;
  const items = Array.isArray(row.items) ? (row.items as Record<string, unknown>[]) : [];
  return {
    enabled: row.enabled === true,
    canManage: row.can_manage === true,
    canAdd: row.can_add === true,
    items: items.map((item) => ({
      id: String(item.id || ''),
      userId: String(item.user_id || ''),
      nickname: String(item.nickname || 'Utente Bajuju'),
      item: String(item.item || ''),
      canDelete: item.can_delete === true,
    })),
  };
}

export async function setBringListEnabled(activityId: string, enabled: boolean) {
  const { error } = await supabase.rpc('set_activity_bring_list' as any, { p_activity_id: activityId, p_enabled: enabled });
  if (error) throw errorText(error, 'Non sono riuscito a salvare la lista della spesa.');
}

export async function addBringItem(activityId: string, item: string) {
  const { error } = await supabase.rpc('add_activity_bring_item' as any, { p_activity_id: activityId, p_item: item });
  if (error) throw errorText(error, 'Non sono riuscito ad aggiungerlo.');
}

export async function deleteBringItem(itemId: string) {
  const { error } = await supabase.rpc('delete_activity_bring_item' as any, { p_item_id: itemId });
  if (error) throw errorText(error, 'Non sono riuscito a toglierlo.');
}
