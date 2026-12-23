import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { Title } from './data.ts';
import { fromQuery, isDefault, toQuery, type Query } from './filter.ts';
import type { Message } from './Toast.tsx';

/** Writes a still-debounced query to the URL now, so it lands on the current history entry. */
let flushUrl = () => {};

/**
 * The filter query. It mirrors to the URL, debounced because Safari throttles replaceState, and it
 * follows `def` when the settings change, unless the user has already moved off the old defaults.
 */
export function useQueryState(def: Query) {
  const [q, setQ] = useState<Query>(() => fromQuery(location.search, def));
  const set = useCallback((patch: Partial<Query>) => setQ((p) => ({ ...p, ...patch })), []);

  const prev = useRef(def);
  useEffect(() => {
    const old = prev.current;
    prev.current = def;
    if (old !== def) setQ((p) => (isDefault(p, old) ? def : p));
  }, [def]);

  useEffect(() => {
    let id: ReturnType<typeof setTimeout> | undefined = setTimeout(() => flushUrl(), 300);
    flushUrl = () => {
      if (id === undefined) return;
      clearTimeout(id);
      id = undefined;
      history.replaceState(history.state, '', location.pathname + toQuery(q, def));
    };
    return () => clearTimeout(id);
  }, [q, def]);

  return [q, set] as const;
}

type Open = { open?: string; depth?: number } | null;
const openIdOf = () => (history.state as Open)?.open ?? null;
/** How many history entries the open title sits on: 1, plus one per "more like this" hop. */
const depthOf = () => (history.state as Open)?.depth ?? 0;

/**
 * The open title. It lives in history state, so Back steps back through the titles opened from each other
 * and then closes; Close drops them all at once. The grid cell that opened it gets focus back. `shown` is the list the arrows walk.
 */
export function useDetail(all: Title[], shown: Title[]) {
  const [openId, setOpenId] = useState<string | null>(openIdOf);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const onPop = () => setOpenId(openIdOf());
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  const wasOpen = useRef('');
  useEffect(() => {
    if (wasOpen.current && !openId) {
      const from = opener.current;
      const back =
        from instanceof HTMLElement && from.isConnected && from !== document.body
          ? from
          : document.querySelector<HTMLElement>(`[data-id="${wasOpen.current}"]`);
      back?.focus({ preventScroll: true });
    }
    wasOpen.current = openId ?? '';
  }, [openId]);

  const open = useCallback((t: Title) => {
    if (!openIdOf()) opener.current = document.activeElement;
    flushUrl();
    history.pushState({ open: t.id, depth: depthOf() + 1 }, '', location.href);
    setOpenId(t.id);
  }, []);

  const close = useCallback(() => {
    if (depthOf()) history.go(-depthOf());
    else setOpenId(null);
  }, []);

  /** One step back through the titles opened from each other; false when there is nothing under this one. */
  const back = useCallback(() => {
    if (depthOf() < 2) return false;
    history.back();
    return true;
  }, []);

  // Unmarking a title that left the top list drops it from `all`; keep it on screen so it can be marked again.
  const last = useRef<Title>(undefined);
  const found = openId ? all.find((t) => t.id === openId) : undefined;
  if (found) last.current = found;
  const current = found ?? (last.current?.id === openId ? last.current : undefined);
  const idx = current ? shown.indexOf(current) : -1;
  // Where the open title sat in the list, so the arrows still work after a mark removes it from the view.
  const seat = useRef({ id: '', at: -1 });
  if (idx >= 0) seat.current = { id: openId!, at: idx };
  const at = seat.current.id === openId ? seat.current.at : -1;
  const prevAt = at < 0 ? -1 : at - 1;
  const nextAt = at < 0 ? -1 : idx < 0 ? at : at + 1;
  const stepped = useRef(false);

  const step = useCallback(
    (d: -1 | 1) => {
      const next = shown[d < 0 ? prevAt : nextAt];
      if (!next) return;
      history.replaceState({ open: next.id, depth: depthOf() }, '', location.href);
      stepped.current = true;
      setOpenId(next.id);
    },
    [shown, prevAt, nextAt],
  );

  /** Show another title in the open view without adding a history step. */
  const swap = useCallback((t: Title) => {
    history.replaceState({ open: t.id, depth: depthOf() }, '', location.href);
    setOpenId(t.id);
  }, []);

  const hasPrev = prevAt >= 0 && prevAt < shown.length;
  const hasNext = nextAt >= 0 && nextAt < shown.length;
  return { openId, current, open, swap, close, back, step, stepped, hasPrev, hasNext };
}

/** A message that clears itself. A newer message restarts the timer; one with an undo stays longer. */
export function useToast(ms = 3000) {
  const [msg, setMsg] = useState<Message | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flash = useCallback(
    (text: string, undo?: () => void) => {
      clearTimeout(timer.current);
      const done = () => setMsg(null);
      setMsg({ text, undo: undo && (() => (undo(), done())) });
      timer.current = setTimeout(done, undo ? ms * 2 : ms);
    },
    [ms],
  );
  return [msg, flash] as const;
}

export const PAGE_SIZE = 500;

/**
 * Pages over the filtered list. Filtering and search run on the whole list first, so every page is a slice
 * of all matches. Goes back to page 1 when `resetOn` changes. When `focusId` changes it shows the page holding
 * `focus` (the open title's index), so stepping in the detail view never leaves the list on the wrong page.
 * A filter change alone does not follow the title: it starts again at page 1.
 */
export function usePage(total: number, resetOn: unknown, focus: number, focusId: string | null) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  useEffect(() => setPage(1), [resetOn]);
  useEffect(() => {
    if (focus >= 0) setPage(Math.floor(focus / PAGE_SIZE) + 1);
  }, [focusId]);
  const at = Math.min(page, pages);
  return { page: at, pages, from: (at - 1) * PAGE_SIZE, setPage };
}
