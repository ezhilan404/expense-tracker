import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Image, Modal, StyleSheet, View } from 'react-native';

import { confirmOwner, hasScreenLock } from '../phone/lock';
import { useApp } from '../state/app-data';
import { BigButton, Txt } from './kit';

/** Leaving for less than this, such as to check a bank app, doesn't lock it again. */
const GRACE = 60_000;

/** Covers everything, open panels included, until the phone's owner is confirmed. */
export function AppLock() {
  const { settings, theme } = useApp();
  const on = settings.appLock;
  const [locked, setLocked] = useState(on);
  const asking = useRef(false);
  const leftAt = useRef<number | null>(null);

  const ask = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      // If the phone's own lock was removed, there's nothing left to check against.
      if (!(await hasScreenLock()) || (await confirmOwner('Unlock your expenses'))) setLocked(false);
    } catch {
      // Stays locked. The button tries again.
    }
    asking.current = false;
  }, []);

  useEffect(() => {
    if (on && locked && AppState.currentState === 'active') void ask();
  }, [on, locked, ask]);

  useEffect(() => {
    if (!on) return;
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt.current ??= Date.now();
      if (state === 'active') {
        const away = leftAt.current === null ? 0 : Date.now() - leftAt.current;
        leftAt.current = null;
        // The check itself can cover the app, which isn't leaving it.
        if (!asking.current && (away >= GRACE || away < 0)) setLocked(true);
      }
    });
    return () => listener.remove();
  }, [on]);

  return (
    <Modal visible={on && locked} animationType="none" onRequestClose={() => BackHandler.exitApp()} statusBarTranslucent navigationBarTranslucent>
      <View style={[styles.page, { backgroundColor: theme.background }]}>
        <View style={styles.middle}>
          <Image source={require('../../assets/splash-icon.png')} accessibilityIgnoresInvertColors style={{ width: 96, height: 96 }} />
          <Txt size={22} weight={500} accessibilityRole="header" style={{ marginTop: 14 }}>Locked</Txt>
          <Txt color={theme.muted}>Use your fingerprint or phone PIN.</Txt>
        </View>
        <BigButton label="Unlock" onPress={() => void ask()} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 22, paddingBottom: 48 },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
