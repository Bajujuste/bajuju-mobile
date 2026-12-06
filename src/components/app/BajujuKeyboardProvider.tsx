import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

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
      <KeyboardPadView style={style} {...props}>
        {children}
      </KeyboardPadView>
    );
  }
  return (
    <View style={[styles.fill, style]} {...props}>
      {children}
    </View>
  );
}

/**
 * Tastiera nuova: spazio in fondo = altezza vera della tastiera (la finestra non si rimpicciolisce),
 * senza misurare la posizione della schermata. KeyboardAvoidingView della libreria su Android
 * lasciava il campo sotto la tastiera (Conversazione amministratore, 6/12/2026).
 */
function KeyboardPadView({ style, children, ...props }: ViewProps & { children?: ReactNode }) {
  const { height } = keyboardControllerLib!.useReanimatedKeyboardAnimation();
  const padStyle = useAnimatedStyle(() => ({ paddingBottom: Math.max(0, -height.value) }));
  return (
    <Animated.View style={[styles.fill, style, padStyle]} {...props}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
