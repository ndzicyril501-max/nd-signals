export type SignalStatus = 'active' | 'hit_tp1' | 'hit_tp2' | 'hit_tp3' | 'hit_sl';
export type Side = 'buy' | 'sell';
export type Stage = 'near' | 'in_zone' | 'at_entry';
export type Outcome = 'tp1' | 'tp2' | 'tp3' | 'sl';

export interface SignalListItem {
  id: number;
  side: Side;
  symbol: string;
  exchange: string;
  timeframe: string;
  score: number;
  rr: number;
  phase: Stage;
  created_at: string;
  stage_updated_at: string;
  status: SignalStatus;
  outcome_by: 'auto' | 'user' | null;
  taken: boolean;
  closed_price: number | null;
  last_price: number | null;
  entry: number;
  sl: number;
  tp1: number;
  tp2: number;
  tp3: number;
  zone_low: number;
  zone_high: number;
  at_entry: boolean;
  in_zone: boolean;
  distance_pct: number;
  last_checked_at: string | null;
}

export interface SignalDetail extends SignalListItem {

  risk: number;
  trend: number;
  price_at_scan: number;
  entry_method: string;

  fib_levels: Record<string, number>;
  flags: Record<string, boolean>;

  pct24h: number;
  vol24h: number;
  funding_rate: number;
  move24h: number;
  label: 'impulsive_move' | 'top_gainer' | 'top_loser' | string;

  notified: boolean;
  taken_at: string | null;
  closed_at: string | null;
}

// Favorable move from entry, as a %, for either side.
export function unrealizedPct(side: Side, entry: number, lastPrice: number | null): number | null {
  if (lastPrice == null) return null;
  const raw = ((lastPrice - entry) / entry) * 100;
  return side === 'buy' ? raw : -raw;
}

export const STAGES: Stage[] = ['near', 'in_zone', 'at_entry'];

export const STAGE_LABEL: Record<Stage, string> = {
  near: 'Near zone',
  in_zone: 'In zone',
  at_entry: 'At fib entry',
};

// Live distance to the zone (0 inside it), same formulas as the backend's
// spec section 9 -- used to show how far a "near zone" signal still is.
export function liveDistancePct(s: Pick<SignalListItem, 'side' | 'zone_low' | 'zone_high' | 'last_price'>): number | null {
  const p = s.last_price;
  if (p == null) return null;
  if (p >= s.zone_low && p <= s.zone_high) return 0;
  if (s.side === 'sell') {
    return p < s.zone_low ? ((s.zone_low - p) / p) * 100 : ((p - s.zone_high) / s.zone_high) * 100;
  }
  return p > s.zone_high ? ((p - s.zone_high) / p) * 100 : ((s.zone_low - p) / s.zone_low) * 100;
}

// Signed % of a level away from entry, e.g. the stop's distance.
export function pctFromEntry(entry: number, level: number): number {
  return (Math.abs(level - entry) / entry) * 100;
}

// Prices arrive at full exchange precision; trim float noise only.
export function fmtPrice(v: number | null | undefined): string {
  if (v == null) return '—';
  return String(Number(v.toPrecision(7)));
}

export function relativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso.endsWith('Z') ? iso : iso + 'Z').getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
