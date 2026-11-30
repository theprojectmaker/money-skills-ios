// iPadOS-style building blocks: large titles, grouped inset lists, segmented controls, one blue for actions.
import React from 'react';
import { Pressable, Text, TextStyle, View, ViewStyle, StyleProp } from 'react-native';
import { C } from './theme';

/** A grouped list's section header (small, grey, uppercase), sitting just above its list. */
export function Label({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ color: C.mute, fontSize: 13, fontWeight: '500', letterSpacing: 0.2, textTransform: 'uppercase', paddingHorizontal: 16 }, style]}>{children}</Text>;
}

/** Large title (size 34) or a section title. */
export function H({ children, size = 22, style }: { children: React.ReactNode; size?: number; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ color: C.text, fontSize: size, fontWeight: size >= 28 ? '800' : '700', letterSpacing: size >= 28 ? -0.6 : -0.3, lineHeight: size * 1.18 }, style]}>{children}</Text>;
}

export function P({ children, style, dim }: { children: React.ReactNode; style?: StyleProp<TextStyle>; dim?: boolean }) {
  return <Text style={[{ color: dim ? C.mute : C.text, fontSize: 15, lineHeight: 21 }, style]}>{children}</Text>;
}

/** A grouped list's footnote, under the list. */
export function Note({ children }: { children: React.ReactNode }) {
  return <Text style={{ color: C.mute, fontSize: 13, lineHeight: 18, paddingHorizontal: 16, marginTop: 6 }}>{children}</Text>;
}

export function Button(p: { label: string; onPress?: () => void; kind?: 'solid' | 'line' | 'up' | 'down' | 'quiet'; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const kind = p.kind ?? 'line';
  const bg = kind === 'solid' ? C.blue : kind === 'up' ? C.up : kind === 'down' ? C.down : kind === 'line' ? C.raised : 'transparent';
  const fg = kind === 'up' ? '#00210b' : kind === 'quiet' ? C.blue : '#fff';
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      onPress={p.disabled ? undefined : p.onPress}
      hitSlop={6}
      style={({ pressed }) => [
        { backgroundColor: bg, paddingHorizontal: p.small ? 14 : 20, minHeight: p.small ? 36 : 50, justifyContent: 'center', alignItems: 'center', borderRadius: p.small ? 10 : 14, opacity: p.disabled ? 0.4 : pressed ? 0.7 : 1 },
        p.style,
      ]}
    >
      <Text style={{ color: fg, fontWeight: '600', fontSize: p.small ? 14 : 17 }}>{p.label}</Text>
    </Pressable>
  );
}

/** The iOS segmented control. */
export function Choice<T extends string | number>(p: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; testID?: string }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: C.raised, borderRadius: 9, padding: 2 }}>
      {p.options.map((o) => {
        const on = o.v === p.value;
        return (
          <Pressable
            key={String(o.v)}
            testID={p.testID ? `${p.testID}-${o.v}` : undefined}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => p.onChange(o.v)}
            style={{ flex: 1, minHeight: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#636366' : 'transparent', borderRadius: 7, paddingHorizontal: 6 }}
          >
            <Text style={{ color: on ? '#fff' : C.text, fontWeight: on ? '600' : '500', fontSize: 13 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** An inset grouped list: rows separated by hairlines, inside one rounded card. */
export function Group({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const kids = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[{ backgroundColor: C.surface, borderRadius: 12, overflow: 'hidden' }, style]}>
      {kids.map((k, i) => <View key={i} style={{ borderTopWidth: i ? 0.5 : 0, borderTopColor: C.line, marginLeft: i ? 16 : 0 }}><View style={{ marginLeft: i ? -16 : 0 }}>{k}</View></View>)}
    </View>
  );
}

/** One row in a Group: a label on the left, a value or control on the right. */
export function Item({ label, value, tone, right, sub }: { label: string; value?: string; tone?: 'up' | 'down' | 'blue'; right?: React.ReactNode; sub?: string }) {
  const color = tone === 'up' ? C.up : tone === 'down' ? C.down : tone === 'blue' ? C.blue : C.mute;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: 16, paddingVertical: 8, gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.text, fontSize: 16 }}>{label}</Text>
        {sub ? <Text style={{ color: C.mute, fontSize: 13, marginTop: 1 }}>{sub}</Text> : null}
      </View>
      {value !== undefined ? <Text style={{ color, fontSize: 16, fontVariant: ['tabular-nums'] }}>{value}</Text> : null}
      {right}
    </View>
  );
}

/** Key facts as a grouped list. */
export function Facts({ rows }: { rows: [string, string, ('up' | 'down' | 'amber')?][] }) {
  return (
    <Group>
      {rows.map(([k, v, tone], i) => <Item key={i} label={k} value={v} tone={tone === 'amber' ? 'blue' : tone} />)}
    </Group>
  );
}
