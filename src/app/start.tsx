import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { weekOf } from '../rules/dates';
import { formatRupees, parseRupees } from '../rules/money';
import { limitFor } from '../rules/week';
import { useApp } from '../state/app-data';
import { RestoreSheet, useRestore } from '../ui/backup';
import { BigButton, Chip, Keypad, Screen, Tap, ToastBar, Txt } from '../ui/kit';
import { BANKS, cards, fixed } from '../ui/theme';

const QUESTIONS = [
  { title: 'How much cash is in your wallet?', help: 'Count it now. A rough number is fine, and you can fix it later.' },
  { title: 'Which bank do you use?', help: 'Enter the balance your bank app shows. The app never connects to your bank.' },
  { title: 'What’s your weekly limit?', help: 'For everyday spending, cash and UPI together. Rent and bills aren’t counted.' },
];

export default function Start() {
  const { theme, today, change, showToast } = useApp();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [step, setStep] = useState(0);
  const [amounts, setAmounts] = useState(['', '', '1500']);
  const [bank, setBank] = useState(BANKS[0]);
  const [noBank, setNoBank] = useState(false);
  const [saving, setSaving] = useState(false);

  const restore = useRestore();

  const room = height - insets.top - insets.bottom;
  const small = room < 740;
  const value = amounts[step];
  const amount = parseRupees(value);
  const valid = step === 2 ? !!amount : amount !== null;
  const setValue = (next: string) => setAmounts(amounts.map((a, i) => (i === step ? next : a)));
  const money = (i: number) => formatRupees(parseRupees(amounts[i]) ?? 0);
  const bankName = bank.name === 'Other' ? 'My bank' : bank.name;
  const bankCard = cards[bank.color];
  const own = step === 0 ? cards.green : cards.week;
  const stacked = step === 2 && !noBank;
  const cardHeight = small ? 104 : 130;

  // Starting mid-week: say what this week's smaller limit will be, so Home isn't a surprise.
  const thisWeek = step === 2 && amount ? limitFor(weekOf(today).from, amount, today) : null;
  const help = thisWeek !== null && thisWeek !== amount ? `This week you get ${formatRupees(thisWeek)}, for the days left. The full limit starts on Monday.` : QUESTIONS[step].help;

  const finish = async () => {
    setSaving(true);
    try {
      await change((store) =>
        store.setUp({
          today,
          walletCash: parseRupees(amounts[0]) ?? 0,
          bank: noBank ? null : { name: bankName, color: bank.color, balance: parseRupees(amounts[1]) ?? 0 },
          weeklyLimit: parseRupees(amounts[2])!,
        }),
      );
    } catch {
      setSaving(false);
      showToast({ text: 'That couldn’t be saved. Please try again.' });
    }
  };
  const next = () => {
    if (step === 1) setNoBank(false);
    if (step < 2) setStep(step + 1);
    else void finish();
  };

  return (
    <Screen style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      <View style={styles.page}>
        <View style={styles.bar}>
          <View style={styles.side}>{step > 0 && <Tap onPress={() => setStep(step - 1)} style={styles.link}><Txt color={theme.muted}>Back</Txt></Tap>}</View>
          <Txt size={14} color={theme.muted}>{step + 1} of 3</Txt>
          <View style={[styles.side, { alignItems: 'flex-end' }]}>
            {step === 0 && <Tap onPress={() => void restore.pick()} accessibilityLabel="Restore from a backup" style={styles.link}><Txt color={theme.gold}>Restore</Txt></Tap>}
            {step === 1 && <Tap onPress={() => { setNoBank(true); setStep(2); }} style={styles.link}><Txt color={theme.gold}>No bank</Txt></Tap>}
          </View>
        </View>

        <Txt size={small ? 22 : 24} weight={500} accessibilityRole="header" style={{ marginTop: small ? 4 : 14 }}>{QUESTIONS[step].title}</Txt>
        <Txt size={14} color={theme.muted} style={{ marginTop: 6 }}>{help}</Txt>

        <View style={{ marginTop: small ? 12 : 18 }}>
          {step === 1 && (
            <View style={[styles.card, { height: cardHeight, backgroundColor: bankCard.fill, borderColor: bankCard.edge }]}>
              <Txt color={bankCard.soft}>{bankName}</Txt>
              <CardAmount text={money(1)} small={small} />
            </View>
          )}
          {stacked && (
            <View style={[styles.behind, { backgroundColor: bankCard.fill, borderColor: bankCard.edge }]}>
              <Txt color={bankCard.soft}>{bankName}</Txt>
              <Txt size={20} weight={500} color={fixed.white}>{money(1)}</Txt>
            </View>
          )}
          {step !== 1 && (
            <View style={[styles.card, { height: cardHeight, marginTop: stacked ? -42 : 0, backgroundColor: own.fill, borderColor: own.edge }]}>
              <Txt color={own.soft}>{step === 0 ? 'Wallet cash' : 'Weekly limit'}</Txt>
              <CardAmount text={money(step)} small={small} />
            </View>
          )}
        </View>

        <View style={styles.chips}>
          {step === 1 && BANKS.map((b) => <Chip key={b.name} label={b.name} on={bank.name === b.name} onPress={() => setBank(b)} grow />)}
          {step === 2 && ['1000', '1500', '2000'].map((a) => <Chip key={a} label={formatRupees(parseRupees(a)!)} on={value === a} onPress={() => setValue(a)} grow />)}
        </View>

        <View style={{ marginTop: 'auto', gap: 8 }}>
          <Keypad value={value} onChange={setValue} keyHeight={small ? 46 : 54} />
          <BigButton label={step === 2 ? 'Finish' : 'Next'} onPress={next} disabled={!valid || saving} />
        </View>
      </View>
      <ToastBar bottom={Math.max(insets.bottom, 16) + 68} />
      <RestoreSheet restore={restore} />
    </Screen>
  );
}

const CardAmount = ({ text, small }: { text: string; small: boolean }) => (
  <Txt size={small ? 42 : 52} weight={500} color={fixed.white} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1} accessibilityLiveRegion="polite" style={{ letterSpacing: -1.5, lineHeight: small ? 54 : 66 }}>
    {text}
  </Txt>
);

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 22, paddingTop: 8 },
  bar: { height: 48, flexDirection: 'row', alignItems: 'center' },
  side: { flex: 1 },
  link: { height: 48, justifyContent: 'center' },
  card: { borderRadius: 22, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 12, justifyContent: 'space-between' },
  behind: { height: 100, marginHorizontal: 10, borderRadius: 22, borderWidth: 1, paddingHorizontal: 20, paddingTop: 14, flexDirection: 'row', justifyContent: 'space-between' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
});
