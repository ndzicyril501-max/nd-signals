import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { fmtPrice, liveDistancePct, pctFromEntry, relativeTime, SignalListItem } from '../types/signal';
import { Colors, fonts, radius, useTheme, withAlpha } from '../theme';
import PhaseChip from './PhaseChip';
import ScoreBadge from './ScoreBadge';
import StageMeter from './StageMeter';

// Column widths -- the table scrolls horizontally when the window is
// narrower than their sum rather than squashing the numbers.
const COL = {
  published: 92,
  signal: 210,
  instrument: 200,
  tf: 56,
  price: 104,
  score: 82,
  rr: 64,
  entry: 170,
  stop: 120,
  targets: 230,
};
const TABLE_WIDTH = Object.values(COL).reduce((a, b) => a + b, 0) + 32;

function HeaderCell({ w, label, right }: { w: number; label: string; right?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return <Text style={[styles.headCell, { width: w }, right && styles.right]}>{label}</Text>;
}

function Row({ s, onPress, selected }: { s: SignalListItem; onPress: () => void; selected: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const closed = s.status !== 'active';
  const tpColor = colors.success;

  return (
    <TouchableOpacity
      style={[styles.row, selected && styles.rowSelected, s.phase === 'at_entry' && !closed && styles.rowHot]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <Text style={[styles.cellText, styles.muted, { width: COL.published }]}>{relativeTime(s.created_at)}</Text>

      <View style={[styles.signalCell, { width: COL.signal }]}>
        <PhaseChip kind={s.side} />
        <StageMeter side={s.side} stage={s.phase} distancePct={liveDistancePct(s)} closed={closed} />
      </View>

      <View style={{ width: COL.instrument }}>
        <Text style={styles.symbol}>
          {s.symbol}
          {s.taken ? <Text style={styles.takenTag}>  TAKEN</Text> : null}
        </Text>
        <Text style={styles.sub}>{s.exchange} · USDT Perpetual</Text>
      </View>

      <View style={{ width: COL.tf }}>
        <View style={styles.tfBadge}>
          <Text style={styles.tfText}>{s.timeframe}</Text>
        </View>
      </View>

      <Text style={[styles.cellText, styles.right, { width: COL.price }]}>{fmtPrice(s.last_price)}</Text>

      <View style={[{ width: COL.score }, styles.scoreCell]}>
        <ScoreBadge score={s.score} />
      </View>

      <Text style={[styles.cellText, styles.bold, styles.right, { width: COL.rr }]}>{s.rr.toFixed(2)}</Text>

      <View style={{ width: COL.entry, alignItems: 'flex-end' }}>
        <Text style={[styles.cellText, styles.bold]}>{fmtPrice(s.entry)}</Text>
        <Text style={styles.sub}>
          {fmtPrice(s.zone_low)}–{fmtPrice(s.zone_high)}
        </Text>
      </View>

      <View style={{ width: COL.stop, alignItems: 'flex-end' }}>
        <Text style={[styles.cellText, { color: colors.danger }]}>{fmtPrice(s.sl)}</Text>
        <Text style={styles.sub}>{pctFromEntry(s.entry, s.sl).toFixed(2)}%</Text>
      </View>

      <View style={[styles.targets, { width: COL.targets }]}>
        {([['TP1', s.tp1], ['TP2', s.tp2], ['TP3', s.tp3]] as const).map(([k, v]) => (
          <Text key={k} style={styles.target}>
            <Text style={styles.tpKey}>{k} </Text>
            <Text style={{ color: tpColor }}>{fmtPrice(v)}</Text>
          </Text>
        ))}
      </View>
    </TouchableOpacity>
  );
}

export default function SignalsTable({
  rows,
  onSelect,
  selectedId,
  empty,
}: {
  rows: SignalListItem[];
  onSelect: (id: number) => void;
  selectedId?: number | null;
  empty: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ minWidth: '100%' }}>
      <View style={{ width: TABLE_WIDTH, flex: 1 }}>
        <View style={styles.headRow}>
          <HeaderCell w={COL.published} label="PUBLISHED" />
          <HeaderCell w={COL.signal} label="SIGNAL" />
          <HeaderCell w={COL.instrument} label="INSTRUMENT" />
          <HeaderCell w={COL.tf} label="TF" />
          <HeaderCell w={COL.price} label="PRICE" right />
          <HeaderCell w={COL.score} label="SCORE" right />
          <HeaderCell w={COL.rr} label="R:R" right />
          <HeaderCell w={COL.entry} label="ENTRY" right />
          <HeaderCell w={COL.stop} label="STOP" right />
          <HeaderCell w={COL.targets} label="   TARGETS" />
        </View>
        <ScrollView style={{ flex: 1 }}>
          {rows.length === 0 ? (
            <Text style={styles.empty}>{empty}</Text>
          ) : (
            rows.map((s) => <Row key={s.id} s={s} selected={s.id === selectedId} onPress={() => onSelect(s.id)} />)
          )}
        </ScrollView>
      </View>
    </ScrollView>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    headRow: {
      flexDirection: 'row',
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headCell: { fontFamily: fonts.monoBold, fontSize: 10, letterSpacing: 1.2, color: colors.textQuaternary },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: withAlpha(colors.border, 0.6),
    },
    rowSelected: { backgroundColor: colors.surfaceElevated },
    rowHot: { backgroundColor: withAlpha(colors.accent, 0.06) },
    right: { textAlign: 'right' },
    cellText: { fontFamily: fonts.mono, fontSize: 13, color: colors.textPrimary },
    bold: { fontFamily: fonts.monoBold },
    muted: { color: colors.textTertiary, fontFamily: fonts.sans },
    signalCell: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    symbol: { fontFamily: fonts.monoBold, fontSize: 13.5, color: colors.textPrimary },
    takenTag: { fontFamily: fonts.monoBold, fontSize: 9.5, color: colors.accent, letterSpacing: 1 },
    sub: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.textTertiary, marginTop: 2 },
    tfBadge: {
      alignSelf: 'flex-start',
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: radius.sm,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
    },
    tfText: { fontFamily: fonts.monoBold, fontSize: 11, color: colors.textSecondary },
    scoreCell: { alignItems: 'flex-end' },
    targets: { flexDirection: 'row', flexWrap: 'wrap', paddingLeft: 24, rowGap: 2 },
    target: { width: '50%', fontFamily: fonts.mono, fontSize: 12.5 },
    tpKey: { fontFamily: fonts.monoRegular, fontSize: 10, color: colors.textTertiary },
    empty: { textAlign: 'center', color: colors.textSecondary, fontFamily: fonts.sans, paddingVertical: 40 },
  });
}
