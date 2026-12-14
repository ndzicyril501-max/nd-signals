import { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { fmtPrice, liveDistancePct, pctFromEntry, relativeTime, SignalListItem } from '../types/signal';
import { Colors, fonts, radius, useTheme, withAlpha } from '../theme';
import PhaseChip from './PhaseChip';
import ScoreBadge from './ScoreBadge';
import StageMeter from './StageMeter';

// Phone layout of one table row: same fields, stacked.
export default function SignalCard({ s, onPress, selected }: { s: SignalListItem; onPress: () => void; selected?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const closed = s.status !== 'active';

  return (
    <TouchableOpacity
      style={[styles.card, s.phase === 'at_entry' && !closed && styles.cardHot, selected && styles.cardSelected]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <View style={styles.top}>
        <PhaseChip kind={s.side} />
        <View style={{ flex: 1 }}>
          <Text style={styles.symbol}>
            {s.symbol} <Text style={styles.tf}>{s.timeframe}</Text>
            {s.taken ? <Text style={styles.taken}>  TAKEN</Text> : null}
          </Text>
          <Text style={styles.sub}>{s.exchange} · USDT Perpetual · {relativeTime(s.created_at)}</Text>
        </View>
        <ScoreBadge score={s.score} />
      </View>

      <View style={styles.stageRow}>
        <StageMeter side={s.side} stage={s.phase} distancePct={liveDistancePct(s)} closed={closed} />
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.price}>{fmtPrice(s.last_price)}</Text>
          <Text style={styles.sub}>R:R {s.rr.toFixed(2)}</Text>
        </View>
      </View>

      <View style={styles.grid}>
        <View style={styles.cell}>
          <Text style={styles.key}>ENTRY</Text>
          <Text style={styles.val}>{fmtPrice(s.entry)}</Text>
          <Text style={styles.sub}>{fmtPrice(s.zone_low)}–{fmtPrice(s.zone_high)}</Text>
        </View>
        <View style={styles.cell}>
          <Text style={styles.key}>STOP</Text>
          <Text style={[styles.val, { color: colors.danger }]}>{fmtPrice(s.sl)}</Text>
          <Text style={styles.sub}>{pctFromEntry(s.entry, s.sl).toFixed(2)}%</Text>
        </View>
        <View style={styles.cell}>
          <Text style={styles.key}>TARGETS</Text>
          {([['TP1', s.tp1], ['TP2', s.tp2], ['TP3', s.tp3]] as const).map(([k, v]) => (
            <Text key={k} style={styles.tp}>
              <Text style={styles.key}>{k} </Text>
              <Text style={{ color: colors.success }}>{fmtPrice(v)}</Text>
            </Text>
          ))}
        </View>
      </View>
    </TouchableOpacity>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    card: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      padding: 13,
      gap: 11,
    },
    cardHot: { borderColor: withAlpha(colors.accent, 0.45), backgroundColor: colors.surfaceElevated },
    cardSelected: { borderColor: colors.accent, borderWidth: 2 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    symbol: { fontFamily: fonts.monoBold, fontSize: 15, color: colors.textPrimary },
    tf: { fontFamily: fonts.monoRegular, fontSize: 11, color: colors.textTertiary },
    taken: { fontFamily: fonts.monoBold, fontSize: 9.5, color: colors.accent, letterSpacing: 1 },
    sub: { fontFamily: fonts.sans, fontSize: 11, color: colors.textTertiary, marginTop: 2 },
    stageRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    price: { fontFamily: fonts.monoBold, fontSize: 14, color: colors.textPrimary },
    grid: {
      flexDirection: 'row',
      gap: 10,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: withAlpha(colors.border, 0.7),
    },
    cell: { flex: 1 },
    key: { fontFamily: fonts.monoRegular, fontSize: 9.5, letterSpacing: 1, color: colors.textQuaternary },
    val: { fontFamily: fonts.monoBold, fontSize: 13, color: colors.textPrimary, marginTop: 3 },
    tp: { fontFamily: fonts.mono, fontSize: 12, marginTop: 2 },
  });
}
