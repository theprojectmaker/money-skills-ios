// The "Prices over iCloud" setting (Tools > Connection), shared by the settings screen and the price router.
//   auto    use iCloud only when the live sources are blocked (the default)
//   always  read iCloud first: best on Wi-Fi that only allows Apple, a little behind live prices
//   off     never use iCloud
import AsyncStorage from '@react-native-async-storage/async-storage';

export type CloudMode = 'auto' | 'always' | 'off';
const KEY = 'terminal:icloudMode';
let mode: CloudMode = 'auto';
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();

export const getCloudMode = () => mode;
export function loadCloudMode(): Promise<void> {
  return (loaded ??= AsyncStorage.getItem(KEY).then((v) => { if (v === 'auto' || v === 'always' || v === 'off') mode = v; }, () => {}));
}
export function setCloudMode(next: CloudMode) {
  mode = next;
  AsyncStorage.setItem(KEY, next).catch(() => {});
  listeners.forEach((l) => l());
}
export function onCloudMode(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
