import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

const GOOGLE_PLACES_API_KEY = Deno.env.get('GOOGLE_PLACES_API_KEY');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY');

// Limiti per utente ogni 10 minuti: le chiamate a Google Places sono a pagamento.
// resolve_text (Text Search) è la più costosa ed è usata solo al salvataggio di un indirizzo.
const RATE_LIMIT_WINDOW_SECONDS = 600;
const RATE_LIMITS: Record<string, number> = {
  autocomplete: 150,
  details: 40,
  resolve_text: 30,
};

// Logga il motivo esatto restituito da Google (mai la chiave API) per poter diagnosticare
// rapidamente errori come PERMISSION_DENIED, API non abilitata o fatturazione disattivata.
async function logProviderError(label: string, response: Response) {
  let bodyText = '';
  try {
    bodyText = (await response.text()).slice(0, 500);
  } catch {
    bodyText = '(impossibile leggere il corpo della risposta)';
  }
  console.error(`${label}: status=${response.status} body=${bodyText}`);
}

function cleanString(value: unknown, maxLength = 200) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function validSessionToken(value: string) {
  return /^[A-Za-z0-9_-]{1,36}$/.test(value);
}

function addressComponent(
  components: Array<Record<string, unknown>>,
  type: string,
  field: 'longText' | 'shortText' = 'longText'
) {
  const component = components.find((item) => {
    const types = Array.isArray(item.types) ? item.types : [];
    return types.includes(type);
  });

  if (!component) return '';

  const value = component[field];
  return typeof value === 'string' ? value.trim() : '';
}


function resolvedPlaceLocation(place: Record<string, any>) {
  const components = Array.isArray(place.addressComponents) ? place.addressComponents : [];
  const hasNumber = Boolean(addressComponent(components, 'street_number'));
  const isStreet = Array.isArray(place.types) && place.types.includes('route');
  const low = place.viewport?.low;
  const high = place.viewport?.high;
  const bounds = [low?.latitude, low?.longitude, high?.latitude, high?.longitude];
  // Solo una via senza civico: punto centrale dell'estensione restituita da Google.
  // Un luogo preciso (fiera, museo...) mantiene invece la posizione del luogo.
  if (!hasNumber && isStreet && bounds.every(v => typeof v === 'number' && Number.isFinite(v))) {
    return { latitude: (low.latitude + high.latitude) / 2, longitude: (low.longitude + high.longitude) / 2 };
  }
  return { latitude: Number(place.location?.latitude), longitude: Number(place.location?.longitude) };
}


// Testo senza accenti, punteggiatura e spazi doppi, per confrontare il Comune scritto con i suggerimenti.
function normalizeForMatch(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Parte finale di quello che l'utente ha scritto (di solito il Comune): dopo l'ultima virgola,
// altrimenti l'ultima parola. Es. "Via Garibaldi, 2, Caprino Bergamasco" -> "caprino bergamasco".
function typedTownHint(input: string) {
  const parts = input.split(',').map((part) => normalizeForMatch(part)).filter(Boolean);
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  if (last && !/^\d+[a-z]?$/.test(last)) return last;
  const words = normalizeForMatch(input).split(' ').filter((word) => word.length >= 4 && !/^\d/.test(word));
  return words.length > 1 ? words[words.length - 1] : '';
}

type Suggestion = { place_id: string; description: string; main_text: string; secondary_text: string };

// Google Autocomplete a volte ignora il Comune (piccoli paesi) e propone la stessa via in altre città.
// In quel caso cerchiamo l'indirizzo completo con Text Search, che legge via + civico + Comune insieme.
// Posizione del telefono mandata dall'app (facoltativa): i risultati vicini vengono proposti per primi.
function nearbyBias(body: Record<string, unknown>) {
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  if (Math.abs(latitude) < 0.01 && Math.abs(longitude) < 0.01) return null;
  return { circle: { center: { latitude, longitude }, radius: 30000 } };
}

async function textSearchSuggestions(query: string, bias: Record<string, unknown> | null = null): Promise<Suggestion[]> {
  const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY!,
      'X-Goog-FieldMask': 'places.id,places.formattedAddress,places.addressComponents,places.displayName',
    },
    body: JSON.stringify({ textQuery: query, languageCode: 'it', regionCode: 'it', maxResultCount: 5, ...(bias ? { locationBias: bias } : {}) }),
  });

  if (!response.ok) {
    await logProviderError('Google Places text search (suggerimenti) failed', response);
    return [];
  }

  const data = await response.json();
  const places = Array.isArray(data.places) ? data.places : [];

  return places
    .map((place: Record<string, any>) => {
      const components = Array.isArray(place.addressComponents) ? place.addressComponents : [];
      if (addressComponent(components, 'country', 'shortText').toUpperCase() !== 'IT') return null;
      const placeId = cleanString(place.id, 300);
      const description = cleanString(place.formattedAddress, 300);
      if (!placeId || !description) return null;
      const street = addressComponent(components, 'route');
      const streetNumber = addressComponent(components, 'street_number');
      const city =
        addressComponent(components, 'administrative_area_level_3') ||
        addressComponent(components, 'locality');
      const provinceCode = addressComponent(components, 'administrative_area_level_2', 'shortText');
      const streetText = [street, streetNumber].filter(Boolean).join(', ');
      const name = cleanString(place.displayName?.text, 200);
      const isNamedPlace = name && normalizeForMatch(name) !== normalizeForMatch(streetText);
      return {
        place_id: placeId,
        description,
        main_text: (isNamedPlace ? name : streetText) || description,
        secondary_text: isNamedPlace
          ? [streetText, city].filter(Boolean).join(', ')
          : [city, provinceCode].filter(Boolean).join(', '),
      };
    })
    .filter(Boolean) as Suggestion[];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
  }

  if (!GOOGLE_PLACES_API_KEY || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return jsonResponse({ ok: false, error: 'SERVER_NOT_CONFIGURED' }, 500);
  }

  const authorization = req.headers.get('Authorization') || '';

  if (!authorization.toLowerCase().startsWith('bearer ')) {
    return jsonResponse({ ok: false, error: 'AUTH_REQUIRED' }, 401);
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || !userData.user) {
    return jsonResponse({ ok: false, error: 'AUTH_REQUIRED' }, 401);
  }

  let body: Record<string, unknown>;

  try {
    body = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: 'INVALID_JSON' }, 400);
  }

  const action = cleanString(body.action, 30);

  if (!RATE_LIMITS[action]) {
    return jsonResponse({ ok: false, error: 'INVALID_ACTION' }, 400);
  }

  const rateLimitResult = await supabase.rpc('consume_edge_rate_limit', {
    p_bucket: `places_${action}`,
    p_max_requests: RATE_LIMITS[action],
    p_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
  });

  if (rateLimitResult.error) {
    // Se il controllo non è disponibile (es. migrazione non ancora applicata) non blocchiamo l'utente.
    console.error('Rate limit non disponibile:', rateLimitResult.error.message);
  } else if (rateLimitResult.data !== true) {
    return jsonResponse({ ok: false, error: 'RATE_LIMITED' }, 429);
  }

  if (action === 'resolve_text') {
    const query = cleanString(body.query, 300);

    if (query.length < 3) {
      return jsonResponse({ ok: false, error: 'INVALID_QUERY' }, 400);
    }

    const searchResponse = await fetch(
      'https://places.googleapis.com/v1/places:searchText',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
          'X-Goog-FieldMask': 'places.location,places.formattedAddress,places.addressComponents,places.types,places.viewport',
        },
        body: JSON.stringify({
          textQuery: query,
          languageCode: 'it',
          regionCode: 'it',
          maxResultCount: 1,
        }),
      }
    );

    if (!searchResponse.ok) {
      await logProviderError('Google Places text search failed', searchResponse);
      return jsonResponse(
        { ok: false, error: 'TEXT_SEARCH_FAILED', provider_status: searchResponse.status },
        502
      );
    }

    const searchData = await searchResponse.json();
    const place = Array.isArray(searchData.places) ? searchData.places[0] : null;
    const components = Array.isArray(place?.addressComponents) ? place.addressComponents : [];
    const street = addressComponent(components, 'route');
    const streetNumber = addressComponent(components, 'street_number');
    // Un Comune da solo (es. creazione gruppo) non ha via: va bene, si usa il centro del Comune.
    const placeTypes = Array.isArray(place?.types) ? place.types : [];
    const isLocality = ['locality', 'administrative_area_level_3', 'postal_town'].some((t) => placeTypes.includes(t));
    if ((!street && !isLocality) || addressComponent(components, 'country', 'shortText').toUpperCase() !== 'IT') {
      return jsonResponse({ ok: false, error: 'INCOMPLETE_STREET_ADDRESS' }, 400);
    }
    const { latitude, longitude } = resolvedPlaceLocation(place);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return jsonResponse({ ok: false, error: 'ADDRESS_NOT_FOUND' }, 404);
    }

    return jsonResponse({
      ok: true,
      latitude,
      longitude,
      formatted_address: cleanString(place?.formattedAddress, 400),
      street,
      street_number: streetNumber,
    });
  }

  const sessionToken = cleanString(body.sessionToken, 36);

  if (!validSessionToken(sessionToken)) {
    return jsonResponse({ ok: false, error: 'INVALID_SESSION_TOKEN' }, 400);
  }

  if (action === 'autocomplete') {
    const input = cleanString(body.input, 160);
    const bias = nearbyBias(body);

    if (input.length < 3) {
      return jsonResponse({ ok: true, suggestions: [] });
    }

    const placesResponse = await fetch(
      'https://places.googleapis.com/v1/places:autocomplete',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
          'X-Goog-FieldMask':
            'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text',
        },
        body: JSON.stringify({
          input,
          languageCode: 'it',
          regionCode: 'it',
          includedRegionCodes: ['it'],
          sessionToken,
          ...(bias ? { locationBias: bias } : {}),
        }),
      }
    );

    if (!placesResponse.ok) {
      await logProviderError('Google Places autocomplete failed', placesResponse);

      return jsonResponse(
        {
          ok: false,
          error: 'AUTOCOMPLETE_FAILED',
          provider_status: placesResponse.status,
        },
        502
      );
    }

    const placesData = await placesResponse.json();

    const suggestions = Array.isArray(placesData.suggestions)
      ? placesData.suggestions
          .map((item: Record<string, unknown>) => {
            const prediction = item.placePrediction as
              | Record<string, any>
              | undefined;

            if (!prediction) return null;

            const placeId = cleanString(prediction.placeId, 300);
            const description = cleanString(prediction.text?.text, 300);

            if (!placeId || !description) return null;

            return {
              place_id: placeId,
              description,
              main_text: cleanString(
                prediction.structuredFormat?.mainText?.text,
                200
              ),
              secondary_text: cleanString(
                prediction.structuredFormat?.secondaryText?.text,
                300
              ),
            };
          })
          .filter(Boolean)
          .slice(0, 5)
      : [];

    // Se l'utente ha scritto il Comune ma nessun suggerimento è in quel Comune, cerchiamo il testo completo.
    const townHint = typedTownHint(input);
    const townMatches = (item: Suggestion) => normalizeForMatch(item.description).includes(townHint);
    let finalSuggestions: Suggestion[] = suggestions;

    if (townHint.length >= 4 && !suggestions.some(townMatches)) {
      const fromText = (await textSearchSuggestions(input, bias)).filter(townMatches);
      if (fromText.length > 0) {
        const seen = new Set(fromText.map((item) => item.place_id));
        finalSuggestions = [...fromText, ...suggestions.filter((item: Suggestion) => !seen.has(item.place_id))].slice(0, 5);
      }
    }

    return jsonResponse({
      ok: true,
      suggestions: finalSuggestions,
    });
  }

  if (action === 'details') {
    const placeId = cleanString(body.placeId, 300);

    if (!placeId) {
      return jsonResponse({ ok: false, error: 'INVALID_PLACE_ID' }, 400);
    }

    const detailsUrl =
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}` +
      `?sessionToken=${encodeURIComponent(sessionToken)}&languageCode=it&regionCode=it`;

    const detailsResponse = await fetch(detailsUrl, {
      headers: {
        'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
        'X-Goog-FieldMask':
          'id,formattedAddress,shortFormattedAddress,location,addressComponents,types,viewport',
      },
    });

    if (!detailsResponse.ok) {
      await logProviderError('Google Places details failed', detailsResponse);

      return jsonResponse(
        {
          ok: false,
          error: 'PLACE_DETAILS_FAILED',
          provider_status: detailsResponse.status,
        },
        502
      );
    }

    const place = await detailsResponse.json();

    const { latitude, longitude } = resolvedPlaceLocation(place);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return jsonResponse({ ok: false, error: 'INVALID_COORDINATES' }, 502);
    }

    const components = Array.isArray(place.addressComponents)
      ? place.addressComponents
      : [];
    const placeTypes: string[] = Array.isArray(place.types) ? place.types : [];

    const street = addressComponent(components, 'route');
    const streetNumber = addressComponent(components, 'street_number');
    // In Italia il Comune vero è administrative_area_level_3. "locality" a volte è una frazione
    // o un luogo (es. "Orio Center" invece di Orio al Serio), quindi va usato solo come ripiego.
    const city =
      addressComponent(components, 'administrative_area_level_3') ||
      addressComponent(components, 'locality') ||
      addressComponent(components, 'postal_town');

    const province =
      addressComponent(components, 'administrative_area_level_2') ||
      addressComponent(components, 'administrative_area_level_1');

    const provinceCode =
      addressComponent(components, 'administrative_area_level_2', 'shortText') ||
      addressComponent(components, 'administrative_area_level_1', 'shortText');

    const countryCode = addressComponent(components, 'country', 'shortText');

    if (countryCode.toUpperCase() !== 'IT') {
      return jsonResponse({ ok: false, error: 'ADDRESS_OUTSIDE_ITALY' }, 400);
    }

    if (!street || !city || !province) {
      return jsonResponse(
        {
          ok: false,
          error: 'INCOMPLETE_STREET_ADDRESS',
          missing: {
            street: !street,
            street_number: !streetNumber,
            city: !city,
            province: !province,
          },
        },
        400
      );
    }

    return jsonResponse({
      ok: true,
      place: {
        place_id: cleanString(place.id, 300),
        formatted_address: cleanString(place.formattedAddress, 400),
        short_formatted_address: cleanString(
          place.shortFormattedAddress,
          300
        ),
        street,
        street_number: streetNumber,
        city,
        province,
        province_code: provinceCode,
        latitude,
        longitude,
        // Locale/attività (es. un bar): l'app ne tiene il nome come ritrovo.
        is_establishment: placeTypes.includes('establishment') || placeTypes.includes('point_of_interest'),
      },
    });
  }

  return jsonResponse({ ok: false, error: 'INVALID_ACTION' }, 400);
});
