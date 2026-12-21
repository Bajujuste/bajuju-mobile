import { router, useLocalSearchParams } from 'expo-router';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useBajujuPhotoPicker } from '../../src/components/useBajujuPhotoPicker';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { EXPERIENCE_CATEGORIES, categoryAllowsWalkTogether, normalizeExperienceCategory } from '@/constants/experienceCategories';
import { loadWalkTogetherState, setWalkTogetherEnabled } from '../../src/lib/walkTogether';
import { AddressAutocompleteField } from '../../src/components/AddressAutocompleteField';
import type { ResolvedAddress } from '../../src/lib/addressAutocomplete';
import { tidyCityName } from '../../src/utils/cityName';
import { supabase } from '../../src/lib/supabase';
import { KeyboardAwareScrollView } from '../../src/components/KeyboardAwareScrollView';
import { BajujuProfileButton } from '../../src/components/navigation/BajujuProfileButton';
import { BajujuActionBar, BajujuButton } from '../../src/components/BajujuActionBar';
import { BajujuBackButton } from '../../src/components/navigation/BajujuBackButton';
import { effectiveAdminAsync } from '../../src/lib/adminViewMode';
import { buildMeetingPlace } from '../../src/utils/meetingPlace';

type ActivityRow = {
  id: string;
  creator_id: string;
  photo_url: string | null;
  title: string | null;
  description: string | null;
  activity_date: string | null;
  activity_time: string | null;
  city: string | null;
  province: string | null;
  meeting_place: string | null;
  category: string | null;
  max_participants: number | null;
  join_approval_required: boolean | null;
  min_age: number | null;
  max_age: number | null;
  budget_amount: number | null;
  is_flash: boolean | null;
  latitude: number | null;
  longitude: number | null;
};

function cleanTime(value: string) {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return '';

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function categoryToDatabaseValue(value: string) {
  switch (normalizeExperienceCategory(value)) {
    case 'Cena':
      return 'cena';
    case 'Aperitivo':
      return 'aperitivo';
    case 'Camminata':
      return 'passeggiata';
    case 'Trekking':
      return 'trekking';
    case 'Sport':
      return 'sport';
    case 'Cultura':
      return 'cultura';
    case 'Musica':
      return 'musica';
    case 'Cinema/Teatro':
      return 'cinema';
    case 'Gita':
      return 'gita';
    case 'Giochi':
      return 'giochi';
    case 'Ballo':
      return 'ballo';
    case 'Feste e serate':
      return 'feste';
    case 'Corsi e laboratori':
      return 'corsi';
    case 'Volontariato':
      return 'volontariato';
    case 'Viaggi':
      return 'viaggi';
    case 'Fotografia':
      return 'fotografia';
    case 'Libri':
      return 'libri';
    case 'Serata':
      return 'serata';
    case 'Online':
      return 'online';
    case 'Benessere':
      return 'benessere';
    case 'Altro':
    default:
      return 'altro';
  }
}

export default function EditExperienceScreen() {
  const { pickPhoto, photoPickerModal } = useBajujuPhotoPicker();
  const [photoUrl, setPhotoUrl] = useState('');
  const [newPhotoUri, setNewPhotoUri] = useState<string | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const params = useLocalSearchParams<{ id?: string }>();
  const experienceId = String(params.id || '').trim();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [authorizedUserId, setAuthorizedUserId] = useState('');
  const [authorizedAsAdmin, setAuthorizedAsAdmin] = useState(false);
  const [minimumParticipants, setMinimumParticipants] = useState(1);
  const [errorText, setErrorText] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [activityDate, setActivityDate] = useState('');
  const [activityTime, setActivityTime] = useState('');
  const [city, setCity] = useState('');
  const [province, setProvince] = useState('');
  const [meetingPlace, setMeetingPlace] = useState('');
  const [resolvedAddress, setResolvedAddress] = useState<ResolvedAddress | null>(null);
  const [category, setCategory] = useState('');
  const [maxParticipants, setMaxParticipants] = useState('');
  const [joinApprovalRequired, setJoinApprovalRequired] = useState(false);
  const [ageRestricted, setAgeRestricted] = useState(false);
  const [minAge, setMinAge] = useState('18');
  const [maxAge, setMaxAge] = useState('80');
  const [budgetAmount, setBudgetAmount] = useState('');
  const [walkTogether, setWalkTogether] = useState(false);
  const [initialWalkTogether, setInitialWalkTogether] = useState(false);
  const canWalkTogether = categoryAllowsWalkTogether(category);

  const loadExperience = useCallback(async () => {
    setLoading(true);
    setErrorText('');

    try {
      if (!experienceId) {
        setErrorText('Evento non trovato.');
        return;
      }

      const authResult = await supabase.auth.getUser();
      const userId = authResult.data.user?.id || '';

      if (!userId) {
        setErrorText('Devi accedere per modificare un evento.');
        return;
      }

      const profileResult = await supabase
        .from('profiles')
        .select('is_admin,is_deleted')
        .eq('id', userId)
        .maybeSingle();

      const isAdmin = await effectiveAdminAsync(
        !profileResult.error &&
        profileResult.data?.is_admin === true &&
        profileResult.data?.is_deleted !== true
      );

      const result = await supabase
        .from('activities')
        .select('id,creator_id,photo_url,title,description,activity_date,activity_time,city,province,meeting_place,category,max_participants,join_approval_required,min_age,max_age,budget_amount,is_flash,latitude,longitude')
        .eq('id', experienceId)
        .eq('is_flash', false)
        .maybeSingle();

      if (result.error) {
        setErrorText(result.error.message || 'Non sono riuscito a caricare l’evento.');
        return;
      }

      const row = result.data as ActivityRow | null;
      if (!row) {
        setErrorText('Evento non trovato.');
        return;
      }

      if (!isAdmin && String(row.creator_id || '') !== userId) {
        setErrorText('Puoi modificare solamente gli eventi creati da te.');
        return;
      }

      const participantResult = await supabase
        .from('activity_participants')
        .select('user_id,status')
        .eq('activity_id', experienceId);

      const activeParticipantIds = new Set<string>();
      (participantResult.data || []).forEach((participant: any) => {
        const status = String(participant.status || '').toLowerCase().trim();
        if (['cancelled', 'canceled', 'rejected', 'left', 'deleted', 'annullato', 'rifiutato'].includes(status)) return;
        const participantId = String(participant.user_id || '').trim();
        if (participantId) activeParticipantIds.add(participantId);
      });

      setAuthorizedUserId(userId);
      setAuthorizedAsAdmin(isAdmin);
      setMinimumParticipants(Math.max(1, activeParticipantIds.size + 1));
      setPhotoUrl(String(row.photo_url || ''));
      setNewPhotoUri(null);
      setTitle(String(row.title || ''));
      setDescription(String(row.description || ''));
      setActivityDate(String(row.activity_date || ''));
      setActivityTime(String(row.activity_time || '').slice(0, 5));
      setCity(String(row.city || ''));
      setProvince(String(row.province || ''));
      setMeetingPlace(String(row.meeting_place || ''));
      const loadedLatitude =
        row.latitude === null || row.latitude === undefined ? null : Number(row.latitude);
      const loadedLongitude =
        row.longitude === null || row.longitude === undefined ? null : Number(row.longitude);
      const hasValidCoordinates =
        loadedLatitude !== null &&
        loadedLongitude !== null &&
        Number.isFinite(loadedLatitude) &&
        Number.isFinite(loadedLongitude) &&
        !(loadedLatitude === 0 && loadedLongitude === 0);

      setResolvedAddress(
        hasValidCoordinates
          ? {
              placeId: 'saved',
              formattedAddress: String(row.meeting_place || ''),
              shortFormattedAddress: String(row.meeting_place || ''),
              street: '',
              streetNumber: '',
              city: String(row.city || ''),
              province: String(row.province || ''),
              provinceCode: '',
              latitude: loadedLatitude as number,
              longitude: loadedLongitude as number,
            }
          : null
      );
      setCategory(normalizeExperienceCategory(row.category));
      setMaxParticipants(row.max_participants ? String(row.max_participants) : '');
      setJoinApprovalRequired(row.join_approval_required === true);
      const hasAgeRestriction =
        row.min_age !== null && row.min_age !== undefined &&
        row.max_age !== null && row.max_age !== undefined;
      setAgeRestricted(hasAgeRestriction);
      setMinAge(hasAgeRestriction ? String(row.min_age) : '18');
      setMaxAge(hasAgeRestriction ? String(row.max_age) : '80');
      setBudgetAmount(row.budget_amount !== null && row.budget_amount !== undefined ? String(row.budget_amount) : '');
      const walkState = await loadWalkTogetherState(experienceId);
      setWalkTogether(walkState.enabled);
      setInitialWalkTogether(walkState.enabled);
    } catch (error: any) {
      setErrorText(error?.message || 'Errore durante il caricamento dell’evento.');
    } finally {
      setLoading(false);
    }
  }, [experienceId]);

  useEffect(() => {
    loadExperience();
  }, [loadExperience]);

  async function changePhoto() {
    if (saving || preparingPhoto) return;
    setPreparingPhoto(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Foto evento', 'Autorizza l’accesso alle immagini per scegliere la copertina.');
        return;
      }
      const picked = await pickPhoto({ aspect: [16, 9], quality: 0.9, fitWhole: true });
      if (!picked) return;
      const prepared = await ImageManipulator.manipulateAsync(
        picked.uri, [{ resize: { width: 1280 } }],
        { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG }
      );
      setNewPhotoUri(prepared.uri);
    } catch (error: any) {
      Alert.alert('Foto evento', error?.message || 'Non riesco a preparare la foto. Riprova.');
    } finally {
      setPreparingPhoto(false);
    }
  }

  async function saveExperience() {
    if (!authorizedUserId || !experienceId || saving || preparingPhoto) return;

    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    // Nuovo indirizzo scelto dai suggerimenti: salviamo "Nome locale · Via civico" come in Crea evento.
    const cleanMeetingPlace =
      resolvedAddress && resolvedAddress.placeId !== 'saved' && resolvedAddress.street
        ? buildMeetingPlace(resolvedAddress.placeName, resolvedAddress.street, resolvedAddress.streetNumber)
        : meetingPlace.trim();
    const cleanCity = tidyCityName(resolvedAddress?.city);
    const cleanProvince = resolvedAddress?.province.trim() || '';
    const normalizedTime = cleanTime(activityTime);
    const parsedMax = Number(maxParticipants);
    const parsedMinAge = Number(minAge);
    const parsedMaxAge = Number(maxAge);
    const parsedBudget = budgetAmount.trim() ? Number(String(budgetAmount).replace(',', '.')) : null;

    if (!cleanTitle || !cleanDescription || !cleanMeetingPlace || !category) {
      Alert.alert('Campi mancanti', 'Completa titolo, descrizione, luogo e categoria.');
      return;
    }

    if (!resolvedAddress || !cleanCity || !cleanProvince) {
      Alert.alert(
        'Conferma l’indirizzo',
        'Scrivi il luogo di ritrovo e seleziona uno dei suggerimenti. Quando l’indirizzo è confermato diventa verde.'
      );
      return;
    }

    if (!validDate(activityDate)) {
      Alert.alert('Data non valida', 'Inserisci la data nel formato AAAA-MM-GG.');
      return;
    }

    if (!normalizedTime) {
      Alert.alert('Ora non valida', 'Inserisci l’ora nel formato HH:MM.');
      return;
    }

    if (!Number.isInteger(parsedMax) || parsedMax < minimumParticipants || parsedMax > 500) {
      Alert.alert(
        'Partecipanti non validi',
        `Il massimo deve essere un numero intero tra ${minimumParticipants} e 500. Non può essere inferiore alle persone già presenti.`
      );
      return;
    }

    if (
      ageRestricted &&
      (
        !Number.isInteger(parsedMinAge) ||
        !Number.isInteger(parsedMaxAge) ||
        parsedMinAge < 18 ||
        parsedMaxAge > 80 ||
        parsedMinAge > parsedMaxAge
      )
    ) {
      Alert.alert('Fascia d’età non valida', 'Inserisci un’età minima e massima valide, da 18 a 80 anni.');
      return;
    }

    if (parsedBudget !== null && (!Number.isFinite(parsedBudget) || parsedBudget < 0 || parsedBudget > 100000)) {
      Alert.alert('Budget non valido', 'Inserisci un budget valido oppure lascia il campo vuoto.');
      return;
    }

    setSaving(true);

    try {
      const latitude = resolvedAddress.latitude;
      const longitude = resolvedAddress.longitude;

      let replacementPhotoUrl: string | undefined;
      if (newPhotoUri) {
        const response = await fetch(newPhotoUri);
        const buffer = await response.arrayBuffer();
        const path = `${experienceId}/${authorizedUserId}-cover-${Date.now()}.jpg`;
        const uploaded = await supabase.storage.from('event-photos')
          .upload(path, buffer, { contentType: 'image/jpeg', upsert: false });
        if (uploaded.error) throw uploaded.error;
        replacementPhotoUrl = supabase.storage.from('event-photos').getPublicUrl(path).data.publicUrl;
        if (!replacementPhotoUrl) throw new Error('URL della copertina non disponibile.');
      }

      let updateQuery = supabase
        .from('activities')
        .update({
          ...(replacementPhotoUrl ? { photo_url: replacementPhotoUrl } : {}),
          title: cleanTitle,
          description: cleanDescription,
          activity_date: activityDate,
          activity_time: normalizedTime,
          city: cleanCity,
          province: cleanProvince,
          meeting_place: cleanMeetingPlace,
          category: categoryToDatabaseValue(category),
          max_participants: parsedMax,
          join_approval_required: joinApprovalRequired,
          min_age: ageRestricted ? parsedMinAge : null,
          max_age: ageRestricted ? parsedMaxAge : null,
          budget_amount: parsedBudget,
          latitude,
          longitude,
        })
        .eq('id', experienceId)
        .eq('is_flash', false);

      if (!authorizedAsAdmin) {
        updateQuery = updateQuery.eq('creator_id', authorizedUserId);
      }

      const result = await updateQuery
        .select('id')
        .maybeSingle();

      if (result.error) {
        Alert.alert('Modifica non riuscita', result.error.message);
        return;
      }

      if (!result.data) {
        Alert.alert('Modifica non autorizzata', 'Non hai i permessi per modificare questo evento.');
        return;
      }

      if (replacementPhotoUrl) {
        setPhotoUrl(replacementPhotoUrl);
        setNewPhotoUri(null);
      }

      // "Vediamoci in cammino": si salva solo se è cambiato (o se la categoria non lo permette più).
      let walkWarning = '';
      const wantedWalkTogether = canWalkTogether && walkTogether;
      if (wantedWalkTogether !== initialWalkTogether) {
        try {
          await setWalkTogetherEnabled(experienceId, wantedWalkTogether);
          setInitialWalkTogether(wantedWalkTogether);
        } catch (error: any) {
          walkWarning = ` Vediamoci in cammino non salvato: ${error?.message || 'riprova.'}`;
        }
      }

      Alert.alert(
        'Evento aggiornato',
        `Le modifiche sono state salvate. La fascia d’età vale solo per le nuove partecipazioni: chi è già nell’evento rimane dentro.${walkWarning}`,
        [
        {
          text: 'Apri evento',
          onPress: () =>
            router.replace({
              pathname: '/experience-detail' as any,
              params: { id: experienceId },
            }),
        },
      ]
      );
    } catch (error: any) {
      Alert.alert('Errore', error?.message || 'Non sono riuscito a salvare le modifiche.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.flex}>
        <KeyboardAwareScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <BajujuBackButton onPress={() => router.back()} accessibilityLabel="Indietro" />
            <Text style={styles.pageTitle} numberOfLines={1}>Modifica evento</Text>
            <BajujuProfileButton size={38} />
          </View>

          <Text style={styles.subtitle}>
            {authorizedAsAdmin
              ? 'Modalità admin: puoi modificare anche eventi creati da altri account o dalla chat.'
              : 'Puoi modificare soltanto un evento creato dal tuo account.'}
          </Text>

          {loading ? (
            <View style={styles.statusBox}>
              <ActivityIndicator />
              <Text style={styles.statusText}>Caricamento evento...</Text>
            </View>
          ) : errorText ? (
            <View style={styles.statusBox}>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.label}>Copertina evento</Text>
              {newPhotoUri || photoUrl ? (
                <Image source={{ uri: newPhotoUri || photoUrl }} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 15 }} />
              ) : null}
              <Pressable style={styles.saveButton} onPress={() => { void changePhoto(); }} disabled={saving || preparingPhoto}>
                <Text style={styles.saveButtonText}>{preparingPhoto ? 'Preparazione...' : newPhotoUri || photoUrl ? 'Cambia foto' : 'Aggiungi foto'}</Text>
              </Pressable>
              {newPhotoUri ? <Text style={styles.hint}>La nuova foto verrà pubblicata con Salva modifiche.</Text> : null}
              <Text style={styles.label}>Titolo</Text>
              <TextInput style={styles.input} value={title} onChangeText={setTitle} maxLength={100} />

              <Text style={styles.label}>Descrizione</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={description}
                onChangeText={setDescription}
                multiline
                maxLength={3000}
                textAlignVertical="top"
              />

              <View style={styles.row}>
                <View style={styles.rowItem}>
                  <Text style={styles.label}>Data</Text>
                  <TextInput
                    style={styles.input}
                    value={activityDate}
                    onChangeText={setActivityDate}
                    placeholder="2026-08-02"
                    autoCapitalize="none"
                    maxLength={10}
                  />
                </View>
                <View style={styles.rowItem}>
                  <Text style={styles.label}>Ora</Text>
                  <TextInput
                    style={styles.input}
                    value={activityTime}
                    onChangeText={setActivityTime}
                    placeholder="08:30"
                    keyboardType="numbers-and-punctuation"
                    maxLength={5}
                  />
                </View>
              </View>

              <AddressAutocompleteField
                label="Luogo di ritrovo"
                value={meetingPlace}
                resolvedAddress={resolvedAddress}
                onValueChange={setMeetingPlace}
                onResolvedAddressChange={(address) => {
                  setResolvedAddress(address);
                  setCity(address?.city ?? '');
                  setProvince(address?.province ?? '');
                }}
                disabled={saving}
              />

              <Text style={styles.label}>Categoria</Text>
              <View style={styles.categories}>
                {EXPERIENCE_CATEGORIES.filter((item) => item !== 'Tutti').map((item) => (
                  <Pressable
                    key={item}
                    style={[styles.categoryButton, category === item && styles.categoryButtonActive]}
                    onPress={() => setCategory(item)}
                  >
                    <Text style={[styles.categoryText, category === item && styles.categoryTextActive]}>{item}</Text>
                  </Pressable>
                ))}
              </View>

              {canWalkTogether ? (
                <>
                  <Text style={styles.label}>Vediamoci in cammino</Text>
                  <View style={styles.approvalModeRow}>
                    {[
                      { value: false, label: 'No' },
                      { value: true, label: 'Sì' },
                    ].map((option) => (
                      <Pressable
                        key={option.label}
                        style={[styles.approvalModeButton, walkTogether === option.value && styles.approvalModeButtonActive]}
                        onPress={() => setWalkTogether(option.value)}
                      >
                        <Text style={[styles.approvalModeText, walkTogether === option.value && styles.approvalModeTextActive]}>
                          {option.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.hint}>
                    Il giorno dell’evento chi partecipa preme “Sono qui” e vede a che distanza sono gli altri. Funziona con l’app aperta.
                  </Text>
                </>
              ) : null}

              <View style={styles.row}>
                <View style={styles.rowItem}>
                  <Text style={styles.label}>Massimo partecipanti</Text>
                  <TextInput
                    style={styles.input}
                    value={maxParticipants}
                    onChangeText={setMaxParticipants}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <Text style={styles.hint}>Minimo attuale: {minimumParticipants}</Text>
                </View>
                <View style={styles.rowItem}>
                  <Text style={styles.label}>Budget €</Text>
                  <TextInput
                    style={styles.input}
                    value={budgetAmount}
                    onChangeText={setBudgetAmount}
                    keyboardType="decimal-pad"
                    maxLength={10}
                    placeholder="Facoltativo"
                  />
                </View>
              </View>

              <Text style={styles.label}>Modalità di partecipazione</Text>
              <View style={styles.approvalModeRow}>
                <Pressable
                  style={[
                    styles.approvalModeButton,
                    !joinApprovalRequired && styles.approvalModeButtonActive,
                  ]}
                  onPress={() => setJoinApprovalRequired(false)}
                >
                  <Text
                    style={[
                      styles.approvalModeText,
                      !joinApprovalRequired && styles.approvalModeTextActive,
                    ]}
                  >
                    Aperta a tutti
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.approvalModeButton,
                    joinApprovalRequired && styles.approvalModeButtonActive,
                  ]}
                  onPress={() => setJoinApprovalRequired(true)}
                >
                  <Text
                    style={[
                      styles.approvalModeText,
                      joinApprovalRequired && styles.approvalModeTextActive,
                    ]}
                  >
                    Su approvazione
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.hint}>
                {joinApprovalRequired
                  ? 'Le nuove richieste dovranno essere accettate dall’organizzatore.'
                  : 'I nuovi utenti entreranno direttamente finché ci sono posti disponibili.'}
              </Text>

              <Text style={styles.label}>Età dei partecipanti</Text>
              <View style={styles.approvalModeRow}>
                <Pressable
                  style={[
                    styles.approvalModeButton,
                    !ageRestricted && styles.approvalModeButtonActive,
                  ]}
                  onPress={() => setAgeRestricted(false)}
                >
                  <Text
                    style={[
                      styles.approvalModeText,
                      !ageRestricted && styles.approvalModeTextActive,
                    ]}
                  >
                    Tutte le età
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.approvalModeButton,
                    ageRestricted && styles.approvalModeButtonActive,
                  ]}
                  onPress={() => setAgeRestricted(true)}
                >
                  <Text
                    style={[
                      styles.approvalModeText,
                      ageRestricted && styles.approvalModeTextActive,
                    ]}
                  >
                    Fascia d’età
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.hint}>
                La fascia vale solo per le nuove partecipazioni. Chi è già dentro rimane nell’evento.
              </Text>

              {ageRestricted ? (
                <View style={styles.row}>
                  <View style={styles.rowItem}>
                    <Text style={styles.label}>Età minima</Text>
                    <TextInput
                      style={styles.input}
                      value={minAge}
                      onChangeText={(value) => setMinAge(value.replace(/[^0-9]/g, '').slice(0, 2))}
                      keyboardType="number-pad"
                      maxLength={2}
                    />
                  </View>
                  <View style={styles.rowItem}>
                    <Text style={styles.label}>Età massima</Text>
                    <TextInput
                      style={styles.input}
                      value={maxAge}
                      onChangeText={(value) => setMaxAge(value.replace(/[^0-9]/g, '').slice(0, 2))}
                      keyboardType="number-pad"
                      maxLength={2}
                    />
                  </View>
                </View>
              ) : null}

              <Text style={styles.notice}>Il creatore, i partecipanti, la chat e la galleria restano invariati.</Text>
            </View>
          )}
        </KeyboardAwareScrollView>
        {!loading && !errorText ? (
          <BajujuActionBar>
            <BajujuButton label="Annulla" variant="secondary" onPress={() => router.back()} disabled={saving} />
            <BajujuButton
              label={saving ? 'Salvataggio...' : 'Salva modifiche'}
              onPress={saveExperience}
              disabled={saving || preparingPhoto}
            />
          </BajujuActionBar>
        ) : null}
      </View>
      {photoPickerModal}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: '#FFF9FC' },
  container: { flexGrow: 1, padding: 20, paddingTop: 58, paddingBottom: 40 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 },
  backButton: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 13,
    backgroundColor: '#FFF0F7',
    borderWidth: 1,
    borderColor: '#F3C6DC',
  },
  backText: { color: '#4B0C2D', fontFamily: 'FredokaBold' },
  pageTitle: { flex: 1, fontSize: 24, fontFamily: 'FredokaBold', color: '#4B0C2D' },
  subtitle: { marginBottom: 18, color: '#8D5E77', fontSize: 15, lineHeight: 21, fontFamily: 'FredokaRegular' },
  card: {
    borderRadius: 28,
    padding: 18,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#f6d7e4',
  },
  statusBox: {
    minHeight: 130,
    borderRadius: 24,
    padding: 20,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#f6d7e4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusText: { marginTop: 12, color: '#8D5E77', fontFamily: 'FredokaBold' },
  errorText: { color: '#a32057', fontFamily: 'FredokaBold', textAlign: 'center', lineHeight: 21 },
  label: { color: '#8D5E77', fontSize: 13, fontFamily: 'FredokaBold', marginBottom: 6, marginTop: 12 },
  input: {
    minHeight: 48,
    borderRadius: 15,
    paddingHorizontal: 13,
    paddingVertical: 11,
    backgroundColor: '#FFF9FC',
    borderWidth: 1,
    borderColor: '#F3C6DC',
    color: '#331426',
    fontSize: 15,
    fontFamily: 'FredokaBold',
  },
  textArea: { minHeight: 130, maxHeight: 220, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 10 },
  rowItem: { flex: 1, minWidth: 0 },
  approvalModeRow: { flexDirection: 'row', gap: 10, marginTop: 2 },
  approvalModeButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    backgroundColor: '#FFF9FC',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  approvalModeButtonActive: {
    backgroundColor: '#E43F98',
    borderColor: '#E43F98',
  },
  approvalModeText: {
    color: '#8D5E77',
    fontSize: 12,
    fontFamily: 'FredokaBold',
    textAlign: 'center',
  },
  approvalModeTextActive: { color: '#ffffff' },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryButton: {
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    backgroundColor: '#FFF9FC',
  },
  categoryButtonActive: { backgroundColor: '#E43F98', borderColor: '#E43F98' },
  categoryText: { color: '#8D5E77', fontSize: 12, fontFamily: 'FredokaBold' },
  categoryTextActive: { color: '#ffffff' },
  hint: { marginTop: 5, color: '#9b6b82', fontSize: 11, fontFamily: 'FredokaBold' },
  notice: {
    marginTop: 18,
    borderRadius: 15,
    padding: 12,
    backgroundColor: '#FFF0F7',
    color: '#8D5E77',
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'FredokaBold',
  },
  saveButton: {
    marginTop: 18,
    minHeight: 52,
    borderRadius: 18,
    backgroundColor: '#E43F98',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: { opacity: 0.55 },
  saveButtonText: { color: '#ffffff', fontSize: 16, fontFamily: 'FredokaBold' },
});