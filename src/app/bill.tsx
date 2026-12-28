import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Every } from '../rules/bills';
import { UNLOGGED } from '../rules/categories';
import { parseRupees } from '../rules/money';
import { useApp } from '../state/app-data';
import { EVERY } from '../ui/bill-parts';
import { Calendar } from '../ui/calendar';
import { Icon } from '../ui/icons';
import { BigButton, Chip, Screen, Sheet, Tap, Toggle, ToastBar, Txt } from '../ui/kit';
import { dayLabel } from '../ui/labels';

/** Adds a bill, or edits one when opened with an id. */
export default function BillScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { theme, today, bills, accounts, categories, change, showToast } = useApp();
  const insets = useSafeAreaInsets();
  const editing = useMemo(() => bills.find((b) => b.id === id), [bills, id]);
  const choices = categories.filter((c) => c.id !== UNLOGGED);

  const [text, setText] = useState(editing ? String(editing.amount / 100) : '');
  const [name, setName] = useState(editing?.name ?? '');
  const [every, setEvery] = useState<Every>(editing?.every ?? 'month');
  const [due, setDue] = useState(editing?.due ?? today);
  const [categoryId, setCategory] = useState(editing?.categoryId ?? (choices.find((c) => c.id === 'bills') ?? choices[0]).id);
  const [accountId, setAccount] = useState(editing?.accountId ?? (accounts.find((a) => a.kind === 'bank' && !a.isSavings) ?? accounts[0]).id);
  const [amountChanges, setAmountChanges] = useState(editing?.amountChanges ?? false);
  const [picking, setPicking] = useState<'due' | 'category' | 'account' | null>(null);
  const [saving, setSaving] = useState(false);

  const amount = parseRupees(text);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/bills'));
  const failed = () => {
    setSaving(false);
    showToast({ text: 'That couldn’t be saved. Please try again.' });
  };

  const save = async () => {
    setSaving(true);
    Keyboard.dismiss();
    const bill = { name, amount: amount!, amountChanges, categoryId, accountId, every, due };
    try {
      await change<unknown>((s) => (editing ? s.editBill(editing.id, bill) : s.addBill(bill)));
      showToast({ text: editing ? `Changed ${name.trim()}` : `Added ${name.trim()}` });
      close();
    } catch {
      failed();
    }
  };
  const remove = async () => {
    setSaving(true);
    try {
      await change((s) => s.deleteBill(editing!.id));
      showToast({ text: `Deleted ${editing!.name}`, undo: () => change((s) => s.undoDeleteBill(editing!.id)) });
      close();
    } catch {
      failed();
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View style={styles.bar}>
          <Txt size={20} weight={500} accessibilityRole="header">{editing ? 'Edit bill' : 'Add a bill'}</Txt>
          <Tap onPress={close} accessibilityLabel="Close" style={styles.close}><Icon name="close" color={theme.text} size={22} /></Tap>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 16 }}>
          <View style={styles.amount}>
            <Txt size={46} weight={500} color={text ? theme.text : theme.muted} maxFontSizeMultiplier={1} style={{ lineHeight: 62 }}>₹</Txt>
            <TextInput
              value={text} onChangeText={(t) => setText(t.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" autoFocus={!editing} placeholder="0" placeholderTextColor={theme.muted}
              accessibilityLabel="Amount" maxLength={10} maxFontSizeMultiplier={1} style={[styles.amountInput, { color: theme.text }]}
            />
          </View>
          <TextInput value={name} onChangeText={setName} placeholder="Name, such as Rent" placeholderTextColor={theme.muted} accessibilityLabel="Bill name" maxLength={30} maxFontSizeMultiplier={1.3} style={[styles.name, { color: theme.text, backgroundColor: theme.surface }]} />

          <Txt size={13} color={theme.muted} style={{ marginBottom: 8 }}>Repeats</Txt>
          {[EVERY.slice(0, 2), EVERY.slice(2)].map((pair) => (
            <View key={pair[0].value} style={styles.pair}>
              {pair.map((e) => <View key={e.value} style={{ flex: 1 }}><Chip label={e.text} on={every === e.value} onPress={() => setEvery(e.value)} /></View>)}
            </View>
          ))}

          <Field label="Next due" value={dayLabel(due, today)} onPress={() => { Keyboard.dismiss(); setPicking('due'); }} />
          <Field label="Category" value={choices.find((c) => c.id === categoryId)?.name ?? ''} onPress={() => { Keyboard.dismiss(); setPicking('category'); }} />
          <Field label="Paid from" value={accounts.find((a) => a.id === accountId)?.name ?? ''} onPress={() => { Keyboard.dismiss(); setPicking('account'); }} />
          <Line>
            <View style={{ flex: 1 }}>
              <Txt>Amount changes</Txt>
              <Txt size={13} color={theme.muted}>Asks for the amount each time</Txt>
            </View>
            <Toggle value={amountChanges} onChange={setAmountChanges} label="Amount changes" />
          </Line>
          {editing && <Tap onPress={() => void remove()} disabled={saving} style={styles.remove}><Txt color={theme.isDark ? '#F0A37F' : '#9A4420'}>Delete bill</Txt></Tap>}
        </ScrollView>
        <View style={{ paddingHorizontal: 22, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 16) }}>
          <BigButton label={editing ? 'Save changes' : 'Save bill'} onPress={() => void save()} disabled={!amount || !name.trim() || saving} />
        </View>
      </KeyboardAvoidingView>
      <ToastBar bottom={Math.max(insets.bottom, 16) + 76} />

      {picking === 'due' && <Calendar title="When is it due next?" value={due < today ? today : due} from={today} onPick={setDue} onClose={() => setPicking(null)} />}
      {picking === 'category' && <Pick title="Category" options={choices} value={categoryId} onPick={setCategory} onClose={() => setPicking(null)} />}
      {picking === 'account' && <Pick title="Paid from" options={accounts} value={accountId} onPick={setAccount} onClose={() => setPicking(null)} />}
    </Screen>
  );
}

function Line({ children }: { children: ReactNode }) {
  const { theme } = useApp();
  return <View style={[styles.line, { borderBottomColor: theme.line }]}>{children}</View>;
}

function Field({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const { theme } = useApp();
  return (
    <Tap onPress={onPress} accessibilityLabel={`${label}: ${value}. Change it`}>
      <Line>
        <Txt color={theme.muted} style={{ flex: 1 }}>{label}</Txt>
        <Txt color={theme.gold}>{value}</Txt>
      </Line>
    </Tap>
  );
}

function Pick({ title, options, value, onPick, onClose }: { title: string; options: { id: string; name: string }[]; value: string; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <View style={styles.chips}>{options.map((o) => <Chip key={o.id} label={o.name} on={o.id === value} onPress={() => { onPick(o.id); onClose(); }} grow />)}</View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  bar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 22, paddingRight: 10 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  amount: { flexDirection: 'row', alignItems: 'center', height: 70 },
  amountInput: { flex: 1, height: 70, padding: 0, fontFamily: 'Poppins_500Medium', fontSize: 46, letterSpacing: -1.5, includeFontPadding: false },
  name: { height: 52, borderRadius: 16, paddingHorizontal: 16, marginTop: 4, marginBottom: 16, fontFamily: 'Poppins_400Regular', fontSize: 16 },
  pair: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  line: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1 },
  remove: { height: 52, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
