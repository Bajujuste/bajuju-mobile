import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// --- Nuovo tentativo automatico se il servizio push di Expo è momentaneamente fuori uso (2026-12-30) ---
// Si riprova SOLO quando Expo risponde 429 o 5xx: in quel caso la richiesta non è stata accettata,
// quindi nessuno riceve la stessa notifica due volte. Errori di rete (esito sconosciuto) non si ripetono.
// I tentativi girano dopo la risposta all'app (EdgeRuntime.waitUntil), così l'app non resta in attesa.
type ExpoRetryRow = { userId: string; token: string; message: Record<string, unknown> };
// deno-lint-ignore no-explicit-any
type RetrySupabase = any;

const EXPO_RETRY_DELAYS_MS = [5_000, 20_000, 60_000];

function isTemporaryExpoFailure(status: number) {
  return status === 429 || (status >= 500 && status <= 599);
}

function runAfterResponse(task: Promise<unknown>) {
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime && typeof runtime.waitUntil === 'function') {
    runtime.waitUntil(task);
    return true;
  }
  return false;
}

async function retryExpoPushLater(
  supabase: RetrySupabase,
  rows: ExpoRetryRow[],
  logIdsByUser: Map<string, string>,
  firstStatus: number,
  stillWanted?: () => Promise<boolean>,
) {
  let pending = rows;
  let lastStatus = firstStatus;
  let attempts = 1;
  let noLongerWanted = false;
  const delivered = new Set<string>();
  const rejected = new Map<string, string>();

  for (const delay of EXPO_RETRY_DELAYS_MS) {
    if (pending.length === 0) break;
    await new Promise((resolve) => setTimeout(resolve, delay));

    if (stillWanted) {
      const wanted = await stillWanted().catch(() => true);
      if (!wanted) {
        noLongerWanted = true;
        break;
      }
    }

    attempts += 1;
    const next: ExpoRetryRow[] = [];
    for (let start = 0; start < pending.length; start += 100) {
      const chunk = pending.slice(start, start + 100);
      let status = 0;
      // deno-lint-ignore no-explicit-any
      let json: any = null;
      try {
        const response = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Accept-encoding': 'gzip, deflate',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(chunk.map((row) => row.message)),
        });
        status = response.status;
        json = await response.json().catch(() => null);
      } catch {
        status = 0;
      }

      if (status >= 200 && status < 300) {
        const tickets = Array.isArray(json?.data) ? json.data : [];
        chunk.forEach((row, index) => {
          const ticket = tickets[index];
          if (!ticket || ticket.status === 'ok') {
            delivered.add(row.userId);
            return;
          }
          rejected.set(row.userId, String(ticket?.details?.error || ticket?.message || 'Push rifiutata da Expo'));
          if (ticket?.details?.error === 'DeviceNotRegistered') {
            void supabase.from('push_tokens').update({ is_active: false }).eq('expo_push_token', row.token);
          }
        });
      } else if (isTemporaryExpoFailure(status)) {
        lastStatus = status;
        next.push(...chunk);
      } else {
        chunk.forEach((row) => rejected.set(row.userId, `Expo push HTTP ${status} (nuovo tentativo)`));
      }
    }
    pending = next;
  }

  const userIds = [...new Set(rows.map((row) => row.userId))];
  await Promise.all(userIds.map((userId) => {
    const logId = logIdsByUser.get(userId);
    if (!logId) return Promise.resolve();
    if (delivered.has(userId)) {
      return supabase.from('push_notification_logs')
        .update({ status: 'sent', success: true, error: null, sent_at: new Date().toISOString() })
        .eq('id', logId).then(() => undefined);
    }
    const error = noLongerWanted
      ? `Expo push HTTP ${lastStatus}: non rimandata, notifica non più attuale`
      : rejected.get(userId) || `Expo push HTTP ${lastStatus} (${attempts} tentativi)`;
    return supabase.from('push_notification_logs')
      .update({ status: rejected.has(userId) && !noLongerWanted ? 'in_app_only' : 'push_error', success: false, error })
      .eq('id', logId).then(() => undefined);
  }));
}
// --- fine nuovo tentativo automatico ---

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function cleanText(value: unknown, maxLength = 2000) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse({ ok: false, error: 'SERVER_NOT_CONFIGURED' }, 500);
  }

  const authorization = request.headers.get('Authorization') || '';
  if (!authorization.toLowerCase().startsWith('bearer ')) {
    return jsonResponse({ ok: false, error: 'AUTH_REQUIRED' }, 401);
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const userResult = await authClient.auth.getUser();
  const actorUserId = userResult.data.user?.id || '';
  if (userResult.error || !actorUserId) {
    return jsonResponse({ ok: false, error: 'AUTH_REQUIRED' }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'INVALID_JSON' }, 400);
  }

  const messageId = cleanText(body.messageId, 100);
  const threadId = cleanText(body.threadId, 100);
  const requestedTargetUserId = cleanText(body.targetUserId, 100);

  if (!messageId || !threadId) {
    return jsonResponse({ ok: false, error: 'MISSING_FIELDS' }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const [adminsResult, threadResult, messageResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('id,is_deleted')
      .eq('is_admin', true),
    supabase
      .from('admin_private_threads')
      .select('id,user_id')
      .eq('id', threadId)
      .maybeSingle(),
    supabase
      .from('admin_private_messages')
      .select('id,thread_id,sender_id,message')
      .eq('id', messageId)
      .maybeSingle(),
  ]);

  if (adminsResult.error || threadResult.error || messageResult.error) {
    return jsonResponse({ ok: false, error: 'DATABASE_READ_FAILED' }, 500);
  }

  // Tutti gli admin attivi leggono e ricevono i messaggi "Chiedi a Bajuju".
  const adminIds = (adminsResult.data || [])
    .filter((row: Record<string, unknown>) => row.is_deleted !== true)
    .map((row: Record<string, unknown>) => String(row.id || ''))
    .filter(Boolean);
  const threadUserId = String(threadResult.data?.user_id || '');

  if (adminIds.length === 0 || !threadResult.data || !threadUserId) {
    return jsonResponse({ ok: false, error: 'THREAD_OR_ADMIN_NOT_FOUND' }, 404);
  }

  if (
    !messageResult.data ||
    String(messageResult.data.thread_id || '') !== threadId ||
    String(messageResult.data.sender_id || '') !== actorUserId
  ) {
    return jsonResponse({ ok: false, error: 'INVALID_MESSAGE' }, 403);
  }

  const actorIsAdmin = adminIds.includes(actorUserId);
  const adminToUser = actorIsAdmin && threadUserId !== actorUserId;
  const userToAdmin = actorUserId === threadUserId && !actorIsAdmin;

  if (!adminToUser && !userToAdmin) {
    return jsonResponse({ ok: false, error: 'NOT_A_THREAD_PARTICIPANT' }, 403);
  }

  let recipientIds: string[] = [];
  let notificationType = '';
  let title = '';

  if (adminToUser) {
    if (requestedTargetUserId && requestedTargetUserId !== threadUserId) {
      return jsonResponse({ ok: false, error: 'INVALID_TARGET_THREAD' }, 403);
    }

    recipientIds = [threadUserId];
    notificationType = 'admin_message';
    title = 'Messaggio da Bajuju';
  } else {
    recipientIds = adminIds;
    notificationType = 'support_message';

    const profileResult = await supabase
      .from('profiles')
      .select('nickname')
      .eq('id', actorUserId)
      .maybeSingle();

    const senderName = String(profileResult.data?.nickname || 'Un utente').trim() || 'Un utente';
    title = `${senderName} ha scritto a Bajuju`;
  }

  const fullMessage = cleanText(messageResult.data.message, 2000);
  const preview = fullMessage.length > 150 ? `${fullMessage.slice(0, 147)}...` : fullMessage;
  const data = {
    type: notificationType,
    screen: 'admin-private-chat',
    threadId,
    messageId,
  };

  async function deliver(recipientUserId: string): Promise<Record<string, unknown>> {
    const existingLogResult = await supabase
      .from('push_notification_logs')
      .select('id')
      .eq('user_id', recipientUserId)
      .eq('notification_type', notificationType)
      .contains('data', { messageId })
      .limit(1);

    if (!existingLogResult.error && (existingLogResult.data || []).length > 0) {
      return { ok: true, sent: 0, duplicate: true };
    }

    const logInsertResult = await supabase
      .from('push_notification_logs')
      .insert({
        user_id: recipientUserId,
        notification_type: notificationType,
        type: notificationType,
        title,
        body: preview,
        data,
        status: 'in_app',
        success: null,
        error: null,
        is_read: false,
      })
      .select('id')
      .maybeSingle();

    if (logInsertResult.error || !logInsertResult.data?.id) {
      return { ok: false, sent: 0, error: 'NOTIFICATION_LOG_FAILED' };
    }

    const logId = String(logInsertResult.data.id);

    const preferenceResult = await supabase
      .from('notification_preferences')
      .select('enabled')
      .eq('user_id', recipientUserId)
      .maybeSingle();

    const pushEnabled = !preferenceResult.error && preferenceResult.data?.enabled !== false;

    if (!pushEnabled) {
      await supabase
        .from('push_notification_logs')
        .update({
          status: 'in_app_only',
          success: false,
          error: 'Push disattivata nelle preferenze utente.',
        })
        .eq('id', logId);

      return { ok: true, sent: 0, inAppRegistered: 1, reason: 'PUSH_DISABLED' };
    }

    const tokensResult = await supabase
      .from('push_tokens')
      .select('expo_push_token')
      .eq('user_id', recipientUserId)
      .eq('is_active', true);

    if (tokensResult.error) {
      return { ok: false, sent: 0, error: tokensResult.error.message };
    }

    const tokens = [...new Set(
      (tokensResult.data || [])
        .map((row: Record<string, unknown>) => String(row.expo_push_token || '').trim())
        .filter((token: string) => token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken['))
    )];

    if (tokens.length === 0) {
      await supabase
        .from('push_notification_logs')
        .update({
          status: 'in_app_only',
          success: false,
          error: 'Nessun push token valido.',
        })
        .eq('id', logId);

      return { ok: true, sent: 0, inAppRegistered: 1, reason: 'NO_PUSH_TOKEN' };
    }

    const pushMessages = tokens.map((token) => ({
      to: token,
      sound: 'default',
      title,
      body: preview,
      channelId: 'bajuju-important',
      priority: 'high',
      data,
    }));

    const expoResponse = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(pushMessages),
    });

    const expoResult = await expoResponse.json().catch(() => null);

    if (!expoResponse.ok) {
      await supabase
        .from('push_notification_logs')
        .update({
          status: 'push_error',
          success: false,
          error: `Expo push HTTP ${expoResponse.status}`,
        })
        .eq('id', logId);

      // Expo momentaneamente fuori uso: nuovo tentativo dopo la risposta all'app.
      if (isTemporaryExpoFailure(expoResponse.status)) {
        const retryRows = tokens.map((token, index) => ({ userId: recipientUserId, token, message: pushMessages[index] }));
        const scheduled = runAfterResponse(
          retryExpoPushLater(supabase, retryRows, new Map([[recipientUserId, logId]]), expoResponse.status)
        );
        if (scheduled) return { ok: true, sent: 0, retrying: 1, inAppRegistered: 1 };
      }

      return { ok: false, sent: 0, error: 'EXPO_PUSH_FAILED', inAppRegistered: 1 };
    }

    const tickets = Array.isArray(expoResult?.data) ? expoResult.data : [];
    let sent = 0;

    for (let index = 0; index < tokens.length; index += 1) {
      const ticket = tickets[index];
      if (!ticket || ticket.status === 'ok') {
        sent += 1;
        continue;
      }

      if (ticket?.details?.error === 'DeviceNotRegistered') {
        await supabase
          .from('push_tokens')
          .update({ is_active: false })
          .eq('expo_push_token', tokens[index]);
      }
    }

    await supabase
      .from('push_notification_logs')
      .update({
        status: sent > 0 ? 'sent' : 'in_app_only',
        success: sent > 0,
        error: sent > 0 ? null : 'Push non consegnata da Expo.',
      })
      .eq('id', logId);

    return { ok: true, sent, inAppRegistered: 1 };
  }

  const results = [];
  for (const recipientUserId of recipientIds) {
    results.push({ recipientUserId, ...(await deliver(recipientUserId)) });
  }

  const sent = results.reduce((total, row) => total + Number(row.sent || 0), 0);

  return jsonResponse({
    ok: results.some((row) => row.ok === true),
    sent,
    recipients: results.length,
    direction: adminToUser ? 'admin_to_user' : 'user_to_admin',
    results,
  });
});
