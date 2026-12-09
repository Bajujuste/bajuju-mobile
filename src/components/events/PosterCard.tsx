import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';

import { PROMO_GOLD } from '../../lib/promotedEvents';
import { EventCardImage } from './EventCardImage';

const MONTHS = ['GEN', 'FEB', 'MAR', 'APR', 'MAG', 'GIU', 'LUG', 'AGO', 'SET', 'OTT', 'NOV', 'DIC'];

// "2026-12-09" → { day: '9', month: 'DIC' }
export function posterDateFromIso(value?: string | null) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return { day: String(Number(match[3])), month: MONTHS[Number(match[2]) - 1] || '' };
}

type Props = {
  photoUrl?: string;
  fallback?: ImageSourcePropType;
  width?: number | `${number}%`;
  height: number;
  date?: { day: string; month: string } | null;
  kicker?: string;
  title: string;
  meta?: string;
  pill?: string;
  promoted?: boolean;
  topRight?: string;
  accessibilityLabel: string;
  onPress: () => void;
  children?: React.ReactNode;
};

// Scheda "poster" Bajuju: foto intera, sfumatura scura, data in alto, titolo bianco sopra la foto.
export function PosterCard(props: Props) {
  const { photoUrl, fallback, width, height, date, kicker, title, meta, pill, promoted, topRight, accessibilityLabel, onPress, children } = props;
  if (promoted) return <GoldPosterCard {...props} />;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [styles.poster, { width: width ?? '100%', height }, promoted && styles.promo, pressed && { opacity: 0.9 }]}>
      {photoUrl || fallback ? <EventCardImage uri={String(photoUrl || '')} fallback={fallback} style={StyleSheet.absoluteFill as any} resizeMode="cover" /> : null}
      <LinearGradient colors={['rgba(20,4,12,0.05)', 'rgba(20,4,12,0.35)', 'rgba(20,4,12,0.95)']} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.top}>
        {date ? (
          <View style={[styles.dateBadge, promoted && styles.dateBadgePromo]}>
            <Text maxFontSizeMultiplier={1.15} style={styles.day}>{date.day}</Text>
            <Text maxFontSizeMultiplier={1.15} style={styles.month}>{date.month}</Text>
          </View>
        ) : <View />}
        <View style={styles.topRight}>
          {promoted ? <Text maxFontSizeMultiplier={1.15} style={styles.premium}>PREMIUM</Text> : null}
          {topRight ? <Text maxFontSizeMultiplier={1.15} style={styles.chip}>{topRight}</Text> : null}
        </View>
      </View>
      {children}
      <View style={styles.bottom}>
        {kicker ? <Text maxFontSizeMultiplier={1.15} style={styles.kicker} numberOfLines={1}>{kicker}</Text> : null}
        <Text maxFontSizeMultiplier={1.15} style={styles.title} numberOfLines={2}>{title}</Text>
        {meta ? <Text maxFontSizeMultiplier={1.15} style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
        {pill ? <View style={styles.pill}><Text maxFontSizeMultiplier={1.15} style={styles.pillText} numberOfLines={1}>{pill}</Text></View> : null}
      </View>
    </Pressable>
  );
}

// Scheda premium "tutta oro": fondo oro metallico, foto in alto che sfuma nell'oro, scritte marrone scuro.
const GOLD_BG = ['#FFF1BF', '#EBCB74', '#D4A62A', '#E9C66A', '#B8862A'] as const;
const GOLD_INK = '#3A2606';
function GoldPosterCard({ photoUrl, fallback, width, height, date, kicker, title, meta, topRight, accessibilityLabel, onPress, children }: Props) {
  const photoHeight = Math.round(height * 0.6);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [styles.goldOuter, { width: width ?? '100%', height }, pressed && { opacity: 0.9 }]}>
      <LinearGradient colors={GOLD_BG} locations={[0, 0.3, 0.55, 0.78, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={[styles.goldPhoto, { height: photoHeight }]}>
        {photoUrl || fallback ? <EventCardImage uri={String(photoUrl || '')} fallback={fallback} style={StyleSheet.absoluteFill as any} resizeMode="cover" /> : null}
        <LinearGradient colors={['rgba(235,203,116,0)', 'rgba(235,203,116,0)', 'rgba(222,184,92,0.85)', '#DDB65A']} locations={[0, 0.55, 0.88, 1]} style={StyleSheet.absoluteFill} />
      </View>
      <View style={styles.goldShine} pointerEvents="none" />
      <View style={styles.top}>
        {date ? (
          <View style={styles.goldDate}>
            <Text maxFontSizeMultiplier={1.15} style={styles.goldDay}>{date.day}</Text>
            <Text maxFontSizeMultiplier={1.15} style={styles.goldMonth}>{date.month}</Text>
          </View>
        ) : <View />}
        <View style={styles.topRight}>
          <Text maxFontSizeMultiplier={1.15} style={styles.goldTag}>★ PREMIUM</Text>
          {topRight ? <Text maxFontSizeMultiplier={1.15} style={styles.goldChip}>{topRight}</Text> : null}
        </View>
      </View>
      {children}
      <View style={styles.bottom}>
        {kicker ? <Text maxFontSizeMultiplier={1.15} style={styles.goldKicker} numberOfLines={1}>{kicker}</Text> : null}
        <Text maxFontSizeMultiplier={1.15} style={styles.goldTitle} numberOfLines={2}>{title}</Text>
        <View style={styles.goldRule} />
        {meta ? <Text maxFontSizeMultiplier={1.15} style={styles.goldMeta} numberOfLines={1}>{meta}</Text> : null}
      </View>
      <View style={styles.goldInnerFrame} pointerEvents="none" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  poster: { borderRadius: 26, overflow: 'hidden', backgroundColor: '#4B0C2D', justifyContent: 'space-between' },
  promo: { borderWidth: 3, borderColor: PROMO_GOLD },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 10 },
  topRight: { alignItems: 'flex-end', gap: 6 },
  dateBadge: { width: 50, paddingVertical: 5, borderRadius: 16, backgroundColor: '#FFFFFF', alignItems: 'center' },
  dateBadgePromo: { backgroundColor: '#FFF6D8' },
  day: { color: '#4B0C2D', fontFamily: 'FredokaBold', fontSize: 22, lineHeight: 24 },
  month: { color: '#E43F98', fontFamily: 'FredokaBold', fontSize: 11, letterSpacing: 1 },
  premium: { overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: PROMO_GOLD, color: '#FFFFFF', fontFamily: 'FredokaBold', fontSize: 11, letterSpacing: 1.2 },
  chip: { overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(20,4,12,0.55)', color: '#FFFFFF', fontFamily: 'FredokaSemiBold', fontSize: 12 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 14, gap: 2 },
  kicker: { color: '#FFB3D9', fontFamily: 'FredokaBold', fontSize: 11, letterSpacing: 1.1 },
  title: { color: '#FFFFFF', fontFamily: 'FredokaBold', fontSize: 20, lineHeight: 23, letterSpacing: -0.3 },
  meta: { color: 'rgba(255,255,255,0.85)', fontFamily: 'FredokaMedium', fontSize: 13 },
  pill: { alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: '#E43F98' },
  pillText: { color: '#FFFFFF', fontFamily: 'FredokaSemiBold', fontSize: 12 },
  goldOuter: { borderRadius: 26, overflow: 'hidden', backgroundColor: '#D4A62A', borderWidth: 3, borderColor: '#9C6F12' },
  goldPhoto: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  goldShine: { position: 'absolute', top: -40, bottom: -40, width: 46, left: '58%', backgroundColor: 'rgba(255,248,214,0.22)', transform: [{ rotate: '24deg' }] },
  goldInnerFrame: { position: 'absolute', top: 4, left: 4, right: 4, bottom: 4, borderRadius: 21, borderWidth: 1.5, borderColor: 'rgba(255,242,196,0.9)' },
  goldDate: { width: 50, paddingVertical: 5, borderRadius: 16, backgroundColor: GOLD_INK, alignItems: 'center', borderWidth: 1.5, borderColor: '#F3D98A' },
  goldDay: { color: '#F7DC8C', fontFamily: 'FredokaBold', fontSize: 22, lineHeight: 24 },
  goldMonth: { color: '#F7DC8C', fontFamily: 'FredokaBold', fontSize: 11, letterSpacing: 1 },
  goldTag: { overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: GOLD_INK, color: '#F7DC8C', fontFamily: 'FredokaBold', fontSize: 11, letterSpacing: 1.2 },
  goldChip: { overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(58,38,6,0.7)', color: '#FFF1BF', fontFamily: 'FredokaSemiBold', fontSize: 12 },
  goldKicker: { color: '#6B4A0E', fontFamily: 'FredokaBold', fontSize: 11, letterSpacing: 1.1 },
  goldTitle: { color: GOLD_INK, fontFamily: 'FredokaBold', fontSize: 21, lineHeight: 24, letterSpacing: -0.3 },
  goldRule: { height: 1.5, backgroundColor: 'rgba(58,38,6,0.35)', marginVertical: 4, width: '70%' },
  goldMeta: { color: '#4E360B', fontFamily: 'FredokaMedium', fontSize: 13 },
});
