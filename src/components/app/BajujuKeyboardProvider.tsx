import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { isNewKeyboardEnabled, keyboardControllerLib } from '../../lib/keyboardMode';

/**
 * Avvolge l'app con KeyboardProvider solo quando la gestione tastiera nuova è accesa
 * (build 1.0.5+ e app_settings.keyboard_controller_mode). Altrimenti non cambia nulla.
 */
export function BajujuKeyboardProvider({ children }: { children: ReactNode }) {
  const lib = keyboardControllerLib;
  if (!lib || !isNewKeyboardEnabled()) return <>{children}</>;
  return <lib.KeyboardProvider>{children}</lib.KeyboardProvider>;
}

/**
 * Schermate di chat con il campo fisso in fondo: con la tastiera nuova alza il contenuto
 * esattamente sopra la tastiera; con quella di prima è una View normale.
 */
export function BajujuKeyboardAvoidingView({ style, children, ...props }: ViewProps & { children?: ReactNode }) {
  const lib = keyboardControllerLib;
  if (lib && isNewKeyboardEnabled()) {
    return (
      <lib.KeyboardAvoidingView behavior="padding" style={[styles.fill, style]} {...props}>
        {children}
      </lib.KeyboardAvoidingView>
    );
  }
  return (
    <View style={[styles.fill, style]} {...props}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
