import { router, useFocusEffect, useNavigation } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { LinearGradient } from 'expo-linear-gradient';

import { supabase } from '../../src/lib/supabase';

const bajujuLogo = require('../../assets/brand/bajuju-logo.png');

type ProfileRow = Record<string, unknown>;

function profileText(profile: ProfileRow | null, keys: string[]) {
  if (!profile) return '';

  for (const key of keys) {
    const value = profile[key];

    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }

  return '';
}

function hasCompleteRequiredProfile(profile: ProfileRow | null) {
  if (!profile) return false;

  const photo = profileText(
    profile,
    ['avatar_url', 'photo_url', 'profile_photo_url', 'profile_image_url', 'image_url', 'foto']
  );

  const city = profileText(
    profile,
    ['city', 'citta', 'comune', 'location_city']
  );

  const rawAge = profileText(
    profile,
    ['age', 'eta', 'età', 'user_age', 'age_range', 'fascia_eta', 'age_band', 'eta_range']
  );

  const gender = profileText(
    profile,
    ['gender', 'genere', 'sex']
  ).toLowerCase();

  const age = Number(rawAge);
  const validGender = [
    'maschio',
    'uomo',
    'male',
    'femmina',
    'donna',
    'female',
    'non_binario',
    'non binario',
    'non-binary',
    'nonbinary',
  ].includes(gender);

  return Boolean(
    photo &&
    city &&
    Number.isInteger(age) &&
    age >= 18 &&
    age <= 80 &&
    validGender
  );
}

export default function WelcomeScreen() {
  const [checkingSession, setCheckingSession] = useState(true);
  const navigation = useNavigation();

  // Il controllo riparte a ogni ritorno su questa schermata: se all'avvio una notifica ha aperto
  // un'altra schermata sopra, il redirect a Home/Profilo avviene quando l'utente torna qui.
  useFocusEffect(
    useCallback(() => {
      void checkExistingSession();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  async function checkExistingSession() {
    try {
      const { data, error } = await supabase.auth.getSession();

      if (error) {
        throw error;
      }

      if (data.session) {
        const userId = data.session.user.id;
        const profileResult = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        if (profileResult.error) {
          throw profileResult.error;
        }

        const profile = profileResult.data as ProfileRow | null;
        // Aprendo l'app da una notifica, la navigazione verso la schermata di destinazione (es. dettaglio
        // evento) avviene mentre questo controllo è ancora in corso: replace la sostituirebbe con la Home.
        if (!navigation.isFocused()) return;
        router.replace(hasCompleteRequiredProfile(profile) ? '/home' : '/profile');
      }
    } catch (error: unknown) {
      console.error('Errore controllo sessione Bajuju.');
    } finally {
      setCheckingSession(false);
    }
  }

  if (checkingSession) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingBox}>
          <ActivityIndicator color="#E43F98" size="large" />
          <Text style={styles.loadingText}>Apro Bajuju...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.screen}>
      <LinearGradient colors={['#4B0C2D', '#2A0A1B', '#1A0611']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.glow} />
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
          <View style={styles.top}>
            <View style={styles.logoRing}>
              <View style={styles.logoCircle}>
                <Image source={bajujuLogo} style={styles.logoImage} resizeMode="contain" />
              </View>
            </View>

            <Text style={styles.headline}>Bajuju</Text>
            <Text style={styles.claim}>DAL VIVO È MEGLIO</Text>
            <Text style={styles.description}>
              Trova esperienze, partecipa e conosci persone reali nella tua zona.
            </Text>

            <View style={styles.chips}>
              <Text style={styles.chip}>Gratis per tutti</Text>
              <Text style={styles.chip}>Community dal vivo</Text>
            </View>
          </View>

          <View style={styles.actions}>
            <Pressable style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]} onPress={() => router.push('/login')}>
              <Text style={styles.primaryButtonText}>Accedi</Text>
            </Pressable>

            <Pressable style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]} onPress={() => router.push('/register')}>
              <Text style={styles.secondaryButtonText}>Registrati</Text>
            </Pressable>

            <View style={styles.legalLinks}>
              <Pressable onPress={() => router.push('/privacy')}>
                <Text style={styles.legalLinkText}>Privacy Policy</Text>
              </Pressable>
              <Text style={styles.legalSeparator}>·</Text>
              <Pressable onPress={() => router.push('/rules')}>
                <Text style={styles.legalLinkText}>Regole Bajuju</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#2A0A1B' },
  loadingBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#2A0A1B' },
  loadingText: { marginTop: 14, fontSize: 16, fontFamily: 'FredokaBold', color: '#FF9FD0' },
  screen: { flex: 1, backgroundColor: '#2A0A1B' },
  glow: { position: 'absolute', top: -120, alignSelf: 'center', width: 460, height: 460, borderRadius: 230, backgroundColor: 'rgba(228,63,152,0.14)' },
  container: { flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 40, paddingBottom: 26 },
  top: { alignItems: 'center' },
  logoRing: { width: 196, height: 196, borderRadius: 98, padding: 6, backgroundColor: 'rgba(228,63,152,0.35)', borderWidth: 2, borderColor: 'rgba(255,159,208,0.55)', marginBottom: 26 },
  logoCircle: { flex: 1, borderRadius: 92, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  logoImage: { width: 170, height: 170 },
  claim: { marginTop: 2, fontSize: 14, fontFamily: 'FredokaBold', color: '#FF9FD0', letterSpacing: 2.4 },
  headline: { fontSize: 52, lineHeight: 58, fontFamily: 'FredokaBold', color: '#FFFFFF', textAlign: 'center', letterSpacing: -0.6 },
  description: { marginTop: 14, maxWidth: 320, fontSize: 16, lineHeight: 23, fontFamily: 'FredokaMedium', color: 'rgba(255,255,255,0.75)', textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 18 },
  chip: { overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.1)', color: '#FFFFFF', fontFamily: 'FredokaSemiBold', fontSize: 13 },
  actions: { width: '100%', marginTop: 30, gap: 12 },
  primaryButton: { height: 58, borderRadius: 999, backgroundColor: '#E43F98', alignItems: 'center', justifyContent: 'center', shadowColor: '#E43F98', shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 18, fontFamily: 'FredokaBold' },
  secondaryButton: { height: 58, borderRadius: 999, borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)', alignItems: 'center', justifyContent: 'center' },
  secondaryButtonText: { color: '#FFFFFF', fontSize: 18, fontFamily: 'FredokaBold' },
  pressed: { opacity: 0.85 },
  legalLinks: { marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  legalLinkText: { fontSize: 13, fontFamily: 'FredokaSemiBold', color: '#FF9FD0', textDecorationLine: 'underline' },
  legalSeparator: { fontSize: 13, fontFamily: 'FredokaBold', color: 'rgba(255,255,255,0.5)' },
});
