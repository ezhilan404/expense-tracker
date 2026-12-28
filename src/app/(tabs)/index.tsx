import { Link } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { formatRupees } from '../../rules/money';
import { weekStatus } from '../../rules/week';
import { useApp } from '../../state/app-data';
import { EntryRow } from '../../ui/entry-row';
import { Screen, Tap, Txt } from '../../ui/kit';
import { weekdayName } from '../../ui/labels';
import { cards, fixed } from '../../ui/theme';

const STRIP = 60;

export default function Home() {
  const { theme, today, accounts, entries, settings } = useApp();
  const status = weekStatus({ today, entries, accounts, weeklyLimit: settings.weeklyLimit, startedOn: settings.startedOn! });
  const banks = accounts.filter((a) => a.kind === 'bank');
  const over = status.left < 0;
  const lastDay = status.week.to === today;
  const rows = entries.filter((e) => e.day === today);
  const spentToday = rows.reduce((sum, e) => (e.type === 'spend' ? sum + e.amount : sum), 0);
  const firstTime = !entries.some((e) => e.type === 'spend');
  const barWidth = `${status.limit > 0 ? Math.max(0, Math.min(100, (status.left / status.limit) * 100)) : 0}%` as const;

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 22, paddingBottom: 24 }}>
        <View style={styles.header}>
          <Txt size={18} weight={500} accessibilityRole="header">{weekdayName(today)}</Txt>
        </View>

        <View style={{ marginTop: 14 }}>
          {banks.map((bank, i) => {
            const card = cards[bank.color] ?? cards.slate;
            return (
              <View key={bank.id} style={[styles.bank, { backgroundColor: card.fill, borderColor: card.edge, marginTop: i ? STRIP - 120 : 0 }]}>
                <Txt color={card.soft} numberOfLines={1} style={{ flexShrink: 1 }}>{bank.name}</Txt>
                <Txt size={20} weight={500} color={fixed.white}>{formatRupees(bank.balance)}</Txt>
              </View>
            );
          })}
          <View style={[styles.cash, { marginTop: banks.length ? STRIP - 120 : 0 }]}>
            <Txt color={cards.green.soft}>{over ? 'Over this week’s limit' : 'Cash left this week'}</Txt>
            <Txt size={62} weight={500} color={fixed.white} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1} style={styles.amount}>
              {formatRupees(Math.abs(status.left))}
            </Txt>
            <View style={styles.track}>
              <View style={{ width: barWidth, height: 5, borderRadius: 3, backgroundColor: fixed.goldFill }} />
            </View>
            <View style={styles.captions}>
              <Txt size={13} color={cards.green.soft}>{formatRupees(status.spent)} spent of {formatRupees(status.limit)}</Txt>
              {!over && <Txt size={13} color={cards.green.soft}>{lastDay ? 'Till tonight' : `${formatRupees(status.perDay)} a day till Sunday`}</Txt>}
            </View>
          </View>
        </View>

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
  header: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bank: { height: 120, marginHorizontal: 10, borderRadius: 22, borderWidth: 1, paddingHorizontal: 20, paddingTop: 15, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  cash: { minHeight: 208, borderRadius: 24, borderWidth: 1, borderColor: cards.green.edge, backgroundColor: cards.green.fill, padding: 21, paddingBottom: 18 },
  amount: { lineHeight: 76, letterSpacing: -2, marginTop: 8 },
  track: { height: 5, borderRadius: 3, backgroundColor: '#2C6B56', marginTop: 'auto' },
  captions: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 10, columnGap: 12 },
  today: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  empty: { flex: 1, minHeight: 160, alignItems: 'center', justifyContent: 'center', gap: 6 },
});
