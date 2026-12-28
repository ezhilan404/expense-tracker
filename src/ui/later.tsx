import { View } from 'react-native';

import { Screen, Txt } from './kit';
import { useApp } from '../state/app-data';

/** Stands in for a screen that's designed but not built yet. */
export function Later({ title, what }: { title: string; what: string }) {
  const { theme } = useApp();
  return (
    <Screen>
      <View style={{ padding: 22, gap: 8 }}>
        <Txt size={24} weight={500} accessibilityRole="header">{title}</Txt>
        <Txt color={theme.muted}>{what}</Txt>
      </View>
    </Screen>
  );
}
