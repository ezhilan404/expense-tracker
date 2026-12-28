import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Keyboard, Modal, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { UNLOGGED } from '../rules/categories';
import { addDays, daysBetween } from '../rules/dates';
import { usualSpends } from '../rules/insights';
import { formatRupees, parseRupees } from '../rules/money';
import type { Category } from '../rules/types';
import { useApp } from '../state/app-data';
import { Icon } from '../ui/icons';
import { BigButton, Keypad, Screen, Tap, ToastBar, Txt } from '../ui/kit';
import { dayLabel, LABELS, NEXT_LABEL } from '../ui/labels';
import { fixed } from '../ui/theme';

const FIRST_PAGE = 7;

/** Adds a spend, or edits one when opened with an id. */
export default function Spend() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { theme, today, accounts, categories, entries, settings, change, showToast } = useApp();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const editing = useMemo(() => entries.find((e) => e.id === id && e.type === 'spend'), [entries, id]);

  const choices = categories.filter((c) => c.id !== UNLOGGED);
  const wallet = accounts.find((a) => a.kind === 'cash')!;
  const banks = accounts.filter((a) => a.kind === 'bank');
  const last = entries.find((e) => e.type === 'spend' && e.source === 'manual' && !e.billId);
  const usual = usualSpends(entries, today);

  const [text, setText] = useState(editing ? String(editing.amount / 100) : '');
  const [note, setNote] = useState(editing?.source === 'fix' ? '' : (editing?.name ?? ''));
  const [day, setDay] = useState(editing?.day ?? today);
  const [accountId, setAccountId] = useState(editing?.accountId ?? last?.accountId ?? wallet.id);
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? choices[0].id);
  const [label, setLabel] = useState(editing?.label ?? choices[0].label);
  const [more, setMore] = useState(choices.findIndex((c) => c.id === categoryId) >= FIRST_PAGE);
  const [pickingDay, setPickingDay] = useState(false);
  const [saving, setSaving] = useState(false);

  // An older "Saved" message would cover the number pad.
  useEffect(() => showToast(null), [showToast]);

  const amount = parseRupees(text);
  const isCash = accountId === wallet.id;
  const small = height - insets.top - insets.bottom < 780;
  const shown = more ? choices.slice(FIRST_PAGE) : choices.slice(0, FIRST_PAGE);

  const pick = (c: Category) => {
    setCategoryId(c.id);
    setLabel(c.label);
  };
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const save = async () => {
    if (!amount) return;
    setSaving(true);
    Keyboard.dismiss();
    const spend = { amount, day, accountId, categoryId, label, name: note };
    const what = `${formatRupees(amount)}, ${categories.find((c) => c.id === categoryId)?.name}`;
    try {
      if (editing) {
        await change((store) => store.editSpend(editing.id, spend));
        showToast({ text: `Changed to ${what}` });
      } else {
        const newId = await change((store) => store.addSpend(spend));
        showToast({ text: `Saved ${what}`, undo: () => change((store) => store.deleteEntry(newId)) });
      }
      close();
    } catch {
      setSaving(false);
      showToast({ text: 'That couldn’t be saved. Please try again.' });
    }
  };

  // Spends from before the first launch are already part of the starting balances.
  const dayCount = Math.min(60, daysBetween(settings.startedOn!, today)) + 1;

  return (
    <Screen style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      <View style={styles.page}>
        <View style={styles.bar}>
          <Tap onPress={close} accessibilityLabel="Close" style={styles.close}><Icon name="close" color={theme.text} size={22} /></Tap>
          <Txt size={17} weight={500} accessibilityRole="header">{editing ? 'Edit spend' : 'Add spend'}</Txt>
          <Tap onPress={() => setPickingDay(true)} accessibilityLabel={`Date: ${dayLabel(day, today)}. Change it`} style={styles.date}><Txt color={theme.gold}>{dayLabel(day, today)}</Txt></Tap>
        </View>

        <Txt size={small ? 54 : 66} weight={500} color={amount ? theme.text : theme.muted} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1} accessibilityLiveRegion="polite" style={{ textAlign: 'center', letterSpacing: -2, lineHeight: small ? 66 : 82 }}>
          ₹{text || '0'}
        </Txt>
        <TextInput value={note} onChangeText={setNote} placeholder="Add a note" placeholderTextColor={theme.muted} accessibilityLabel="Note" maxLength={60} returnKeyType="done" maxFontSizeMultiplier={1.3} style={[styles.note, { color: theme.text }]} />

        <View style={styles.how}>
          <View style={[styles.pay, { backgroundColor: theme.surface }]}>
            {[{ name: 'Cash', on: isCash, id: wallet.id, fill: fixed.cash }, ...(banks.length ? [{ name: 'UPI', on: !isCash, id: isCash ? banks[0].id : accountId, fill: fixed.bank }] : [])].map((p) => (
              <Tap key={p.name} onPress={() => setAccountId(p.id)} accessibilityState={{ selected: p.on }} style={[styles.payButton, p.on && { backgroundColor: p.fill }]}>
                <Txt weight={500} color={p.on ? fixed.white : theme.muted}>{p.name}</Txt>
              </Tap>
            ))}
          </View>
          <Tap onPress={() => setLabel(NEXT_LABEL[label])} accessibilityLabel={`${LABELS[label]}, tap to change`} style={[styles.label, { borderColor: theme.border }]}><Txt weight={500} color={theme.gold}>{LABELS[label]}</Txt></Tap>
        </View>

        <View style={styles.grid}>
          {shown.map((c) => {
            const on = c.id === categoryId;
            return (
              <Tap key={c.id} onPress={() => pick(c)} accessibilityState={{ selected: on }} style={[styles.tile, { height: small ? 62 : 76, backgroundColor: on ? fixed.goldFill : theme.surface }]}>
                <Icon name={c.icon} color={on ? fixed.onGold : theme.text} weight={1.6} />
                <Txt size={12} color={on ? fixed.onGold : theme.text} numberOfLines={1} maxFontSizeMultiplier={1.1}>{c.name === 'Tea and snacks' ? 'Tea, snacks' : c.name}</Txt>
              </Tap>
            );
          })}
          <Tap onPress={() => setMore(!more)} style={[styles.tile, { height: small ? 62 : 76, backgroundColor: theme.surface }]}>
            <Icon name={more ? 'back' : 'more'} color={theme.text} weight={1.6} />
            <Txt size={12} maxFontSizeMultiplier={1.1}>{more ? 'Back' : 'More'}</Txt>
          </Tap>
        </View>

        {!editing && usual.length > 0 && (
          <View style={styles.usual}>
            <Txt size={13} color={theme.muted}>Usual</Txt>
            {usual.map((u) => (
              <Tap
                key={`${u.name}${u.amount}${u.accountId}`}
                onPress={() => {
                  setText(String(u.amount / 100));
                  setNote(u.name);
                  setAccountId(u.accountId);
                  setCategoryId(u.categoryId!);
                  setLabel(u.label!);
                  setMore(choices.findIndex((c) => c.id === u.categoryId) >= FIRST_PAGE);
                }}
                style={[styles.usualButton, { borderColor: theme.border }]}
              >
                <Txt size={13} numberOfLines={1}>{u.name} {formatRupees(u.amount)}</Txt>
              </Tap>
            ))}
          </View>
        )}

        <View style={{ marginTop: 'auto', gap: 8 }}>
          <Keypad value={text} onChange={setText} decimals keyHeight={small ? 46 : 56} />
          <BigButton label={editing ? 'Save changes' : 'Save'} onPress={save} disabled={!amount || saving} />
        </View>
      </View>
      <ToastBar bottom={Math.max(insets.bottom, 16) + 68} />

      <Modal visible={pickingDay} transparent animationType="fade" onRequestClose={() => setPickingDay(false)}>
        <Tap accessibilityLabel="Close the date list" onPress={() => setPickingDay(false)} style={styles.scrim} />
        <View style={[styles.sheet, { backgroundColor: theme.surface, paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Txt size={20} weight={500} accessibilityRole="header" style={{ paddingHorizontal: 22, paddingBottom: 6 }}>When was it?</Txt>
          <ScrollView>
            {Array.from({ length: dayCount }, (_, i) => addDays(today, -i)).map((d) => (
              <Tap key={d} onPress={() => { setDay(d); setPickingDay(false); }} accessibilityState={{ selected: d === day }} style={styles.day}>
                <Txt size={16} color={d === day ? theme.gold : theme.text}>{dayLabel(d, today)}</Txt>
              </Tap>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 22, paddingTop: 4 },
  bar: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', left: -10, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  date: { position: 'absolute', right: 0, height: 48, justifyContent: 'center' },
  note: { height: 44, padding: 0, textAlign: 'center', fontFamily: 'Poppins_400Regular', fontSize: 15 },
  how: { flexDirection: 'row', gap: 8, marginTop: 4 },
  pay: { flex: 1, flexDirection: 'row', padding: 4, borderRadius: 16 },
  payButton: { flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  label: { width: 108, height: 52, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', columnGap: '2.4%', rowGap: 8, marginTop: 12 },
  tile: { width: '23.2%', borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 4 },
  usual: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  usualButton: { flex: 1, height: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  scrim: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '60%', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 22 },
  day: { minHeight: 52, justifyContent: 'center', paddingHorizontal: 22 },
});
