import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { daysBetween, monthOf, sameMonthSoFar, sameWeekSoFar } from '../rules/dates';
import { UNLOGGED } from '../rules/categories';
import { byCategory, forecast, headline, split, type CategoryChange } from '../rules/insights';
import { formatRupees, type Paise } from '../rules/money';
import type { Label } from '../rules/types';
import { everydaySpends, weekStatus, type WeekStatus } from '../rules/week';
import { useApp } from '../state/app-data';
import { Tap, Txt } from './kit';
import { MONTH_NAMES, weekdayName } from './labels';
import { fixed } from './theme';

const chart = { bar: '#3E8A6D', upi: '#C97F54', moreDark: '#F0A37F', lessDark: '#7CCBA8', moreLight: '#9A4420', lessLight: '#1B6B4F' };

/** Whole rupees: charts and summaries don't need paise. */
const whole = (p: Paise) => formatRupees(Math.round(p / 100) * 100);

function Section({ title, side, children }: { title: string; side?: string; children: ReactNode }) {
  const { theme } = useApp();
  return (
    <View style={{ marginTop: 16, gap: 12 }}>
      <View style={styles.between}>
        <Txt size={17} weight={500} accessibilityRole="header">{title}</Txt>
        {side && <Txt size={13} color={theme.muted}>{side}</Txt>}
      </View>
      {children}
    </View>
  );
}

function Key({ color, text }: { color: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Txt size={13}>{text}</Txt>
    </View>
  );
}

function Sentence({ change, than, waiting }: { change: CategoryChange | null; than: string; waiting: string }) {
  const { categories, theme } = useApp();
  if (!change?.change) return <Txt size={20} style={{ lineHeight: 29 }}>{waiting}</Txt>;
  const name = categories.find((c) => c.id === change.categoryId)?.name ?? 'Spending';
  return (
    <Txt size={20} style={{ lineHeight: 29 }}>
      {name} is <Txt size={20} color={theme.gold} style={{ lineHeight: 29 }}>{whole(Math.abs(change.change))} {change.change > 0 ? 'higher' : 'lower'}</Txt> than {than}.
    </Txt>
  );
}

function ChangeText({ item }: { item: CategoryChange }) {
  const { theme } = useApp();
  if (item.change === null) return null;
  const [more, less] = theme.isDark ? [chart.moreDark, chart.lessDark] : [chart.moreLight, chart.lessLight];
  const text = item.before === 0 ? 'New' : item.change === 0 ? 'Same' : `${whole(Math.abs(item.change))} ${item.change > 0 ? 'more' : 'less'}`;
  return <Txt size={13} color={item.before === 0 || item.change === 0 ? theme.muted : item.change > 0 ? more : less}>{text}</Txt>;
}

export function WeekInsights() {
  const { theme, today, entries, accounts, categories, settings } = useApp();
  const startedOn = settings.startedOn!;
  const status = weekStatus({ today, entries, accounts, categories, weeklyLimit: settings.weeklyLimit, startedOn });
  const changes = byCategory(everydaySpends(entries, categories), sameWeekSoFar(today), startedOn);
  const compared = changes.some((c) => c.change !== null);
  const share = status.left > 0 && status.week.to !== today ? status.perDay : 0;
  const top = Math.max(1, share, ...status.days.map((d) => d.spent));

  return (
    <View>
      <Sentence change={headline(changes.filter((c) => c.categoryId !== UNLOGGED))} than="by this time last week" waiting={changes.length ? 'Comparisons start after your first full week.' : 'Nothing logged this week yet.'} />

      <Section title="Spent each day" side={`${whole(status.spent)} so far`}>
        {status.spent > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 4 }}>
            <Key color={chart.bar} text={`Cash ${whole(status.cash)}`} />
            <Key color={chart.upi} text={`UPI ${whole(status.spent - status.cash)}`} />
          </View>
        )}
        <View style={styles.bars}>
          {status.days.map(({ day, spent, cash }) => {
            const future = day > today;
            const value = future ? share : spent;
            const short = weekdayName(day).slice(0, 3);
            return (
              <View key={day} style={styles.barColumn} accessible accessibilityLabel={future ? `${weekdayName(day)}, ${whole(value)} to spend` : `${weekdayName(day)}, ${whole(cash)} in cash, ${whole(spent - cash)} by UPI`}>
                {(value > 0 || !future) && day >= startedOn && <Txt size={12} color={future ? theme.muted : theme.text} numberOfLines={1} maxFontSizeMultiplier={1}>{Math.round(value / 100).toLocaleString('en-IN')}</Txt>}
                {future || !spent ? (
                  <View style={[{ width: '100%', height: Math.max(value ? 4 : 2, (value / top) * 100), borderRadius: Math.min(6, 2 + (value / top) * 20) }, !future ? { backgroundColor: theme.line } : value > 0 && { borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.border }]} />
                ) : (
                  <View style={{ width: '100%', gap: 2 }}>
                    {spent > cash && <View style={{ height: Math.max(4, ((spent - cash) / top) * 100), borderRadius: 5, backgroundColor: chart.upi }} />}
                    {cash > 0 && <View style={{ height: Math.max(4, (cash / top) * 100), borderRadius: 5, backgroundColor: chart.bar }} />}
                  </View>
                )}
                <Txt size={13} color={day === today ? theme.gold : theme.muted} maxFontSizeMultiplier={1}>{short}</Txt>
              </View>
            );
          })}
        </View>
        {share > 0 && <Txt size={13} color={theme.muted}>Dashed days show {whole(share)} a day, your share till Sunday.</Txt>}
      </Section>

      {status.bills > 0 && (
        <Section title="Bills this week" side={whole(status.bills)}>
          <Txt size={13} color={theme.muted} style={{ marginTop: -8 }}>Not counted in your weekly limit.</Txt>
        </Section>
      )}

      <Section title="Left of your limit" side={status.left < 0 ? `${whole(-status.left)} over` : `${whole(status.left)} of ${whole(status.limit)}`}>
        <CashLine status={status} startedOn={startedOn} />
      </Section>

      {changes.length > 0 && (
        <Section title={compared ? 'Compared with last week' : 'By category'} side={compared ? `By ${weekdayName(today)}` : 'This week'}>
          <View>
            {changes.map((c) => (
              <View key={c.categoryId} style={[styles.compare, { borderBottomColor: theme.line }]}>
                <Txt style={{ flex: 1 }} numberOfLines={1}>{categories.find((x) => x.id === c.categoryId)?.name ?? 'Other'}</Txt>
                <Txt>{whole(c.now)}</Txt>
                {compared && <View style={{ width: 88, alignItems: 'flex-end' }}><ChangeText item={c} /></View>}
              </View>
            ))}
          </View>
        </Section>
      )}
    </View>
  );
}

function CashLine({ status, startedOn }: { status: WeekStatus; startedOn: string }) {
  const { theme, today } = useApp();
  const [width, setWidth] = useState(0);
  const H = 116;
  const first = startedOn > status.week.from ? daysBetween(status.week.from, startedOn) : 0;
  const now = daysBetween(status.week.from, today);
  const x = (edge: number) => (edge / 7) * width;
  const y = (left: Paise) => 8 + (1 - Math.max(0, Math.min(1, status.limit ? left / status.limit : 0))) * (H - 16);

  let left = status.limit;
  let path = `M${x(first)} ${y(left)}`;
  for (let i = first; i <= now; i++) {
    left -= status.days[i].spent;
    path += `L${x(i + 1)} ${y(left)}`;
  }
  const over = status.left < 0;
  const end = Math.max(0, status.leftAtThisPace);
  const lastDay = status.week.to === today;
  const words = over
    ? `You’re ${whole(-status.left)} over this week’s limit.`
    : lastDay
      ? `You’re ending the week with ${whole(status.left)} left.`
      : status.leftAtThisPace > 0
        ? `At this pace you’ll finish Sunday with about ${whole(end)}.`
        : 'At this pace you’ll reach your limit before Sunday.';

  return (
    <View style={{ gap: 8 }} accessible accessibilityLabel={words}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: H }}>
        {width > 0 && (
          <Svg width={width} height={H}>
            <Line x1={0} y1={y(0)} x2={width} y2={y(0)} stroke={theme.line} strokeWidth={1} />
            <Line x1={x(first)} y1={y(status.limit)} x2={width - 2} y2={y(0)} stroke={theme.muted} strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="2 7" strokeLinecap="round" />
            {!over && !lastDay && <Line x1={x(now + 1)} y1={y(left)} x2={width - 2} y2={y(end)} stroke={theme.gold} strokeWidth={2.5} strokeDasharray="1 8" strokeLinecap="round" />}
            <Path d={path} stroke={theme.gold} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx={Math.min(x(now + 1), width - 8)} cy={y(left)} r={6} fill={theme.background} stroke={theme.gold} strokeWidth={3} />
          </Svg>
        )}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {status.days.map(({ day }) => <Txt key={day} size={13} color={day === today ? theme.gold : theme.muted} maxFontSizeMultiplier={1} style={{ flex: 1, textAlign: 'center' }}>{weekdayName(day).slice(0, 3)}</Txt>)}
      </View>
      <Txt size={13} color={theme.muted}>{words}{!over && !lastDay ? ' The grey line would use it all.' : ''}</Txt>
    </View>
  );
}

export function MonthInsights() {
  const { theme, today, entries, accounts, categories, bills, settings } = useApp();
  const [all, setAll] = useState(false);
  const startedOn = settings.startedOn!;
  const month = monthOf(today);
  const lastMonth = MONTH_NAMES[(Number(today.slice(5, 7)) + 10) % 12];
  const changes = byCategory(entries, sameMonthSoFar(today), startedOn);
  const compared = changes.some((c) => c.change !== null);
  const f = forecast(entries, categories, today, startedOn, bills);
  const s = split(entries, accounts, month);
  const targets: Record<Label, number> = { need: settings.needsTarget, want: settings.wantsTarget, savings: 100 - settings.needsTarget - settings.wantsTarget };
  const biggest = Math.max(1, ...changes.map((c) => c.now));
  const shown = all ? changes : changes.slice(0, 5);

  if (!changes.length && !s.received) return <Txt size={20} style={{ lineHeight: 29 }}>Nothing logged this month yet.</Txt>;
  return (
    <View>
      <Sentence change={headline(changes.filter((c) => c.categoryId !== UNLOGGED))} than={`by this date in ${lastMonth}`} waiting="Comparisons start after your first full month." />

      <View style={[styles.forecast, { backgroundColor: theme.surface }]}>
        <Txt color={theme.muted} accessibilityRole="header">Likely spend by {Number(month.to.slice(8))} {MONTH_NAMES[Number(today.slice(5, 7)) - 1]}</Txt>
        <Txt size={44} weight={500} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1} style={{ lineHeight: 58, letterSpacing: -1.4 }}>{whole(f.total)}</Txt>
        <View style={{ flexDirection: 'row', gap: 3, marginTop: 8 }}>
          <View style={{ flex: Math.max(1, f.spent), height: 8, borderRadius: 4, backgroundColor: fixed.goldFill }} />
          {f.toGo > 0 && <View style={{ flex: f.toGo, height: 8, borderRadius: 4, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.gold }} />}
        </View>
        <View style={[styles.between, { marginTop: 10, flexWrap: 'wrap' }]}>
          <Txt size={13}>{whole(f.spent)} spent</Txt>
          <Txt size={13} color={theme.muted}>About {whole(f.toGo)} to go</Txt>
        </View>
        <Txt size={13} color={theme.muted} style={{ marginTop: 8 }}>
          {f.daysLeft ? `${whole(f.perDay)} a day for ${f.daysLeft} more ${f.daysLeft === 1 ? 'day' : 'days'}.` : 'Today is the last day.'}
          {f.fixedDue ? ` Includes ${whole(f.fixedDue)} in bills not paid yet.` : ' Rent and bills are left out of the daily amount.'}
        </Txt>
      </View>

      <Section title="Needs, wants, savings" side={s.received ? `Of ${whole(s.received)}` : undefined}>
        {s.percents ? (
          (['need', 'want', 'savings'] as const).map((k) => (
            <View key={k} style={{ gap: 7 }} accessible accessibilityLabel={`${NWS[k]}, ${whole(s.amounts[k])}, ${s.percents![k]} percent. Target ${targets[k]} percent`}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Txt style={{ flex: 1 }}>{NWS[k]}</Txt>
                <Txt color={theme.muted}>{whole(s.amounts[k])}</Txt>
                <Txt weight={500} style={{ minWidth: 44, textAlign: 'right' }}>{s.percents![k]}%</Txt>
              </View>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: theme.raised }}>
                <View style={{ width: `${Math.max(0, Math.min(100, s.percents![k]))}%`, height: 8, borderRadius: 4, backgroundColor: fixed.goldFill }} />
                <View style={{ position: 'absolute', left: `${Math.min(99, targets[k])}%`, top: -4, width: 2, height: 16, backgroundColor: theme.text }} />
              </View>
              <Txt size={13} color={theme.muted}>Target {targets[k]}%</Txt>
            </View>
          ))
        ) : (
          <Txt color={theme.muted}>Record money you receive in Accounts, and this will show how much goes to each.</Txt>
        )}
      </Section>

      {changes.length > 0 && (
        <Section title="Where it went" side={compared ? `Against ${lastMonth}` : 'This month'}>
          {shown.map((c) => (
            <View key={c.categoryId} style={{ gap: 6 }}>
              <View style={styles.between}>
                <Txt>{categories.find((x) => x.id === c.categoryId)?.name ?? 'Other'}</Txt>
                <Txt>{whole(c.now)}</Txt>
              </View>
              <View style={{ width: `${Math.max(1.5, (c.now / biggest) * 100)}%`, height: 8, borderRadius: 4, backgroundColor: chart.bar }} />
              <ChangeText item={c} />
            </View>
          ))}
          {changes.length > 5 && (
            <Tap onPress={() => setAll(!all)} style={[styles.showAll, { borderColor: theme.border }]}><Txt color={theme.gold}>{all ? 'Show fewer' : `Show all ${changes.length} categories`}</Txt></Tap>
          )}
        </Section>
      )}
    </View>
  );
}

const NWS: Record<Label, string> = { need: 'Needs', want: 'Wants', savings: 'Savings' };

const styles = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 12 },
  bars: { height: 146, flexDirection: 'row', gap: 8 },
  barColumn: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', gap: 4 },
  compare: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1 },
  forecast: { borderRadius: 24, padding: 20, marginTop: 20 },
  showAll: { height: 48, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
