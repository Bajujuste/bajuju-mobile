import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BAJUJU_COLORS as C, BAJUJU_FONTS as F } from '../../theme/bajujuTheme';

export const REPORT_MESSAGE_REASONS = [
  'Offensivo o volgare',
  'Molestie o minacce',
  'Spam o pubblicità',
  'Contenuto inappropriato',
  'Altro',
] as const;

type Props = {
  visible: boolean;
  messagePreview?: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void> | void;
};

// Finestra "Segnala messaggio": motivo obbligatorio, Annulla / Conferma.
// Senza Conferma non parte nessuna segnalazione (evita i tocchi per sbaglio).
export function BajujuReportMessageModal({ visible, messagePreview, onClose, onConfirm }: Props) {
  const [reason, setReason] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (visible) {
      setReason(null);
      setSending(false);
    }
  }, [visible]);

  const canConfirm = Boolean(reason) && !sending;

  const confirm = async () => {
    if (!reason || sending) return;
    setSending(true);
    try {
      await onConfirm(reason);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => !sending && onClose()}>
      <Pressable style={styles.backdrop} onPress={() => !sending && onClose()}>
        <Pressable style={styles.card} onPress={() => undefined}>
          <Text style={styles.title}>🚩 Segnala messaggio</Text>
          {messagePreview ? (
            <Text style={styles.preview} numberOfLines={3}>“{messagePreview}”</Text>
          ) : null}
          <Text style={styles.label}>Perché stai segnalando?</Text>
          <View style={styles.reasons}>
            {REPORT_MESSAGE_REASONS.map((item) => {
              const active = reason === item;
              return (
                <Pressable
                  key={item}
                  onPress={() => setReason(item)}
                  disabled={sending}
                  style={[styles.reason, active && styles.reasonActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                >
                  <Text style={[styles.reasonText, active && styles.reasonTextActive]}>{item}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>La segnalazione arriva a Bajuju. Non è un “mi piace”.</Text>
          <View style={styles.row}>
            <Pressable style={[styles.button, styles.cancelButton]} onPress={onClose} disabled={sending}>
              <Text style={styles.cancelText}>Annulla</Text>
            </Pressable>
            <Pressable
              style={[styles.button, styles.confirmButton, !canConfirm && styles.disabled]}
              onPress={confirm}
              disabled={!canConfirm}
            >
              {sending ? <ActivityIndicator color={C.white} /> : <Text style={styles.confirmText}>Conferma</Text>}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const RED = '#D92D20';

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(40, 10, 28, 0.55)',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  card: { backgroundColor: C.white, borderRadius: 22, padding: 18 },
  title: { fontFamily: F.bold, fontSize: 20, color: RED },
  preview: { marginTop: 6, fontFamily: F.medium, fontSize: 14, color: C.muted },
  label: { marginTop: 14, fontFamily: F.semiBold, fontSize: 15, color: C.plum },
  reasons: { marginTop: 8, gap: 8 },
  reason: {
    borderWidth: 1.5,
    borderColor: C.line,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: C.backgroundSoft,
  },
  reasonActive: { borderColor: RED, backgroundColor: '#FEF3F2' },
  reasonText: { fontFamily: F.semiBold, fontSize: 15, color: C.plum },
  reasonTextActive: { color: RED },
  hint: { marginTop: 10, fontFamily: F.regular, fontSize: 13, color: C.muted },
  row: { flexDirection: 'row', gap: 10, marginTop: 16 },
  button: { flex: 1, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { backgroundColor: C.softPink },
  confirmButton: { backgroundColor: RED },
  disabled: { opacity: 0.45 },
  cancelText: { fontFamily: F.semiBold, fontSize: 16, color: C.plum },
  confirmText: { fontFamily: F.semiBold, fontSize: 16, color: C.white },
});
