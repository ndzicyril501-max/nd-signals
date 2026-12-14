import { useCallback, useEffect, useRef, useState } from 'react';
import type { SignalQuery } from './client';
import { fetchPerformance, fetchScanStatus, fetchSignalDetail, fetchSignals, fetchStatsSummary } from './client';
import { SignalDetail, SignalListItem } from '../types/signal';
import { Performance, ScanStatus, StatsSummary } from '../types/stats';

interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
  // Background refresh: same as refetch but without flipping `loading`, so
  // periodic polling doesn't flash spinners.
  poll: () => void;
}

function useAsync<T>(fetcher: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const silent = useRef(false);

  useEffect(() => {
    let cancelled = false;
    if (!silent.current) setLoading(true);
    silent.current = false;
    fetcher()
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const refetch = useCallback(() => setTick((t) => t + 1), []);
  const poll = useCallback(() => {
    silent.current = true;
    setTick((t) => t + 1);
  }, []);
  return { data, loading, error, refetch, poll };
}

// Calls `fn` every `ms` while mounted.
export function useInterval(fn: () => void, ms: number) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    const id = setInterval(() => saved.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}

export function useSignals(opts?: SignalQuery): AsyncState<SignalListItem[]> {
  return useAsync(() => fetchSignals(opts), [opts?.minScore, opts?.active, opts?.side]);
}

export function useSignalDetail(id: number): AsyncState<SignalDetail> {
  return useAsync(() => fetchSignalDetail(id), [id]);
}

export function useStatsSummary(): AsyncState<StatsSummary> {
  return useAsync(fetchStatsSummary, []);
}

export function useScanStatus(): AsyncState<ScanStatus> {
  return useAsync(fetchScanStatus, []);
}

export function usePerformance(takenOnly = false): AsyncState<Performance> {
  return useAsync(() => fetchPerformance(takenOnly), [takenOnly]);
}
