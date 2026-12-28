import Svg, { Path } from 'react-native-svg';

const PATHS = {
  food: 'M7 4v16M4 4v4a3 3 0 0 0 6 0V4M17 20v-6M17 14c-2 0-3-2-3-5s1.3-5 3-5z',
  tea: 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v2.5M12 3v2.5',
  travel: 'M5 7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v11H5zM5 12h14M8 18v2M16 18v2',
  groceries: 'M4 10h16l-2 10H6zM8 10l3-6M16 10l-3-6',
  fuel: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z',
  shopping: 'M5 8h14l1 12H4zM9 8V7a3 3 0 0 1 6 0v1',
  fun: 'M4 6h16v12H4zM10 9.5v5l4.5-2.5z',
  rent: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  recharge: 'M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM11 17.5h2',
  subscriptions: 'M5 11a7 7 0 0 1 12-4l2 2M19 4v5h-5M19 13a7 7 0 0 1-12 4l-2-2M5 20v-5h5',
  health: 'M12 20S4 15 4 9.5a4 4 0 0 1 8-1.5 4 4 0 0 1 8 1.5C20 15 12 20 12 20z',
  education: 'M3 9l9-4 9 4-9 4zM7 11v5c2 2 8 2 10 0v-5',
  unlogged: 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.500 1.200-1.500 2.400M12 17.500v.1',
  transfer: 'M5 8h13l-3-3M19 16H6l3 3',
  income: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  history: 'M5 7h14M5 12h14M5 17h9',
  insights: 'M6 19v-6M12 19V5M18 19v-9',
  accounts: 'M6.500 6h11A2.500 2.500 0 0 1 20 8.500v8a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 16.500v-8A2.500 2.500 0 0 1 6.500 6zM4 10h16',
  settings: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 5.400a2.600 2.600 0 1 0 0 5.200 2.600 2.600 0 0 0 0-5.200zM8 13.400a2.600 2.600 0 1 0 0 5.200 2.600 2.600 0 0 0 0-5.200z',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M14 6l-6 6 6 6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  search: 'M11 4.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM16 16l4 4',
  lock: 'M6.500 11h11A1.500 1.500 0 0 1 19 12.500v6a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 5 18.500v-6A1.500 1.500 0 0 1 6.500 11zM8 11V8a4 4 0 0 1 8 0v3M12 14.500v2',
  tag: 'M4 5v6.500l8.500 8.500 6.500-6.500L10.500 5zM8 9h.01',
  cash: 'M4 7h16v10H4zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z',
  up: 'M12 19V5M6 11l6-6 6 6',
  minus: 'M5 12h14',
  bin: 'M5 7h14M9 7V4.500h6V7M7 7l1 13h8l1-13M10.500 11v5.500M13.500 11v5.500',
  erase: 'M9 6h11v12H9l-6-6zM12 9.500l5 5M17 9.500l-5 5',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, color, size = 24, weight = 1.7 }: { name: string; color: string; size?: number; weight?: number }) {
  const path = PATHS[name as IconName] ?? PATHS.unlogged;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={path} stroke={color} strokeWidth={name === 'more' ? 3 : weight} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
