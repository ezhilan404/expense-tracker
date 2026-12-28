import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';

import type { Message, Planned } from '../rules/reminders';

export type Permission = 'granted' | 'denied' | 'ask';

const { DATE } = Notifications.SchedulableTriggerInputTypes;
const { DEFAULT, HIGH } = Notifications.AndroidImportance;

// Without this, Android hides notifications while the app is open, which is when warnings happen.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** Android only shows its permission question once the channels exist. */
const channels = () =>
  Promise.all([
    Notifications.setNotificationChannelAsync('warnings', { name: 'Spending warnings', importance: HIGH, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE }),
    Notifications.setNotificationChannelAsync('reminders', { name: 'Summaries and reminders', importance: DEFAULT, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE }),
  ]);

// Android says "denied" for an app that has never asked, so canAskAgain is what tells them apart.
const toPermission = (p: Notifications.NotificationPermissionsStatus): Permission => (p.status === 'granted' ? 'granted' : p.canAskAgain ? 'ask' : 'denied');

export const permission = async () => toPermission(await Notifications.getPermissionsAsync());

/** After a second no, Android only allows it to be turned on in the phone's own settings. */
export async function askPermission(): Promise<Permission> {
  await channels();
  return toPermission(await Notifications.requestPermissionsAsync());
}

export const openPhoneSettings = () => Linking.openSettings();

const content = (m: Message) => ({ title: m.title, body: m.body, data: { opens: m.opens }, color: '#E9C98A' });

export async function notify(message: Message): Promise<void> {
  await channels();
  await Notifications.scheduleNotificationAsync({ content: content(message), trigger: { channelId: 'warnings' } });
}

const timeOf = (p: Planned) => {
  const [y, m, d] = p.day.split('-').map(Number);
  return new Date(y, m - 1, d, p.hour, p.minute);
};

let working: Promise<void> = Promise.resolve();
let newest: Planned[] = [];

/** Replaces everything scheduled. Quick changes in a row are done one at a time, and only the newest plan counts. */
export function schedule(planned: Planned[]): Promise<void> {
  newest = planned;
  working = working
    .then(async () => {
      if (newest !== planned) return;
      await channels();
      await Notifications.cancelAllScheduledNotificationsAsync();
      for (const p of planned) {
        const date = timeOf(p);
        if (date.getTime() <= Date.now()) continue;
        await Notifications.scheduleNotificationAsync({ identifier: p.id, content: content(p), trigger: { type: DATE, date, channelId: 'reminders' } });
      }
    })
    .catch((error) => console.warn('Reminders could not be scheduled', error));
  return working;
}

/** Runs when a notification is tapped, including the one that opened the app. */
export function onOpened(open: (where: Message['opens']) => void): () => void {
  const handle = (response: Notifications.NotificationResponse | null) => {
    const where = response?.notification.request.content.data?.opens;
    if (where === '/' || where === '/insights' || where === '/settings' || where === '/bills') open(where);
  };
  handle(Notifications.getLastNotificationResponse());
  Notifications.clearLastNotificationResponse();
  const listener = Notifications.addNotificationResponseReceivedListener((response) => {
    handle(response);
    Notifications.clearLastNotificationResponse();
  });
  return () => listener.remove();
}
