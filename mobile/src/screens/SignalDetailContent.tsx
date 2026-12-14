import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInterval, useSignalDetail } from '../api/hooks';
import { setSignalOutcome, setSignalTaken } from '../api/client';
import { fmtPrice, Outcome, SignalDetail } from '../types/signal';
import PhaseChip from '../components/PhaseChip';
import PositionGauge from '../components/PositionGauge';
import { setSelectedSignalId } from '../state/navStore';
import { Colors, fonts, radius, spacing, useTheme, withAlpha } from '../theme';

interface Props {
  signalId: number;
  // Provided by the mobile stack route (renders a back arrow); omitted when
  // embedded as a split-view detail pane on web, where there's nothing to
  // navigate "back" from.
  onBack?: () => void;
}

function tradingViewLink(symbol: string): string {
  return `https://www.tradingview.com/chart/?symbol=BYBIT:${symbol}.P`;
}

const LABELS: Record<string, string> = {
  impulsive_move: 'Impulsive Move',
  top_gainer: 'Top Gainer',
  top_loser: 'Top Loser',
};

function statusText(s: SignalDetail): { text: string; tone: 'active' | 'win' | 'loss' } {
  const by = s.outcome_by === 'user' ? ' (recorded by you)' : '';
  if (s.status === 'hit_sl') return { text: `Stopped out @ ${s.closed_price}${by}`, tone: 'loss' };
  if (s.status !== 'active') {
    return { text: `${s.status.replace('hit_', '').toUpperCase()} hit @ ${s.closed_price}${by}`, tone: 'win' };
  }
  // Stage as of the last scan that saw this setup (stages only move forward).
  if (s.at_entry) return { text: 'Stage: AT FIB ENTRY — price reached the 50% entry', tone: 'active' };
  if (s.in_zone) return { text: 'Stage: IN ZONE — price is inside the order block', tone: 'active' };
  const dir = s.side === 'sell' ? 'below the zone — waiting for the rally into it' : 'above the zone — waiting for the dip into it';
  return { text: `Stage: NEAR ZONE — ${s.distance_pct.toFixed(1)}% ${dir}`, tone: 'active' };
}

function pctFrom(entry: number, level: number): string {
  const p = ((level - entry) / entry) * 100;
  return `${p >= 0 ? '+' : ''}${p.toFixed(2)}%`;
}

const OUTCOMES: { key: Outcome; label: string }[] = [
  { key: 'tp1', label: 'TP1' },
  { key: 'tp2', label: 'TP2' },
  { key: 'tp3', label: 'TP3' },
  { key: 'sl', label: 'SL' },
];

function TradeManagement({ s, onChanged }: { s: SignalDetail; onChanged: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const current = s.status === 'active' ? null : (s.status.replace('hit_', '') as Outcome);

  const run = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    fn()
      .then(onChanged)
      .catch((e) => setErr(String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={[styles.takenButton, s.taken && styles.takenButtonOn]}
        disabled={busy}
        onPress={() => run(() => setSignalTaken(s.id, !s.taken))}
        activeOpacity={0.7}
      >
        <Text style={[styles.takenButtonText, s.taken && styles.takenButtonTextOn]}>
          {s.taken ? '✓ TAKEN — tap to unmark' : 'MARK AS TAKEN'}
        </Text>
      </TouchableOpacity>

      <Text style={styles.mgmtLabel}>RECORD OUTCOME</Text>
      <View style={styles.outcomeRow}>
        {OUTCOMES.map((o) => {
          const selected = current === o.key;
          const tint = o.key === 'sl' ? colors.danger : colors.accent;
          return (
            <TouchableOpacity
              key={o.key}
              disabled={busy}
              style={[styles.outcomeButton, { borderColor: selected ? tint : colors.border }, selected && { backgroundColor: withAlpha(tint, 0.15) }]}
              onPress={() => run(() => setSignalOutcome(s.id, o.key))}
              activeOpacity={0.7}
            >
              <Text style={[styles.outcomeButtonText, { color: selected ? tint : colors.textSecondary }]}>{o.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {current && (
        <TouchableOpacity disabled={busy} onPress={() => run(() => setSignalOutcome(s.id, null))}>
          <Text style={styles.reopenText}>Clear outcome and re-open</Text>
        </TouchableOpacity>
      )}
      {busy && <ActivityIndicator color={colors.accent} style={{ marginTop: 8 }} />}
      {err && <Text style={[styles.error, { marginTop: 8 }]}>{err}</Text>}
    </View>
  );
}

// The scanner bakes the point value into the flag's own name, e.g.
// "price at zone (+2)" -- split it back out for display instead of
// dropping that information on the floor.
function splitFlagLabel(name: string): { label: string; pts: string | null } {
  const m = /^(.*)\s\((\+\d+)\)$/.exec(name);
  return m ? { label: m[1], pts: m[2] } : { label: name, pts: null };
}

function Row({ label, value }: { label: string; value: string | number }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.dataRow}>
      <Text style={styles.dataLabel}>{label}</Text>
      <Text style={styles.dataValue} numberOfLines={2}>{value}</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export default function SignalDetailContent({ signalId, onBack }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { data: s, loading, error, refetch, poll } = useSignalDetail(signalId);
  // Stage and live price keep updating while the detail is open.
  useInterval(poll, 20_000);
  const insets = useSafeAreaInsets();
  const notFound = error != null && /\b404\b/.test(error);

  // A selected id can go stale on its own (e.g. a push notification's
  // ?signal=<id> link opened after the backend's DB was reset -- Render's
  // free tier disk is ephemeral, so ids restart on every redeploy). On the
  // web split view there's no "back" to fall back on, so drop the dead
  // selection and let the empty-state placeholder take over instead of
  // pinning the pane to a permanent error.
  useEffect(() => {
    if (notFound && !onBack) setSelectedSignalId(null);
  }, [notFound, onBack]);

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
        {onBack && (
          <TouchableOpacity style={styles.backButton} onPress={onBack} activeOpacity={0.7}>
            <Text style={styles.backButtonText}>←</Text>
          </TouchableOpacity>
        )}
        {s && (
          <>
            <View style={{ flex: 1 }}>
              <View style={styles.headerTitleRow}>
                <Text style={styles.headerSymbol}>{s.symbol}</Text>
                <PhaseChip kind={s.side} />
                <PhaseChip kind={s.phase} />
                {s.taken && <PhaseChip kind="taken" />}
              </View>
              <Text style={styles.headerMeta}>
                {s.exchange} · {s.timeframe} · {LABELS[s.label] ?? s.label} · #{s.id}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.headerScore}>{s.score}</Text>
              <Text style={styles.headerScoreLabel}>SCORE/10</Text>
            </View>
          </>
        )}
      </View>

      {loading && !s && (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} />
        </View>
      )}
      {error && !loading && !notFound && (
        <View style={styles.centered}>
          <Text style={styles.error}>{error}</Text>
        </View>
      )}
      {notFound && !loading && onBack && (
        <View style={styles.centered}>
          <Text style={styles.error}>This signal is no longer available.</Text>
        </View>
      )}

      {s && (
        <ScrollView style={styles.body} contentContainerStyle={styles.content}>
          {(() => {
            const { text, tone } = statusText(s);
            return (
              <View style={[styles.statusBanner, tone !== 'active' && { borderColor: tone === 'win' ? colors.accent : colors.danger }]}>
                <View style={[styles.statusDot, { backgroundColor: tone === 'loss' ? colors.danger : colors.accent }]} />
                <Text style={styles.statusText}>{text}</Text>
              </View>
            );
          })()}

          <Text style={styles.sectionTitle}>POSITION GAUGE</Text>
          <View style={styles.railCard}>
            <PositionGauge
              variant="detailed"
              sl={s.sl}
              entry={s.entry}
              tp1={s.tp1}
              tp2={s.tp2}
              tp3={s.tp3}
              currentPrice={s.last_price ?? s.price_at_scan}
            />
          </View>

          <Section title="TRADE PLAN">
            <View style={styles.card}>
              <Row label="Side" value={s.side === 'buy' ? 'BUY (long)' : 'SELL (short)'} />
              <Row label="Zone (OB)" value={`${fmtPrice(s.zone_low)} – ${fmtPrice(s.zone_high)}`} />
              <Row label="Entry" value={`${fmtPrice(s.entry)} (${s.entry_method})`} />
              <Row label="Stop Loss" value={`${fmtPrice(s.sl)} (${pctFrom(s.entry, s.sl)})`} />
              <Row label="TP1" value={`${fmtPrice(s.tp1)} (${pctFrom(s.entry, s.tp1)})`} />
              <Row label="TP2" value={`${fmtPrice(s.tp2)} (${pctFrom(s.entry, s.tp2)})`} />
              <Row label="TP3" value={`${fmtPrice(s.tp3)} (${pctFrom(s.entry, s.tp3)})`} />
              <Row label="R:R (to TP3)" value={`${s.rr}:1 (risk ${fmtPrice(s.risk)})`} />
            </View>
          </Section>

          <Section title="TRADE MANAGEMENT">
            <TradeManagement s={s} onChanged={refetch} />
          </Section>

          <Section title="MARKET CONTEXT">
            <View style={styles.card}>
              <Row label="24h Change" value={`${s.pct24h >= 0 ? '+' : ''}${s.pct24h.toFixed(1)}%`} />
              <Row label="24h Range" value={`${s.move24h.toFixed(1)}%`} />
              <Row label="24h Volume" value={`$${Math.round(s.vol24h).toLocaleString()}`} />
              <Row label="Funding" value={`${(s.funding_rate * 100).toFixed(4)}%`} />
              <Row label="Trend" value={s.trend === 1 ? 'Bullish' : s.trend === -1 ? 'Bearish' : 'None yet'} />
              <Row label="Price at publish" value={s.price_at_scan} />
            </View>
          </Section>

          <Section title="CONFLUENCES">
            <View style={styles.card}>
              {Object.entries(s.flags).map(([name, earned]) => {
                const { label, pts } = splitFlagLabel(name);
                return (
                  <View key={name} style={styles.flagRow}>
                    <Text style={[styles.flagMark, { color: earned ? colors.accent : colors.textQuaternary }]}>
                      {earned ? '✓' : '—'}
                    </Text>
                    <Text style={[styles.flagLabel, { color: earned ? colors.iconGray : colors.textTertiary }]}>{label}</Text>
                    {pts && <Text style={styles.flagPts}>{pts}</Text>}
                  </View>
                );
              })}
            </View>
          </Section>

          <Section title="FIB LADDER — INSIDE THE OB">
            <View style={styles.card}>
              {Object.entries(s.fib_levels)
                .sort((a, b) => Number(a[0]) - Number(b[0]))
                .map(([ratio, price]) => (
                  <View key={ratio} style={styles.fibRow}>
                    <Text style={styles.fibRatio}>{Number(ratio).toFixed(3)}</Text>
                    <View style={styles.fibTrack}>
                      <View style={[styles.fibFill, { width: `${Number(ratio) * 100}%` }]} />
                    </View>
                    <Text style={styles.fibPrice}>{price}</Text>
                  </View>
                ))}
            </View>
          </Section>

          <TouchableOpacity style={styles.chartButton} onPress={() => Linking.openURL(tradingViewLink(s.symbol))}>
            <Text style={styles.chartButtonText}>Open on TradingView</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    error: { color: colors.danger },

    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: spacing.md,
      paddingTop: 14,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.headerBg,
    },
    backButton: {
      width: 30, height: 30, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border,
      alignItems: 'center', justifyContent: 'center',
    },
    backButtonText: { color: colors.accent, fontSize: 15 },
    headerTitleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    headerSymbol: { fontFamily: fonts.monoBold, fontSize: 19, letterSpacing: -0.4, color: colors.textPrimary },
    headerMeta: { fontFamily: fonts.monoRegular, fontSize: 10.5, letterSpacing: 1, color: colors.textQuaternary, marginTop: 3 },
    headerScore: { fontFamily: fonts.monoBold, fontSize: 17, color: colors.accent },
    headerScoreLabel: { fontFamily: fonts.monoRegular, fontSize: 9, letterSpacing: 1, color: colors.textQuaternary },

    body: { flex: 1 },
    content: { padding: spacing.md, paddingBottom: spacing.xl },

    statusBanner: {
      flexDirection: 'row', alignItems: 'center', gap: 8,
      padding: 11, borderRadius: radius.sm, marginBottom: spacing.md,
      backgroundColor: withAlpha(colors.accent, 0.09), borderWidth: 1, borderColor: withAlpha(colors.accent, 0.3),
    },
    statusDot: { width: 6, height: 6, borderRadius: 3 },
    statusText: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 12.5, color: colors.accentBright },

    sectionTitle: { fontFamily: fonts.monoBold, fontSize: 10, letterSpacing: 2, color: colors.accent, marginBottom: 10 },
    section: { marginBottom: spacing.lg },
    railCard: {
      borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface,
      paddingHorizontal: 14, paddingBottom: 14, paddingTop: 28, marginBottom: spacing.lg,
    },
    card: {
      borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface,
      paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    },
    dataRow: { flexDirection: 'row', paddingVertical: 5, gap: spacing.sm },
    dataLabel: { flexShrink: 0, maxWidth: '42%', fontFamily: fonts.sans, color: colors.textSecondary, fontSize: 13 },
    dataValue: { flex: 1, fontFamily: fonts.mono, fontSize: 12.5, color: colors.textPrimary, textAlign: 'right' },

    flagRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
    flagMark: { fontFamily: fonts.monoBold, fontSize: 12, width: 12 },
    flagLabel: { flex: 1, fontFamily: fonts.sans, fontSize: 12.5 },
    flagPts: { fontFamily: fonts.mono, fontSize: 11, color: colors.textQuaternary },

    fibRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
    fibRatio: { width: 44, fontFamily: fonts.monoRegular, fontSize: 11, color: colors.textQuaternary },
    fibTrack: { flex: 1, height: 2, backgroundColor: colors.border, overflow: 'hidden' },
    fibFill: { height: '100%', backgroundColor: withAlpha(colors.accent, 0.35) },
    fibPrice: { fontFamily: fonts.monoRegular, fontSize: 11.5, color: colors.textPrimary },

    takenButton: {
      borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm,
      paddingVertical: 10, alignItems: 'center', marginVertical: 6,
    },
    takenButtonOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.12) },
    takenButtonText: { fontFamily: fonts.monoBold, fontSize: 11, letterSpacing: 1, color: colors.textSecondary },
    takenButtonTextOn: { color: colors.accent },
    mgmtLabel: { fontFamily: fonts.monoRegular, fontSize: 9.5, letterSpacing: 1.5, color: colors.textQuaternary, marginTop: 10, marginBottom: 6 },
    outcomeRow: { flexDirection: 'row', gap: 6 },
    outcomeButton: { flex: 1, borderWidth: 1, borderRadius: radius.sm, paddingVertical: 9, alignItems: 'center' },
    outcomeButtonText: { fontFamily: fonts.monoBold, fontSize: 11.5, letterSpacing: 1 },
    reopenText: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.textTertiary, textAlign: 'center', marginTop: 10, marginBottom: 4 },

    chartButton: {
      borderWidth: 1, borderColor: colors.accent, borderRadius: radius.md,
      paddingVertical: 12, alignItems: 'center', marginTop: spacing.sm,
    },
    chartButtonText: { fontFamily: fonts.sansMedium, color: colors.accent, fontSize: 12.5 },
  });
}
