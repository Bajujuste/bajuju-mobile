import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { EXPERIENCE_CREATION_CATEGORIES, getExperienceCategoryIcon } from '../../constants/experienceCategories';
import { supabase } from '../../lib/supabase';

const PAGE_SIZE = 1000;
const CATEGORIES = EXPERIENCE_CREATION_CATEGORIES.filter((item) => item !== 'Altro');

type InterestSummary = {
  totalProfiles: number;
  answered: number;
  rows: Array<{ category: string; count: number }>;
};

// Risposte alla domanda "A quali eventi parteciperesti?" (colonna profiles.interests), da sempre.
export default function InterestStats({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<InterestSummary | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(false);

    (async () => {
      const counts = new Map<string, number>(CATEGORIES.map((item) => [item.toLowerCase(), 0]));
      let totalProfiles = 0;
      let answered = 0;

      for (let from = 0; ; from += PAGE_SIZE) {
        const result = await supabase
          .from('profiles')
          .select('id, interests')
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (result.error) throw result.error;
        const rows = (result.data || []) as Array<{ interests?: unknown }>;
        totalProfiles += rows.length;

        for (const row of rows) {
          const list = Array.isArray(row.interests) ? (row.interests as unknown[]).map((item) => String(item).trim().toLowerCase()) : [];
          const unique = Array.from(new Set(list.filter((item) => counts.has(item))));
          if (unique.length > 0) answered += 1;
          unique.forEach((item) => counts.set(item, (counts.get(item) || 0) + 1));
        }

        if (rows.length < PAGE_SIZE) break;
      }

      const rows = CATEGORIES
        .map((category) => ({ category, count: counts.get(category.toLowerCase()) || 0 }))
        .sort((a, b) => b.count - a.count);

      if (active) setData({ totalProfiles, answered, rows });
    })().catch(() => {
      if (active) setError(true);
    });

    return () => {
      active = false;
    };
  }, [refreshKey]);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>A quali eventi parteciperebbero</Text>
      {error ? (
        <Text style={styles.note}>Impossibile caricare questi dati. Aggiorna per riprovare.</Text>
      ) : !data ? (
        <Text style={styles.note}>Caricamento…</Text>
      ) : (
        <>
          <Text style={styles.note}>
            Hanno risposto {data.answered} iscritti su {data.totalProfiles}. Ognuno può sceglierne più di uno. Dati da sempre, non dipendono dal periodo.
          </Text>
          {data.rows.map((row) => (
            <View key={row.category} style={styles.row}>
              <Text style={styles.label}>{getExperienceCategoryIcon(row.category)}  {row.category}</Text>
              <Text style={styles.percent}>
                {data.answered > 0 ? `${Math.round((row.count / data.answered) * 100)}%` : ''}
              </Text>
              <View style={styles.valuePill}>
                <Text style={styles.valueText}>{row.count}</Text>
              </View>
            </View>
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 17, borderRadius: 24, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#F3C6DC' },
  title: { color: '#4B0C2D', fontSize: 19, fontFamily: 'FredokaBold', marginBottom: 6 },
  note: { color: '#8f5573', fontSize: 13, lineHeight: 19, fontFamily: 'FredokaBold', marginBottom: 8 },
  row: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: '#ffe5f0' },
  label: { flex: 1, color: '#8D5E77', fontSize: 14, fontFamily: 'FredokaBold' },
  percent: { color: '#8D5E77', fontSize: 13, fontFamily: 'FredokaBold' },
  valuePill: { minWidth: 38, height: 30, paddingHorizontal: 9, borderRadius: 15, backgroundColor: '#FFF0F7', alignItems: 'center', justifyContent: 'center' },
  valueText: { color: '#E43F98', fontFamily: 'FredokaBold' },
});
