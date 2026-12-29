import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, ScrollView, SectionList, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openStatement, PasswordNeeded, pickStatement } from '../phone/statement';
import { checkAgainst, planImport, type ImportItem, type Payee } from '../rules/import';
import { formatRupees } from '../rules/money';
import { StatementError, type StatementRow } from '../rules/statement';
import { useApp } from '../state/app-data';
import { ChoiceSheet, describeChoice } from '../ui/import-choice';
import { BackBar, BigButton, Chip, Screen, Sheet, Tap, ToastBar, Txt } from '../ui/kit';
import { shortDay } from '../ui/labels';

type Finished = { importId: string; items: ImportItem[] };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Reads a bank statement, shows what's missing from the app, and adds it once you agree. */
export default function Import() {
  const app = useApp();
  const { theme, accounts, entries, categories, bills, store, change, showToast } = app;
  const insets = useSafeAreaInsets();
  const banks = accounts.filter((a) => a.kind === 'bank');
  const [accountId, setAccountId] = useState(banks[0]?.id ?? '');
  const account = accounts.find((a) => a.id === accountId);
  const [locked, setLocked] = useState<{ uri: string; wrong: boolean } | null>(null);
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<StatementRow[]>([]);
  const [items, setItems] = useState<ImportItem[] | null>(null);
  const [early, setEarly] = useState(0);
  const [remember, setRemember] = useState<Payee[]>([]);
  const [open, setOpen] = useState<ImportItem | null>(null);
  const [touched, setTouched] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [finished, setFinished] = useState<Finished | null>(null);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/accounts'));
  const unsaved = touched && !finished;
  const back = useCallback(() => {
    if (unsaved) setLeaving(true);
    else close();
    return true;
  }, [unsaved]);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', back);
    return () => listener.remove();
  }, [back]);

  const read = async (uri: string, secret: string) => {
    if (!account) return;
    setBusy(true);
    setProblem('');
    try {
      const found = await openStatement(uri, secret);
      const [payees, leftOut] = await Promise.all([store.payees(), store.leftOut(account.id)]);
      const plan = planImport({ rows: found, account, accounts, entries, categories, bills, payees, leftOut });
      setRows(found);
      setItems(plan.items);
      setEarly(plan.early);
      setLocked(null);
      setPassword('');
    } catch (e) {
      if (e instanceof PasswordNeeded) setLocked({ uri, wrong: secret !== '' });
      else {
        setLocked(null);
        setProblem(e instanceof StatementError ? e.message : 'That statement couldn’t be read. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const pick = async () => {
    try {
      const uri = await pickStatement();
      if (uri) await read(uri, '');
    } catch {
      setProblem('That file couldn’t be opened. Please try again.');
    }
  };

  const decide = (item: ImportItem, keep: boolean) => {
    const { choice, payeeKey, row } = item;
    setTouched(true);
    setOpen(null);
    const keeps = keep && row.direction === 'out' && (choice?.kind === 'spend' || choice?.kind === 'transfer' || choice?.kind === 'bill');
    if (keeps) setRemember((list) => [...list.filter((p) => p.key !== payeeKey), { key: payeeKey, choice }]);
    else setRemember((list) => list.filter((p) => p.key !== payeeKey));
    setItems((list) =>
      list!.map((i) => {
        if (i.row.ref === row.ref) return item;
        // One answer fills in the same payee's other payments. A bill is only ever paid once.
        const alike = keeps && choice.kind !== 'bill' && i.payeeKey === payeeKey && i.status === 'new' && i.row.direction === 'out' && (!i.choice || i.choice.kind === 'spend');
        return alike ? { ...i, choice } : i;
      }),
    );
  };

  const groups = useMemo(() => {
    const list = items ?? [];
    return {
      needs: list.filter((i) => i.status === 'new' && !i.choice),
      ready: list.filter((i) => i.status === 'new' && i.choice && i.choice.kind !== 'skip'),
      skipped: list.filter((i) => i.status === 'new' && i.choice?.kind === 'skip'),
      same: list.filter((i) => i.status === 'same'),
      done: list.filter((i) => i.status === 'done'),
    };
  }, [items]);

  const save = async () => {
    if (!items || !account) return;
    setBusy(true);
    try {
      const importId = await change((s) => s.saveImport(account.id, items, remember));
      setFinished({ importId, items });
    } catch {
      showToast({ text: 'That couldn’t be saved, so nothing was added. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  const bottom = Math.max(insets.bottom, 16);

  if (finished && account) return <Done finished={finished} rows={rows} accountId={account.id} onClose={close} />;

  if (!items) {
    return (
      <Screen>
        <BackBar title="Import a statement" onBack={close} />
        <ScrollView contentContainerStyle={[styles.start, { paddingBottom: bottom }]} keyboardShouldPersistTaps="handled">
          {banks.length > 1 && (
            <View style={{ gap: 10 }}>
              <Txt color={theme.muted}>Which account is it for?</Txt>
              <View style={styles.chips}>{banks.map((b) => <Chip key={b.id} label={b.name} on={b.id === accountId} onPress={() => setAccountId(b.id)} />)}</View>
            </View>
          )}
          <Txt size={17} style={{ lineHeight: 26 }}>Choose the PDF statement from your bank’s app, website or email.</Txt>
          <Txt color={theme.muted}>It’s read on this phone and never sent anywhere. You check everything before it’s added.</Txt>
          {!!problem && <View style={[styles.card, { backgroundColor: theme.surface }]}><Txt accessibilityLiveRegion="polite">{problem}</Txt></View>}
          <BigButton label={busy ? 'Reading…' : 'Choose statement'} onPress={() => void pick()} disabled={busy || !account} />
        </ScrollView>
        {locked && (
          <Sheet title="This statement is locked" onClose={() => { setLocked(null); setPassword(''); }}>
            <Txt color={theme.muted}>{locked.wrong ? 'That password didn’t work. ' : ''}Your bank’s email says what the password is. Wallet doesn’t keep it.</Txt>
            <TextInput value={password} onChangeText={setPassword} secureTextEntry autoFocus autoCapitalize="none" autoCorrect={false} placeholder="Statement password" placeholderTextColor={theme.muted} accessibilityLabel="Statement password" maxFontSizeMultiplier={1.3} style={[styles.input, { color: theme.text, borderColor: theme.border }]} />
            <BigButton label={busy ? 'Reading…' : 'Open statement'} onPress={() => void read(locked.uri, password)} disabled={busy || !password} />
          </Sheet>
        )}
      </Screen>
    );
  }

  const sections = [
    { title: 'Needs you', data: groups.needs },
    { title: 'Ready', data: groups.ready },
    { title: 'Leaving out', data: groups.skipped },
    { title: 'Already in Wallet', data: groups.same },
  ].filter((s) => s.data.length);
  const known = groups.same.length + groups.done.length;
  const nothing = !groups.needs.length && !groups.ready.length && !groups.skipped.length && !groups.same.length;
  const savable = groups.ready.length + groups.skipped.length + groups.same.length > 0;

  return (
    <Screen style={{ paddingBottom: bottom }}>
      <BackBar title="Review import" onBack={() => void back()} />
      <SectionList
        sections={sections}
        keyExtractor={(i) => i.row.ref}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 16 }}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <Txt color={theme.muted}>{account?.name}, {shortDay(rows[0].day)} to {shortDay(rows[rows.length - 1].day)}. {plural(rows.length, 'payment')} found</Txt>
            <View style={[styles.card, { backgroundColor: theme.surface }]}>
              <Txt size={17} weight={500}>{nothing ? 'Nothing new to add' : `${groups.ready.length} ready, ${groups.needs.length} need you`}</Txt>
              {known > 0 && <Txt size={13} color={theme.muted}>{known} already in Wallet, left out</Txt>}
              {early > 0 && account?.openedOn && <Txt size={13} color={theme.muted}>{early} from before {shortDay(account.openedOn)}, left out. Your starting balance already includes them.</Txt>}
            </View>
          </View>
        }
        renderSectionHeader={({ section }) => <Txt color={theme.gold} weight={500} accessibilityRole="header" style={{ paddingTop: 18, paddingBottom: 2 }}>{section.title}</Txt>}
        renderItem={({ item }) => {
          const detail = item.status === 'same' ? `Matches ${item.match!.name || 'your entry'}, ${shortDay(item.match!.day)}` : describeChoice(item, app);
          const amount = `${item.row.direction === 'in' ? '+' : ''}${formatRupees(item.row.amount)}`;
          return (
            <Tap onPress={() => setOpen(item)} accessibilityLabel={`${item.name}, ${amount}, ${detail}`} accessibilityHint="Opens it to change" style={[styles.row, { borderBottomColor: theme.line }]}>
              <View style={{ flex: 1 }}>
                <Txt size={16} numberOfLines={1}>{item.name}</Txt>
                <Txt size={13} color={theme.muted} numberOfLines={1}>{shortDay(item.row.day)}. {detail}</Txt>
              </View>
              <Txt size={16}>{amount}</Txt>
            </Tap>
          );
        }}
      />
      <View style={{ paddingHorizontal: 22, paddingTop: 8 }}>
        {savable ? <BigButton label={busy ? 'Saving…' : groups.ready.length ? `Add ${groups.ready.length} to Wallet` : 'Finish'} onPress={() => void save()} disabled={busy} /> : <BigButton label={nothing ? 'Done' : 'Pick what each one was'} onPress={close} disabled={!nothing} />}
      </View>
      <ToastBar bottom={bottom + 68} />

      {open && <ChoiceSheet key={open.row.ref} item={open} accountId={accountId} onDone={decide} onClose={() => setOpen(null)} />}
      {leaving && (
        <Sheet title="Leave without adding?" onClose={() => setLeaving(false)}>
          <Txt color={theme.muted}>What you picked for these payments will be lost.</Txt>
          <BigButton label="Keep going" onPress={() => setLeaving(false)} />
          <Tap onPress={close} style={styles.quiet}><Txt color={theme.gold}>Leave</Txt></Tap>
        </Sheet>
      )}
    </Screen>
  );
}

function Done({ finished, rows, accountId, onClose }: { finished: Finished; rows: StatementRow[]; accountId: string; onClose: () => void }) {
  const { theme, today, accounts, entries, change, showToast } = useApp();
  const insets = useSafeAreaInsets();
  const account = accounts.find((a) => a.id === accountId)!;
  const { items, importId } = finished;
  const count = (test: (i: ImportItem) => boolean) => items.filter((i) => i.status === 'new' && i.choice && test(i)).length;
  const waiting = items.filter((i) => i.status === 'new' && !i.choice).length;
  const skipped = count((i) => i.choice!.kind === 'skip');
  const added = count((i) => i.choice!.kind !== 'skip');
  const lines: [string, number][] = [
    ['Spends', count((i) => i.choice!.kind === 'spend')],
    ['Bills paid', count((i) => i.choice!.kind === 'bill')],
    ['Money received', count((i) => i.choice!.kind === 'income')],
    ['Paid you back', count((i) => i.choice!.kind === 'refund')],
    ['Moved between accounts', count((i) => i.choice!.kind === 'transfer')],
    ['Left out', skipped],
    ['Matched to what you’d typed', items.filter((i) => i.status === 'same').length],
  ];
  const { bank, app, extra } = checkAgainst(rows, account, entries);
  const gap = bank - app;

  const undo = async () => {
    try {
      await change((s) => s.undoImport(importId));
      showToast({ text: 'Import undone' });
      onClose();
    } catch {
      showToast({ text: 'That couldn’t be undone. Please try again.' });
    }
  };
  const correct = async () => {
    try {
      await change((s) => s.shiftOpening(accountId, gap, today));
    } catch {
      showToast({ text: 'That couldn’t be changed. Please try again.' });
    }
  };

  return (
    <Screen style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      <ScrollView contentContainerStyle={[styles.start, { paddingTop: 14 }]}>
        <View>
          <Txt size={24} weight={500} accessibilityRole="header">Import finished</Txt>
          <Txt color={theme.muted}>{added} added to Wallet</Txt>
        </View>
        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          <Txt color={theme.muted}>{account.name} on {shortDay(rows[rows.length - 1].day)}</Txt>
          <Txt size={30} weight={500} maxFontSizeMultiplier={1.1}>{formatRupees(app)}</Txt>
          {gap === 0 ? <Txt color={theme.gold}>Matches your statement</Txt> : <Txt>Your statement says {formatRupees(bank)}.</Txt>}
          {gap !== 0 && waiting > 0 && <Txt size={13} color={theme.muted}>{plural(waiting, 'payment')} still {waiting === 1 ? 'needs' : 'need'} you. Import the same file again to finish.</Txt>}
          {gap !== 0 && !waiting && (
            <View style={{ gap: 6, paddingTop: 6 }}>
              {skipped > 0 && <Txt size={13} color={theme.muted}>You left out {plural(skipped, 'payment')}, which can explain it.</Txt>}
              {extra.length > 0 && <Txt size={13} color={theme.muted}>In Wallet but not in the statement:</Txt>}
              {extra.slice(0, 5).map((e) => <Txt key={e.id} size={14}>{e.name || 'No note'}, {shortDay(e.day)}, {formatRupees(e.amount)}</Txt>)}
              {extra.length > 0 && <Txt size={13} color={theme.muted}>Check these in History. The amount or date may be typed wrong.</Txt>}
              {!skipped && !extra.length && <Txt size={13} color={theme.muted}>The balance you started with was probably a little different.</Txt>}
              <Tap onPress={() => void correct()} style={[styles.quiet, { borderWidth: 1, borderColor: theme.border }]}><Txt color={theme.gold}>Use the statement’s balance</Txt></Tap>
            </View>
          )}
        </View>
        <View>
          {lines.filter(([, n]) => n > 0).map(([name, n]) => (
            <View key={name} style={[styles.line, { borderBottomColor: theme.line }]}><Txt>{name}</Txt><Txt>{n}</Txt></View>
          ))}
        </View>
        <Tap onPress={() => void undo()} style={styles.quiet}><Txt color={theme.gold}>Undo this import</Txt></Tap>
      </ScrollView>
      <View style={{ paddingHorizontal: 22, gap: 8 }}><BigButton label="Go to History" onPress={() => router.dismissTo({ pathname: '/history', params: { top: importId } })} /></View>
      <ToastBar bottom={Math.max(insets.bottom, 16) + 68} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  start: { paddingHorizontal: 22, paddingTop: 10, gap: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { borderRadius: 20, padding: 18, gap: 4 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1 },
  line: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  input: { height: 52, borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, fontFamily: 'Poppins_400Regular', fontSize: 16 },
  quiet: { minHeight: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
