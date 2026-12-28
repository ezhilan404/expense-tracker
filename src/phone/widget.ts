import { requireNativeModule } from 'expo';

import type { Day } from '../rules/dates';
import type { Paise } from '../rules/money';

type HomeWidget = {
  /** The widget adds up the week and month itself, so it's right on Monday even if the app stays closed. */
  save: (everyday: Record<Day, Paise>, bills: Record<Day, Paise>) => Promise<void>;
  /** Asks the phone to place the widget. False if its home screen doesn't support that. */
  add: () => Promise<boolean>;
};

export const widget = requireNativeModule<HomeWidget>('HomeWidget');
