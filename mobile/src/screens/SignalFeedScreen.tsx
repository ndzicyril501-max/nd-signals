import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInterval, useSignals, useStatsSummary, usePerformance } from '../api/hooks';
import { relativeTime, Side, SignalListItem, Stage, STAGE_LABEL } from '../types/signal';
import { ClosedLogEntry } from '../types/stats';
import Dropdown from '../components/Dropdown';
import SignalCard from '../components/SignalCard';
import SignalsTable from '../components/SignalsTable';
import StatCard from '../components/StatCard';
import ScanCountdown from '../components/ScanCountdown';
import { Colors, fonts, radius, spacing, useTheme, withAlpha } from '../theme';

type Tab = 'active' | 'done';
type SideFilter = 'all' | Side;
type TfFilter = 'all' | '1H' | '4H' | '1D';
type StageFilter = 'all' | Stage;

interface Props {
  onSelectSignal: (signalId: number) => void;
  // Web only: which row (if any) is open in the detail drawer.
  selectedSignalId?: number | null;
  // Web only: the detail view, shown as a drawer over the right side of the
  // table (mobile navigates to a full-screen detail route instead).
  detailPane?: ReactNode;
}

// Mirrors backend/app/config.py's MIN_ALERT_SCORE: only 9 and 10 out of 10
// setups are ever published as signals.
const MIN_SCORE = 9;
// The backend re-reads live exchange prices (and advances stages) at most
// every 15 s, so polling faster than this gains nothing.
const POLL_MS = 20_000;
const WIDE_BREAKPOINT = 980;

// useFocusEffect requires a NavigationContainer ancestor -- true on mobile
// (this screen sits inside RootNavigator's Tab/Stack navigators there), but
// NOT on web, where WebAppShell renders this component directly, bypassing
// react-navigation entirely (see src/web/WebAppShell.tsx). Platform.OS is a
// build-time constant for the lifetime of the app, so branching which hook
// runs here doesn't violate rules-of-hooks (the same branch executes on
// every render for a given platform).
function useRefreshOnFocus(callback: () => void) {
  if (Platform.OS === 'web') {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(callback, []);
  } else {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useFocusEffect(useCallback(callback, []));
  }
}

function Header({ activeCount }: { activeCount: number }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { data: stats } = useStatsSummary();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.headerRow}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>ND</Text>
        </View>
        <View style={styles.headerTitleBlock}>
          <Text style={styles.headerTitle} numberOfLines={1} adjustsFontSizeToFit>NDGROUP TRADING DESK</Text>
          <Text style={styles.headerSubtitle}>SMC SWING ORDER BLOCKS · BUY & SELL</Text>
        </View>
        <ScanCountdown />
      </View>
      <View style={styles.statsRow}>
        <StatCard value={String(stats?.active_count ?? activeCount)} label="ACTIVE" />
        <StatCard value={stats ? stats.avg_score.toFixed(1) : '—'} label="AVG SCORE" accent />
        <StatCard value={stats ? stats.win_rate_pct.toFixed(1) : '—'} unit="%" label="WIN RATE" />
        <StatCard
          value={stats ? `${stats.net_r >= 0 ? '+' : ''}${stats.net_r.toFixed(1)}` : '—'}
          unit="R"
          label="NET"
          accent
        />
      </View>
    </View>
  );
}

function TabSwitcher({ tab, onChange, activeCount, doneCount }: { tab: Tab; onChange: (t: Tab) => void; activeCount: number; doneCount: number }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.tabRow}>
      {([
        { key: 'active' as Tab, label: 'ACTIVE TRADES', count: activeCount },
        { key: 'done' as Tab, label: 'DONE TRADES', count: doneCount },
      ]).map((t) => {
        const selected = t.key === tab;
        return (
          <TouchableOpacity
            key={t.key}
            style={[styles.tabButton, selected && styles.tabButtonSelected]}
            onPress={() => onChange(t.key)}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabLabel, selected && styles.tabLabelSelected]}>{t.label}</Text>
            <View style={[styles.tabCount, selected && styles.tabCountSelected]}>
              <Text style={[styles.tabCountText, selected && styles.tabCountTextSelected]}>{t.count}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

interface Filters {
  tf: TfFilter;
  side: SideFilter;
  stage: StageFilter;
}

function FilterBar({ value, onChange, showStage }: { value: Filters; onChange: (f: Filters) => void; showStage: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.filterRow}>
      <Dropdown<TfFilter>
        value={value.tf}
        onChange={(tf) => onChange({ ...value, tf })}
        options={[
          { value: 'all', label: 'All timeframes' },
          { value: '1H', label: '1H' },
          { value: '4H', label: '4H' },
          { value: '1D', label: '1D' },
        ]}
      />
      {/* Only one exchange is scanned today; shown so the filter set is complete. */}
      <Dropdown<'bybit'> value="bybit" onChange={() => {}} options={[{ value: 'bybit', label: 'Bybit' }]} disabled />
      <Dropdown<SideFilter>
        value={value.side}
        onChange={(side) => onChange({ ...value, side })}
        options={[
          { value: 'all', label: 'Buy & Sell' },
          { value: 'buy', label: 'Buy' },
          { value: 'sell', label: 'Sell' },
        ]}
      />
      {showStage && (
        <Dropdown<StageFilter>
          value={value.stage}
          onChange={(stage) => onChange({ ...value, stage })}
          options={[
            { value: 'all', label: 'All stages' },
            { value: 'near', label: STAGE_LABEL.near },
            { value: 'in_zone', label: STAGE_LABEL.in_zone },
            { value: 'at_entry', label: STAGE_LABEL.at_entry },
          ]}
        />
      )}
    </View>
  );
}

// Footer strip: when live prices/stages were last pulled from the exchange.
function LiveBar({ rows, error }: { rows: SignalListItem[]; error: string | null }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [, force] = useState(0);
  useInterval(() => force((n) => n + 1), 5_000);
  const latest = rows.reduce<string | null>(
    (acc, r) => (r.last_checked_at && (!acc || r.last_checked_at > acc) ? r.last_checked_at : acc),
    null,
  );
  const ok = !error;
  return (
    <View style={styles.liveBar}>
      <View style={[styles.liveDot, { backgroundColor: ok ? colors.success : colors.danger }]} />
      <Text style={styles.liveText}>
        {ok ? 'Live' : 'Connection problem'} · Bybit USDT perpetuals
        {latest ? ` · prices updated ${relativeTime(latest)}` : ''} · stages advance near zone → in zone → at fib entry
      </Text>
    </View>
  );
}

function DoneSummary() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { data: perf } = usePerformance();
  if (!perf) return null;
  const winPct = perf.win_rate_pct;
  return (
    <View style={styles.recordCard}>
      <View style={styles.recordHeaderRow}>
        <Text style={styles.sectionKicker}>RECORD</Text>
        <Text style={styles.recordSub}>{perf.win_count + perf.loss_count} CLOSED</Text>
      </View>
      <View style={styles.recordMainRow}>
        <View>
          <Text style={styles.recordBig}>
            <Text style={{ color: colors.accent }}>{perf.win_count}</Text>
            <Text style={{ color: colors.textQuaternary, fontSize: 19 }}> – </Text>
            <Text style={{ color: colors.danger }}>{perf.loss_count}</Text>
          </Text>
          <Text style={styles.recordCaption}>WIN / LOSS</Text>
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[styles.recordBig, { color: colors.textPrimary }]}>
            {perf.net_r >= 0 ? '+' : ''}{perf.net_r.toFixed(1)}
            <Text style={{ fontSize: 14, color: colors.accentMuted }}>R</Text>
          </Text>
          <Text style={styles.recordCaption}>NET RETURN</Text>
        </View>
      </View>
      <View style={styles.recordBar}>
        <View style={[styles.recordBarWin, { width: `${winPct}%` }]} />
        <View style={styles.recordBarLoss} />
      </View>
      <View style={styles.recordFootRow}>
        <Text style={styles.recordFoot}>{winPct.toFixed(1)}% win rate</Text>
        <Text style={styles.recordFoot}>avg win {perf.avg_win_r >= 0 ? '+' : ''}{perf.avg_win_r.toFixed(2)}R · avg loss {perf.avg_loss_r.toFixed(2)}R</Text>
      </View>
    </View>
  );
}

function ClosedRow({ item, onPress, selected }: { item: ClosedLogEntry; onPress: () => void; selected?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const color = item.outcome === 'SL' ? colors.danger : colors.accent;
  return (
    <TouchableOpacity style={[styles.closedRow, selected && styles.closedRowSelected]} activeOpacity={0.7} onPress={onPress}>
      <View style={[styles.closedBar, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <Text style={styles.closedSymbol}>
          {item.symbol} <Text style={{ color: item.side === 'buy' ? colors.accent : colors.danger }}>{item.side === 'buy' ? 'BUY' : 'SELL'}</Text>
          {item.taken ? <Text style={styles.closedTaken}> · TAKEN</Text> : null}
        </Text>
        <Text style={styles.closedMeta}>
          {item.timeframe} · CLOSED {item.closed_price} · {relativeTime(item.closed_at)}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[styles.closedR, { color }]}>{item.r >= 0 ? '+' : ''}{item.r}R</Text>
        <Text style={styles.closedOutcome}>{item.outcome === 'SL' ? 'STOPPED' : `${item.outcome} HIT`}{item.outcome_by === 'user' ? ' · MANUAL' : ''}</Text>
      </View>
    </TouchableOpacity>
  );
}

export default function SignalFeedScreen({ onSelectSignal, selectedSignalId, detailPane }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [tab, setTab] = useState<Tab>('active');
  const [filters, setFilters] = useState<Filters>({ tf: 'all', side: 'all', stage: 'all' });
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_BREAKPOINT;
  const side = filters.side === 'all' ? undefined : filters.side;
  const { data: activeData, loading, error, refetch, poll } = useSignals({ active: true, minScore: MIN_SCORE, side });
  const { data: doneData, refetch: refetchDone, poll: pollDone } = useSignals({ active: false, minScore: MIN_SCORE, side });
  const { data: perf, refetch: refetchPerf, poll: pollPerf } = usePerformance();
  const closedLog = (perf?.closed_log ?? []).filter(
    (e) => (!side || e.side === side) && (filters.tf === 'all' || e.timeframe === filters.tf),
  );

  useRefreshOnFocus(() => {
    refetch();
    refetchDone();
    refetchPerf();
  });

  // Keep stages and prices moving without a manual refresh; each read makes
  // the backend re-check live exchange prices (throttled server-side).
  useInterval(() => {
    poll();
    pollDone();
    pollPerf();
  }, POLL_MS);

  const activeRows = (activeData ?? []).filter(
    (s) => (filters.tf === 'all' || s.timeframe === filters.tf) && (filters.stage === 'all' || s.phase === filters.stage),
  );
  const activeCount = activeData?.length ?? 0;
  const doneCount = doneData?.length ?? 0;
  const emptyText = activeCount === 0
    ? 'No active signals yet. The scanner checks every 5 minutes.'
    : 'No signals match these filters.';

  const list = tab === 'active' ? (
    wide ? (
      <SignalsTable rows={activeRows} onSelect={onSelectSignal} selectedId={selectedSignalId} empty={emptyText} />
    ) : (
      <FlatList
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={activeRows}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <SignalCard s={item} selected={item.id === selectedSignalId} onPress={() => onSelectSignal(item.id)} />
        )}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refetch} tintColor={colors.accent} colors={[colors.accent]} />}
        ListEmptyComponent={!loading ? <Text style={styles.empty}>{emptyText}</Text> : null}
      />
    )
  ) : (
    <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
      <DoneSummary />
      {closedLog.length > 0 && (
        <View style={styles.closedLogCard}>
          <Text style={[styles.sectionKicker, { marginBottom: spacing.sm }]}>CLOSED LOG</Text>
          {closedLog.map((item) => (
            <ClosedRow key={item.id} item={item} selected={item.id === selectedSignalId} onPress={() => onSelectSignal(item.id)} />
          ))}
        </View>
      )}
      {closedLog.length === 0 && <Text style={styles.empty}>No closed trades yet.</Text>}
    </ScrollView>
  );

  return (
    <View style={styles.container}>
      <Header activeCount={activeCount} />
      <TabSwitcher tab={tab} onChange={setTab} activeCount={activeCount} doneCount={doneCount} />
      <FilterBar value={filters} onChange={setFilters} showStage={tab === 'active'} />

      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.body}>
        {list}
        {detailPane && (
          <View style={[styles.drawer, { width: wide ? Math.min(500, width * 0.42) : '100%' }]}>{detailPane}</View>
        )}
      </View>

      <LiveBar rows={activeData ?? []} error={error} />
    </View>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    list: { flex: 1 },
    listContent: { padding: spacing.md },

    body: { flex: 1, position: 'relative' },
    drawer: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      borderLeftWidth: 1,
      borderLeftColor: colors.border,
      backgroundColor: colors.background,
      shadowColor: '#000',
      shadowOpacity: 0.4,
      shadowRadius: 24,
      elevation: 12,
    },

    filterRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },

    liveBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.headerBg,
    },
    liveDot: { width: 7, height: 7, borderRadius: 4 },
    liveText: { flex: 1, fontFamily: fonts.monoRegular, fontSize: 10, color: colors.textTertiary },

    header: { backgroundColor: colors.headerBg, borderBottomWidth: 1, borderBottomColor: colors.border, paddingTop: spacing.md },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.md },
    brandMark: { width: 26, height: 26, borderWidth: 1.6, borderColor: colors.accent, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
    brandMarkText: { fontFamily: fonts.monoBold, fontSize: 10, color: colors.accent },
    headerTitleBlock: { flex: 1 },
    headerTitle: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, letterSpacing: 1, color: colors.textPrimary },
    headerSubtitle: { fontFamily: fonts.monoRegular, fontSize: 9, letterSpacing: 1.5, color: colors.textQuaternary, marginTop: 1 },
    statsRow: { flexDirection: 'row', marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },

    tabRow: { flexDirection: 'row', gap: 1, paddingHorizontal: spacing.md, paddingTop: spacing.sm, backgroundColor: colors.background },
    tabButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 9,
      borderTopLeftRadius: radius.sm,
      borderTopRightRadius: radius.sm,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    tabButtonSelected: { backgroundColor: colors.surface, borderColor: colors.border, borderBottomColor: colors.surface },
    tabLabel: { fontFamily: fonts.monoBold, fontSize: 10.5, letterSpacing: 1, color: colors.textQuaternary },
    tabLabelSelected: { color: colors.accent },
    tabCount: { backgroundColor: colors.surfaceElevated, borderRadius: 9, paddingHorizontal: 5, paddingVertical: 1 },
    tabCountSelected: { backgroundColor: colors.accent },
    tabCountText: { fontFamily: fonts.monoBold, fontSize: 9, color: colors.textTertiary },
    tabCountTextSelected: { color: colors.background },

    error: { color: colors.danger, padding: spacing.md },
    empty: { textAlign: 'center', color: colors.textSecondary, paddingVertical: spacing.xl },

    recordCard: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceElevated,
      padding: 15,
      marginBottom: spacing.md,
    },
    recordHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 13 },
    sectionKicker: { fontFamily: fonts.monoBold, fontSize: 10, letterSpacing: 2, color: colors.accent },
    recordSub: { fontFamily: fonts.monoRegular, fontSize: 9.5, color: colors.textQuaternary },
    recordMainRow: { flexDirection: 'row', alignItems: 'baseline', gap: 14, marginBottom: 12 },
    recordBig: { fontFamily: fonts.monoBold, fontSize: 30, letterSpacing: -1 },
    recordCaption: { fontFamily: fonts.monoRegular, fontSize: 9, letterSpacing: 1.5, color: colors.textQuaternary, marginTop: 5 },
    recordBar: { flexDirection: 'row', height: 7, borderRadius: 4, overflow: 'hidden', gap: 1, marginBottom: 7 },
    recordBarWin: { backgroundColor: colors.accent },
    recordBarLoss: { flex: 1, backgroundColor: colors.danger, opacity: 0.65 },
    recordFootRow: { flexDirection: 'row', justifyContent: 'space-between' },
    recordFoot: { fontFamily: fonts.monoRegular, fontSize: 9.5, color: colors.textTertiary },

    closedLogCard: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      padding: spacing.sm,
      paddingTop: spacing.md,
    },
    closedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingVertical: 11,
      paddingHorizontal: 4,
      borderBottomWidth: 1,
      borderBottomColor: withAlpha(colors.border, 0.6),
    },
    closedRowSelected: {
      backgroundColor: colors.surfaceElevated,
    },
    closedBar: { width: 3, height: 26, borderRadius: 2 },
    closedSymbol: { fontFamily: fonts.monoBold, fontSize: 12.5, color: colors.textPrimary },
    closedMeta: { fontFamily: fonts.monoRegular, fontSize: 9.5, letterSpacing: 0.5, color: colors.textQuaternary, marginTop: 2 },
    closedR: { fontFamily: fonts.monoBold, fontSize: 12.5 },
    closedTaken: { fontFamily: fonts.monoRegular, fontSize: 9.5, color: colors.textTertiary },
    closedOutcome: { fontFamily: fonts.monoRegular, fontSize: 9, letterSpacing: 1, color: colors.textQuaternary, marginTop: 2 },
  });
}
