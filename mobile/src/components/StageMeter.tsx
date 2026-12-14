import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Side, STAGE_LABEL, STAGES, Stage } from '../types/signal';
import { Colors, fonts, useTheme, withAlpha } from '../theme';

// Three-step progress: near zone -> in zone -> at fib entry. Segments fill
// in the side's colour as the signal advances (stages only move forward).
export default function StageMeter({
  side,
  stage,
  distancePct,
  closed,
}: {
  side: Side;
  stage: Stage;
  distancePct?: number | null;
  closed?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const step = STAGES.indexOf(stage);
  const fill = side === 'sell' ? colors.danger : colors.success;
  const labelColor = stage === 'near' ? colors.warning : stage === 'at_entry' ? fill : colors.textPrimary;

  return (
    <View>
      <View style={styles.track}>
        {STAGES.map((st, i) => (
          <View
            key={st}
            style={[styles.seg, { backgroundColor: i <= step ? (closed ? withAlpha(fill, 0.45) : fill) : colors.border }]}
          />
        ))}
      </View>
      <Text style={styles.label} numberOfLines={1}>
        <Text style={{ color: labelColor }}>{STAGE_LABEL[stage]}</Text>
        {stage === 'near' && distancePct != null && distancePct > 0 ? (
          <Text style={styles.dist}> · {distancePct.toFixed(1)}%</Text>
        ) : null}
      </Text>
    </View>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    track: { flexDirection: 'row', gap: 3, marginBottom: 4 },
    seg: { width: 24, height: 4, borderRadius: 2 },
    label: { fontFamily: fonts.sans, fontSize: 12.5 },
    dist: { color: colors.textTertiary, fontFamily: fonts.mono, fontSize: 11.5 },
  });
}
