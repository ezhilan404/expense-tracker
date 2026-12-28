import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '../state/app-data';
import { Icon } from './icons';
import { fixed } from './theme';

const FONTS = { 400: 'Poppins_400Regular', 500: 'Poppins_500Medium', 600: 'Poppins_600SemiBold' } as const;

type TxtProps = TextProps & { size?: number; weight?: keyof typeof FONTS; color?: string };

/** All text in the app. Large text settings are respected up to 1.3 times, so amounts still fit. */
export function Txt({ size = 15, weight = 400, color, style, ...rest }: TxtProps) {
  const { theme } = useApp();
  return (
    <Text
      maxFontSizeMultiplier={1.3}
      {...rest}
      style={[{ fontFamily: FONTS[weight], fontSize: size, lineHeight: Math.round(size * 1.45), color: color ?? theme.text, includeFontPadding: false }, style]}
    />
  );
}

export function Tap({ style, ...rest }: PressableProps & { style?: StyleProp<ViewStyle> }) {
  return <Pressable accessibilityRole="button" {...rest} style={({ pressed }) => [style, pressed && !rest.disabled && { opacity: 0.6 }]} />;
}

export function BigButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const { theme } = useApp();
  return (
    <Tap onPress={onPress} disabled={disabled} accessibilityState={{ disabled }} style={[styles.big, { backgroundColor: disabled ? theme.disabled : fixed.goldFill }]}>
      <Txt size={17} weight={600} color={disabled ? theme.muted : fixed.onGold}>{label}</Txt>
    </Tap>
  );
}

export function Chip({ label, on, onPress, grow }: { label: string; on: boolean; onPress: () => void; grow?: boolean }) {
  const { theme } = useApp();
  return (
    <Tap onPress={onPress} accessibilityState={{ selected: on }} style={[styles.chip, grow && { flexGrow: 1 }, { backgroundColor: on ? fixed.goldFill : theme.raised }]}>
      <Txt size={14} color={on ? fixed.onGold : theme.text} numberOfLines={1}>{label}</Txt>
    </Tap>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'erase'];

/** The number pad. Returns the new text after each press. */
export function Keypad({ value, onChange, decimals, keyHeight }: { value: string; onChange: (next: string) => void; decimals?: boolean; keyHeight: number }) {
  const { theme } = useApp();
  const press = (key: string) => {
    if (key === 'erase') return onChange(value.slice(0, -1));
    const [rupees, paise] = value.split('.');
    if (key === '.') return value.includes('.') ? undefined : onChange(`${value || '0'}.`);
    if (paise !== undefined) return paise.length < 2 ? onChange(value + key) : undefined;
    if (rupees === '0') return onChange(key);
    if (rupees.length < 7) onChange(value + key);
  };
  return (
    <View style={styles.keypad}>
      {KEYS.map((key) =>
        key === '.' && !decimals ? (
          <View key={key} style={[styles.key, { height: keyHeight }]} />
        ) : (
          <Tap
            key={key}
            onPress={() => press(key)}
            onLongPress={key === 'erase' ? () => onChange('') : undefined}
            accessibilityLabel={key === 'erase' ? 'Delete last digit' : key === '.' ? 'Decimal point' : key}
            style={[styles.key, { height: keyHeight }]}
          >
            {key === 'erase' ? <Icon name="erase" color={theme.text} size={26} /> : <Txt size={25}>{key}</Txt>}
          </Tap>
        ),
      )}
    </View>
  );
}

export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  return <View style={[{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top }, style]}>{children}</View>;
}

export function ToastBar({ bottom }: { bottom: number }) {
  const { toast, showToast, theme } = useApp();
  if (!toast) return null;
  const act = async () => {
    showToast(null);
    await toast.undo?.();
  };
  return (
    <View accessibilityLiveRegion="polite" style={[styles.toast, { bottom, backgroundColor: theme.toast }]}>
      <Txt size={14} color={theme.toastText} style={{ flex: 1, paddingVertical: 10 }}>{toast.text}</Txt>
      <Tap onPress={act} style={styles.toastAction}>
        <Txt size={14} weight={600} color={theme.toastAction}>{toast.undo ? 'Undo' : 'OK'}</Txt>
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  big: { height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  chip: { height: 44, borderRadius: 22, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center' },
  keypad: { flexDirection: 'row', flexWrap: 'wrap' },
  key: { width: '33.33%', alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  toast: { position: 'absolute', left: 22, right: 22, minHeight: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', paddingLeft: 18 },
  toastAction: { minHeight: 52, paddingHorizontal: 18, justifyContent: 'center' },
});
