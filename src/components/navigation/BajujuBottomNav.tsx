import { router, usePathname } from 'expo-router';
import { SnowCap } from '../christmas/ChristmasDecor';
import { CHRISTMAS_THEME, XMAS } from '../../theme/christmas';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardVisible } from '../../hooks/useKeyboardVisible';
import { BAJUJU_COLORS, BAJUJU_FONTS } from '../../theme/bajujuTheme';
import {
  BajujuIcon,
  BajujuIconName,
} from '../icons/BajujuIcon';

type NavKey = 'home' | 'find' | 'how' | 'groups' | 'map' | 'create' | 'myEvents' | 'flash' | 'profile';

type BajujuBottomNavProps = {
  active: NavKey;
};

const MY_EVENTS_PETROL = '#FF5FAE';

const ITEMS: {
  key: Exclude<NavKey, 'flash' | 'find' | 'profile'>;
  label: string;
  icon: BajujuIconName;
  activeIcon: BajujuIconName;
  route: '/home' | '/create-experience' | '/my-events' | '/groups' | '/experiences-map';
}[] = [
  {
    key: 'home',
    label: 'Home',
    icon: 'home',
    activeIcon: 'home',
    route: '/home',
  },
  {
    key: 'myEvents',
    label: 'I miei eventi',
    icon: 'calendar',
    activeIcon: 'calendar',
    route: '/my-events',
  },
  {
    key: 'create',
    label: 'Crea',
    icon: 'plus',
    activeIcon: 'plus',
    route: '/create-experience',
  },
  {
    key: 'groups',
    label: 'Gruppi',
    icon: 'group',
    activeIcon: 'group',
    route: '/groups',
  },
  {
    key: 'map',
    label: 'Mappa',
    icon: 'pin',
    activeIcon: 'pin',
    route: '/experiences-map',
  },
];

const NAV_HEIGHT = 80;

function navBottomOffset(insetBottom: number) {
  return Math.max(12, insetBottom + 6);
}

// Spazio occupato dalla barra di navigazione (0 con la tastiera aperta, quando è nascosta).
export function useBajujuBottomNavSpace() {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  return keyboardVisible ? 0 : navBottomOffset(insets.bottom) + NAV_HEIGHT;
}

export function BajujuBottomNav({ active }: BajujuBottomNavProps) {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const pathname = usePathname();

  // Con la tastiera aperta la barra coprirebbe i campi: la nascondiamo finché si scrive.
  if (keyboardVisible) return null;

  return (
    <View
      style={[
        styles.bottomNav,
        { bottom: navBottomOffset(insets.bottom) },
        CHRISTMAS_THEME && { backgroundColor: XMAS.darkGreen },
      ]}
    >
      {CHRISTMAS_THEME ? <SnowCap /> : null}
      {ITEMS.map((item) => {
        const selected = item.key === active;
        const selectedColor = CHRISTMAS_THEME ? XMAS.gold : '#FF5FAE';
        const color = selected ? selectedColor : 'rgba(255,255,255,0.72)';

        return (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected }}
            onPress={() => {
              // Da dettaglio gruppo o Crea gruppo la voce Gruppi resta evidenziata ma riporta alla lista.
              if (pathname !== item.route) {
                // Le typed-routes generate possono restare indietro rispetto alle nuove schermate.
                router.replace(item.route as any);
              }
            }}
            style={({ pressed }) => [styles.navItem, pressed && styles.pressed]}
          >
            {item.key === 'create' ? (
              <View style={[styles.createButton, CHRISTMAS_THEME && { backgroundColor: XMAS.red, shadowColor: XMAS.red }]}>
                <BajujuIcon name="plus" size={34} color={BAJUJU_COLORS.white} />
              </View>
            ) : (
              <>
                <BajujuIcon name={selected ? item.activeIcon : item.icon} size={25} color={color} />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[
                    styles.navLabel,
                    
                    selected && styles.navLabelActive,
                    selected && { color: selectedColor },
                  ]}
                >
                  {item.label}
                </Text>
                {selected ? (
                  <View
                    style={[
                      styles.activeIndicator,
                      item.key === 'myEvents' && styles.myEventsActiveIndicator,
                      CHRISTMAS_THEME && { backgroundColor: XMAS.gold },
                    ]}
                  />
                ) : null}
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bottomNav: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    height: 80,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 40,
    borderWidth: 0,
    backgroundColor: '#2A0A1B',
    shadowColor: '#761046',
    shadowOpacity: 0.1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -2 },
    elevation: 10,
  },
  navItem: {
    position: 'relative',
    flex: 1,
    height: 72,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  createButton: {
    width: 60,
    height: 60,
    marginTop: -28,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 5,
    borderColor: '#FFFFFF',
    backgroundColor: BAJUJU_COLORS.pink,
    shadowColor: BAJUJU_COLORS.pink,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  navLabel: {
    color: 'rgba(255,255,255,0.72)',
    fontFamily: BAJUJU_FONTS.medium,
    fontSize: 12,
    textAlign: 'center',
  },
  myEventsLabel: {
    color: MY_EVENTS_PETROL,
  },
  navLabelActive: {
    fontFamily: BAJUJU_FONTS.semiBold,
  },
  activeIndicator: {
    position: 'absolute',
    bottom: 2,
    width: 18,
    height: 3,
    borderRadius: 2,
    backgroundColor: BAJUJU_COLORS.brightPink,
  },
  myEventsActiveIndicator: {
    backgroundColor: MY_EVENTS_PETROL,
  },
  pressed: {
    opacity: 0.72,
  },
});
