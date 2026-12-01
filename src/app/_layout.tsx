import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Slot, useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { load, set, useStore } from '../store';
import Terminal from '../terminal/Terminal';
import { getPriceStatus, onPriceStatus } from '../terminal/relay';
import { C } from '../ui/theme';
import { Button, Group, H, Item, P } from '../ui/kit';

/** Tab icons, drawn as simple strokes in the iPadOS sidebar style. */
function Icon({ name, color, size = 22 }: { name: string; color: string; size?: number }) {
  const p = { stroke: color, strokeWidth: 2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'predict' && <Path d="M4 18l5-6 4 3 7-9" {...p} />}
      {name === 'trade' && <><Rect x={5} y={8} width={3} height={9} {...p} /><Rect x={11} y={4} width={3} height={11} {...p} /><Rect x={17} y={10} width={3} height={8} {...p} /></>}
      {name === 'learn' && <><Path d="M3 8l9-4 9 4-9 4z" {...p} /><Path d="M7 10v5c3 2.5 7 2.5 10 0v-5" {...p} /></>}
      {name === 'sidebar' && <><Rect x={3} y={4.5} width={18} height={15} rx={3} {...p} /><Path d="M9.5 4.5v15" {...p} /></>}
      {name === 'tools' && <><Rect x={5} y={3} width={14} height={18} rx={2.5} {...p} /><Path d="M8.5 7.5h7M8.5 12h1M12 12h1M15 12h.5M8.5 16h1M12 16h1M15 16h.5" {...p} /></>}
    </Svg>
  );
}

const TABS = [
  { path: '/', label: 'Predict', icon: 'predict' },
  { path: '/trade', label: 'Trade', icon: 'trade' },
  { path: '/learn', label: 'Learn', icon: 'learn' },
  { path: '/tools', label: 'Tools', icon: 'tools' },
];

class Boundary extends React.Component<{ children: React.ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { err: String((e as Error)?.message ?? e) }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, padding: 32, justifyContent: 'center', gap: 14 }}>
        <H>Something broke on this screen</H>
        <P dim>{this.state.err}</P>
        <Button label="Try again" kind="solid" onPress={() => this.setState({ err: null })} />
      </View>
    );
  }
}

/** Where prices are coming from and how fresh they are. Tapping it opens Tools > Connection. */
/** The strip at the very top of the screen (under the clock): green while prices come from iCloud. When iCloud first connects it
 *  grows for a few seconds into a message, then settles back to the green strip. */
function CloudBanner({ top }: { top: number }) {
  const [, force] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const was = React.useRef(false);
  useEffect(() => onPriceStatus(() => force((n) => n + 1)), []);
  const s = getPriceStatus();
  const on = s.route === 'icloud' && !s.failing;
  useEffect(() => {
    if (on === was.current) return;
    const first = on;
    was.current = on;
    setNote(first ? 'Connected to iCloud prices' : s.failing ? 'iCloud prices stopped. Showing saved prices.' : null);
    const id = setTimeout(() => setNote(null), 4000);
    return () => clearTimeout(id);
  }, [on]);
  const bg = on ? '#1f9d48' : note ? C.raised : C.bg;
  return (
    <View testID="cloud-banner" accessibilityLiveRegion="polite" style={{ backgroundColor: bg, paddingTop: top, minHeight: on ? Math.max(top, 6) : top }}>
      {note ? <Text style={{ color: '#fff', fontSize: 14, fontWeight: '600', textAlign: 'center', paddingVertical: 7 }}>{note}</Text>
        : on && top < 6 ? <View style={{ height: 6 }} /> : null}
    </View>
  );
}

function PriceStatus({ compact, onPress }: { compact: boolean; onPress: () => void }) {
  const [, force] = useState(0);
  useEffect(() => { const off = onPriceStatus(() => force((n) => n + 1)); const id = setInterval(() => force((n) => n + 1), 10000); return () => { off(); clearInterval(id); }; }, []);
  const s = getPriceStatus();
  const age = s.at ? Math.max(0, Math.round((Date.now() - s.at) / 1000)) : null;
  const ago = age === null ? '' : age < 20 ? 'just now' : age < 90 ? `${age} s ago` : `${Math.round(age / 60)} min ago`;
  const cloud = s.route === 'icloud';
  const tone = s.failing ? C.down : s.route ? C.up : C.mute;
  const title = s.failing ? (s.stale ? 'Saved prices' : 'Prices blocked') : !s.route ? 'Prices' : cloud ? 'iCloud prices' : 'Live prices';
  const sub = s.failing ? 'Tap to fix' : !s.route ? 'Open a chart' : ago;
  return (
    <Pressable testID="price-status" accessibilityRole="button" accessibilityLabel={`${title}, ${sub}`} onPress={onPress}
      style={({ pressed }) => ({ marginTop: 'auto', marginBottom: 14, marginHorizontal: compact ? 6 : 0, padding: compact ? 8 : 12, borderRadius: 12, backgroundColor: pressed ? C.raised : C.surface, alignItems: compact ? 'center' : 'flex-start', gap: compact ? 4 : 2 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone }} />
        {compact ? null : <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>}
      </View>
      <Text numberOfLines={1} style={{ color: compact ? tone : C.mute, fontSize: compact ? 10 : 13, fontWeight: compact ? '600' : '400' }}>{compact ? (s.failing ? 'Blocked' : cloud ? 'iCloud' : s.route ? 'Live' : '--') : sub}</Text>
    </Pressable>
  );
}

function Welcome() {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 28, paddingTop: 72, maxWidth: 600, width: '100%', alignSelf: 'center', gap: 22 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 52 }}>
        <View style={{ width: 12, height: 28, borderRadius: 2, backgroundColor: C.down }} />
        <View style={{ width: 12, height: 40, borderRadius: 2, backgroundColor: '#26a69a' }} />
        <View style={{ width: 12, height: 52, borderRadius: 2, backgroundColor: '#26a69a' }} />
      </View>
      <H size={34}>Learn to trade by planning a trade, then watching what happens.</H>
      <Group>
        <Item label="Predict" sub="A chart stops part-way. Make a plan, then speed through what came next." right={<Icon name="predict" color={C.blue} />} />
        <Item label="Trade" sub="A full practice terminal with real stocks and 45 made-up ones." right={<Icon name="trade" color={C.blue} />} />
        <Item label="Learn" sub="Courses, missions and quizzes you do on the real chart." right={<Icon name="learn" color={C.blue} />} />
      </Group>
      <P dim style={{ fontSize: 14, lineHeight: 20 }}>Everything uses pretend money. Real stock prices need a connection (or iCloud), can be delayed and are sometimes wrong. This is education, not financial advice, and no setup works every time. Most real beginners lose money, so learn the risk rules first.</P>
      <Button label="Get started" kind="solid" testID="accept" onPress={() => set({ seen: true })} />
    </ScrollView>
  );
}

function Shell() {
  const path = usePathname();
  const router = useRouter();
  const params = useGlobalSearchParams<{ kind?: string }>();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const ready = useStore((s) => s.ready);
  const seen = useStore((s) => s.seen);
  const sidebarPref = useStore((s) => s.sidebar);
  // The full sidebar folds into the icon rail with the button at its top; on narrow screens it is always the rail (or the bottom bar on phones)
  const side = width >= 1000 && sidebarPref === 'open' ? 'full' : width >= 600 ? 'compact' : 'bottom';
  const canFold = width >= 1000;
  const fold = () => set({ sidebar: sidebarPref === 'open' ? 'collapsed' : 'open' });
  const foldBtn = (
    <Pressable testID="sidebar-toggle" accessibilityRole="button" accessibilityLabel={side === 'full' ? 'Collapse the sidebar' : 'Expand the sidebar'} onPress={fold} hitSlop={8}
      style={({ pressed }) => ({ width: 44, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: pressed ? C.raised : 'transparent', alignSelf: side === 'full' ? 'flex-end' : 'center' })}>
      <Icon name="sidebar" color={C.blue} />
    </Pressable>
  );

  useEffect(() => { void load(); }, []);

  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (!seen) return <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}><Welcome /></View>;

  const onPredict = path === '/' || path === '/index';
  const onTrade = path.startsWith('/trade');
  const onLearn = path.startsWith('/learn');
  const openConnection = () => router.navigate('/tools?calc=net' as never);
  const active = (t: string) => (t === '/' ? onPredict : path.startsWith(t));
  const nav = TABS.map((t) => {
    const on = active(t.path);
    const go = () => router.navigate(t.path as never);
    if (side === 'full') {
      return (
        <Pressable key={t.path} testID={`nav-${t.label.toLowerCase()}`} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={go}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, minHeight: 44, borderRadius: 10, backgroundColor: on ? C.blue : pressed ? C.raised : 'transparent' })}>
          <Icon name={t.icon} color={on ? '#fff' : C.blue} />
          <Text style={{ color: '#fff', fontSize: 16, fontWeight: on ? '600' : '500' }}>{t.label}</Text>
        </Pressable>
      );
    }
    return (
      <Pressable key={t.path} testID={`nav-${t.label.toLowerCase()}`} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={go}
        style={({ pressed }) => ({ flex: side === 'bottom' ? 1 : undefined, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: side === 'bottom' ? 52 : 62, borderRadius: 12, marginHorizontal: side === 'compact' ? 6 : 0, backgroundColor: side === 'compact' && on ? C.raised : pressed ? C.raised : 'transparent' })}>
        <Icon name={t.icon} color={on ? C.blue : C.mute} />
        <Text style={{ color: on ? C.blue : C.mute, fontSize: 11, fontWeight: '600' }}>{t.label}</Text>
      </Pressable>
    );
  });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
    <CloudBanner top={insets.top} />
    <View style={{ flex: 1, flexDirection: side === 'bottom' ? 'column' : 'row', backgroundColor: C.bg }}>
      {side === 'full' && (
        <View style={{ width: 220, backgroundColor: C.side, borderRightWidth: 0.5, borderRightColor: C.line, paddingHorizontal: 12, paddingTop: 6, gap: 2 }}>
          {foldBtn}
          <Text style={{ color: C.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.6, paddingHorizontal: 10, paddingBottom: 14 }}>Money Skills</Text>
          {nav}
          <PriceStatus compact={false} onPress={openConnection} />
        </View>
      )}
      {side === 'compact' && <View style={{ width: 84, backgroundColor: C.side, borderRightWidth: 0.5, borderRightColor: C.line, paddingTop: canFold ? 6 : 10, gap: 4 }}>{canFold ? foldBtn : null}{nav}<PriceStatus compact onPress={openConnection} /></View>}
      <View style={{ flex: 1, paddingBottom: side === 'bottom' ? 0 : insets.bottom }}>
        <View style={{ flex: 1 }}>
          <Boundary><Slot /></Boundary>
          <Terminal visible={onPredict || onTrade || onLearn} mode={onLearn ? 'learn' : onTrade ? 'trade' : 'predict'} kind={params.kind ?? null} />
        </View>
      </View>
      {side === 'bottom' && <View style={{ flexDirection: 'row', backgroundColor: C.side, borderTopWidth: 0.5, borderTopColor: C.line, paddingBottom: insets.bottom }}>{nav}</View>}
    </View>
    </View>
  );
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Shell />
    </SafeAreaProvider>
  );
}
