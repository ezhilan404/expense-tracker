import { useState } from 'react';
import { StyleSheet, Switch, TextInput, useWindowDimensions, View } from 'react-native';

import type { Store } from '../data/store';
import { formatRupees, parseRupees } from '../rules/money';
import { useApp } from '../state/app-data';
import { BigButton, Chip, Keypad, Sheet, Txt } from './kit';
import { BANKS, fixed } from './theme';

export type SheetName = { kind: 'withdraw' | 'move' | 'receive' | 'add' } | { kind: 'fix'; accountId: string };

/** The amount as it's typed, the number pad and the save button shared by every sheet. */
function AmountForm({ text, setText, label, result, action, valid, run, onClose, done }: {
  text: string; setText: (t: string) => void; label: string; result: string; action: string; valid: boolean;
  run: (store: Store) => Promise<unknown>; onClose: () => void; done: string;
}) {
  const { theme, change, showToast } = useApp();
  const { height } = useWindowDimensions();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await change(run);
      showToast({ text: done });
      onClose();
    } catch {
      setSaving(false);
      setFailed(true);
    }
  };
  return (
    <>
      <View>
        <Txt size={14} color={theme.muted}>{label}</Txt>
        <Txt size={42} weight={500} color={text ? theme.text : theme.muted} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1} accessibilityLiveRegion="polite" style={{ lineHeight: 56, letterSpacing: -1 }}>₹{text || '0'}</Txt>
        <Txt accessibilityLiveRegion="polite" style={{ minHeight: 22 }}>{failed ? 'That couldn’t be saved. Please try again.' : result}</Txt>
      </View>
      <Keypad value={text} onChange={setText} decimals keyHeight={height < 760 ? 44 : 50} />
      <BigButton label={action} onPress={() => void save()} disabled={!valid || saving} />
    </>
  );
}

function Choose({ label, options, value, onChange }: { label: string; options: { id: string; name: string }[]; value: string; onChange: (id: string) => void }) {
  const { theme } = useApp();
  return (
    <View style={{ gap: 6 }}>
      <Txt size={14} color={theme.muted}>{label}</Txt>
      <View style={styles.chips}>{options.map((o) => <Chip key={o.id} label={o.name} on={o.id === value} onPress={() => onChange(o.id)} grow />)}</View>
    </View>
  );
}

/** Withdraw cash and Move money: both move money between your own accounts, so neither counts as spending. */
function Transfer({ toWallet, onClose }: { toWallet: boolean; onClose: () => void }) {
  const { accounts, today, theme } = useApp();
  const wallet = accounts.find((a) => a.kind === 'cash')!;
  const banks = accounts.filter((a) => a.kind === 'bank');
  const [text, setText] = useState('');
  const [fromId, setFrom] = useState((toWallet ? banks[0] : (banks.find((b) => !b.isSavings) ?? banks[0])).id);
  const [toId, setTo] = useState(toWallet ? wallet.id : (banks.find((b) => b.isSavings && b.id !== fromId) ?? banks.find((b) => b.id !== fromId)!).id);
  const from = accounts.find((a) => a.id === fromId)!;
  const to = accounts.find((a) => a.id === toId)!;
  const amount = parseRupees(text) ?? 0;
  const tooMuch = amount > from.balance;
  const pickFrom = (id: string) => {
    setFrom(id);
    if (id === toId) setTo(accounts.find((a) => a.id !== id && a.kind === 'bank')?.id ?? wallet.id);
  };
  return (
    <Sheet title={toWallet ? 'Withdraw cash' : 'Move money'} onClose={onClose}>
      {toWallet && banks.length === 1
        ? <Txt color={theme.muted}>From {from.name} to your wallet. It isn’t counted as spending.</Txt>
        : <Choose label="From" options={toWallet ? banks : accounts} value={fromId} onChange={pickFrom} />}
      {!toWallet && <Choose label="To" options={accounts.filter((a) => a.id !== fromId)} value={toId} onChange={setTo} />}
      {toWallet && <View style={styles.chips}>{['1000', '1500', '2000'].map((a) => <Chip key={a} label={formatRupees(parseRupees(a)!)} on={text === a} onPress={() => setText(a)} grow />)}</View>}
      <AmountForm
        text={text} setText={setText} onClose={onClose}
        label={toWallet ? 'Amount withdrawn' : 'Amount'}
        result={!amount ? (to.isSavings ? 'This counts towards your savings.' : '') : tooMuch ? `That’s more than ${from.name} has.` : `After this: ${from.name} ${formatRupees(from.balance - amount)}, ${to.name} ${formatRupees(to.balance + amount)}.`}
        action={toWallet ? 'Record withdrawal' : 'Record transfer'}
        valid={amount > 0 && !tooMuch}
        run={(store) => store.addTransfer({ amount, day: today, fromId, toId })}
        done={`Moved ${formatRupees(amount)} from ${from.name} to ${to.name}`}
      />
    </Sheet>
  );
}

function Receive({ onClose }: { onClose: () => void }) {
  const { accounts, today } = useApp();
  const options = [...accounts.filter((a) => a.kind === 'bank'), ...accounts.filter((a) => a.kind === 'cash')];
  const [text, setText] = useState('');
  const [id, setId] = useState(options[0].id);
  const account = accounts.find((a) => a.id === id)!;
  const amount = parseRupees(text) ?? 0;
  return (
    <Sheet title="Money received" onClose={onClose}>
      <Choose label="Where did it go?" options={options} value={id} onChange={setId} />
      <AmountForm
        text={text} setText={setText} onClose={onClose} label="Amount received" action="Add money" valid={amount > 0}
        result={amount ? `${account.name} will be ${formatRupees(account.balance + amount)}.` : ''}
        run={(store) => store.addIncome({ amount, day: today, accountId: id })}
        done={`Added ${formatRupees(amount)} to ${account.name}`}
      />
    </Sheet>
  );
}

function Fix({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  const { accounts, today, theme } = useApp();
  const account = accounts.find((a) => a.id === accountId)!;
  const [text, setText] = useState('');
  const real = parseRupees(text);
  const gap = real === null ? 0 : account.balance - real;
  const result = real === null ? '' : gap > 0 ? `${formatRupees(gap)} will be saved as an Unlogged spend.` : gap < 0 ? `${formatRupees(-gap)} will be saved as Unlogged money received.` : 'This matches.';
  return (
    <Sheet title={`Fix ${account.name} balance`} onClose={onClose}>
      <Txt color={theme.muted}>The app says {formatRupees(account.balance)}.</Txt>
      <AmountForm
        text={text} setText={setText} onClose={onClose} valid={real !== null} result={result}
        label={account.kind === 'cash' ? 'Count your cash. How much is there?' : 'What does your bank app show?'}
        action={real !== null && gap === 0 ? 'Mark as checked' : 'Save'}
        run={(store) => store.fixBalance(accountId, real!, today)}
        done={gap === 0 ? `${account.name} matches` : `${formatRupees(Math.abs(gap))} saved as Unlogged`}
      />
    </Sheet>
  );
}

function AddBank({ onClose }: { onClose: () => void }) {
  const { accounts, today, theme } = useApp();
  const taken = new Set(accounts.map((a) => a.name));
  const options = BANKS.filter((b) => b.name === 'Other' || !taken.has(b.name));
  const [bank, setBank] = useState(options[0]);
  const [other, setOther] = useState('');
  const [isSavings, setSavings] = useState(false);
  const [text, setText] = useState('');
  const balance = parseRupees(text);
  const name = bank.name === 'Other' ? other.trim() : bank.name;
  const repeated = taken.has(name);
  return (
    <Sheet title="Add an account" onClose={onClose}>
      <View style={styles.chips}>{options.map((b) => <Chip key={b.name} label={b.name} on={b.name === bank.name} onPress={() => setBank(b)} grow />)}</View>
      {bank.name === 'Other' && (
        <TextInput value={other} onChangeText={setOther} placeholder="Bank name" placeholderTextColor={theme.muted} accessibilityLabel="Bank name" maxLength={20} maxFontSizeMultiplier={1.3} style={[styles.input, { color: theme.text, backgroundColor: theme.isDark ? theme.background : theme.surface }]} />
      )}
      <View style={styles.savings}>
        <View style={{ flex: 1 }}>
          <Txt>This is my savings account</Txt>
          <Txt size={13} color={theme.muted}>Money you move here counts as Savings.</Txt>
        </View>
        <Toggle value={isSavings} onChange={setSavings} label="This is my savings account" />
      </View>
      <AmountForm
        text={text} setText={setText} onClose={onClose} label="Balance now" action="Add account"
        valid={balance !== null && !!name && !repeated}
        result={repeated ? `You already have ${name}.` : !name ? 'Type the bank’s name.' : ''}
        run={(store) => store.addBank({ name, color: bank.color, isSavings, balance: balance!, today })}
        done={`Added ${name}`}
      />
    </Sheet>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const { theme } = useApp();
  return <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: fixed.goldFill, false: theme.border }} thumbColor={value ? fixed.onGold : theme.text} />;
}

export function AccountSheet({ sheet, onClose }: { sheet: SheetName | null; onClose: () => void }) {
  if (!sheet) return null;
  if (sheet.kind === 'fix') return <Fix accountId={sheet.accountId} onClose={onClose} />;
  if (sheet.kind === 'receive') return <Receive onClose={onClose} />;
  if (sheet.kind === 'add') return <AddBank onClose={onClose} />;
  return <Transfer toWallet={sheet.kind === 'withdraw'} onClose={onClose} />;
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { height: 48, borderRadius: 16, paddingHorizontal: 16, fontFamily: 'Poppins_400Regular', fontSize: 15 },
  savings: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
