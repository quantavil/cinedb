import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Detail } from './Detail.tsx';
import { List } from './List.tsx';
import { Pager } from './Pager.tsx';
import { NO_DICTS, load, makeHay, maskOf, type Dataset, type Title } from './data.ts';
import { filterTitles, isDefault } from './filter.ts';
import { PAGE_SIZE, useDetail, usePage, useQueryState, useToast } from './hooks.ts';
import { Close, Dice, Gear, Search } from './icons.tsx';
import { downloadMarks, useMarks, type Mark, type Marks } from './marks.ts';
import { Settings } from './Settings.tsx';
import { useSettings } from './settings.ts';
import { surprise } from './surprise.ts';
import { Toast } from './Toast.tsx';
import { Tabs, Toolbar } from './Toolbar.tsx';

/** Titles that dropped out of the top list stay reachable through their mark snapshot. */
const withOrphans = (data: Dataset, marks: Marks): Title[] => {
  const have = new Set(data.titles.map((t) => t.id));
  const orphans = Object.entries(marks)
    .filter(([id]) => !have.has(id))
    .map(([, { snap }]): Title => ({
      ...snap,
      rank: 0,
      rankChange: 0,
      // the dictionaries reorder between refreshes, so the saved bits are rebuilt from the saved names
      g: maskOf(data.genres, snap.genres),
      ce: maskOf(data.certs, [snap.cert]),
      hay: makeHay(snap),
    }));
  return orphans.length ? [...data.titles, ...orphans] : data.titles;
};

export function App() {
  const [data, setData] = useState<Dataset | null>(null);
  const [error, setError] = useState('');
  const { settings, def, change } = useSettings();
  const [q, set] = useQueryState(def);
  const { marks, counts, toggle, merge } = useMarks();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, flash] = useToast();
  const search = useRef<HTMLInputElement>(null);
  const [lucky, setLucky] = useState<{ id: string; why: string } | null>(null);
  const recent = useRef(new Set<string>());

  useEffect(() => {
    load().then(setData, (e) => setError(String(e)));
  }, []);

  const all = useMemo(() => (data ? withOrphans(data, marks) : []), [data, marks]);
  const shown = useMemo(() => filterTitles(all, q, marks), [all, q, marks]);
  const detail = useDetail(all, shown);
  const { current, openId } = detail;
  const focus = current ? shown.indexOf(current) : -1;
  const { page, pages, from, setPage } = usePage(shown.length, q, focus, focus >= 0 ? openId : null);
  // after stepping, bring the card into view, which may first need its page to render
  useEffect(() => {
    if (!detail.stepped.current) return;
    const card = document.querySelector(`[data-id="${openId}"]`);
    if (!card) return;
    card.scrollIntoView({ block: 'nearest' });
    detail.stepped.current = false;
  }, [openId, page]);
  const onQuick = useCallback(
    (t: Title, m: Mark, had: Mark | undefined) => {
      toggle(t, m);
      const what =
        m === 'w'
          ? had === m
            ? 'Removed from watchlist'
            : 'Added to watchlist'
          : had === m
            ? 'Unmarked'
            : 'Marked as seen';
      // toggling the old mark, or the new one when there was none, puts it back
      flash(`${what}: ${t.title}`, () => toggle(t, had ?? m));
    },
    [toggle, flash],
  );
  const surpriseMe = () => {
    const go = () => surprise(all, marks, recent.current);
    const pick = go() ?? (recent.current.clear(), go());
    if (!pick) return flash('Nothing left to suggest.');
    recent.current.add(pick.title.id);
    setLucky({ id: pick.title.id, why: pick.why });
    if (current) detail.swap(pick.title);
    else detail.open(pick.title);
  };
  const similar = useMemo(() => {
    if (!current) return [];
    const byId = new Map(all.map((t) => [t.id, t]));
    return current.sim.flatMap((id) => byId.get(id) ?? []);
  }, [all, current]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement;
      const typing = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';
      if (e.key === 'Escape') {
        // A modal dialog (the title, a filter card) takes Esc itself and closes through its own close event.
        if (el.closest('dialog')) return;
        if (settingsOpen) setSettingsOpen(false);
        else if (typing) el.blur();
        return;
      }
      if (settingsOpen || typing || el.closest('.pop')) return;
      if (e.key === 'r' && data) surpriseMe();
      else if (e.key === '/') {
        e.preventDefault();
        search.current?.focus();
      } else if (current) {
        if (e.key === 'ArrowLeft') detail.step(-1);
        else if (e.key === 'ArrowRight') detail.step(1);
        else if (e.key === 'w') toggle(current, 'w');
        else if (e.key === 's') toggle(current, 's');
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [current, settingsOpen, detail.step, toggle, data, all, marks]);

  const onImport = async (file: File) => {
    try {
      flash(`Imported. ${merge(await file.text())} marked titles.`);
    } catch {
      flash('That file is not a marks export.');
    }
  };

  return (
    <div class="app">
      <Settings
        s={settings}
        set={change}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onExport={() => downloadMarks(marks)}
        onImport={onImport}
        titles={all}
        generated={data?.generated ?? ''}
      />
      {/* inert keeps focus and the screen reader out of the page while the settings panel covers it; the modal dialogs do this natively */}
      <main inert={settingsOpen}>
        <header class="masthead">
          <div class="bar">
            <h1 class="brand">
              <button type="button" title="Back to top" onClick={() => scrollTo({ top: 0 })}>
                <span class="logo" aria-hidden="true" />
                <span class="brand-name">CineDB</span>
              </button>
            </h1>
            <Tabs q={q} set={set} counts={counts} />
            <label class="find">
              <Search />
              <input
                ref={search}
                type="search"
                placeholder="Title, cast, plot"
                aria-label="Search"
                enterkeyhint="search"
                autocomplete="off"
                value={q.q}
                onInput={(e) => set({ q: (e.target as HTMLInputElement).value })}
              />
              {q.q ? (
                <button
                  type="button"
                  class="wipe"
                  aria-label="Clear search"
                  onClick={() => {
                    set({ q: '' });
                    search.current?.focus();
                  }}
                >
                  <Close />
                </button>
              ) : (
                <kbd class="hint" aria-hidden="true">
                  /
                </kbd>
              )}
            </label>
            <button
              class="icon dice"
              aria-label="Surprise me"
              title="Surprise me (r)"
              disabled={!data}
              onClick={surpriseMe}
            >
              <Dice />
            </button>
            <button
              class="icon gear"
              aria-label="Settings"
              aria-controls="settings"
              onClick={() => setSettingsOpen(true)}
            >
              <Gear />
            </button>
          </div>
          <Toolbar
            q={q}
            def={def}
            set={set}
            dict={data ?? NO_DICTS}
            count={shown.length}
            counts={counts}
            titles={all}
            marks={marks}
          />
        </header>

        {error ? (
          <div class="state">
            <p>Could not load the list. {error}</p>
            <button class="btn" onClick={() => location.reload()}>
              Retry
            </button>
          </div>
        ) : !data ? (
          <ol class="grid skeleton" aria-busy="true" aria-label="Loading">
            {Array.from({ length: 24 }, (_, n) => (
              <li key={n} />
            ))}
          </ol>
        ) : shown.length === 0 ? (
          <div class="state">
            {q.mark === 'w' && !counts.w ? (
              <p>Your watchlist is empty. Bookmark a title to keep it here.</p>
            ) : q.mark === 's' && !counts.s ? (
              <p>Nothing marked as seen yet. Tick a title once you have watched it.</p>
            ) : (
              <p>Nothing matches.</p>
            )}
            <button class="btn" onClick={() => set({ ...def })}>
              {(q.mark === 'w' && !counts.w) || (q.mark === 's' && !counts.s) ? 'Browse titles' : 'Reset filters'}
            </button>
          </div>
        ) : (
          <>
            <div class="results">
              <p class="total">
                {shown.length} {shown.length === 1 ? 'title' : 'titles'}
              </p>
              {!isDefault(q, def) && (
                <button type="button" onClick={() => set({ ...def })}>
                  Clear
                </button>
              )}
            </div>
            <List
              titles={shown.slice(from, from + PAGE_SIZE)}
              marks={marks}
              onOpen={detail.open}
              onQuick={onQuick}
              selected={openId}
            />
            <Pager page={page} pages={pages} total={shown.length} onPage={setPage} />
          </>
        )}
      </main>

      {current && (
        <Detail
          t={current}
          similar={similar}
          onOpen={detail.open}
          mark={marks[current.id]?.m}
          onMark={(m) => toggle(current, m)}
          onClose={detail.close}
          onBack={detail.back}
          toast={toast}
          onFilter={(patch) => {
            set(patch);
            detail.close();
          }}
          onStep={detail.step}
          hasPrev={detail.hasPrev}
          hasNext={detail.hasNext}
          why={lucky?.id === current.id ? lucky.why : ''}
          onAnother={surpriseMe}
        />
      )}
      {!current && <Toast msg={toast} />}
    </div>
  );
}
