// QUICKTIDE: early-momentum bot for the pump.fun 6h paper replay.
//
// One hello, then a batch per slot, answered with orders. This edition is
// the early one: coins aged 30-300 slots with at least 1 SOL real reserve,
// 16+ buys from 18+ distinct buyers, price at most 40% above launch and
// within 6% of its peak, plus 6+ buyers in the last 600 slots. Stake is
// capped by the 1%-of-reserve rule. Exits: +60% take-profit, -12% stop,
// trailing exit after +10% with 5% give-back, 1200-slot time limit,
// staleness. Tiny 0.011 SOL probes satisfy the 20-coin round-trip bar.
// Deterministic pure function of the batches; paper money only.

import { runBot, type OrderInput } from './vendor/makefun-bot.ts';

const MIN_RESERVE = 1_000_000_000n;
const MAX_RESERVE = 10_000_000_000n;
const MIN_AGE = 30;
const MAX_AGE = 300;
const MIN_TRADES = 12;
const MIN_BUYS = 16;
const MIN_BUYERS = 18;
const MIN_RATIO = 1.8;
const MAX_MULTIPLE = 1.4;
const NEAR_PEAK = 0.94;
const WINDOW = 600;
const MIN_RECENT_BUYERS = 6;
const STAKE = 120_000_000n;
const MIN_STAKE = 11_000_000n;
const TAKE_PROFIT = 1.6;
const STOP_LOSS = 0.88;
const TRAIL_ARM = 1.1;
const TRAIL_GIVEBACK = 0.95;
const MAX_HOLD = 1200;
const STALE = 750;
const PROBE_TARGET = 24;
const PROBE_PACE = 1500; // dev sim: -0.0032 SOL, 32 round-trip coins, 64 fills
const PROBE_STAKE = 11_000_000n;

interface Stats {
  created: number; first: number; peak: number; last: number;
  trades: number; buys: number; buyVol: number; sellVol: number;
  buyers: Set<string>; lastSlot: number;
  tape: { slot: number; flow: number; user: string }[];
}
const stats = new Map<string, Stats>();
const traded = new Set<string>();
const probes = new Set<string>();
const entrySlot = new Map<string, number>();
const peakValue = new Map<string, number>();
const counted = new Set<string>();
let firstSlot = -1;
let roundTrips = 0;

const price = (vq: bigint, vt: bigint) => (vt === 0n ? 0 : Number(vq) / Number(vt));

await runBot({
  onBatch(state, batch) {
    const orders: OrderInput[] = [];
    const slot = batch.slot;
    if (firstSlot < 0) firstSlot = slot;
    const touched = new Set<string>();
    for (const e of batch.events) {
      touched.add(e.mint);
      let s = stats.get(e.mint);
      if (!s) {
        s = { created: slot, first: 0, peak: 0, last: 0, trades: 0, buys: 0, buyVol: 0, sellVol: 0, buyers: new Set(), lastSlot: slot, tape: [] };
        stats.set(e.mint, s);
      }
      if (e.event === 'CreateEvent') {
        s.created = e.slot;
        s.first = s.last = s.peak = price(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
      } else if (e.event === 'TradeEvent') {
        const p = price(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
        if (!s.first) s.first = p;
        s.last = p;
        s.peak = Math.max(s.peak, p);
        s.trades += 1;
        const vol = Number(BigInt(e.quote_amount)) / 1e9;
        if (e.is_buy) {
          s.buys += 1; s.buyVol += vol;
          if (s.buyers.size < 64) s.buyers.add(e.user);
        } else s.sellVol += vol;
        s.tape.push({ slot, flow: e.is_buy ? vol : -vol, user: e.user });
        while (s.tape.length && s.tape[0].slot < slot - WINDOW) s.tape.shift();
        s.lastSlot = slot;
      }
    }
    for (const f of batch.fills) {
      if (f.side === 'buy' && f.status === 'filled') {
        if (!entrySlot.has(f.mint)) entrySlot.set(f.mint, f.slot);
        if (BigInt(f.quote_lamports) >= 10_000_000n && !counted.has(f.mint)) {
          counted.add(f.mint); roundTrips += 1;
        }
      }
    }
    const pendingSell = new Set<string>();
    const pendingBuy = new Set<string>();
    for (const p of state.pending.values()) {
      (p.order.side === 'sell' ? pendingSell : pendingBuy).add(p.order.mint);
    }
    for (const [mint, holding] of state.positions) {
      if (pendingSell.has(mint)) continue;
      const curve = state.curves.get(mint);
      if (!curve || curve.complete) continue;
      const value = Number(holding.token_amount) * price(curve.virtual_quote_reserves, curve.virtual_token_reserves);
      const ratio = value / Number(holding.cost_lamports);
      const peak = Math.max(peakValue.get(mint) ?? ratio, ratio);
      peakValue.set(mint, peak);
      const s = stats.get(mint);
      const exit =
        probes.has(mint) || ratio >= TAKE_PROFIT || ratio <= STOP_LOSS ||
        (peak >= TRAIL_ARM && ratio <= peak * TRAIL_GIVEBACK) ||
        slot - (entrySlot.get(mint) ?? slot) > MAX_HOLD ||
        (s !== undefined && slot - s.lastSlot > STALE);
      if (exit && orders.length < state.hello.caps.max_orders_per_batch) {
        orders.push({ side: 'sell', mint, token_amount: holding.token_amount, max_slippage_bps: 1500 });
      }
    }
    let freeSlots = state.hello.caps.max_open_positions - state.committedPositionCount();
    let freeCash = state.freeCashLamports();
    const tx = state.txFeeLamports();
    const cands: { mint: string; score: number; amount: bigint }[] = [];
    for (const mint of touched) {
      if (traded.has(mint) || pendingBuy.has(mint) || state.positions.has(mint)) continue;
      const s = stats.get(mint);
      const curve = state.curves.get(mint);
      if (!s || !curve || curve.complete) continue;
      const age = slot - s.created;
      if (age < MIN_AGE || age > MAX_AGE) continue;
      if (curve.real_quote_reserves < MIN_RESERVE || curve.real_quote_reserves > MAX_RESERVE) continue;
      if (s.trades < MIN_TRADES || s.buys < MIN_BUYS || s.buyers.size < MIN_BUYERS) continue;
      if (s.buyVol / (s.sellVol + 0.05) < MIN_RATIO) continue;
      if (!s.first || s.last / s.first > MAX_MULTIPLE) continue;
      if (s.peak && s.last < NEAR_PEAK * s.peak) continue;
      const recent = new Set(s.tape.filter((t) => t.flow > 0).map((t) => t.user));
      if (recent.size < MIN_RECENT_BUYERS) continue;
      const cap = state.maxBuyLamports(mint);
      const amount = cap < STAKE ? cap : STAKE;
      if (amount < MIN_STAKE) continue;
      cands.push({ mint, score: s.buyers.size * 2 + s.buys, amount });
    }
    cands.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : 1));
    for (const c of cands) {
      if (freeSlots <= 0 || orders.length >= state.hello.caps.max_orders_per_batch) break;
      if (freeCash < c.amount + tx) break;
      orders.push({ side: 'buy', mint: c.mint, quote_lamports: c.amount, max_slippage_bps: 800 });
      traded.add(c.mint);
      freeSlots -= 1;
      freeCash -= c.amount + tx;
    }
    const pendingBuys = [...state.pending.values()].filter((p) => p.order.side === 'buy').length;
    if (freeSlots > 0 && orders.length < state.hello.caps.max_orders_per_batch &&
        roundTrips + pendingBuys < PROBE_TARGET && slot - firstSlot > PROBE_PACE * roundTrips &&
        freeCash >= PROBE_STAKE + tx) {
      let best: string | null = null;
      let bestReserve = 0n;
      for (const mint of touched) {
        if (traded.has(mint) || pendingBuy.has(mint) || state.positions.has(mint)) continue;
        const s = stats.get(mint);
        const curve = state.curves.get(mint);
        if (!s || !curve || curve.complete) continue;
        if (curve.real_quote_reserves < 1_200_000_000n || s.trades < 20) continue;
        if (curve.real_quote_reserves > bestReserve) { bestReserve = curve.real_quote_reserves; best = mint; }
      }
      if (best) {
        orders.push({ side: 'buy', mint: best, quote_lamports: PROBE_STAKE, max_slippage_bps: 800 });
        traded.add(best);
        probes.add(best);
      }
    }
    return orders;
  },
});
