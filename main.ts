// SPDX-License-Identifier: MIT
// Deterministic dip-bounce paper bot for the pump.fun 6-hour replay sprint.
// It stages into liquid curves that fell hard from a liquid peak and bounced
// off the trough since that peak, adds while the position is near flat, and
// recycles capital through take-profit, stop, trailing and stall exits. A
// small crowd sleeve (at most three slots) rides young curves with many
// distinct buyers. Every order respects the per-order reserve cap.
import { createInterface } from "node:readline";

const P = {
  minReal: 13, // SOL of real reserve before a curve counts as liquid
  dipLo: 0.5, // price/peak band for a dip entry
  dipHi: 0.7,
  bounce: 1.05, // required rise off the low since the peak
  troughFresh: 40, // slots: a stale trough is not a bounce setup
  probe: 0.2, // first buy, SOL
  target: 5.5, // add toward this cost, SOL (equity-scaled below)
  equityFrac: 0.41, // per-position target as a share of equity
  addMinGain: -0.1, // keep adding while gain stays above this
  addEvery: 0, // adds only on batches where the mint itself traded
  takeProfit: 0.15,
  stopLoss: -0.12,
  trailArm: 9, // trailing exit measured worse than plain take-profit: off
  trailGive: 0.1,
  stallSlots: 1000000000, // stall recycling measured worse at every setting: off
  stallBand: 0.09,
  cooldown: 600, // slots before re-entering a mint we exited
  crowdMax: 0, // crowd sleeve measured as poison on this kit: disabled
  crowdBuyers: 6, // distinct recent buyers for a crowd entry
  crowdMinReal: 6,
  crowdTarget: 2.4,
  crowdProbe: 0.15,
  haltDrawdown: 0.3, // stop opening new risk past this equity drawdown
  slipBps: 2500, // sell slippage tolerance
  buySlipBps: 10000, // buys fill through fast bounces; measured best wide
};

type Curve = {
  peak: number; low: number; lowSlot: number; price: number; real: number;
  vq: number; vt: number; slot: number; trades: number;
  buyers: Map<string, number>; buyVol: number; sellVol: number;
  born: number; complete: boolean;
};
type Pos = {
  cost: number; tokens: number; since: number; lastAdd: number;
  peakGain: number; crowd: boolean; target: number;
};

const curves = new Map<string, Curve>();
const held = new Map<string, Pos>();
const exitedAt = new Map<string, number>();
const pending = new Map<string, string>(); // client_id -> mint
const pendingMint = new Set<string>();
const boughtCoins = new Set<string>();
let caps = { maxOpen: 5, orderBps: 100, maxOrders: 16 };
let cash = 10;
let equityPeak = 10;
let orderSeq = 0;
let startSlot = -1;

const num = (v: unknown): number => Number(BigInt(String(v ?? "0"))) / 1e9;
const clampBuy = (want: number, real: number): number =>
  Math.min(want, (real * caps.orderBps) / 10000 * 0.99);

function markValue(c: Curve, tokens: number): number {
  // Bonding-curve liquidation value: dq = vq - (vq*vt)/(vt+t), reserve-capped.
  if (tokens <= 0 || c.vt <= 0) return 0;
  const dq = c.vq - (c.vq * c.vt) / (c.vt + tokens);
  return Math.max(0, Math.min(dq, c.real * 0.995));
}

function equity(): number {
  let total = cash;
  for (const [mint, pos] of held) {
    const c = curves.get(mint);
    if (c) total += markValue(c, pos.tokens);
  }
  return total;
}

function onEvent(ev: any, slot: number): void {
  const mint = String(ev.mint ?? "");
  if (!mint) return;
  let c = curves.get(mint);
  if (!c) {
    c = { peak: 0, low: Infinity, lowSlot: -1000000, price: 0, real: 0, vq: 0, vt: 0, slot,
      trades: 0, buyers: new Map(), buyVol: 0, sellVol: 0, born: slot, complete: false };
    curves.set(mint, c);
  }
  if (ev.event === "CompleteEvent") { c.complete = true; return; }
  const vq = num(ev.virtual_quote_reserves ?? ev.virtual_sol_reserves);
  const vt = Number(BigInt(String(ev.virtual_token_reserves ?? "0"))) / 1e6;
  const real = num(ev.real_quote_reserves ?? ev.real_sol_reserves);
  if (vq > 0 && vt > 0) {
    c.vq = vq; c.vt = vt; c.real = real; c.slot = slot;
    c.price = vq / vt;
    if (real >= P.minReal) {
      if (c.price > c.peak) { c.peak = c.price; c.low = c.price; c.lowSlot = slot; }
      else if (c.price < c.low) { c.low = c.price; c.lowSlot = slot; }
    }
  }
  if (ev.event === "TradeEvent") {
    c.trades += 1;
    const amt = num(ev.quote_amount ?? ev.sol_amount);
    if (ev.is_buy) { c.buyVol += amt; c.buyers.set(String(ev.user), slot); }
    else c.sellVol += amt;
    if (c.buyers.size > 48) {
      for (const [u, s] of c.buyers) if (slot - s > 1500) c.buyers.delete(u);
    }
  }
}

function decide(batch: any): any[] {
  const slot = Number(batch.slot ?? 0);
  if (startSlot < 0) startSlot = slot;
  const touched = new Set<string>();
  for (const ev of batch.events ?? []) {
    onEvent(ev, slot);
    if (ev.mint) touched.add(String(ev.mint));
  }
  for (const m of batch.marks ?? []) {
    const c = curves.get(String(m.mint));
    if (!c) continue;
    const vq = num(m.virtual_quote_reserves);
    const vt = Number(BigInt(String(m.virtual_token_reserves ?? "0"))) / 1e6;
    if (vq > 0 && vt > 0) {
      c.vq = vq; c.vt = vt; c.real = num(m.real_quote_reserves);
      c.price = vq / vt; c.slot = slot;
    }
  }
  cash = num(batch.account?.cash_lamports);
  const seen = new Set<string>();
  for (const p of batch.account?.positions ?? []) {
    const mint = String(p.mint);
    seen.add(mint);
    const tokens = Number(BigInt(String(p.token_amount ?? "0"))) / 1e6;
    const cost = num(p.cost_lamports);
    const old = held.get(mint);
    if (old) { old.tokens = tokens; old.cost = cost; }
    else held.set(mint, { cost, tokens, since: slot, lastAdd: slot,
      peakGain: 0, crowd: false, target: P.target });
    boughtCoins.add(mint);
  }
  for (const [mint, pos] of [...held.entries()]) {
    // A fresh probe is tracked before its fill lands; only a position that
    // once held tokens and vanished from the account counts as exited.
    if (!seen.has(mint) && pos.tokens > 0) {
      held.delete(mint);
      exitedAt.set(mint, slot);
    } else if (!seen.has(mint) && slot - pos.since > 300) {
      held.delete(mint); // probe never filled: release the slot quietly
    }
  }
  for (const f of batch.fills ?? []) {
    const mint = pending.get(String(f.client_id));
    if (mint) { pending.delete(String(f.client_id)); pendingMint.delete(mint); }
  }

  const eq = equity();
  if (eq > equityPeak) equityPeak = eq;
  const halted = equityPeak > 0 && eq < equityPeak * (1 - P.haltDrawdown);
  const orders: any[] = [];
  const used = new Set<string>();
  const push = (o: any): boolean => {
    if (orders.length >= caps.maxOrders || used.has(o.mint)) return false;
    used.add(o.mint);
    o.client_id = `o${++orderSeq}`;
    pending.set(o.client_id, o.mint);
    pendingMint.add(o.mint);
    orders.push(o);
    return true;
  };
  const sellAll = (mint: string, pos: Pos): void => {
    if (pendingMint.has(mint) || pos.tokens <= 0) return;
    push({ side: "sell", mint,
      token_amount: String(Math.floor(pos.tokens * 1e6)),
      max_slippage_bps: P.slipBps });
  };

  // Exits first: they free slots and cash for the next dip.
  for (const [mint, pos] of held) {
    const c = curves.get(mint);
    if (!c || pos.cost <= 0) continue;
    const gain = markValue(c, pos.tokens) / pos.cost - 1;
    if (gain > pos.peakGain) pos.peakGain = gain;
    const stalled = slot - pos.since > P.stallSlots && Math.abs(gain) < P.stallBand;
    if (gain >= P.takeProfit || gain <= P.stopLoss || stalled ||
        (pos.peakGain >= P.trailArm && gain <= pos.peakGain - P.trailGive)) {
      sellAll(mint, pos);
    }
  }

  // Adds: pyramid toward the target while the position holds up.
  if (!halted) {
    for (const [mint, pos] of held) {
      const c = curves.get(mint);
      if (!c || c.complete || pendingMint.has(mint) || used.has(mint)) continue;
      if (!touched.has(mint) || slot - pos.lastAdd < P.addEvery) continue;
      const gain = pos.cost > 0 ? markValue(c, pos.tokens) / pos.cost - 1 : 0;
      const target = Math.min(pos.target, Math.max(1.2, eq * P.equityFrac));
      if (gain <= P.addMinGain || pos.cost >= target) continue;
      const want = Math.min(target - pos.cost, cash * 0.85);
      const size = clampBuy(want, c.real);
      if (size < 0.02) continue;
      if (push({ side: "buy", mint,
        quote_lamports: String(Math.floor(size * 1e9)),
        max_slippage_bps: P.buySlipBps })) pos.lastAdd = slot;
    }
  }

  // New entries: dip-bounce first, crowd sleeve with what slots remain.
  const openCount = held.size + [...pendingMint].filter((m) => !held.has(m)).length;
  let slots = caps.maxOpen - openCount;
  if (!halted && slots > 0 && cash > 0.3) {
    const dips: Array<[number, string, Curve]> = [];
    const crowds: Array<[number, string, Curve]> = [];
    for (const mint of touched) {
      const c = curves.get(mint);
      if (!c || held.has(mint) || pendingMint.has(mint) || c.complete) continue;
      if (slot - (exitedAt.get(mint) ?? -1e9) < P.cooldown) continue;
      if (c.peak <= 0 || c.price <= 0 || slot - c.slot > 400) continue;
      const ratio = c.price / c.peak;
      if (c.real >= P.minReal && ratio >= P.dipLo && ratio <= P.dipHi &&
          c.low > 0 && c.price >= c.low * P.bounce &&
          slot - c.lowSlot <= P.troughFresh) {
        dips.push([c.real * (1 - ratio), mint, c]);
      } else if (c.real >= P.crowdMinReal && c.buyers.size >= P.crowdBuyers &&
          ratio >= 0.88 && slot - c.born < 9000) {
        crowds.push([c.buyers.size * c.real, mint, c]);
      }
    }
    dips.sort((a, b) => b[0] - a[0]);
    crowds.sort((a, b) => b[0] - a[0]);
    const crowdHeld = [...held.values()].filter((p) => p.crowd).length;
    let crowdSlots = Math.max(0, P.crowdMax - crowdHeld);
    const enter = (mint: string, c: Curve, probe: number, target: number, crowd: boolean): boolean => {
      const size = clampBuy(Math.min(probe, cash * 0.5), c.real);
      if (size < 0.02) return false;
      const ok = push({ side: "buy", mint,
        quote_lamports: String(Math.floor(size * 1e9)),
        max_slippage_bps: P.buySlipBps });
      if (ok) {
        c.peak = c.price; c.low = c.price; c.lowSlot = slot;
        held.set(mint, { cost: size, tokens: 0, since: slot, lastAdd: slot,
          peakGain: 0, crowd, target });
        boughtCoins.add(mint);
        slots -= 1;
      }
      return ok;
    };
    for (const [, mint, c] of dips) {
      if (slots <= 0) break;
      enter(mint, c, P.probe, P.target, false);
    }
    for (const [, mint, c] of crowds) {
      if (slots <= 0 || crowdSlots <= 0) break;
      if (enter(mint, c, P.crowdProbe, P.crowdTarget, true)) crowdSlots -= 1;
    }
  }
  return orders;
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line: string) => {
  const text = line.trim();
  if (!text) return;
  let msg: any;
  try { msg = JSON.parse(text); } catch { return; }
  if (msg.type === "hello") {
    caps = {
      maxOpen: Number(msg.caps?.max_open_positions ?? 5),
      orderBps: Number(msg.caps?.max_order_bps_of_real_reserve ?? 100),
      maxOrders: Number(msg.caps?.max_orders_per_batch ?? 16),
    };
    cash = num(msg.capital?.lamports) || 10;
    equityPeak = cash;
    return;
  }
  if (msg.type === "batch") {
    let orders: any[] = [];
    try { orders = decide(msg); } catch { orders = []; }
    process.stdout.write(JSON.stringify({ type: "reply", seq: msg.seq, orders }) + "\n");
  }
});
