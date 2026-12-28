import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { nextDue, type Bill, type Every } from '../rules/bills';
import { addDays, daysBetween, type Day } from '../rules/dates';
import { formatRupees, parseRupees } from '../rules/money';
import { useApp } from '../state/app-data';
import { Icon } from './icons';
import { BigButton, Keypad, Sheet, Tap, Txt } from './kit';
import { dayLabel } from './labels';
import { fixed } from './theme';

export const EVERY: { value: Every; text: string }[] = [
  { value: 'month', text: 'Monthly' },
  { value: '28', text: 'Every 28 days' },
  { value: '84', text: 'Every 84 days' },
  { value: 'year', text: 'Yearly' },
];
export const everyText = (every: Every) => EVERY.find((e) => e.value === every)!.text.toLowerCase();

export function dueText(due: Day, today: Day): string {
  if (due === today) return 'Due today';
  if (due === addDays(today, 1)) return 'Due tomorrow';
  if (due > today) return dayLabel(due, today);
  const late = daysBetween(due, today);
  return `${late} ${late === 1 ? 'day' : 'days'} late`;
}

export const billAmount = (bill: Bill) => `${bill.amountChanges ? 'About ' : ''}${formatRupees(bill.amount)}`;

export function usePay() {
  const { change, showToast, today } = useApp();
  return async (bill: Bill, amount: number) => {
    try {
      const entryId = await change((s) => s.payBill(bill.id, amount, today));
      showToast({ text: `Paid ${formatRupees(amount)}, ${bill.name}`, undo: () => change((s) => s.deleteEntry(entryId)) });
      return true;
    } catch {
      showToast({ text: 'That couldn’t be saved. Please try again.' });
      return false;
    }
  };
}

/** On Home, from the day before a bill is due until it's paid. */
export function DueRow({ bill }: { bill: Bill }) {
  const { theme, today, categories } = useApp();
  const pay = usePay();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const paid = async () => {
    if (bill.amountChanges) return setAsking(true);
    setBusy(true);
    await pay(bill, bill.amount);
    setBusy(false);
  };
  return (
    <View style={[styles.due, { backgroundColor: theme.surface }]}>
      <Tap onPress={() => router.push('/bills')} accessibilityHint="Opens your bills" style={styles.dueText}>
        <Icon name={categories.find((c) => c.id === bill.categoryId)?.icon ?? 'bills'} color={theme.gold} size={22} weight={1.5} />
        <View style={{ flex: 1 }}>
          <Txt numberOfLines={1}>{bill.name}, {billAmount(bill).replace('About', 'about')}</Txt>
          <Txt size={13} color={theme.gold}>{dueText(bill.due, today)}</Txt>
        </View>
      </Tap>
      <Tap onPress={() => void paid()} disabled={busy} accessibilityLabel={`Mark ${bill.name} as paid`} style={styles.paid}><Txt weight={600} color={fixed.onGold}>Paid</Txt></Tap>
      {asking && <PaySheet bill={bill} onClose={() => setAsking(false)} />}
    </View>
  );
}

/** Pays a bill, early or late, and leads to editing it. */
export function PaySheet({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const { theme, today, accounts, change, showToast } = useApp();
  const { height } = useWindowDimensions();
  const pay = usePay();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const amount = bill.amountChanges ? parseRupees(text) : bill.amount;
  const confirm = async () => {
    setBusy(true);
    await pay(bill, amount!);
    onClose();
  };
  const skip = async () => {
    const next = nextDue(bill, bill.due);
    try {
      await change((s) => s.skipBill(bill.id));
      showToast({ text: `Next due ${dayLabel(next, today)}`, undo: () => change((s) => s.setBillDue(bill.id, bill.due)) });
    } catch {
      showToast({ text: 'That couldn’t be saved. Please try again.' });
    }
    onClose();
  };
  return (
    <Sheet title={bill.name} onClose={onClose}>
      <Txt color={theme.muted}>{dueText(bill.due, today)}, {everyText(bill.every)}, from {accounts.find((a) => a.id === bill.accountId)?.name}.</Txt>
      {bill.amountChanges && <Txt size={14} color={theme.muted}>How much was it this time?</Txt>}
      <Txt size={42} weight={500} color={bill.amountChanges && !text ? theme.muted : theme.text} maxFontSizeMultiplier={1} numberOfLines={1} adjustsFontSizeToFit accessibilityLiveRegion="polite" style={{ lineHeight: 56, letterSpacing: -1 }}>
        {bill.amountChanges ? `₹${text || '0'}` : formatRupees(bill.amount)}
      </Txt>
      {bill.amountChanges && <Keypad value={text} onChange={setText} decimals keyHeight={height < 760 ? 44 : 50} />}
      <BigButton label="Mark as paid" onPress={() => void confirm()} disabled={!amount || busy} />
      <View style={{ flexDirection: 'row' }}>
        <Tap onPress={() => { onClose(); router.push({ pathname: '/bill', params: { id: bill.id } }); }} style={styles.link}><Txt color={theme.gold}>Edit bill</Txt></Tap>
        <Tap onPress={() => void skip()} style={styles.link}><Txt color={theme.gold}>Skip this time</Txt></Tap>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  due: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, paddingLeft: 16, paddingRight: 10, minHeight: 66, marginTop: 12 },
  dueText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  paid: { height: 44, borderRadius: 22, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: fixed.goldFill },
  link: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' },
});
