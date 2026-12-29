import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { formatRupees } from '../../rules/money';
import { useApp } from '../../state/app-data';
import { AccountSheet, type SheetName } from '../../ui/account-sheets';
import { dueText } from '../../ui/bill-parts';
import { Icon } from '../../ui/icons';
import { Screen, Tap, Txt } from '../../ui/kit';
import { dayLabel } from '../../ui/labels';
import { cards, fixed } from '../../ui/theme';

export default function Accounts() {
  const { theme, accounts, bills, today } = useApp();
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const banks = accounts.filter((a) => a.kind === 'bank');
  const total = accounts.reduce((sum, a) => sum + a.balance, 0);

  const actions: { label: string; icon: string; sheet: SheetName }[] = [
    ...(banks.length ? [{ label: 'Withdraw cash', icon: 'cash', sheet: { kind: 'withdraw' } as const }] : []),
    { label: 'Money received', icon: 'income', sheet: { kind: 'receive' } },
    ...(banks.length > 1 ? [{ label: 'Move money', icon: 'transfer', sheet: { kind: 'move' } as const }] : []),
  ];

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.page}>
        <Txt size={24} weight={500} accessibilityRole="header">Accounts</Txt>
        <View style={styles.total}>
          <Txt color={theme.muted}>Total money</Txt>
          <Txt size={30} weight={500} numberOfLines={1} style={{ letterSpacing: -0.6 }}>{formatRupees(total)}</Txt>
        </View>
        {accounts.map((a) => {
          const card = cards[a.color] ?? cards.slate;
          const checked = a.checkedOn ? dayLabel(a.checkedOn, today) : null;
          return (
            <View key={a.id} style={[styles.card, { backgroundColor: card.fill, borderColor: card.edge }]}>
              <View style={styles.row}>
                <Txt color={card.soft} numberOfLines={1} style={{ flexShrink: 1 }}>{a.kind === 'cash' ? 'Wallet cash' : a.name}</Txt>
                {a.isSavings && <Txt size={13} color={card.soft}>Savings</Txt>}
              </View>
              <Txt size={40} weight={500} color={fixed.white} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1} style={{ lineHeight: 52, letterSpacing: -1.2 }}>{formatRupees(a.balance)}</Txt>
              <View style={[styles.row, { marginTop: 'auto' }]}>
                <Txt size={13} color={card.soft}>{checked ? `Checked ${checked === 'Today' || checked === 'Yesterday' ? checked.toLowerCase() : checked}` : ''}</Txt>
                <Tap onPress={() => setSheet({ kind: 'fix', accountId: a.id })} accessibilityLabel={`Fix ${a.name} balance`} style={styles.fix}>
                  <Txt size={14} weight={500} color={fixed.white} style={{ textDecorationLine: 'underline' }}>Fix balance</Txt>
                </Tap>
              </View>
            </View>
          );
        })}
        <View style={styles.actions}>
          {actions.map((a) => (
            <Tap key={a.label} onPress={() => setSheet(a.sheet)} style={[styles.action, { backgroundColor: theme.surface }]}>
              <Icon name={a.icon} color={theme.gold} />
              <Txt size={13} style={{ textAlign: 'center', lineHeight: 18 }} maxFontSizeMultiplier={1.15}>{a.label}</Txt>
            </Tap>
          ))}
        </View>
        <Tap onPress={() => router.push('/bills')} style={[styles.bills, { backgroundColor: theme.surface }]}>
          <Icon name="bills" color={theme.gold} />
          <View style={{ flex: 1 }}>
            <Txt>Bills and subscriptions</Txt>
            <Txt size={13} color={theme.muted} numberOfLines={1}>{bills.length ? `${bills[0].name}: ${dueText(bills[0].due, today)}` : 'Reminders, and one tap to log them'}</Txt>
          </View>
        </Tap>
        {banks.length > 0 && (
          <Tap onPress={() => router.push('/import')} style={[styles.bills, { backgroundColor: theme.surface }]}>
            <Icon name="statement" color={theme.gold} />
            <View style={{ flex: 1 }}>
              <Txt>Import a statement</Txt>
              <Txt size={13} color={theme.muted} numberOfLines={1}>Adds only what’s missing from Wallet</Txt>
            </View>
          </Tap>
        )}
        <Tap onPress={() => setSheet({ kind: 'add' })} style={[styles.add, { borderColor: theme.border }]}><Txt color={theme.gold}>Add an account</Txt></Tap>
      </ScrollView>
      <AccountSheet sheet={sheet} onClose={() => setSheet(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 90, gap: 12 },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  card: { minHeight: 146, borderRadius: 24, borderWidth: 1, paddingHorizontal: 20, paddingTop: 15, paddingBottom: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  fix: { height: 44, justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  action: { flex: 1, minHeight: 86, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 7, padding: 6 },
  bills: { minHeight: 66, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 10 },
  add: { height: 52, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
});
