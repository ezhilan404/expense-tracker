import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { UNLOGGED } from '../rules/categories';
import { billsNear, type Choice, type ImportItem } from '../rules/import';
import { formatRupees } from '../rules/money';
import type { Account, Category, Label } from '../rules/types';
import type { Bill } from '../rules/bills';
import { useApp } from '../state/app-data';
import { BigButton, Chip, Sheet, Tap, Toggle, Txt } from './kit';
import { LABELS, NEXT_LABEL, shortDay } from './labels';

/** One short line saying what a payment will become. */
export function describeChoice(item: ImportItem, app: { accounts: Account[]; categories: Category[]; bills: Bill[] }): string {
  const { choice, row } = item;
  const category = (id: string) => app.categories.find((c) => c.id === id)?.name ?? 'Other';
  if (!choice) return row.direction === 'in' ? 'Money in. What was it?' : 'Pick a category';
  if (choice.kind === 'spend') return `${category(choice.categoryId)}, ${LABELS[choice.label].toLowerCase()}`;
  if (choice.kind === 'refund') return `Paid you back, ${category(choice.categoryId)}`;
  if (choice.kind === 'bill') return `Pays your ${app.bills.find((b) => b.id === choice.billId)?.name ?? ''} bill`;
  if (choice.kind === 'income') return 'Money received';
  if (choice.kind === 'skip') return 'Won’t be added';
  const other = app.accounts.find((a) => a.id === choice.accountId);
  return `${row.direction === 'out' ? 'Moved to' : 'Moved from'} ${other?.kind === 'cash' ? 'wallet' : other?.name}`;
}

type Kind = Choice['kind'];

/** What was this payment? */
export function ChoiceSheet({ item, accountId, onDone, onClose }: { item: ImportItem; accountId: string; onDone: (item: ImportItem, remember: boolean) => void; onClose: () => void }) {
  const { theme, accounts, categories, bills } = useApp();
  const { height } = useWindowDimensions();
  const { row, choice } = item;
  const out = row.direction === 'out';
  const others = accounts.filter((a) => a.id !== accountId);
  const near = billsNear(bills, accountId, row.day);

  const [adding, setAdding] = useState(item.status !== 'same');
  const [kind, setKind] = useState<Kind | null>(choice?.kind ?? (out ? 'spend' : null));
  const [categoryId, setCategoryId] = useState(choice && 'categoryId' in choice ? choice.categoryId : null);
  const [label, setLabel] = useState<Label | null>(choice && 'label' in choice ? choice.label : null);
  const [otherId, setOtherId] = useState(choice?.kind === 'transfer' ? choice.accountId : others.length === 1 ? others[0].id : null);
  const [billId, setBillId] = useState(choice?.kind === 'bill' ? choice.billId : near.length === 1 ? near[0].id : null);
  const [remember, setRemember] = useState(item.payeeKey !== 'cash');

  const kinds: [Kind, string][] = out
    ? [['spend', 'Spend'], ...(near.length ? [['bill', 'A bill'] as [Kind, string]] : []), ['transfer', 'To my account'], ['skip', 'Leave out']]
    : [['income', 'Money received'], ['refund', 'Paid me back'], ['transfer', 'From my account'], ['skip', 'Leave out']];

  const made = (): Choice | null => {
    if (kind === 'spend' || kind === 'refund') return categoryId && label ? { kind, categoryId, label } : null;
    if (kind === 'transfer') return otherId ? { kind, accountId: otherId } : null;
    if (kind === 'bill') return billId ? { kind, billId } : null;
    return kind ? { kind } : null;
  };
  const result = made();
  const canRemember = out && item.payeeKey !== 'cash' && (kind === 'spend' || kind === 'transfer' || kind === 'bill');

  return (
    <Sheet title={item.name} onClose={onClose}>
      <Txt color={theme.muted} style={{ marginTop: -10 }}>{shortDay(row.day)}, {out ? '' : '+'}{formatRupees(row.amount)}</Txt>
      {!adding ? (
        <>
          <Txt>This looks like {item.match!.name || 'an entry'} from {shortDay(item.match!.day)}, which you’ve already added. It won’t be added twice.</Txt>
          <BigButton label="That’s right" onPress={onClose} />
          <Tap onPress={() => setAdding(true)} style={styles.other}><Txt color={theme.gold}>It’s a different payment</Txt></Tap>
        </>
      ) : (
        <>
          <ScrollView style={{ maxHeight: height * 0.55 }} contentContainerStyle={{ gap: 12, paddingBottom: 4 }}>
            <Txt size={13} color={theme.muted}>What was it?</Txt>
            <View style={styles.chips}>{kinds.map(([k, name]) => <Chip key={k} label={name} on={k === kind} onPress={() => setKind(k)} />)}</View>

            {(kind === 'spend' || kind === 'refund') && (
              <>
                <Txt size={13} color={theme.muted}>{kind === 'spend' ? 'Category' : 'What was it for? It comes off that spending.'}</Txt>
                <View style={styles.chips}>
                  {categories.filter((c) => c.id !== UNLOGGED).map((c) => <Chip key={c.id} label={c.name} on={c.id === categoryId} onPress={() => { setCategoryId(c.id); setLabel(c.label); }} />)}
                </View>
                {label && (
                  <Tap onPress={() => setLabel(NEXT_LABEL[label])} accessibilityLabel={`${LABELS[label]}, tap to change`} style={[styles.label, { borderColor: theme.border }]}><Txt weight={500} color={theme.gold}>{LABELS[label]}</Txt></Tap>
                )}
              </>
            )}
            {kind === 'transfer' && <View style={styles.chips}>{others.map((a) => <Chip key={a.id} label={a.kind === 'cash' ? 'Wallet cash' : a.name} on={a.id === otherId} onPress={() => setOtherId(a.id)} />)}</View>}
            {kind === 'transfer' && !others.some((a) => a.kind === 'bank') && <Txt size={13} color={theme.muted}>For another bank account, add it in Accounts first.</Txt>}
            {kind === 'bill' && <View style={styles.chips}>{near.map((b) => <Chip key={b.id} label={`${b.name}, ${formatRupees(b.amount)}`} on={b.id === billId} onPress={() => setBillId(b.id)} />)}</View>}
            {kind === 'income' && <Txt size={13} color={theme.muted}>Counts as money you got, like pocket money or salary.</Txt>}
            {kind === 'skip' && <Txt size={13} color={theme.muted}>It won’t be added, and later imports won’t ask again.</Txt>}

            {canRemember && (
              <View style={[styles.remember, { backgroundColor: theme.surface }]}>
                <View style={{ flex: 1 }}>
                  <Txt numberOfLines={1}>Remember for {item.name}</Txt>
                  <Txt size={13} color={theme.muted}>Fills in their other payments too</Txt>
                </View>
                <Toggle value={remember} onChange={setRemember} label={`Remember for ${item.name}`} />
              </View>
            )}
          </ScrollView>
          <BigButton label="Done" onPress={() => result && onDone({ ...item, status: 'new', choice: result }, canRemember && remember)} disabled={!result} />
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { alignSelf: 'flex-start', minWidth: 108, height: 44, borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  remember: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 10 },
  other: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
