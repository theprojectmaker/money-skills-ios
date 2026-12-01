// Calculators for the money maths behind trading and everyday saving, and the price connection settings. Inputs stay as typed.
import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Button, Choice, Facts, Group, H, Item, Label, Note, P } from '../ui/kit';
import { checkRoutes, CheckResult, CloudStatus, getPriceStatus, icloudStatus, onPriceStatus } from '../terminal/relay';
import { CloudMode, getCloudMode, loadCloudMode, onCloudMode, setCloudMode } from '../terminal/prefs';
import { C, money, pct } from '../ui/theme';

/** One input row: the label on the left, the number on the right, like a Settings field. */
function Field({ label, value, onChange, suffix, prefix }: { label: string; value: string; onChange: (v: string) => void; suffix?: string; prefix?: string }) {
  return (
    <Item label={label} right={
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        {prefix ? <Text style={{ color: C.mute, fontSize: 16 }}>{prefix}</Text> : null}
        <TextInput value={value} onChangeText={(t) => onChange(t.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" selectionColor={C.blue} accessibilityLabel={label}
          style={{ width: Math.max(28, value.length * 10 + 10), textAlign: 'right', color: C.blue, fontSize: 16, fontVariant: ['tabular-nums'], paddingVertical: 4 }} />
        {suffix ? <Text style={{ color: C.mute, fontSize: 16 }}>{suffix}</Text> : null}
      </View>
    } />
  );
}
const n = (s: string) => { const v = parseFloat(s); return Number.isFinite(v) ? v : 0; };
const Section = ({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) => (
  <View><Label style={{ marginBottom: 7 }}>{title}</Label>{children}{note ? <Note>{note}</Note> : null}</View>
);

function Sizing() {
  const [acct, setAcct] = useState('10000'), [risk, setRisk] = useState('1'), [entry, setEntry] = useState('50'), [stop, setStop] = useState('48');
  const cash = n(acct) * n(risk) / 100, per = Math.abs(n(entry) - n(stop));
  const sh = per > 0 ? Math.floor(cash / per) : 0;
  const tooBig = sh * n(entry) > n(acct) && n(acct) > 0;
  return (
    <>
      <Section title="Your trade" note="How many shares you can buy so that your stop costs exactly what you chose to risk.">
        <Group><Field label="Account" prefix="$" value={acct} onChange={setAcct} /><Field label="Risk" suffix="%" value={risk} onChange={setRisk} /><Field label="Entry" prefix="$" value={entry} onChange={setEntry} /><Field label="Stop" prefix="$" value={stop} onChange={setStop} /></Group>
      </Section>
      <Section title="Result" note={tooBig ? 'That position is bigger than the whole account, so it needs borrowed money. Risk less or move the stop closer.' : undefined}>
        <Facts rows={[['Shares', String(sh), 'amber'], ['Money at risk', money(cash, 2)], ['Risk per share', money(per, 2)], ['Position value', money(sh * n(entry))], ['Share of account', n(acct) ? pct(sh * n(entry) / n(acct), 0) : '--']]} />
      </Section>
    </>
  );
}

function Edge() {
  const [win, setWin] = useState('40'), [aw, setAw] = useState('2'), [al, setAl] = useState('1');
  const w = n(win) / 100, e = w * n(aw) - (1 - w) * n(al);
  const be = n(aw) + n(al) > 0 ? n(al) / (n(aw) + n(al)) : 0;
  return (
    <>
      <Section title="Your results" note="Expectancy is your average result per trade, in R. Above zero means the way you trade makes money over many trades.">
        <Group><Field label="Win rate" suffix="%" value={win} onChange={setWin} /><Field label="Average win" suffix="R" value={aw} onChange={setAw} /><Field label="Average loss" suffix="R" value={al} onChange={setAl} /></Group>
      </Section>
      <Section title="Result">
        <Facts rows={[['Expectancy per trade', (e >= 0 ? '+' : '') + e.toFixed(2) + 'R', e >= 0 ? 'up' : 'down'], ['Break-even win rate', pct(be, 0)], ['After 100 trades', (e * 100 >= 0 ? '+' : '') + (e * 100).toFixed(0) + 'R', e >= 0 ? 'up' : 'down']]} />
      </Section>
    </>
  );
}

function Compound() {
  const [start, setStart] = useState('1000'), [add, setAdd] = useState('100'), [rate, setRate] = useState('7'), [yrs, setYrs] = useState('20');
  const r = n(rate) / 100 / 12, months = Math.round(n(yrs) * 12);
  let bal = n(start);
  for (let i = 0; i < Math.min(months, 1200); i++) bal = bal * (1 + r) + n(add);
  const put = n(start) + n(add) * Math.min(months, 1200);
  return (
    <>
      <Section title="Your savings" note="Growth at a steady yearly rate with a monthly deposit. Real returns are never steady, and this is not a forecast.">
        <Group><Field label="Start with" prefix="$" value={start} onChange={setStart} /><Field label="Add each month" prefix="$" value={add} onChange={setAdd} /><Field label="Yearly growth" suffix="%" value={rate} onChange={setRate} /><Field label="Years" value={yrs} onChange={setYrs} /></Group>
      </Section>
      <Section title="Result">
        <Facts rows={[['End balance', money(bal), 'amber'], ['You put in', money(put)], ['Growth', money(bal - put), 'up']]} />
      </Section>
    </>
  );
}

function Payoff() {
  const [bal, setBal] = useState('3000'), [apr, setApr] = useState('24'), [pay, setPay] = useState('150');
  const r = n(apr) / 100 / 12;
  let b = n(bal), months = 0, interest = 0;
  while (b > 0.005 && months < 600) { const i = b * r; if (n(pay) <= i) { months = -1; break; } interest += i; b = b + i - n(pay); months++; }
  const bad = months === -1;
  return (
    <>
      <Section title="Your debt" note="How long a debt takes to clear at a fixed monthly payment, and what the interest costs.">
        <Group><Field label="Balance" prefix="$" value={bal} onChange={setBal} /><Field label="Interest (APR)" suffix="%" value={apr} onChange={setApr} /><Field label="Monthly payment" prefix="$" value={pay} onChange={setPay} /></Group>
      </Section>
      <Section title="Result" note={bad ? 'That payment does not even cover the monthly interest, so the balance never goes down.' : undefined}>
        {bad ? <Group><Item label="Months to clear" value="Never" tone="down" /></Group>
          : <Facts rows={[['Months to clear', String(months), 'amber'], ['Total interest', money(interest), 'down'], ['Total paid', money(n(bal) + interest)]]} />}
      </Section>
    </>
  );
}

const ageText = (sec: number | null) => (sec === null ? 'no prices yet' : sec < 90 ? 'just now' : sec < 3600 ? `${Math.round(sec / 60)} min ago` : sec < 172800 ? `${Math.round(sec / 3600)} h ago` : `${Math.round(sec / 86400)} days ago`);

/** "Prices over iCloud": about 1,000 major markets copied into Apple's iCloud, readable on Wi-Fi that only allows Apple. */
function CloudPrices() {
  const [mode, setMode] = useState<CloudMode>(getCloudMode());
  const [status, setStatus] = useState<CloudStatus | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { loadCloudMode().then(() => setMode(getCloudMode())); return onCloudMode(() => setMode(getCloudMode())); }, []);
  useEffect(() => { icloudStatus().then(setStatus, () => setFailed(true)); }, []);
  const fresh = !!status && status.ready && status.ageSec !== null && status.ageSec < 3 * 86400;
  return (
    <Section title="Prices over iCloud" note={mode === 'always' ? 'iCloud is read first, even when other sources work. Popular stocks update every 15 seconds, the rest every minute.' : mode === 'off' ? 'iCloud is never used. On Wi-Fi that only allows Apple, real stocks will not load.' : 'Nothing to set up: when this Wi-Fi blocks the live sources, the app switches to iCloud by itself. Popular stocks update every 15 seconds, the rest every minute.'}>
      <Group>
        <View style={{ padding: 12 }}><Choice value={mode} onChange={(v) => setCloudMode(v)} testID="cloud-mode" options={[{ v: 'auto', label: 'Automatic' }, { v: 'always', label: 'iCloud first' }, { v: 'off', label: 'Off' }]} /></View>
        <Item label="Markets in iCloud" value={status ? (status.ready ? status.count.toLocaleString() : 'Not in this build') : failed ? 'No answer' : 'Checking...'} />
        <Item label="Last update" value={status && status.ready ? ageText(status.ageSec) : '--'} tone={fresh ? 'up' : undefined} />
      </Group>
    </Section>
  );
}

/** Where the prices on screen come from right now. */
function NowCard() {
  const [, force] = useState(0);
  useEffect(() => { const off = onPriceStatus(() => force((x) => x + 1)); const id = setInterval(() => force((x) => x + 1), 5000); return () => { off(); clearInterval(id); }; }, []);
  const s = getPriceStatus();
  const age = s.at ? Math.round((Date.now() - s.at) / 1000) : null;
  const tone = s.failing ? C.down : s.route ? C.up : C.mute;
  const head = s.failing ? (s.stale ? 'Showing saved prices' : 'Prices are blocked') : !s.route ? 'No prices asked for yet' : s.route === 'icloud' ? 'Prices are coming from iCloud' : `Prices are coming from ${s.label}`;
  const body = s.failing ? 'No source answered. Tap Check this network below to see what this Wi-Fi allows.' : !s.route ? 'Open Trade and pick a real stock, then come back.' : `Last answer ${age !== null && age < 20 ? 'just now' : age !== null && age < 90 ? age + ' seconds ago' : Math.round((age || 0) / 60) + ' minutes ago'}.`;
  return (
    <Group>
      <View style={{ flexDirection: 'row', gap: 12, padding: 16, alignItems: 'center' }}>
        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: tone }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.text, fontSize: 17, fontWeight: '600' }}>{head}</Text>
          <Text style={{ color: C.mute, fontSize: 14 }}>{body}</Text>
        </View>
      </View>
    </Group>
  );
}

function Connection() {
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const run = () => { setRunning(true); checkRoutes().then(setResults, () => setResults([])).finally(() => setRunning(false)); };
  return (
    <>
      <NowCard />
      <CloudPrices />
      <Section title="This network" note="Real stocks need at least one source to work. SIM stocks and Predict never need a connection.">
        <Group>
          {results ? results.map((r, i) => <Item key={i} label={r.label} sub={r.detail} right={<Text style={{ color: r.ok ? C.up : C.down, fontSize: 15, fontWeight: '600' }}>{r.ok ? 'Works' : 'Blocked'}</Text>} />) : null}
          <Button label={running ? 'Checking...' : results ? 'Check again' : 'Check this network'} kind="quiet" disabled={running} testID="check-network" onPress={run} style={{ alignItems: 'flex-start', minHeight: 46 }} />
        </Group>
      </Section>
    </>
  );
}

const CALCS = { size: Sizing, edge: Edge, grow: Compound, debt: Payoff, net: Connection };

export default function Tools() {
  const { calc } = useLocalSearchParams<{ calc?: string }>();
  const [which, setWhich] = useState<keyof typeof CALCS>('size');
  useEffect(() => { if (calc && calc in CALCS) setWhich(calc as keyof typeof CALCS); }, [calc]);
  const Calc = CALCS[which];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, paddingTop: 20, paddingBottom: 80, maxWidth: 720, width: '100%', alignSelf: 'center', gap: 26 }} keyboardShouldPersistTaps="handled">
      <View style={{ gap: 14 }}>
        <H size={34}>Tools</H>
        <Choice value={which} onChange={setWhich} testID="calc" options={[{ v: 'size', label: 'Position size' }, { v: 'edge', label: 'Edge' }, { v: 'grow', label: 'Growth' }, { v: 'debt', label: 'Debt' }, { v: 'net', label: 'Connection' }]} />
      </View>
      <Calc />
      <View style={{ gap: 6 }}>
        <P dim style={{ fontSize: 13, lineHeight: 18 }}>For learning only. Not financial advice.</P>
        <P dim style={{ fontSize: 13, lineHeight: 18 }}>Charts use TradingView Lightweight Charts (tradingview.com), open source under the Apache 2.0 license. Money Skills is not made by or connected with TradingView.</P>
      </View>
    </ScrollView>
  );
}
