import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useApp } from '../../state/app-data';
import { MonthInsights, WeekInsights } from '../../ui/insight-tabs';
import { Screen, Tap, Txt } from '../../ui/kit';
import { fixed } from '../../ui/theme';

export default function Insights() {
  const { theme } = useApp();
  const [tab, setTab] = useState<'Week' | 'Month'>('Week');
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.page}>
        <Txt size={24} weight={500} accessibilityRole="header">Insights</Txt>
        <View style={[styles.tabs, { backgroundColor: theme.surface }]}>
          {(['Week', 'Month'] as const).map((t) => (
            <Tap key={t} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: t === tab }} style={[styles.tab, t === tab && { backgroundColor: fixed.goldFill }]}>
              <Txt weight={500} color={t === tab ? fixed.onGold : theme.muted}>{t}</Txt>
            </Tap>
          ))}
        </View>
        {tab === 'Week' ? <WeekInsights /> : <MonthInsights />}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 90, gap: 16 },
  tabs: { flexDirection: 'row', padding: 4, borderRadius: 16 },
  tab: { flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
