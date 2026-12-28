import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { askPermission, notify, onOpened, permission, schedule } from '../phone/notifications';
import { plan, warningsAfter, type Facts } from '../rules/reminders';
import { useApp } from './app-data';

/** Keeps notifications in step with the data. Used once, at the top of the app. */
export function useNotifications() {
  const { settings, entries, accounts, categories, today, change } = useApp();
  const ready = settings.startedOn !== null;
  const last = useRef<Facts | null>(null);

  useEffect(() => {
    const facts = { settings, entries, accounts, categories };
    const before = last.current;
    last.current = facts;
    if (!ready) return;
    if (before && before.entries !== entries) for (const message of warningsAfter(before, facts, today)) notify(message).catch(() => undefined);
    void schedule(plan(facts, today));
  }, [settings, entries, accounts, categories, today, ready]);

  // Asked once, right after the first launch, when Home first shows.
  const { askedToNotify } = settings;
  useEffect(() => {
    if (!ready || askedToNotify) return;
    void (async () => {
      if ((await permission()) === 'ask') await askPermission();
      await change((s) => s.saveSettings({ askedToNotify: true }));
    })().catch(() => undefined);
  }, [ready, askedToNotify, change]);

  useEffect(() => {
    if (!ready) return;
    return onOpened((where) => router.navigate(where));
  }, [ready]);
}
