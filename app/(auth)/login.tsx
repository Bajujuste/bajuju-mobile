import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import * as SecureStore from 'expo-secure-store';

import { supabase } from '../../src/lib/supabase';
import { acceptCurrentLegalTexts } from '../../src/lib/legalAcceptance';
import { LEGAL_ACCEPTANCE_LABEL } from '../../src/legal/legalContent';
import { hasCompleteRequiredProfile } from '../../src/utils/profileCompletion';
import { KeyboardAwareScrollView } from '../../src/components/KeyboardAwareScrollView';
import { BajujuBackButton } from '../../src/components/navigation/BajujuBackButton';

const bajujuLogo = require('../../assets/brand/bajuju-logo.png');

const SAVED_EMAIL_KEY = 'bajuju_saved_email';
// Le versioni precedenti salvavano qui la password: ora viene solo cancellata.
// La sessione Supabase è già persistita e il salvataggio della password è affidato all'autofill di sistema.
const LEGACY_SAVED_PASSWORD_KEY = 'bajuju_saved_password';

export default function LoginScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const emailFromRegister = typeof params.email === 'string' ? params.email : '';
  const [email, setEmail] = useState(emailFromRegister);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberEmail, setRememberEmail] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [loading, setLoading] = useState(false);
  const [messageTitle, setMessageTitle] = useState('');
  const [messageText, setMessageText] = useState('');

  useEffect(() => {
    let mounted = true;

    async function loadSavedLogin() {
      try {
        await SecureStore.deleteItemAsync(LEGACY_SAVED_PASSWORD_KEY);
        const savedEmail = await SecureStore.getItemAsync(SAVED_EMAIL_KEY);

        if (!mounted) return;

        if (savedEmail && !emailFromRegister) {
          setEmail(savedEmail);
          setRememberEmail(true);
        }
      } catch {
        // Se SecureStore non è disponibile, il login resta manuale.
      }
    }

    loadSavedLogin();

    return () => {
      mounted = false;
    };
  }, [emailFromRegister]);

  async function updateSavedLogin(cleanEmail: string) {
    try {
      if (rememberEmail) {
        await SecureStore.setItemAsync(SAVED_EMAIL_KEY, cleanEmail);
      } else {
        await SecureStore.deleteItemAsync(SAVED_EMAIL_KEY);
      }
    } catch {
      // Non blocco il login se il salvataggio locale fallisce.
    }
  }

  async function handleLogin() {
    const cleanEmail = email.trim().toLowerCase();

    setMessageTitle('');
    setMessageText('');

    if (!cleanEmail || !password) {
      setMessageTitle('Dati mancanti');
      setMessageText('Inserisci email e password.');
      return;
    }

    if (!acceptedTerms) {
      setMessageTitle('Accettazione richiesta');
      setMessageText('Per accedere devi accettare i Termini e dichiarare di aver letto l’informativa privacy.');
      return;
    }

    setLoading(true);

    try {
      const loginPromise = supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => {
          reject(new Error('Tempo scaduto. Supabase non ha risposto entro 12 secondi.'));
        }, 12000);
      });

      const result = (await Promise.race([loginPromise, timeoutPromise])) as {
        error?: { message?: string } | null;
        data?: {
          session?: { user?: { id?: string } } | null;
          user?: { id?: string } | null;
        } | null;
      };

      if (result?.error) {
        setMessageTitle('Accesso non riuscito');
        setMessageText(
          result.error.message || "Accesso non riuscito."
        );
        return;
      }

      if (!result?.data?.session) {
        setMessageTitle('Login non completato');
        setMessageText('Supabase ha risposto al login, ma non ha restituito una sessione.');
        return;
      }

      await updateSavedLogin(cleanEmail);

      // La spunta è un'accettazione esplicita della versione in vigore: viene registrata
      // con data, ora e versione. Se non riesce, la chiederà di nuovo LegalAcceptanceGate.
      try {
        await acceptCurrentLegalTexts();
      } catch {
        console.log('Registrazione accettazione Termini non riuscita al login.');
      }

      const loggedUserId = result.data.user?.id || result.data.session?.user?.id;
      let profile: Record<string, unknown> | null = null;

      if (!loggedUserId) {
        setMessageTitle('Login incompleto');
        setMessageText('Accesso riuscito, ma non riesco a leggere l’utente collegato.');
        return;
      }

      const byId = await supabase
        .from('profiles')
        .select('*')
        .eq('id', loggedUserId)
        .maybeSingle();

      if (byId.error) {
        await supabase.auth.signOut();
        setMessageTitle('Errore profilo');
        setMessageText('Login riuscito, ma errore leggendo il profilo. Riprova.');
        return;
      }

      if (byId.data) {
        profile = byId.data;
      }

      if (hasCompleteRequiredProfile(profile)) {
        router.replace('/home');
        return;
      }

      setMessageTitle('Completa il profilo');
      setMessageText('Per entrare in Bajuju devi inserire foto, età, città e sesso.');
      await new Promise((resolve) => setTimeout(resolve, 700));
      router.replace('/profile');
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Errore sconosciuto durante il login.';

      setMessageTitle('Errore collegamento');
      setMessageText(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, ui.safeArea]}>
      <View style={styles.keyboardView}>
        <KeyboardAwareScrollView contentContainerStyle={ui.container} keyboardShouldPersistTaps="handled">
          <View style={ui.hero}>
            <LinearGradient colors={['#4B0C2D', '#2A0A1B']} style={StyleSheet.absoluteFill} />
            <View style={ui.glow} />
            <BajujuBackButton onPress={() => router.replace('/')} accessibilityLabel="Indietro" style={{ alignSelf: 'flex-start', marginBottom: 10 }} />
            <View style={ui.heroRow}>
              <View style={ui.logoCircle}>
                <Image source={bajujuLogo} style={ui.logoImage} resizeMode="contain" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={ui.kicker}>BENTORNATO SU BAJUJU</Text>
                <Text style={ui.title}>Accedi</Text>
              </View>
            </View>
          </View>

          <View style={[styles.card, ui.card]}>
            <Text style={styles.description}>
              Entra con lo stesso account che usi su Bajuju.
            </Text>

            <Text style={styles.label}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="La tua email"
              placeholderTextColor="#b26a91"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="username"
              style={[styles.input, ui.field]}
            />

            <Text style={styles.label}>Password</Text>
            <View style={[styles.passwordRow, ui.field]}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="La tua password"
                placeholderTextColor="#b26a91"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                style={styles.passwordInput}
              />

              <Pressable
                style={[styles.passwordToggle, ui.toggle]}
                onPress={() => setShowPassword((value) => !value)}
              >
                <Text style={styles.passwordToggleText}>
                  {showPassword ? 'Nascondi' : 'Mostra'}
                </Text>
              </Pressable>
            </View>

            <Pressable
              style={styles.rememberRow}
              onPress={() => setRememberEmail((value) => !value)}
            >
              <View style={[styles.rememberCheck, rememberEmail && styles.rememberCheckActive]}>
                <Text style={styles.rememberCheckText}>{rememberEmail ? '✓' : ''}</Text>
              </View>
              <Text style={styles.rememberText}>Ricorda la mia email su questo telefono</Text>
            </Pressable>

            <Pressable
              style={styles.termsRow}
              onPress={() => setAcceptedTerms((value) => !value)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: acceptedTerms }}
              accessibilityLabel={LEGAL_ACCEPTANCE_LABEL}
            >
              <View style={[styles.checkbox, acceptedTerms && styles.checkboxSelected]}>
                <Text style={styles.checkboxText}>{acceptedTerms ? '✓' : ''}</Text>
              </View>
              <Text style={styles.termsText}>
                {LEGAL_ACCEPTANCE_LABEL}
              </Text>
            </Pressable>

            <Text style={styles.termsNote}>
              Bajuju applica tolleranza zero verso contenuti offensivi, molestie e utenti abusivi.
            </Text>

            <View style={styles.termsLinks}>
              <Pressable onPress={() => router.push('/rules')}>
                <Text style={styles.termsLinkText}>Leggi i Termini</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/privacy')}>
                <Text style={styles.termsLinkText}>Leggi l’informativa privacy</Text>
              </Pressable>
            </View>

            <Pressable
              style={[styles.button, ui.button, (loading || !acceptedTerms) && styles.buttonDisabled]}
              onPress={handleLogin}
              disabled={loading || !acceptedTerms}
            >
              {loading ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.buttonText}>Accedi</Text>
              )}
            </Pressable>

            <Pressable style={styles.forgotLink} onPress={() => router.push('/forgot-password')}>
              <Text style={styles.forgotLinkText}>Password dimenticata?</Text>
            </Pressable>

            {!!messageTitle && (
              <View style={styles.messageBox}>
                <Text style={styles.messageTitle}>{messageTitle}</Text>
                <Text style={styles.messageText}>{messageText}</Text>
              </View>
            )}

            <Pressable style={styles.switchLink} onPress={() => router.push('/register')}>
              <Text style={styles.switchLinkText}>Non hai ancora un account? Registrati</Text>
            </Pressable>
          </View>
        </KeyboardAwareScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFF9FC' },
  keyboardView: { flex: 1 },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 22,
    backgroundColor: '#FFF9FC',
  },
  backButton: {
    alignSelf: 'flex-start',
    marginBottom: 18,
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: 999,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#F3C6DC',
  },
  backText: { fontSize: 14, fontFamily: 'FredokaBold', color: '#4B0C2D' },
  logoBox: { alignItems: 'center', marginBottom: 20 },
  logoImage: { width: 128, height: 128, marginBottom: 8 },
  logoText: {
    fontSize: 40,
    fontFamily: 'FredokaBold',
    color: '#E43F98',
    letterSpacing: -0.6,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 16,
    fontFamily: 'FredokaBold',
    color: '#4B0C2D',
  },
  card: {
    width: '100%',
    borderRadius: 28,
    padding: 22,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#F3C6DC',
    shadowColor: '#E43F98',
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  description: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: 'FredokaBold',
    color: '#8D5E77',
    marginBottom: 22,
  },
  label: {
    fontSize: 14,
    fontFamily: 'FredokaBold',
    color: '#4B0C2D',
    marginBottom: 8,
  },
  input: {
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    backgroundColor: '#FFF9FC',
    paddingHorizontal: 16,
    color: '#4B0C2D',
    fontSize: 16,
    fontFamily: 'FredokaBold',
    marginBottom: 16,
  },
  passwordRow: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    backgroundColor: '#FFF9FC',
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    overflow: 'hidden',
  },
  passwordInput: {
    flex: 1,
    height: 52,
    paddingHorizontal: 16,
    color: '#4B0C2D',
    fontSize: 16,
    fontFamily: 'FredokaBold',
  },
  passwordToggle: {
    height: 52,
    paddingHorizontal: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: '#F3C6DC',
    backgroundColor: '#FFF0F7',
  },
  passwordToggleText: {
    color: '#E43F98',
    fontSize: 12,
    fontFamily: 'FredokaBold',
  },

  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    marginBottom: 16,
  },
  rememberCheck: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#E43F98',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  rememberCheckActive: {
    backgroundColor: '#E43F98',
  },
  rememberCheckText: {
    color: '#ffffff',
    fontSize: 15,
    fontFamily: 'FredokaBold',
  },
  rememberText: {
    flex: 1,
    color: '#8D5E77',
    fontSize: 13,
    fontFamily: 'FredokaBold',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#E43F98',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxSelected: {
    backgroundColor: '#E43F98',
  },
  checkboxText: {
    color: '#ffffff',
    fontSize: 16,
    fontFamily: 'FredokaBold',
  },
  termsText: {
    flex: 1,
    color: '#8D5E77',
    fontSize: 13,
    lineHeight: 19,
    fontFamily: 'FredokaBold',
  },
  termsNote: {
    color: '#8D5E77',
    fontSize: 12,
    fontFamily: 'FredokaRegular',
    lineHeight: 17,
    marginBottom: 10,
  },
  termsLinks: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  termsLinkText: {
    color: '#E43F98',
    fontSize: 12,
    fontFamily: 'FredokaBold',
    textDecorationLine: 'underline',
  },

  button: {
    height: 54,
    borderRadius: 20,
    backgroundColor: '#E43F98',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.65 },
  buttonText: { color: '#ffffff', fontSize: 17, fontFamily: 'FredokaBold' },
  messageBox: {
    marginTop: 16,
    borderRadius: 18,
    backgroundColor: '#FFF0F7',
    borderWidth: 1,
    borderColor: '#ffc2df',
    padding: 14,
  },
  messageTitle: {
    color: '#E43F98',
    fontSize: 14,
    fontFamily: 'FredokaBold',
    marginBottom: 4,
  },
  messageText: {
    color: '#8D5E77',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    lineHeight: 19,
  },
  forgotLink: {
    marginTop: 14,
    alignItems: 'center',
  },
  forgotLinkText: {
    color: '#4B0C2D',
    fontSize: 13,
    fontFamily: 'FredokaBold',
    textDecorationLine: 'underline',
  },
  switchLink: { marginTop: 18, alignItems: 'center' },
  switchLinkText: {
    color: '#E43F98',
    fontSize: 14,
    fontFamily: 'FredokaBold',
    textAlign: 'center',
  },
});

// Stile nuovo: testata prugna come le altre pagine, foglio bianco con campi morbidi.
const ui = StyleSheet.create({
  safeArea: { backgroundColor: '#2A0A1B' },
  container: { flexGrow: 1, backgroundColor: '#FFFFFF' },
  hero: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 48, overflow: 'hidden' },
  glow: { position: 'absolute', top: -90, right: -60, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(228,63,152,0.28)' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  logoCircle: { width: 92, height: 92, borderRadius: 46, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 4, borderColor: 'rgba(228,63,152,0.55)' },
  logoImage: { width: 80, height: 80 },
  kicker: { color: '#FF9FD0', fontFamily: 'FredokaBold', fontSize: 12, letterSpacing: 1.6 },
  title: { color: '#FFFFFF', fontFamily: 'FredokaBold', fontSize: 40, letterSpacing: -0.8 },
  card: { flex: 1, marginTop: -28, borderRadius: 0, borderTopLeftRadius: 30, borderTopRightRadius: 30, borderWidth: 0, shadowOpacity: 0, elevation: 0, paddingTop: 26 },
  field: { borderWidth: 0, backgroundColor: '#F7EEF3' },
  toggle: { borderLeftWidth: 0, backgroundColor: '#EFDDE7' },
  button: { height: 58, borderRadius: 999, shadowColor: '#E43F98', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
});
