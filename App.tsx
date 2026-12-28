import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { openStore } from './src/data/open';

// Stage 1 placeholder: proves the app starts and its database opens on a real phone.
export default function App() {
  const [message, setMessage] = useState('Opening your data');

  useEffect(() => {
    openStore()
      .then((store) => store.settings())
      .then(() => setMessage('The foundation works. The screens come next.'))
      .catch((error: unknown) => setMessage(`Your data couldn’t be opened. ${error instanceof Error ? error.message : ''}`));
  }, []);

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Expense Tracker</Text>
      <Text style={styles.message}>{message}</Text>
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: 24, gap: 8, backgroundColor: '#0A0D0C' },
  title: { color: '#F0F4F1', fontSize: 28, fontWeight: '600' },
  message: { color: '#A3AFA9', fontSize: 16, lineHeight: 24 },
});
