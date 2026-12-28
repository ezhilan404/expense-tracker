import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { billsThisMonth } from '../rules/bills';
import { addDays } from '../rules/dates';
import { formatRupees } from '../rules/money';
import { useApp } from '../state/app-data';
import { billAmount, dueText, everyText, PaySheet } from '../ui/bill-parts';
import { Icon } from '../ui/icons';
import { BackBar, Screen, Tap, ToastBar, Txt } from '../ui/kit';
import { MONTH_NAMES } from '../ui/labels';

export default function Bills() {
  const { theme, bills, entries, categories, today } = useApp();
  const insets = useSafeAreaInsets();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = bills.find((b) => b.id === openId);
  const { toPay, paid } = billsThisMonth(bills, entries, today);
  const month = MONTH_NAMES[Number(today.slice(5, 7)) - 1];

  return (
    <Screen>
      <BackBar title="Bills" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 8, paddingBottom: insets.bottom + 90 }}>
        {bills.length > 0 ? (
          <View style={[styles.summary, { backgroundColor: theme.surface }]}>
            <Txt color={theme.muted}>{toPay || !paid ? `Still to pay in ${month}` : `All paid for ${month}`}</Txt>
            <Txt size={36} weight={500} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1} style={{ letterSpacing: -1 }}>{formatRupees(toPay || !paid ? toPay : paid)}</Txt>
            {toPay > 0 && <Txt size={13} color={theme.muted}>{formatRupees(paid)} of {formatRupees(paid + toPay)} paid</Txt>}
          </View>
        ) : (
          <Txt color={theme.muted} style={{ marginBottom: 4 }}>Add rent, recharges and subscriptions once. You’ll get a reminder before each one, and one tap logs the payment.</Txt>
        )}
        {bills.map((b) => (
          <Tap key={b.id} onPress={() => setOpenId(b.id)} accessibilityHint="Opens it to pay, edit or skip" style={[styles.row, { borderBottomColor: theme.line }]}>
            <Icon name={categories.find((c) => c.id === b.categoryId)?.icon ?? 'bills'} color={theme.gold} size={22} weight={1.5} />
            <View style={{ flex: 1 }}>
              <Txt size={16} numberOfLines={1}>{b.name}</Txt>
              <Txt size={13} color={b.due <= addDays(today, 1) ? theme.gold : theme.muted}>{dueText(b.due, today)}, {everyText(b.every)}</Txt>
            </View>
            <Txt size={16}>{billAmount(b)}</Txt>
          </Tap>
        ))}
        <Tap onPress={() => router.push('/bill')} style={[styles.add, { borderColor: theme.border }]}><Txt color={theme.gold}>Add a bill</Txt></Tap>
      </ScrollView>
      <ToastBar bottom={insets.bottom + 20} />
      {open && <PaySheet bill={open} onClose={() => setOpenId(null)} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { borderRadius: 20, paddingHorizontal: 18, paddingVertical: 14, marginBottom: 12 },
  row: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1 },
  add: { height: 52, marginTop: 18, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
});
