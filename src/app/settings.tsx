import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Settings as Values } from '../data/store';
import { formatRupees } from '../rules/money';
import { useApp } from '../state/app-data';
import { Icon } from '../ui/icons';
import { BackBar, Screen, Tap, ToastBar, Txt } from '../ui/kit';
import { fixed } from '../ui/theme';

const LOOKS: { value: Values['look']; text: string }[] = [
  { value: 'phone', text: 'My phone' },
  { value: 'light', text: 'Light' },
  { value: 'dark', text: 'Dark' },
];

export default function Settings() {
  const { theme, settings, categories, change, showToast } = useApp();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const { needsTarget: needs, wantsTarget: wants } = settings;
  const savings = 100 - needs - wants;
  const save = (changes: Partial<Values>) => change((s) => s.saveSettings(changes)).catch(() => showToast({ text: 'That couldn’t be saved. Please try again.' }));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Screen>
      <BackBar title="Settings" onBack={back} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 8, paddingBottom: insets.bottom + 40, gap: 24 }}>
        <Group title="Spending">
          <Row title="Weekly limit" note="Resets on Monday">
            <Stepper
              text={formatRupees(settings.weeklyLimit)} name="weekly limit"
              down={settings.weeklyLimit > 10_000 ? () => void save({ weeklyLimit: Math.max(10_000, settings.weeklyLimit - 10_000) }) : undefined}
              up={() => void save({ weeklyLimit: settings.weeklyLimit + 10_000 })}
            />
          </Row>
          <Row title="Needs, wants, savings" note={`${needs}%, ${wants}%, ${savings}%`}>
            <Tap onPress={() => setOpen(!open)} accessibilityState={{ expanded: open }} style={styles.link}><Txt color={theme.gold}>{open ? 'Done' : 'Change'}</Txt></Tap>
          </Row>
          {open && (
            <>
              <Row title="Needs"><Stepper text={`${needs}%`} name="needs" down={needs > 0 ? () => void save({ needsTarget: needs - 5 }) : undefined} up={savings >= 5 ? () => void save({ needsTarget: needs + 5 }) : undefined} /></Row>
              <Row title="Wants"><Stepper text={`${wants}%`} name="wants" down={wants > 0 ? () => void save({ wantsTarget: wants - 5 }) : undefined} up={savings >= 5 ? () => void save({ wantsTarget: wants + 5 }) : undefined} /></Row>
              <Row title="Savings" note="Whatever is left of 100%"><Txt size={16} weight={500} style={{ width: 156, textAlign: 'center' }}>{savings}%</Txt></Row>
            </>
          )}
          <Row title="Categories" note={`${categories.length - 1} categories`} last>
            <Tap onPress={() => router.push('/categories')} accessibilityLabel="Edit categories" style={styles.link}><Txt color={theme.gold}>Edit</Txt></Tap>
          </Row>
        </Group>

        <Group title="Appearance">
          <View style={styles.looks}>
            {LOOKS.map((l) => {
              const on = settings.look === l.value;
              return <Tap key={l.value} onPress={() => void save({ look: l.value })} accessibilityState={{ selected: on }} style={[styles.look, on && { backgroundColor: fixed.goldFill }]}><Txt size={14} color={on ? fixed.onGold : theme.text}>{l.text}</Txt></Tap>;
            })}
          </View>
        </Group>
      </ScrollView>
      <ToastBar bottom={insets.bottom + 20} />
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const { theme } = useApp();
  return (
    <View style={{ gap: 8 }}>
      <Txt size={14} weight={500} color={theme.muted} accessibilityRole="header">{title}</Txt>
      <View style={{ borderRadius: 20, backgroundColor: theme.surface, paddingHorizontal: 16, paddingVertical: 4 }}>{children}</View>
    </View>
  );
}

function Row({ title, note, last, children }: { title: string; note?: string; last?: boolean; children: ReactNode }) {
  const { theme } = useApp();
  return (
    <View style={[styles.row, !last && { borderBottomWidth: 1, borderBottomColor: theme.raised }]}>
      <View style={{ flex: 1, paddingVertical: 10 }}>
        <Txt>{title}</Txt>
        {note && <Txt size={13} color={theme.muted}>{note}</Txt>}
      </View>
      {children}
    </View>
  );
}

function Stepper({ text, name, down, up }: { text: string; name: string; down?: () => void; up?: () => void }) {
  const { theme } = useApp();
  const button = (icon: string, label: string, onPress?: () => void) => (
    <Tap onPress={onPress} disabled={!onPress} accessibilityLabel={label} accessibilityState={{ disabled: !onPress }} style={[styles.step, { backgroundColor: theme.raised, opacity: onPress ? 1 : 0.4 }]}><Icon name={icon} color={theme.text} size={18} weight={2.2} /></Tap>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {button('minus', `Lower ${name}`, down)}
      <Txt size={16} weight={500} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.1} style={{ minWidth: 68, textAlign: 'center' }}>{text}</Txt>
      {button('plus', `Raise ${name}`, up)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: { minHeight: 48, justifyContent: 'center', paddingLeft: 12 },
  step: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  looks: { flexDirection: 'row', marginHorizontal: -10 },
  look: { flex: 1, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
