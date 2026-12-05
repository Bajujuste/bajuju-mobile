import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BAJUJU_COLORS as C, BAJUJU_FONTS as F } from '../../theme/bajujuTheme';

type Props = {
  visible: boolean;
  saving: boolean;
  onClose: () => void;
  onConfirm: (message: string) => void;
};

// Finestra "Non partecipo più": messaggio obbligatorio che va nella chat
// dell'evento prima di uscire.
export function BajujuLeaveEventModal({ visible, saving, onClose, onConfirm }: Props) {
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (visible) setMessage('');
  }, [visible]);

  const canConfirm = message.trim().length > 0 && !saving;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => !saving && onClose()}>
      <Pressable style={styles.backdrop} onPress={() => !saving && onClose()}>
        <Pressable style={styles.card} onPress={() => undefined}>
          <Text style={styles.title}>Stai abbandonando l’esperienza</Text>
          <Text style={styles.label}>Ricordati di salutare e spiega per quale motivo non puoi partecipare.</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholderTextColor={C.muted}
            style={styles.input}
            multiline
            maxLength={500}
            editable={!saving}
            autoFocus
          />
          <View style={styles.row}>
            <Pressable style={[styles.button, styles.cancelButton]} onPress={onClose} disabled={saving}>
              <Text style={styles.cancelText}>Annulla</Text>
            </Pressable>
            <Pressable
              style={[styles.button, styles.confirmButton, !canConfirm && styles.disabled]}
              onPress={() => canConfirm && onConfirm(message.trim())}
              disabled={!canConfirm}
            >
              {saving ? <ActivityIndicator color={C.white} /> : <Text style={styles.confirmText}>Invia</Text>}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Finestra in alto: resta visibile anche con la tastiera aperta.
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(40, 10, 28, 0.55)',
    justifyContent: 'flex-start',
    paddingTop: 90,
    paddingHorizontal: 18,
  },
  card: {
    backgroundColor: C.white,
    borderRadius: 22,
    padding: 18,
  },
  title: { fontFamily: F.bold, fontSize: 20, color: C.plum },
  label: { marginTop: 8, fontFamily: F.regular, fontSize: 15, lineHeight: 21, color: C.plum },
  input: {
    marginTop: 12,
    minHeight: 96,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    padding: 12,
    fontFamily: F.regular,
    fontSize: 15,
    color: C.plum,
    textAlignVertical: 'top',
    backgroundColor: C.backgroundSoft,
  },
  row: { flexDirection: 'row', gap: 10, marginTop: 16 },
  button: { flex: 1, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { backgroundColor: C.softPink },
  confirmButton: { backgroundColor: C.hotPink },
  disabled: { opacity: 0.45 },
  cancelText: { fontFamily: F.semiBold, fontSize: 16, color: C.plum },
  confirmText: { fontFamily: F.semiBold, fontSize: 16, color: C.white },
});
