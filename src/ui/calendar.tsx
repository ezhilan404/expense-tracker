import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { addDays, monthOf, weekdayIndex, type Day } from '../rules/dates';
import { useApp } from '../state/app-data';
import { Icon } from './icons';
import { Sheet, Tap, Txt } from './kit';
import { dayLabel, MONTH_NAMES } from './labels';
import { fixed } from './theme';

/** Picks one day. Spends are in the past, and bills are in the future. */
export function Calendar({ title, value, until, from: earliest, note, onPick, onClose }: { title: string; value: Day; from?: Day; until?: Day; note?: string; onPick: (day: Day) => void; onClose: () => void }) {
  const { theme, today } = useApp();
  const [month, setMonth] = useState(monthOf(value).from);
  const { from, to } = monthOf(month);
  const days = [...Array<null>(weekdayIndex(from)).fill(null), ...Array.from({ length: Number(to.slice(8)) }, (_, i) => addDays(from, i))];
  const first = !!earliest && from <= earliest;
  const last = !!until && to >= until;
  return (
    <Sheet title={title} onClose={onClose}>
      <View style={styles.top}>
        <Tap onPress={() => setMonth(monthOf(addDays(from, -1)).from)} disabled={first} accessibilityLabel="Earlier month" style={[styles.arrow, first && { opacity: 0.3 }]}><Icon name="back" color={theme.text} /></Tap>
        <Txt size={16} weight={500}>{MONTH_NAMES[Number(from.slice(5, 7)) - 1]} {from.slice(0, 4)}</Txt>
        <Tap onPress={() => setMonth(addDays(to, 1))} disabled={last} accessibilityLabel="Later month" style={[styles.arrow, last && { opacity: 0.3 }, { transform: [{ rotate: '180deg' }] }]}><Icon name="back" color={theme.text} /></Tap>
      </View>
      <View style={styles.grid}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <View key={i} style={[styles.day, { height: 28 }]}><Txt size={13} color={theme.muted}>{d}</Txt></View>)}
        {days.map((day, i) => {
          if (!day) return <View key={i} style={styles.day} />;
          const on = day === value;
          const out = (!!earliest && day < earliest) || (!!until && day > until);
          return (
            <Tap key={i} onPress={() => { onPick(day); onClose(); }} disabled={out} accessibilityLabel={dayLabel(day, today)} accessibilityState={{ selected: on, disabled: out }} style={styles.day}>
              <View style={[styles.circle, on && { backgroundColor: fixed.goldFill }]}><Txt color={on ? fixed.onGold : out ? theme.border : day === today ? theme.gold : theme.text} maxFontSizeMultiplier={1.1}>{Number(day.slice(8))}</Txt></View>
            </Tap>
          );
        })}
      </View>
      {note && <Txt size={13} color={theme.muted}>{note}</Txt>}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', minHeight: 316, alignContent: 'flex-start' },
  day: { width: '14.28%', height: 48, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
