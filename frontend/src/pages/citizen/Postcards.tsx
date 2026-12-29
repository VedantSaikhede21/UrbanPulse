import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { needsAnswer } from '../../components/app/AskFixed';
import { headline, markOf, ownSide, pictureOf, pictureSide, reportName, type AnyReport } from '../../components/app/cards';
import { kindName } from '../../components/app/kinds';
import { Drawing, MotionButton, useDesk } from '../../components/desk/Desk';
import { FRONT_MARK, markFront } from '../../components/desk/paper';
import { easeOut, turn } from '../../components/desk/places';
import { Card } from '../../components/desk/things';
import { dispose } from '../../components/desk/world';
import { LoadError, Modal } from '../../components/ui/kit';
import { StatusMark } from '../../components/ui/StatusBadge';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch, lastAnswer } from '../../lib/api';
import { t } from '../../lib/i18n';
import { isOpenStatus, isOverdue, isResolvedStatus, statusDescription } from '../../lib/ticketStatus';
import type { PublicTicket, Ticket } from '../../lib/types';

export type Pick = 'all' | 'open' | 'late' | 'fixed' | 'joined';

/** How many cards to each side of the middle one are on the desk. */
const REACH = 3;

/** One card of the row. Only cards close to the middle exist in 3D. */
interface Slot { card: Card; flip: number; version: string }

const versionOf = (r: AnyReport) => `${r.status}|${'updated_at' in r ? r.updated_at : ''}|${r.description}`;

/** Every report as a card in a curved row. The middle one can be turned over. */
export const Postcards: React.FC = () => {
  useDocumentTitle('My postcards');
  const navigate = useNavigate();
  const { world, flat } = useDesk();
  const from = useLocation().state as { posted?: string; pick?: Pick } | null;
  const posted = from?.posted;
  const [tickets, setTickets] = useState<Ticket[] | null>(() => lastAnswer('/api/tickets') ?? null);
  const [joined, setJoined] = useState<PublicTicket[]>(() => lastAnswer('/api/me/joined') ?? []);
  const [failed, setFailed] = useState(false);
  const [pick, setPick] = useState<Pick>(from?.pick ?? 'all');
  const [search, setSearch] = useState('');
  const [current, setCurrent] = useState<string | null>(posted ?? null);
  const [turned, setTurned] = useState(false);
  const [asList, setAsList] = useState(false);

  const load = useCallback(() => {
    apiFetch('/api/tickets')
      .then(res => { if (!res.ok) throw new Error('tickets'); return res.json(); })
      .then(rows => { setTickets(rows); setFailed(false); }, () => setFailed(true));
    apiFetch('/api/me/joined').then(res => (res.ok ? res.json() : [])).then(setJoined).catch(() => { /* extra: the own cards show without them */ });
  }, []);
  useEffect(load, [load]);
  useAutoRefresh(load, 30000);

  const own = tickets ?? [];
  const count: Record<Pick, number> = {
    all: own.length, joined: joined.length,
    open: own.filter(r => isOpenStatus(r.status)).length,
    late: own.filter(r => isOverdue(r)).length,
    fixed: own.filter(r => isResolvedStatus(r.status)).length,
  };
  const shown = useMemo<AnyReport[]>(() => {
    const words = search.trim().toLowerCase();
    const rows: AnyReport[] = pick === 'joined' ? joined : (tickets ?? []).filter(r =>
      pick === 'open' ? isOpenStatus(r.status) : pick === 'late' ? isOverdue(r) : pick === 'fixed' ? isResolvedStatus(r.status) : true);
    return words ? rows.filter(r => `${r.category} ${kindName(r.category)} ${r.description ?? ''} ${r.id}`.toLowerCase().includes(words)) : rows;
  }, [tickets, joined, pick, search]);

  // Start at the card that waits for an answer, else at the newest one.
  const at = Math.max(0, shown.findIndex(r => r.id === (current ?? own.find(needsAnswer)?.id)));
  const report = shown[at] as AnyReport | undefined;
  const isOwn = (r: AnyReport): r is Ticket => pick !== 'joined' && 'priority_score' in r;

  /* ---------- the row in 3D ---------- */

  const row = useRef({ at: 0, slots: new Map<string, Slot>(), list: [] as AnyReport[], run: 0, stamping: posted ?? null });
  row.current.list = shown;
  const [group, setGroup] = useState<ReturnType<NonNullable<typeof world>['stage']> | null>(null);

  // The city stamps a new card once both the camera and the picture have arrived.
  const ready = useRef({ camera: false, picture: false });
  const stamp = useRef(() => {});

  const lay = useCallback(() => {
    const { list, slots, at: middle } = row.current;
    for (const [id, { card, flip }] of slots) {
      const from = list.findIndex(r => r.id === id) - middle;
      const angle = from * 0.415;
      const near = Math.max(0, 1 - Math.abs(from));
      card.visible = Math.abs(angle) < 1.5;
      card.position.set(
        7.4 * Math.sin(angle),
        2.7 - 6.66 * (1 - Math.cos(angle)) - 0.9 * Math.sin(Math.PI * flip) - 0.12 * near,
        1.02 + 0.1 * Math.sin(Math.PI * flip),
      );
      card.quaternion.copy(turn(83, 0, (angle * 180) / Math.PI)).multiply(turn(0, 180 * flip, 0));
    }
    world?.wake();
  }, [world]);

  useEffect(() => {
    if (!world) return;
    const place = world.stage('row');
    row.current.slots.clear();
    row.current.at = at;
    setGroup(place);
    ready.current = { camera: false, picture: false };
    world.go('row').then(() => { ready.current.camera = true; stamp.current(); });
    return () => setGroup(null);
  }, [world]);

  // Keep the cards around the middle, let go of the rest.
  useEffect(() => {
    if (!world || !group) return;
    const { slots } = row.current;
    const wanted = new Map(shown.slice(Math.max(0, at - REACH), at + REACH + 1).map(r => [r.id, r]));
    for (const [id, { card }] of [...slots]) {
      if (wanted.has(id)) continue;
      group.remove(card);
      dispose(card);
      slots.delete(id);
    }
    for (const [id, r] of wanted) {
      const version = versionOf(r);
      let slot = slots.get(id);
      if (slot?.version === version) continue;
      if (!slot) {
        slot = { card: new Card(null, null, 1, 0.1), flip: 0, version };
        slots.set(id, slot);
        group.add(slot.card);
      }
      slot.version = version;
      const { card } = slot;
      // A card that was just posted gets its postmark in front of the reader.
      const mark = row.current.stamping === id ? null : markOf(r);
      card.show(ownSide(r, mark), 'back');
      pictureSide(r, pictureOf(r), mark).then(drawing => {
        if (row.current.slots.get(id)?.version !== version) return;
        card.show(drawing);
        world.wake();
        if (row.current.stamping === id) { ready.current.picture = true; stamp.current(); }
      });
    }
    lay();
  }, [world, group, shown, at, lay]);

  stamp.current = () => {
    const id = row.current.stamping;
    const slot = id && row.current.slots.get(id);
    const r = row.current.list.find(x => x.id === id);
    if (!world || !slot || !r || !ready.current.camera || !ready.current.picture) return;
    row.current.stamping = null;
    world.press(slot.card, ...FRONT_MARK, () => {
      const drawing = slot.card.drawingOf('front');
      if (drawing) markFront(drawing, markOf(r));
      slot.card.show(drawing!);
      slot.card.show(ownSide(r, markOf(r)), 'back');
    });
  };

  // Roll to the chosen card.
  useEffect(() => {
    const state = row.current;
    const from = state.at;
    const run = ++state.run;
    if (!world || from === at) { state.at = at; lay(); return; }
    world.tween(0.75, k => {
      if (state.run !== run) return;
      state.at = from + (at - from) * k;
      lay();
    }, easeOut);
  }, [world, at, lay]);

  const flipTo = useCallback((id: string, to: number) => {
    const slot = row.current.slots.get(id);
    if (!world || !slot || slot.flip === to) return;
    const from = slot.flip;
    world.tween(0.95, k => { slot.flip = from + (to - from) * k; lay(); });
  }, [world, lay]);

  useEffect(() => {
    if (!report) return;
    const { id } = report;
    flipTo(id, turned ? 1 : 0);
    return () => flipTo(id, 0);
  }, [report?.id, turned, flipTo]);

  /* ---------- moving through it ---------- */

  const slide = (to: number) => {
    const next = row.current.list[Math.max(0, Math.min(row.current.list.length - 1, to))];
    if (!next) return;
    setTurned(false);
    setCurrent(next.id);
  };
  const slideRef = useRef(slide);
  slideRef.current = slide;
  const atRef = useRef(at);
  atRef.current = at;

  useEffect(() => {
    let rest = 0;
    const wheel = (e: WheelEvent) => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 12 || Date.now() < rest || (e.target as Element).closest('[role="dialog"]')) return;
      rest = Date.now() + 420;
      slideRef.current(atRef.current + Math.sign(d));
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input, select, textarea, [role="dialog"]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowRight') slideRef.current(atRef.current + 1);
      if (e.key === 'ArrowLeft') slideRef.current(atRef.current - 1);
    };
    window.addEventListener('wheel', wheel, { passive: true });
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('wheel', wheel); window.removeEventListener('keydown', key); };
  }, []);

  const drag = useRef<{ x: number; at: number; far: number } | null>(null);
  const idAt = (e: { clientX: number; clientY: number }): string | null => {
    const { slots } = row.current;
    const card = world?.cardAt(e, [...slots.values()].map(s => s.card));
    return [...slots].find(([, s]) => s.card === card)?.[0] ?? null;
  };
  const down = (e: React.PointerEvent) => {
    if (!world || (e.target as Element).closest('a, button, input')) return;
    drag.current = { x: e.clientX, at: row.current.at, far: 0 };
  };
  const over = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) { e.currentTarget.style.cursor = world && idAt(e) ? 'pointer' : ''; return; }
    const by = e.clientX - d.x;
    d.far = Math.max(d.far, Math.abs(by));
    if (d.far < 6) return;
    row.current.run += 1;
    row.current.at = Math.max(-0.35, Math.min(shown.length - 0.65, d.at - (by / window.innerWidth) * 3.4));
    lay();
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.far < 6) {
      const id = idAt(e);
      if (id && id === report?.id) setTurned(v => !v);
      else if (id) slide(shown.findIndex(r => r.id === id));
      return;
    }
    const goal = Math.round(row.current.at + (row.current.at - d.at) * 0.25);
    const from = row.current.at;
    const to = Math.max(0, Math.min(shown.length - 1, goal));
    if (to !== at) { slide(to); return; }
    const run = ++row.current.run;
    world?.tween(0.5, k => { if (row.current.run === run) { row.current.at = from + (to - from) * k; lay(); } }, easeOut);
  };

  /* ---------- the page ---------- */

  const drawFlat = useCallback(() => {
    if (!report) return document.createElement('canvas');
    return ownSide(report, markOf(report));
  }, [report]);

  if (failed && !tickets) {
    return <div className="desk"><div className="relative z-[1] pt-24"><LoadError title={t('Your reports did not load')} message={t("We couldn't load your reports. Check your connection and try again.")} onRetry={load} /></div></div>;
  }

  const path = report && (isOwn(report) ? `/citizen/report/${report.id}` : `/r/${report.id}`);
  const ask = report && isOwn(report) && needsAnswer(report);
  const sorting = report && isOwn(report) && ['pending', 'processing'].includes(report.processing_state ?? '');
  const picks: [Pick, string][] = [['all', t('All')], ['open', t('Open')], ['late', t('Late')], ['fixed', t('Fixed')], ['joined', t('You joined')]];

  return (
    <div className="desk select-none" onPointerDown={down} onPointerMove={over} onPointerUp={up} onPointerLeave={() => { if (drag.current) { drag.current = null; slide(Math.round(row.current.at)); lay(); } }}>
      <section className="desk-top desk-in">
        <h1>{t('My postcards')}</h1>
        {(own.length > 0 || joined.length > 0) && (
          <div className="desk-picks" role="group" aria-label={t('Filter reports')}>
            {picks.filter(([id]) => id === 'all' || count[id] > 0).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={pick === id} onClick={() => { setPick(id); setTurned(false); setCurrent(null); }}>{label} <span className="tnum">{count[id]}</span></button>
            ))}
            <input type="search" data-search-input className="desk-search" value={search} onChange={e => { setSearch(e.target.value); setTurned(false); }} aria-label={t('Search your reports')} placeholder={t('Search')} />
          </div>
        )}
      </section>

      {flat && report && <Drawing draw={drawFlat} className="absolute left-1/2 top-[29%] w-[min(60vw,54vh)] -translate-x-1/2" />}

      <section className="desk-under desk-in" aria-live="polite">
        {tickets === null ? <p role="status">{t('Loading your reports')}</p> : !report ? (
          own.length === 0 && pick === 'all' ? (
            <>
              <h2>{t('You have not written yet')}</h2>
              <p>{t('See something broken? Take a photo and write to your city.')}</p>
              <div className="desk-acts"><Link to="/citizen/report" className="desk-go">{t('Write to your city')}</Link></div>
            </>
          ) : (
            <>
              <h2>{t('No card matches')}</h2>
              <div className="desk-acts"><button type="button" className="desk-link" onClick={() => { setSearch(''); setPick('all'); }}>{t('Show all')}</button></div>
            </>
          )
        ) : (
          <>
            <h2>{reportName(report)}</h2>
            <p>{turned ? t('You wrote: {words}', { words: report.description || t('No description was written.') }) : isOwn(report) ? (ask ? headline(report) : `${headline(report)}. ${statusDescription(report.status)}`) : statusDescription(report.status)}</p>
            <div className="desk-acts">
              <Link to={path!} className="desk-go">{ask ? t('Read the reply') : t('Open it')}</Link>
              {!flat && <button type="button" className="desk-link" onClick={() => setTurned(v => !v)}>{turned ? t('See the photo') : t('Turn it over')}</button>}
              {sorting && <Link to={`/citizen/processing/${report.id}`} className="desk-link">{t('Watch it being sorted')}</Link>}
            </div>
          </>
        )}
      </section>

      {report && (
        <div className="desk-foot desk-in">
          <button type="button" className="desk-link" disabled={at === 0} onClick={() => slide(at - 1)}>{t('Previous')}</button>
          <span className="tnum py-[0.5em]">{t('{n} of {all}', { n: at + 1, all: shown.length })}</span>
          <button type="button" className="desk-link" disabled={at === shown.length - 1} onClick={() => slide(at + 1)}>{t('Next')}</button>
          <span className="desk-end flex gap-[2em]">
            <button type="button" className="desk-link" onClick={() => setAsList(true)}>{t('See them as a list')}</button>
            <MotionButton />
          </span>
        </div>
      )}

      {asList && (
        <Modal side title={t('My postcards')} onClose={() => setAsList(false)}>
          <ul>
            {shown.map(r => (
              <li key={r.id} className="border-b border-line">
                <button type="button" onClick={() => navigate(isOwn(r) ? `/citizen/report/${r.id}` : `/r/${r.id}`)} className="flex w-full items-center gap-4 py-3.5 text-left hover:bg-sage/20">
                  <StatusMark status={r.status} late={isOverdue(r)} />
                  <span className="min-w-0 flex-1"><strong className="block truncate font-semibold">{reportName(r)}</strong><span className="text-muted">{isOwn(r) ? headline(r) : statusDescription(r.status)}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  );
};
