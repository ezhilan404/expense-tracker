import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Settings as Values } from '../data/store';
import { shareBackup } from '../phone/files';
import { confirmOwner, hasScreenLock } from '../phone/lock';
import { askPermission, openPhoneSettings, permission, type Permission } from '../phone/notifications';
import { widget } from '../phone/widget';
import { formatRupees } from '../rules/money';
import { useApp } from '../state/app-data';
import { RestoreSheet, useRestore } from '../ui/backup';
import { Icon } from '../ui/icons';
import { BackBar, Screen, Tap, ToastBar, Toggle, Txt } from '../ui/kit';
import { dayLabel } from '../ui/labels';
import { fixed } from '../ui/theme';

const LOOKS: { value: Values['look']; text: string }[] = [
  { value: 'phone', text: 'My phone' },
  { value: 'light', text: 'Light' },
  { value: 'dark', text: 'Dark' },
];

export default function Settings() {
  const { theme, today, settings, categories, change, showToast } = useApp();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const { needsTarget: needs, wantsTarget: wants } = settings;
  const savings = 100 - needs - wants;
  const save = (changes: Partial<Values>) => change((s) => s.saveSettings(changes)).catch(() => showToast({ text: 'That couldn’t be saved. Please try again.' }));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const restore = useRestore();

  // Null until it's known. It can change in the phone's settings, so it's read again on return.
  const [allowed, setAllowed] = useState<Permission | null>(null);
  useEffect(() => {
    const read = () => void permission().then(setAllowed, () => undefined);
    read();
    const listener = AppState.addEventListener('change', (state) => state === 'active' && read());
    return () => listener.remove();
  }, []);
  const allow = async () => (allowed === 'ask' ? setAllowed(await askPermission()) : void openPhoneSettings());

  const [busy, setBusy] = useState(false);
  const backUp = async () => {
    setBusy(true);
    const before = settings.lastBackupOn;
    try {
      await shareBackup(await change((s) => s.backup(today)));
      await save({ lastBackupOn: today });
      // Android never says whether a shared file was really saved.
      showToast({ text: 'Marked as backed up. Didn’t save the file?', undo: () => save({ lastBackupOn: before }) });
    } catch {
      showToast({ text: 'The backup couldn’t be made. Please try again.' });
    }
    setBusy(false);
  };

  const addWidget = async () => {
    const asked = await widget.add().catch(() => false);
    if (!asked) showToast({ text: 'Hold an empty spot on your home screen, tap Widgets, then find Wallet.' });
  };

  const setLock = async (on: boolean) => {
    if (on && !(await hasScreenLock())) return showToast({ text: 'Set up a PIN or fingerprint in your phone’s settings first.' });
    if (await confirmOwner(on ? 'Turn on app lock' : 'Turn off app lock')) await save({ appLock: on });
  };

  const toggle = (key: 'notifyCashLimit' | 'notifyWeeklySummary' | 'notifyUnusual' | 'notifyEvening' | 'notifyBackup' | 'notifyBills', title: string, note: string, last?: boolean) => (
    <Row title={title} note={note} last={last}><Toggle value={settings[key]} onChange={(on) => void save({ [key]: on })} label={title} /></Row>
  );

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

        <Group title="Notifications">
          {allowed !== null && allowed !== 'granted' && (
            <Row title="Notifications are off" note="Your phone is blocking them for this app">
              <Tap onPress={() => void allow()} accessibilityLabel="Turn on notifications" style={styles.link}><Txt color={theme.gold}>Turn on</Txt></Tap>
            </Row>
          )}
          {toggle('notifyCashLimit', 'Cash limit warnings', 'At 80% and when it’s all spent')}
          {toggle('notifyWeeklySummary', 'Weekly summary', 'Sunday, 8:00 PM')}
          {toggle('notifyUnusual', 'Unusual spending', 'When a category runs well above normal')}
          {toggle('notifyBills', 'Bill reminders', '10:00 AM, the day before and on the day')}
          {toggle('notifyEvening', 'Evening reminder', '9:30 PM, only if you logged nothing', true)}
        </Group>

        <Group title="Backup">
          <Row title="Last backup" note={settings.lastBackupOn ? dayLabel(settings.lastBackupOn, today) : 'Never'}>
            <Tap onPress={() => void backUp()} disabled={busy} style={[styles.link, busy && { opacity: 0.4 }]}><Txt color={theme.gold}>Back up now</Txt></Tap>
          </Row>
          {toggle('notifyBackup', 'Weekly backup reminder', 'Sunday, with your summary')}
          <Row title="Restore from a backup" note="For a new or reset phone" last>
            <Tap onPress={() => void restore.pick()} accessibilityLabel="Choose a backup file" style={styles.link}><Txt color={theme.gold}>Choose file</Txt></Tap>
          </Row>
        </Group>

        <Group title="Privacy">
          <Row title="App lock" note="Fingerprint or phone PIN" last><Toggle value={settings.appLock} onChange={(on) => void setLock(on)} label="App lock" /></Row>
        </Group>

        <Group title="Home screen">
          <Row title="Widget" note="Spent this week and month, with a + button" last>
            <Tap onPress={() => void addWidget()} accessibilityLabel="Add the widget" style={styles.link}><Txt color={theme.gold}>Add</Txt></Tap>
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
      <RestoreSheet restore={restore} />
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
