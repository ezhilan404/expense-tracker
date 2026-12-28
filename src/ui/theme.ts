import { useColorScheme } from 'react-native';

const dark = {
  isDark: true,
  background: '#0A0D0C',
  surface: '#131816',
  raised: '#232B28',
  line: '#1C2320',
  border: '#39433E',
  text: '#F0F4F1',
  muted: '#A3AFA9',
  /** Gold for text and icons. */
  gold: '#E9C98A',
  disabled: '#1F2623',
  toast: '#F0F4F1',
  toastText: '#0A0D0C',
  toastAction: '#0F3B2E',
};

const light: Theme = {
  isDark: false,
  background: '#F3F6F4',
  surface: '#FFFFFF',
  raised: '#E4EAE6',
  line: '#DCE3DF',
  border: '#B9C4BE',
  text: '#101614',
  muted: '#56625C',
  gold: '#765610',
  disabled: '#DCE3DF',
  toast: '#101614',
  toastText: '#F3F6F4',
  toastAction: '#E9C98A',
};

export type Theme = typeof dark;

/** Colours that are the same in both modes. */
export const fixed = {
  goldFill: '#E9C98A',
  onGold: '#0A0D0C',
  delete: '#8C3527',
  cash: '#1B5B47',
  bank: '#7A3F29',
  white: '#FFFFFF',
};

/** Each account keeps its own card colour everywhere in the app. */
export const cards: Record<string, { fill: string; edge: string; soft: string }> = {
  /** This week's spending, on Home and the widget. */
  week: { fill: '#0F3B2E', edge: '#1F5442', soft: '#CFE5DB' },
  green: { fill: '#1E5F4B', edge: '#33785F', soft: '#D8EBE2' },
  copper: { fill: '#5A2E1E', edge: '#7A4630', soft: '#F6DDCF' },
  plum: { fill: '#4B2036', edge: '#75405A', soft: '#F3D9E6' },
  navy: { fill: '#1D3357', edge: '#3B5784', soft: '#D8E2F3' },
  wine: { fill: '#53232B', edge: '#80434D', soft: '#F5DADE' },
  teal: { fill: '#1B4654', edge: '#3A6B7B', soft: '#D3E7ED' },
  slate: { fill: '#33383D', edge: '#565D64', soft: '#DFE3E6' },
};

export const BANKS = [
  { name: 'ICICI', color: 'copper' },
  { name: 'IDFC FIRST', color: 'plum' },
  { name: 'HDFC', color: 'navy' },
  { name: 'Axis', color: 'wine' },
  { name: 'SBI', color: 'teal' },
  { name: 'Other', color: 'slate' },
];

export function useTheme(look: 'phone' | 'light' | 'dark' = 'phone'): Theme {
  const phone = useColorScheme();
  return (look === 'phone' ? phone : look) === 'light' ? light : dark;
}
