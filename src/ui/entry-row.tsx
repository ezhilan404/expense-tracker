import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { formatRupees } from '../rules/money';
import type { Entry } from '../rules/types';
import { useApp } from '../state/app-data';
import { Icon } from './icons';
import { Tap, Txt } from './kit';
import { useTapUnlessSwiped } from './swipe-to-delete';

/** One line in Home and History. Tapping a spend opens it for editing. */
export function EntryRow({ entry }: { entry: Entry }) {
  const { theme, categories, accounts } = useApp();
  const edit = useTapUnlessSwiped(() => entry.type === 'spend' && router.push({ pathname: '/spend', params: { id: entry.id } }));
  const account = accounts.find((a) => a.id === entry.accountId);
  const line = { borderBottomColor: theme.line, backgroundColor: theme.background };

  if (entry.type === 'income' || entry.type === 'transfer') {
    const to = accounts.find((a) => a.id === entry.toAccountId);
    const title = entry.type === 'transfer' ? `${account?.name} to ${to?.name}` : entry.name || `Received in ${account?.name}`;
    return (
      <View style={[styles.quiet, line]}>
        <Icon name={entry.type} color={theme.muted} size={22} weight={1.5} />
        <Txt size={14} color={theme.muted} style={{ flex: 1 }} numberOfLines={1}>{title}</Txt>
        <Txt size={14} color={theme.muted}>{entry.type === 'income' ? '+' : ''}{formatRupees(entry.amount)}</Txt>
      </View>
    );
  }

  const category = categories.find((c) => c.id === entry.categoryId);
  const paid = account?.kind === 'cash' ? 'cash' : 'UPI';
  const back = entry.type === 'refund';
  const title = back ? `${entry.name} paid you back` : entry.name || category?.name || 'Spend';
  return (
    <Tap
      onPress={edit}
      accessibilityLabel={`${title}, ${formatRupees(entry.amount)}, ${category?.name}, ${paid}`}
      accessibilityHint={back ? undefined : 'Opens it to edit'}
      style={[styles.row, line]}
    >
      <Icon name={category?.icon ?? 'unlogged'} color={theme.gold} size={22} weight={1.5} />
      <View style={{ flex: 1 }}>
        <Txt size={16} numberOfLines={1}>{title}</Txt>
        <Txt size={13} color={theme.muted}>{category?.name}, {paid}</Txt>
      </View>
      <Txt size={16}>{back ? '+' : ''}{formatRupees(entry.amount)}</Txt>
    </Tap>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1 },
  quiet: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1 },
});
