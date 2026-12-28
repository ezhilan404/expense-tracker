import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { UNLOGGED } from '../rules/categories';
import type { Label } from '../rules/types';
import { useApp } from '../state/app-data';
import { Icon } from '../ui/icons';
import { BackBar, BigButton, Chip, Screen, Sheet, Tap, ToastBar, Txt } from '../ui/kit';
import { LABELS } from '../ui/labels';

export default function Categories() {
  const { theme, categories, change, showToast } = useApp();
  const insets = useSafeAreaInsets();
  const [adding, setAdding] = useState(false);
  const shown = categories.filter((c) => c.id !== UNLOGGED);
  const tryTo = (action: Promise<unknown>) => void action.catch(() => showToast({ text: 'That couldn’t be saved. Please try again.' }));

  return (
    <Screen>
      <BackBar title="Categories" onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings'))} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 4, paddingBottom: insets.bottom + 40 }}>
        <Txt size={14} color={theme.muted} style={{ marginBottom: 8 }}>The first 7 show on the Add spend screen. Use the arrows to move one up. Tap Need or Want to change its default.</Txt>
        {shown.map((c, i) => (
          <View key={c.id} style={[styles.row, { borderBottomColor: i === 6 ? theme.gold : theme.line }]}>
            <Icon name={c.icon} color={theme.gold} size={22} weight={1.5} />
            <Txt style={{ flex: 1 }} numberOfLines={1}>{c.name}</Txt>
            <Tap onPress={() => tryTo(change((s) => s.setCategoryLabel(c.id, c.label === 'need' ? 'want' : 'need')))} accessibilityLabel={`${c.name} is a ${LABELS[c.label]}. Tap to change`} style={styles.label}>
              <Txt size={14} color={c.label === 'need' ? (theme.isDark ? '#7CCBA8' : '#1B6B4F') : theme.isDark ? '#F0A37F' : '#9A4420'}>{LABELS[c.label]}</Txt>
            </Tap>
            <Tap onPress={() => tryTo(change((s) => s.moveCategoryUp(c.id)))} disabled={i === 0} accessibilityLabel={`Move ${c.name} up`} style={[styles.up, i === 0 && { opacity: 0 }]}><Icon name="up" color={theme.muted} size={20} weight={1.8} /></Tap>
          </View>
        ))}
        <Tap onPress={() => setAdding(true)} style={[styles.add, { borderColor: theme.border }]}><Txt color={theme.gold}>Add a category</Txt></Tap>
      </ScrollView>
      <ToastBar bottom={insets.bottom + 20} />
      {adding && <AddCategory onClose={() => setAdding(false)} />}
    </Screen>
  );
}

function AddCategory({ onClose }: { onClose: () => void }) {
  const { theme, change, showToast } = useApp();
  const [name, setName] = useState('');
  const [label, setLabel] = useState<Label>('need');
  const [error, setError] = useState('');
  const save = async () => {
    try {
      await change((s) => s.addCategory(name, label));
      showToast({ text: `Added ${name.trim()}` });
      onClose();
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith('You already') ? e.message : 'That couldn’t be saved. Please try again.');
    }
  };
  return (
    <Sheet title="Add a category" onClose={onClose}>
      <TextInput value={name} onChangeText={(t) => { setName(t); setError(''); }} autoFocus placeholder="Name, such as Gym" placeholderTextColor={theme.muted} accessibilityLabel="Category name" maxLength={24} maxFontSizeMultiplier={1.3} style={[styles.input, { color: theme.text, backgroundColor: theme.isDark ? theme.background : theme.surface }]} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['need', 'want'] as const).map((l) => <Chip key={l} label={LABELS[l]} on={l === label} onPress={() => setLabel(l)} grow />)}
      </View>
      {error !== '' && <Txt accessibilityLiveRegion="polite">{error}</Txt>}
      <BigButton label="Add" onPress={() => void save()} disabled={!name.trim()} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1 },
  label: { width: 64, height: 48, alignItems: 'center', justifyContent: 'center' },
  up: { width: 48, height: 48, marginRight: -14, alignItems: 'center', justifyContent: 'center' },
  add: { height: 52, marginTop: 18, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  input: { height: 52, borderRadius: 16, paddingHorizontal: 16, fontFamily: 'Poppins_400Regular', fontSize: 16 },
});
