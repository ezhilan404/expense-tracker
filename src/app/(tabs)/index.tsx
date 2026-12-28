import { Link, router, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { dueSoon } from '../../rules/bills';
import { inRange, monthOf } from '../../rules/dates';
import { formatRupees } from '../../rules/money';
import { weekStatus } from '../../rules/week';
import { useApp } from '../../state/app-data';
import { DueRow } from '../../ui/bill-parts';
import { CardStack, type StackCard } from '../../ui/card-stack';
import { EntryRow } from '../../ui/entry-row';
import { Icon } from '../../ui/icons';
import { Screen, Tap, Txt } from '../../ui/kit';
import { weekdayName } from '../../ui/labels';
import { cards, fixed } from '../../ui/theme';

const Amount = ({ text }: { text: string }) => (
  <Txt size={62} weight={500} color={fixed.white} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1} style={styles.amount}>{text}</Txt>
);

export default function Home() {
  const { theme, today, accounts, categories, entries, bills, settings } = useApp();
  // A new stack for each visit, so Home always opens on the weekly cash card.
  const focused = useIsFocused();
  const [atTop, setAtTop] = useState(true);
  const status = weekStatus({ today, entries, accounts, categories, weeklyLimit: settings.weeklyLimit, startedOn: settings.startedOn! });
  const wallet = accounts.find((a) => a.kind === 'cash')!;
  const banks = accounts.filter((a) => a.kind === 'bank');
  const over = status.left < 0;
  const lastDay = status.week.to === today;
  const rows = entries.filter((e) => e.day === today);
  const spentToday = rows.reduce((sum, e) => (e.type === 'spend' ? sum + e.amount : sum), 0);
  const firstTime = !entries.some((e) => e.type === 'spend');
  const barWidth = `${status.limit > 0 ? Math.max(0, Math.min(100, (status.spent / status.limit) * 100)) : 0}%` as const;

  const stack: StackCard[] = [
    {
      id: 'week',
      color: 'week',
      title: 'Spent this week',
      amount: formatRupees(status.spent),
      front: (
        <>
          <Amount text={formatRupees(status.spent)} />
          <View style={styles.track}>
            <View style={{ width: barWidth, height: 5, borderRadius: 3, backgroundColor: fixed.goldFill }} />
          </View>
          <View style={styles.captions}>
            <Txt size={13} color={cards.week.soft}>{over ? `${formatRupees(-status.left)} over your ${formatRupees(status.limit)} limit` : `${formatRupees(status.left)} left of ${formatRupees(status.limit)}`}</Txt>
            {!over && <Txt size={13} color={cards.week.soft}>{lastDay ? 'Till tonight' : `${formatRupees(status.perDay)} a day till Sunday`}</Txt>}
          </View>
        </>
      ),
    },
    {
      id: wallet.id,
      color: wallet.color,
      title: 'Wallet cash',
      amount: formatRupees(wallet.balance),
      front: (
        <>
          <Amount text={formatRupees(wallet.balance)} />
          <View style={{ marginTop: 'auto' }}>
            <Txt size={13} color={cards.green.soft}>{status.cash ? `${formatRupees(status.cash)} spent in cash this week` : 'No cash spent this week'}</Txt>
          </View>
        </>
      ),
    },
    ...banks.map((bank) => {
      const month = monthOf(today);
      const spent = entries.reduce((sum, e) => (e.type === 'spend' && e.accountId === bank.id && inRange(e.day, month) ? sum + e.amount : sum), 0);
      return {
        id: bank.id,
        color: bank.color,
        title: bank.name,
        amount: formatRupees(bank.balance),
        front: (
          <>
            <Amount text={formatRupees(bank.balance)} />
            <View style={{ marginTop: 'auto' }}>
              <Txt size={13} color={(cards[bank.color] ?? cards.slate).soft}>{spent ? `${formatRupees(spent)} spent this month` : 'Nothing spent this month'}</Txt>
            </View>
          </>
        ),
      };
    }),
  ];

  return (
    <Screen>
      <ScrollView onScroll={(e) => setAtTop(e.nativeEvent.contentOffset.y < 4)} scrollEventThrottle={16} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 22, paddingBottom: 24 }}>
        <View style={styles.header}>
          <Txt size={18} weight={500} accessibilityRole="header">{weekdayName(today)}</Txt>
          <Tap onPress={() => router.push('/settings')} accessibilityLabel="Settings" style={[styles.settings, { backgroundColor: theme.surface, borderColor: theme.line }]}><Icon name="settings" color={theme.text} size={20} /></Tap>
        </View>

        <View style={{ marginTop: 14, zIndex: 1 }}>
          <CardStack key={focused ? 'here' : 'away'} items={stack} atTop={atTop} />
        </View>

        {dueSoon(bills, today).map((b) => <DueRow key={b.id} bill={b} />)}

        {firstTime ? (
          <View style={styles.empty}>
            <Txt size={18} weight={500}>You’re all set</Txt>
            <Txt color={theme.muted}>Tap + to log your first spend.</Txt>
          </View>
        ) : (
          <View style={{ marginTop: 22 }}>
            <View style={styles.today}>
              <Txt size={17} weight={500} accessibilityRole="header">{spentToday ? `Today, ${formatRupees(spentToday)}` : 'Today'}</Txt>
              <Link href="/history" asChild>
                <Tap style={{ height: 44, justifyContent: 'center' }}><Txt color={theme.gold}>History</Txt></Tap>
              </Link>
            </View>
            {rows.length ? rows.map((e) => <EntryRow key={e.id} entry={e} />) : <Txt color={theme.muted} style={{ paddingVertical: 12 }}>Nothing logged today.</Txt>}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  settings: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  header: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  amount: { lineHeight: 76, letterSpacing: -2, marginTop: 2 },
  track: { height: 5, borderRadius: 3, backgroundColor: '#2C6B56', marginTop: 'auto' },
  captions: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 10, columnGap: 12 },
  today: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  empty: { flex: 1, minHeight: 160, alignItems: 'center', justifyContent: 'center', gap: 6 },
});
