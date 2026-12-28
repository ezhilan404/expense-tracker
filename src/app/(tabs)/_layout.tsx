import { router } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '../../state/app-data';
import { Icon } from '../../ui/icons';
import { Tap, ToastBar } from '../../ui/kit';
import { fixed } from '../../ui/theme';

function TabButton({ icon, label, isFocused, href: _href, ...rest }: TabTriggerSlotProps & { icon: string; label: string }) {
  const { theme } = useApp();
  return (
    <Tap {...rest} style={styles.tab} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: isFocused }}>
      <Icon name={icon} color={isFocused ? theme.gold : theme.muted} />
    </Tap>
  );
}

export default function TabsLayout() {
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 12);
  return (
    <Tabs style={{ flex: 1, backgroundColor: theme.background }}>
      <TabSlot style={{ flex: 1 }} />
      <ToastBar bottom={bottom + 88} />
      <TabList style={[styles.bar, { paddingBottom: bottom, borderTopColor: theme.line, backgroundColor: theme.background }]}>
        <TabTrigger name="home" href="/" asChild><TabButton icon="home" label="Home" /></TabTrigger>
        <TabTrigger name="history" href="/history" asChild><TabButton icon="history" label="History" /></TabTrigger>
        <View style={styles.tab}>
          <Tap accessibilityLabel="Add a spend" onPress={() => router.push('/spend')} style={styles.add}>
            <Icon name="plus" color={fixed.onGold} size={27} weight={2} />
          </Tap>
        </View>
        <TabTrigger name="insights" href="/insights" asChild><TabButton icon="insights" label="Insights" /></TabTrigger>
        <TabTrigger name="accounts" href="/accounts" asChild><TabButton icon="accounts" label="Accounts" /></TabTrigger>
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, paddingHorizontal: 12, borderTopWidth: 1 },
  tab: { flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' },
  add: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: fixed.goldFill },
});
