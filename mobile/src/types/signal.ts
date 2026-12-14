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
}

export interface SignalDetail extends SignalListItem {
  at_entry: boolean;
  in_zone: boolean;
  distance_pct: number;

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
  last_checked_at: string | null;
}

// Favorable move from entry, as a %, for either side.
export function unrealizedPct(side: Side, entry: number, lastPrice: number | null): number | null {
  if (lastPrice == null) return null;
  const raw = ((lastPrice - entry) / entry) * 100;
  return side === 'buy' ? raw : -raw;
}
