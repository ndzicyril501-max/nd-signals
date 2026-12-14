import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors, fonts, useTheme, withAlpha } from '../theme';

export type ChipKind = 'near' | 'in_zone' | 'at_entry' | 'tp1' | 'tp2' | 'tp3' | 'sl' | 'sell' | 'buy' | 'taken';

function kindStyle(colors: Colors): Record<ChipKind, { label: string; color: string; bg: string; border?: string }> {
  return {
    near: { label: 'NEAR ZONE', color: colors.textTertiary, bg: withAlpha(colors.textTertiary, 0.12) },
    in_zone: { label: 'IN ZONE', color: colors.iconGray, bg: withAlpha(colors.iconGray, 0.10) },
    at_entry: { label: 'AT FIB ENTRY', color: colors.accent, bg: withAlpha(colors.accent, 0.14) },
    tp1: { label: 'TP1 HIT', color: colors.accent, bg: withAlpha(colors.accent, 0.14), border: withAlpha(colors.accent, 0.4) },
    tp2: { label: 'TP2 HIT', color: colors.accent, bg: withAlpha(colors.accent, 0.14), border: withAlpha(colors.accent, 0.4) },
    tp3: { label: 'TP3 HIT', color: colors.accent, bg: withAlpha(colors.accent, 0.14), border: withAlpha(colors.accent, 0.4) },
    sl: { label: 'STOPPED OUT', color: colors.danger, bg: withAlpha(colors.danger, 0.14), border: withAlpha(colors.danger, 0.4) },
    sell: { label: 'SELL', color: colors.danger, bg: 'transparent', border: withAlpha(colors.danger, 0.45) },
    buy: { label: 'BUY', color: colors.success, bg: 'transparent', border: withAlpha(colors.success, 0.45) },
    taken: { label: 'TAKEN', color: colors.textPrimary, bg: withAlpha(colors.textPrimary, 0.1) },
  };
}

export default function PhaseChip({ kind }: { kind: ChipKind }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const s = useMemo(() => kindStyle(colors)[kind], [colors, kind]);
  return (
    <View style={[styles.chip, { backgroundColor: s.bg, borderColor: s.border ?? 'transparent', borderWidth: s.border ? 1 : 0 }]}>
      <Text style={[styles.label, { color: s.color }]}>{s.label}</Text>
    </View>
  );
}

export function phaseToChipKind(phase: 'near' | 'in_zone' | 'at_entry'): ChipKind {
  return phase;
}

function createStyles(_colors: Colors) {
  return StyleSheet.create({
    chip: {
      paddingHorizontal: 5,
      paddingVertical: 2,
      borderRadius: 3,
      alignSelf: 'flex-start',
    },
    label: {
      fontFamily: fonts.monoBold,
      fontSize: 9.5,
      letterSpacing: 1.2,
    },
  });
}
