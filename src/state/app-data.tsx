import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { openStore } from '../data/open';
import { DEFAULT_SETTINGS, type Settings, type Store } from '../data/store';
import type { Bill } from '../rules/bills';
import { dayOf, type Day } from '../rules/dates';
import type { Paise } from '../rules/money';
import type { Account, Category, Entry } from '../rules/types';
import { useTheme, type Theme } from '../ui/theme';

export type Toast = { text: string; undo?: () => Promise<unknown> };

type Data = { settings: Settings; accounts: (Account & { balance: Paise })[]; categories: Category[]; entries: Entry[]; bills: Bill[] };

type AppData = Data & {
  store: Store;
  today: Day;
  theme: Theme;
  toast: Toast | null;
  showToast: (toast: Toast | null) => void;
  /** Runs a change, then refreshes every screen. */
  change: <T>(action: (store: Store) => Promise<T>) => Promise<T>;
};

const Context = createContext<AppData | null>(null);

export function useApp(): AppData {
  const value = useContext(Context);
  if (!value) throw new Error('useApp must be used inside AppDataProvider');
  return value;
}

const load = async (store: Store): Promise<Data> => {
  const [settings, accounts, categories, entries, bills] = await Promise.all([store.settings(), store.balances(), store.categories(), store.entries(), store.bills()]);
  return { settings, accounts, categories, entries, bills };
};

/** Today's date, kept right when midnight passes with the app open or in the background. */
function useToday(): Day {
  const [today, setToday] = useState(() => dayOf(new Date()));
  useEffect(() => {
    const update = () => setToday(dayOf(new Date()));
    const timer = setInterval(update, 30_000);
    const listener = AppState.addEventListener('change', update);
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, []);
  return today;
}

export function AppDataProvider({ children, fallback }: { children: ReactNode; fallback: (error: string | null, retry: () => void) => ReactNode }) {
  const [store, setStore] = useState<Store | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const today = useToday();
  const theme = useTheme(data?.settings.look ?? DEFAULT_SETTINGS.look);

  const start = useCallback(async () => {
    setError(null);
    try {
      const opened = await openStore();
      setData(await load(opened));
      setStore(opened);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown problem.');
    }
  }, []);

  useEffect(() => {
    void start();
    return () => clearTimeout(timer.current);
  }, [start]);

  const showToast = useCallback((next: Toast | null) => {
    clearTimeout(timer.current);
    setToast(next);
    if (next) timer.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const change = useCallback(
    async <T,>(action: (s: Store) => Promise<T>) => {
      if (!store) throw new Error('Your data isn’t open yet.');
      const result = await action(store);
      setData(await load(store));
      return result;
    },
    [store],
  );

  const value = useMemo(() => (store && data ? { ...data, store, today, theme, toast, showToast, change } : null), [store, data, today, theme, toast, showToast, change]);

  if (!value) return fallback(error, start);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
