import * as Location from 'expo-location';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  AddressSuggestion,
  ResolvedAddress,
  createAddressSessionToken,
  resolveAddressSuggestion,
  searchAddressSuggestions,
} from '../lib/addressAutocomplete';
import { BajujuCoordinates, toUsableCoordinates } from '../utils/bajujuDeviceLocation';

type AddressAutocompleteFieldProps = {
  value: string;
  resolvedAddress: ResolvedAddress | null;
  onValueChange: (value: string) => void;
  onResolvedAddressChange: (value: ResolvedAddress | null) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
};

function addressErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || '');

  if (message.includes('INCOMPLETE_STREET_ADDRESS')) {
    return 'Seleziona una via e un comune dai suggerimenti.';
  }

  if (message.includes('ADDRESS_OUTSIDE_ITALY')) {
    return 'Seleziona un indirizzo in Italia.';
  }

  return 'Non riesco a verificare questo indirizzo. Riprova.';
}

export function AddressAutocompleteField({
  value,
  resolvedAddress,
  onValueChange,
  onResolvedAddressChange,
  label = 'Indirizzo',
  placeholder = 'Es. Via Vittorio Emanuele II 12, Caprino Bergamasco',
  disabled = false,
}: AddressAutocompleteFieldProps) {
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const sessionTokenRef = useRef(createAddressSessionToken());
  const requestIdRef = useRef(0);
  const nearRef = useRef<BajujuCoordinates | null>(null);

  // Ultima posizione del telefono, solo se il permesso è già dato (nessuna richiesta qui):
  // serve per proporre prima i luoghi vicini quando si scrive es. "campo da golf".
  useEffect(() => {
    let active = true;
    void (async () => {
      const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (!permission?.granted) return;
      const last = await Location.getLastKnownPositionAsync({ maxAge: 24 * 60 * 60 * 1000 }).catch(() => null);
      if (active && last) nearRef.current = toUsableCoordinates(last.coords.latitude, last.coords.longitude);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const cleanValue = value.trim();

    if (
      disabled ||
      resolving ||
      resolvedAddress ||
      cleanValue.length < 3
    ) {
      if (cleanValue.length < 3 || resolvedAddress) {
        setSuggestions([]);
      }
      // Una ricerca in corso annullata da handleChangeText non resetterebbe più lo spinner.
      setSearching(false);
      return;
    }

    const requestId = ++requestIdRef.current;

    const timer = setTimeout(async () => {
      setSearching(true);
      setErrorMessage('');

      try {
        const nextSuggestions = await searchAddressSuggestions(
          cleanValue,
          sessionTokenRef.current,
          nearRef.current
        );

        if (requestId === requestIdRef.current) {
          setSuggestions(nextSuggestions);
        }
      } catch {
        if (requestId === requestIdRef.current) {
          setSuggestions([]);
          setErrorMessage('Non riesco a cercare gli indirizzi. Riprova.');
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setSearching(false);
        }
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [disabled, resolvedAddress, resolving, value]);

  function handleChangeText(nextValue: string) {
    requestIdRef.current += 1;
    onValueChange(nextValue);

    if (resolvedAddress) {
      onResolvedAddressChange(null);
      sessionTokenRef.current = createAddressSessionToken();
    }

    setSuggestions([]);
    setErrorMessage('');
  }

  async function handleSuggestionPress(suggestion: AddressSuggestion) {
    if (disabled || resolving) return;

    setResolving(true);
    setErrorMessage('');

    try {
      const resolved = await resolveAddressSuggestion(
        suggestion.placeId,
        sessionTokenRef.current
      );

      // Se è un locale (es. Batik) teniamo il suo nome, che Google mette nel testo principale del suggerimento.
      const streetText = `${resolved.street} ${resolved.streetNumber}`.trim().toLowerCase();
      const mainText = suggestion.mainText.trim();
      const placeName =
        resolved.isEstablishment &&
        mainText &&
        !mainText.toLowerCase().startsWith(resolved.street.toLowerCase()) &&
        mainText.toLowerCase() !== streetText
          ? mainText
          : '';
      const address =
        resolved.shortFormattedAddress ||
        resolved.formattedAddress ||
        suggestion.description;
      const displayValue = placeName && !address.toLowerCase().startsWith(placeName.toLowerCase())
        ? `${placeName} · ${address}`
        : address;

      onValueChange(displayValue);
      onResolvedAddressChange({ ...resolved, placeName });
      setSuggestions([]);
      sessionTokenRef.current = createAddressSessionToken();
    } catch (error) {
      onResolvedAddressChange(null);
      setErrorMessage(addressErrorMessage(error));
    } finally {
      setResolving(false);
    }
  }

  const busy = searching || resolving;

  return (
    <View style={styles.container}>
      {label ? <Text style={styles.label}>{label}</Text> : null}

      <View style={styles.inputWrap}>
        <TextInput
          value={value}
          onChangeText={handleChangeText}
          placeholder={placeholder}
          placeholderTextColor="#9c7b8b"
          style={[
            styles.input,
            resolvedAddress ? styles.inputVerified : null,
          ]}
          editable={!disabled && !resolving}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={180}
        />

        {busy ? (
          <ActivityIndicator size="small" style={styles.spinner} />
        ) : null}
      </View>

      {suggestions.length > 0 ? (
        <View style={styles.suggestionsBox}>
          {suggestions.map((suggestion, index) => (
            <Pressable
              key={suggestion.placeId}
              onPress={() => handleSuggestionPress(suggestion)}
              style={[
                styles.suggestion,
                index < suggestions.length - 1
                  ? styles.suggestionBorder
                  : null,
              ]}
            >
              <Text style={styles.suggestionMain}>
                {suggestion.mainText || suggestion.description}
              </Text>

              {suggestion.secondaryText ? (
                <Text style={styles.suggestionSecondary}>
                  {suggestion.secondaryText}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}

      {resolvedAddress ? (
        <Text style={styles.verifiedText}>
          Indirizzo verificato: {resolvedAddress.city} ({resolvedAddress.provinceCode || resolvedAddress.province})
        </Text>
      ) : value.trim().length >= 3 && !busy && !errorMessage ? (
        <Text style={styles.helperText}>
          Seleziona uno dei suggerimenti per confermare l&apos;indirizzo.
        </Text>
      ) : null}

      {errorMessage ? (
        <Text style={styles.errorText}>{errorMessage}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  label: {
    color: '#6f3855',
    fontSize: 12,
    fontFamily: 'FredokaBold',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  inputWrap: {
    position: 'relative',
  },
  input: {
    minHeight: 56,
    borderWidth: 2,
    borderColor: '#F3C6DC',
    borderRadius: 18,
    backgroundColor: '#ffffff',
    paddingHorizontal: 15,
    paddingRight: 44,
    color: '#4B0C2D',
    fontFamily: 'FredokaRegular',
    fontSize: 15,
  },
  inputVerified: {
    borderColor: '#7fcf9b',
  },
  spinner: {
    position: 'absolute',
    right: 14,
    top: 18,
  },
  suggestionsBox: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#F3C6DC',
    borderRadius: 16,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
  },
  suggestion: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  suggestionBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#f7e2ec',
  },
  suggestionMain: {
    color: '#4B0C2D',
    fontSize: 14,
    fontFamily: 'FredokaBold',
  },
  suggestionSecondary: {
    marginTop: 3,
    color: '#8f6579',
    fontFamily: 'FredokaRegular',
    fontSize: 12,
    lineHeight: 16,
  },
  helperText: {
    marginTop: 7,
    color: '#8f6579',
    fontFamily: 'FredokaRegular',
    fontSize: 12,
    lineHeight: 17,
  },
  verifiedText: {
    marginTop: 7,
    color: '#287a49',
    fontSize: 12,
    fontFamily: 'FredokaBold',
    lineHeight: 17,
  },
  errorText: {
    marginTop: 7,
    color: '#b42318',
    fontFamily: 'FredokaRegular',
    fontSize: 12,
    lineHeight: 17,
  },
});
