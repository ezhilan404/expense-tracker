import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SectionList, StyleSheet, TextInput, View } from 'react-native';

import type { EntryFilter } from '../../data/store';
import { formatRupees } from '../../rules/money';
import { spending, type Entry } from '../../rules/types';
import { useApp } from '../../state/app-data';
import { EntryRow } from '../../ui/entry-row';
import { Icon } from '../../ui/icons';
import { Chip, Screen, Tap, Txt } from '../../ui/kit';
import { dayLabel, LABELS } from '../../ui/labels';
import { SwipeToDelete } from '../../ui/swipe-to-delete';
import { fixed } from '../../ui/theme';

type FilterKey = 'categoryId' | 'accountKind' | 'label';

const spent = (list: Entry[]) => list.reduce((sum, e) => sum + spending(e), 0);

export default function History() {
  const { theme, today, store, entries, categories, change, showToast } = useApp();
  // Changes after an import, so what was just added is in view.
  const { top } = useLocalSearchParams<{ top?: string }>();
  const list = useRef<SectionList<Entry, { day: string; data: Entry[] }>>(null);
  const [filter, setFilter] = useState<EntryFilter>({});
  const [open, setOpen] = useState<FilterKey | null>(null);
  const [rows, setRows] = useState<Entry[]>(entries);
  /** The entry Undo just brought back, so its row opens smoothly. */
  const [restored, setRestored] = useState<string | null>(null);
  /** Changes after a failed delete, so the row that slid away is drawn again. */
  const [attempt, setAttempt] = useState(0);
  const active = !!(filter.search?.trim() || filter.categoryId || filter.accountKind || filter.label);

  useEffect(() => {
    if (!top) return;
    setFilter({});
    list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
  }, [top]);

  // Runs again when the filter or the data changes. A slower, older search never replaces a newer one.
  useEffect(() => {
    let current = true;
    store.entries(filter).then((found) => current && setRows(found)).catch(() => current && showToast({ text: 'History couldn’t be loaded. Please try again.' }));
    return () => {
      current = false;
    };
  }, [store, filter, entries, showToast]);

  const sections = useMemo(() => {
    const byDay = new Map<string, Entry[]>();
    for (const e of rows) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
    return [...byDay].map(([day, data]) => ({ day, data }));
  }, [rows]);

  // NWS is needs, wants, savings. Mode is how it was paid.
  const filters: { key: FilterKey; name: string; spoken: string; options: { value: string; text: string }[] }[] = [
    { key: 'label', name: 'NWS', spoken: 'Needs, wants, savings', options: Object.entries(LABELS).map(([value, text]) => ({ value, text })) },
    { key: 'categoryId', name: 'Category', spoken: 'Category', options: categories.map((c) => ({ value: c.id, text: c.name })) },
    { key: 'accountKind', name: 'Mode', spoken: 'Payment mode', options: [{ value: 'cash', text: 'Cash' }, { value: 'bank', text: 'UPI' }] },
  ];
  const opened = filters.find((f) => f.key === open);

  const remove = async (entry: Entry) => {
    const name = entry.name || categories.find((c) => c.id === entry.categoryId)?.name || 'entry';
    setRestored(null);
    try {
      await change((s) => s.deleteEntry(entry.id));
    } catch {
      setAttempt((n) => n + 1);
      showToast({ text: 'That couldn’t be deleted. Please try again.' });
      return;
    }
    showToast({
      text: `Deleted ${name}, ${formatRupees(entry.amount)}`,
      undo: () => {
        setRestored(entry.id);
        return change((s) => s.undoDelete(entry.id));
      },
    });
  };

  return (
    <Screen>
      <View style={styles.top}>
        <Txt size={24} weight={500} accessibilityRole="header">History</Txt>
        <View style={[styles.search, { backgroundColor: theme.surface }]}>
          <Icon name="search" color={theme.muted} size={20} />
          <TextInput value={filter.search ?? ''} onChangeText={(search) => setFilter({ ...filter, search })} placeholder="Search a name or amount" placeholderTextColor={theme.muted} accessibilityLabel="Search spends" returnKeyType="search" maxFontSizeMultiplier={1.3} style={[styles.input, { color: theme.text }]} />
        </View>
        <View style={styles.filters}>
          {filters.map((f) => {
            const chosen = f.options.find((o) => o.value === filter[f.key]);
            return (
              <Tap key={f.key} onPress={() => setOpen(open === f.key ? null : f.key)} accessibilityLabel={chosen ? `${f.spoken}: ${chosen.text}` : f.spoken} accessibilityState={{ expanded: open === f.key }} style={[styles.filter, { borderColor: chosen || open === f.key ? theme.gold : theme.border }, chosen && { backgroundColor: fixed.goldFill, borderColor: fixed.goldFill }]}>
                <Txt size={14} color={chosen ? fixed.onGold : theme.text} maxFontSizeMultiplier={1.15}>{chosen?.text ?? f.name}</Txt>
              </Tap>
            );
          })}
        </View>
        {opened && (
          <View style={[styles.options, { backgroundColor: theme.surface }]}>
            {opened.options.map((o) => {
              const on = filter[opened.key] === o.value;
              return <Chip key={o.value} label={o.text} on={on} onPress={() => { setFilter({ ...filter, [opened.key]: on ? undefined : o.value }); setOpen(null); }} />;
            })}
          </View>
        )}
        {active && rows.length > 0 && (
          <View style={styles.found}>
            <Txt accessibilityLiveRegion="polite">{rows.length} {rows.length === 1 ? 'spend' : 'spends'}, {formatRupees(spent(rows))}</Txt>
            <Tap onPress={() => { setFilter({}); setOpen(null); }} style={styles.clear}><Txt color={theme.gold}>Clear</Txt></Tap>
          </View>
        )}
      </View>

      <SectionList
        ref={list}
        sections={sections}
        keyExtractor={(e) => e.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 90 }}
        renderSectionHeader={({ section }) => (
          <View style={styles.day}>
            <Txt weight={500} accessibilityRole="header">{dayLabel(section.day, today)}</Txt>
            {spent(section.data) > 0 && <Txt size={14} color={theme.muted}>{formatRupees(spent(section.data))}</Txt>}
          </View>
        )}
        renderItem={({ item }) => (
          <SwipeToDelete key={attempt} onDelete={() => void remove(item)} appear={item.id === restored}>
            <View accessibilityActions={[{ name: 'delete', label: 'Delete' }]} onAccessibilityAction={() => void remove(item)}>
              <EntryRow entry={item} />
            </View>
          </SwipeToDelete>
        )}
        ListEmptyComponent={
          <Txt color={theme.muted} style={styles.empty}>{active ? 'No spends match. Try another word or clear the filters.' : 'Nothing here yet. Tap + to log your first spend.'}</Txt>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 8, gap: 12 },
  search: { height: 48, borderRadius: 16, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, minWidth: 0, height: 48, padding: 0, fontFamily: 'Poppins_400Regular', fontSize: 15 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { flexGrow: 1, flexShrink: 0, height: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12, borderRadius: 18 },
  found: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  clear: { height: 44, justifyContent: 'center' },
  day: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 14, paddingBottom: 4 },
  empty: { textAlign: 'center', paddingVertical: 56, paddingHorizontal: 20 },
});
