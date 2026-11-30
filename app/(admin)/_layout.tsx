import { Redirect, Stack, usePathname } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { BajujuBottomNav, useBajujuBottomNavSpace } from '../../src/components/navigation/BajujuBottomNav';
import { supabase } from '../../src/lib/supabase';
import { BAJUJU_COLORS } from '../../src/theme/bajujuTheme';

// La chat privata con Bajuju è usata anche dagli utenti normali ("Messaggi Bajuju").
const PUBLIC_ADMIN_GROUP_PATHS = new Set(['/admin-private-chat']);

type AdminStatus = 'loading' | 'admin' | 'denied';

// Guard lato app per l'area Admin: evita che un utente non admin apra le schermate via deep link.
// Non sostituisce i controlli lato server (RLS e RPC), che restano la vera protezione dei dati.
export default function AdminLayout() {
  const pathname = usePathname();
  const [status, setStatus] = useState<AdminStatus>('loading');
  const navSpace = useBajujuBottomNavSpace();

  useEffect(() => {
    let active = true;

    const checkAdmin = async (userId: string | undefined) => {
      if (!userId) {
        if (active) setStatus('denied');
        return;
      }

      // Solo profiles.is_admin è affidabile: è protetto dal trigger protect_admin_managed_profile_fields.
      const profileResult = await supabase
        .from('profiles')
        .select('is_admin,is_deleted')
        .eq('id', userId)
        .maybeSingle();

      if (!active) return;
      const isAdmin = !profileResult.error && profileResult.data?.is_admin === true && profileResult.data?.is_deleted !== true;
      setStatus(isAdmin ? 'admin' : 'denied');
    };

    void supabase.auth.getSession()
      .then(({ data }) => checkAdmin(data.session?.user.id))
      .catch(() => {
        if (active) setStatus('denied');
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        void checkAdmin(session?.user.id).catch(() => {
          if (active) setStatus('denied');
        });
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  if (!PUBLIC_ADMIN_GROUP_PATHS.has(pathname)) {
    if (status === 'loading') {
      return (
        <View style={styles.loading}>
          <ActivityIndicator color={BAJUJU_COLORS.brightPink} />
        </View>
      );
    }

    if (status === 'denied') {
      return <Redirect href="/profile" />;
    }
  }

  // Chat privata (usata anche dagli utenti normali): resta com'era, senza barra.
  if (PUBLIC_ADMIN_GROUP_PATHS.has(pathname)) {
    return <Stack screenOptions={{ headerShown: false }} />;
  }

  // Area admin: barra in basso sempre visibile (Home · I miei eventi · + · Gruppi · Mappa) per tornare
  // dove si vuole senza premere indietro tante volte. Le schermate finiscono sopra la barra.
  return (
    <View style={styles.adminArea}>
      <View style={[styles.adminContent, { paddingBottom: navSpace }]}>
        <Stack screenOptions={{ headerShown: false }} />
      </View>
      <BajujuBottomNav active="profile" />
    </View>
  );
}

const styles = StyleSheet.create({
  adminArea: {
    flex: 1,
    backgroundColor: '#FFF9FC',
  },
  adminContent: {
    flex: 1,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF9FC',
  },
});
