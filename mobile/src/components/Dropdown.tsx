import { useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Colors, fonts, radius, useTheme, withAlpha } from '../theme';

export interface DropdownOption<T extends string> {
  value: T;
  label: string;
}

// A select box. The menu opens in a transparent Modal anchored under the
// button (measured in window coordinates) -- an absolutely positioned menu
// would be clipped by its parent and untouchable outside it on Android.
export default function Dropdown<T extends string>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T;
  options: DropdownOption<T>[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const ref = useRef<View>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number } | null>(null);
  const current = options.find((o) => o.value === value) ?? options[0];

  const open = () => {
    ref.current?.measureInWindow((x, y, w, h) => setAnchor({ x, y: y + h + 4, w }));
  };

  return (
    <>
      <TouchableOpacity
        ref={ref}
        style={[styles.button, disabled && { opacity: 0.6 }]}
        onPress={open}
        disabled={disabled}
        activeOpacity={0.7}
      >
        <Text style={styles.buttonText} numberOfLines={1}>{current.label}</Text>
        {!disabled && <Text style={styles.chevron}>▾</Text>}
      </TouchableOpacity>

      <Modal visible={anchor != null} transparent animationType="none" onRequestClose={() => setAnchor(null)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setAnchor(null)}>
          {anchor && (
            <View style={[styles.menu, { left: anchor.x, top: anchor.y, minWidth: anchor.w }]}>
              {options.map((o) => {
                const selected = o.value === value;
                return (
                  <TouchableOpacity
                    key={o.value}
                    style={[styles.item, selected && styles.itemSelected]}
                    onPress={() => {
                      onChange(o.value);
                      setAnchor(null);
                    }}
                  >
                    <Text style={[styles.itemText, selected && { color: colors.accent }]}>{o.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </Pressable>
      </Modal>
    </>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    button: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      minWidth: 120,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    buttonText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textPrimary },
    chevron: { fontSize: 11, color: colors.textTertiary },
    menu: {
      position: 'absolute',
      paddingVertical: 4,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceElevated,
      shadowColor: '#000',
      shadowOpacity: 0.35,
      shadowRadius: 12,
      elevation: 8,
    },
    item: { paddingHorizontal: 12, paddingVertical: 8 },
    itemSelected: { backgroundColor: withAlpha(colors.accent, 0.12) },
    itemText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textPrimary },
  });
}
