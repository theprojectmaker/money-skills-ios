import { Platform } from 'react-native';

// iPadOS dark: black page, grouped lists in #1c1c1e, one system blue. The chart keeps its own TradingView colours.
export const C = {
  bg: '#000000',
  side: '#151517',
  surface: '#1c1c1e',     // grouped list / card
  raised: '#2c2c2e',      // control fill, row on a card
  line: '#38383a',        // separators
  lineStrong: '#48484a',
  text: '#f5f5f7',
  mute: '#8e8e93',
  faint: '#636366',
  up: '#30d158',
  down: '#ff453a',
  amber: '#ffd60a',
  blue: '#0a84ff',
  ink: '#000000',
};

export const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'Menlo, Consolas, ui-monospace, monospace' }) as string;

export const money = (x: number, d = 0) =>
  (x < 0 ? '-' : '') + '$' + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const pct = (x: number, d = 0) => (x * 100).toFixed(d) + '%';
