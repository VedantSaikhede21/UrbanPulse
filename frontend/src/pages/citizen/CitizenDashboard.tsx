import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MapContainer, Marker, TileLayer } from 'react-leaflet';
import { latLngBounds } from 'leaflet';
import { needsAnswer } from '../../components/app/AskFixed';
import { NearYou, useNear } from '../../components/app/NearYou';
import { headline, markOf, pictureOf, pictureSide, reportName } from '../../components/app/cards';
import { kindName } from '../../components/app/kinds';
import { MotionButton, useDesk } from '../../components/desk/Desk';
import { Letterbox, Letters } from '../../components/desk/box';
import { WORDS, bandSide, bigWords, plateSide } from '../../components/desk/paper';
import { easeOut, turn } from '../../components/desk/places';
import { Card } from '../../components/desk/things';
import { statusPin } from '../../components/map/pins';
import { LoadError } from '../../components/ui/kit';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { apiFetch, lastAnswer } from '../../lib/api';
import { locale, t } from '../../lib/i18n';
import { mapTileAttribution, mapTileClassName, mapTileUrl } from '../../lib/mapTiles';
import { deadlineFlag, isOpenStatus, isOverdue, statusDescription, statusLabel } from '../../lib/ticketStatus';
import type { PublicTicket, Ticket } from '../../lib/types';
import { avgUhs, uhsBand, type WardHealthRow } from '../../lib/uhs';
import type { Pick } from './Postcards';

/** Where the card peeps out of the slot, and how far it slides. */
const SLOT = [-0.02, -1.13, 2.24] as const;
const PEEP = turn(50, 0, -3);

interface News { words: string; line: string; report?: Ticket }

/** The one thing worth saying in big letters. The four parts stand around the letterbox, two on each line. */
function newsOf(tickets: Ticket[]): News {
  const own = tickets.filter(r => !r.is_duplicate);
  const ask = own.find(needsAnswer);
  if (ask) return { words: t('You / have / a / reply'), line: t('The crew says it is fixed. Is it?'), report: ask };
  const open = own.filter(r => isOpenStatus(r.status)).sort((a, b) => (a.expected_resolution_at ?? '9').localeCompare(b.expected_resolution_at ?? '9'));
  const late = open.find(r => isOverdue(r));
  if (late) return { words: t('This / one / is / late'), line: `${reportName(late)}. ${headline(late)}.`, report: late };
  const moving = open.find(r => r.status !== 'reported');
  if (moving) return { words: t('Help / is on / the / way'), line: `${reportName(moving)}. ${headline(moving)}.`, report: moving };
  if (open[0]) return { words: t('We / have / your / card'), line: t('Next we pass it on to the right team.'), report: open[0] };
  if (own[0]) return { words: t('All / of it / is / fixed'), line: t('See something else? Write to us again.'), report: own[0] };
  return { words: t('Write / to / your / city'), line: t('See something broken? Take a photo and write to your city.') };
}

/** The plate on the door: the next deadline the city has to keep, else how the city is doing. */
function plateOf(tickets: Ticket[], wards: WardHealthRow[] | null): Parameters<typeof plateSide>[0] {
  const next = tickets
    .filter(r => isOpenStatus(r.status) && !needsAnswer(r) && !r.is_duplicate && r.expected_resolution_at && !isOverdue(r))
    .sort((a, b) => a.expected_resolution_at!.localeCompare(b.expected_resolution_at!))[0];
  if (next) {
    const at = new Date(next.expected_resolution_at!);
    return {
      top: t('Next repair by'),
      main: at.toLocaleTimeString(locale() ?? 'en-US', { hour: 'numeric', minute: '2-digit' }),
      lines: [at.toLocaleDateString(locale() ?? 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), kindName(next.category)],
    };
  }
  if (!wards) return { top: t('The city today'), main: '', lines: [] };
  const score = avgUhs(wards);
  return { top: t('The city today'), main: score === null ? '?' : `${score.toFixed(0)} / 100`, lines: [t(uhsBand(score).label)] };
}

const HOW: [string, string][] = [
  ['Take a photo', 'It becomes the front of your postcard.'],
  ['Say what is wrong', 'In your own words, on the back. The right team is found for you.'],
  ['Say if it is really fixed', 'A no opens it again.'],
];

/** The first page: a letterbox in front of the news, and the neighbourhood below. */
export const CitizenDashboard: React.FC = () => {
  useDocumentTitle('Home');
  const navigate = useNavigate();
  const { world, flat } = useDesk();
  const [tickets, setTickets] = useState<Ticket[] | null>(() => lastAnswer('/api/tickets') ?? null);
  const [joined, setJoined] = useState<PublicTicket[]>(() => lastAnswer('/api/me/joined') ?? []);
  const [wards, setWards] = useState<WardHealthRow[] | null>(() => lastAnswer('/api/analytics/wards') ?? null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch('/api/tickets')
      .then(res => { if (!res.ok) throw new Error(String(res.status)); return res.json(); })
      .then(rows => { setTickets(rows); setError(null); })
      .catch(err => setError(/401|403/.test(err.message)
        ? t('Your session has expired. Sign in again to see your reports.')
        : t("We couldn't load your reports. Check your connection and try again.")));
    // These two are extra: the page works without them.
    apiFetch('/api/analytics/wards').then(res => (res.ok ? res.json() : [])).then(setWards).catch(() => setWards(old => old ?? []));
    apiFetch('/api/me/joined').then(res => (res.ok ? res.json() : [])).then(setJoined).catch(() => {});
  }, []);
  useEffect(load, [load]);
  useAutoRefresh(load, 30000);

  const own = useMemo(() => tickets ?? [], [tickets]);
  const news = useMemo(() => (tickets ? newsOf(tickets) : null), [tickets]);
  const plate = plateOf(own, wards);
  const report = news?.report;
  const ask = !!report && needsAnswer(report);
  const path = report && `/citizen/report/${report.id}`;

  /* ---------- the letterbox ---------- */

  const [things, setThings] = useState<{ box: Letterbox; letters: Letters; card: Card } | null>(null);
  const slide = useRef(1); // 0 inside the box, 1 peeping out, 2 taken out
  const lay = useCallback(() => {
    if (!things) return;
    const out = slide.current - 1;
    things.card.position.set(SLOT[0], SLOT[1] - (out > 0 ? out * 0.7 : out * 0.62), SLOT[2] - (out > 0 ? out * 0.75 : out * -0.1));
  }, [things]);

  useEffect(() => {
    if (!world) return;
    const place = world.stage('home');
    const box = new Letterbox(bandSide());
    const letters = new Letters(WORDS.w, WORDS.h);
    letters.position.set(0, 1.65, WORDS.h / 2 - 0.36);
    const card = new Card(null, null, 0.45, 0.06);
    card.quaternion.copy(PEEP);
    card.visible = false;
    place.add(box, letters, card);
    setThings({ box, letters, card });
    world.go('home');
    return () => { setThings(null); world.lift = 0; };
  }, [world]);

  // The letters come up from behind the box when the news is there.
  const rise = useRef(0);
  const words = news?.words;
  useEffect(() => {
    if (!world || !things || !words) return;
    things.letters.say(bigWords(words.split(' / ')));
    rise.current = 0;
    world.tween(1.5, k => { rise.current = k; }, easeOut);
  }, [world, things, words]);

  const plateKey = JSON.stringify(plate);
  useEffect(() => {
    things?.box.say(plateSide(JSON.parse(plateKey)));
    world?.wake();
  }, [world, things, plateKey]);

  const cardKey = report && `${report.id}|${report.status}|${report.updated_at}`;
  useEffect(() => {
    if (!world || !things) return;
    if (!report) { things.card.visible = false; world.wake(); return; }
    let gone = false;
    pictureSide(report, (ask && report.closure_media_url) || pictureOf(report), markOf(report)).then(drawing => {
      if (gone) return;
      things.card.show(drawing);
      things.card.visible = true;
      world.tween(1.1, k => { slide.current = k; lay(); }, easeOut);
    });
    return () => { gone = true; };
  }, [world, things, cardKey]);

  // Three depths: the page scrolls, the box follows more slowly, and the letters behind it more slowly still.
  // Sideways they answer the pointer, the letters against the box.
  useEffect(() => {
    if (!world || !things) return;
    const { letters, card } = things;
    const aim = { x: 0 };
    let x = 0;
    const point = (e: PointerEvent) => {
      aim.x = (e.clientX / window.innerWidth) * 2 - 1;
      const over = (e.target as Element).closest('.desk') && !(e.target as Element).closest('a, button') && world.hits(e, [card, things.box]).length > 0;
      document.documentElement.style.cursor = over ? 'pointer' : '';
    };
    const tick = () => {
      const down = world.motion ? Math.min(1, window.scrollY / window.innerHeight) : 0;
      x = world.motion ? x + (aim.x - x) * 0.07 : 0;
      world.lift = down * 0.62;
      letters.visible = !!letters.material.map && window.innerWidth > window.innerHeight * 1.2; // desk.css shows them above the box instead
      letters.position.x = -0.16 * x;
      letters.position.z = WORDS.h / 2 - 0.36 - 3.4 * (1 - rise.current) - 1.9 * down;
    };
    const rest = () => world.wake();
    world.ticks.add(tick);
    window.addEventListener('pointermove', point);
    window.addEventListener('scroll', rest, { passive: true });
    return () => {
      world.ticks.delete(tick);
      window.removeEventListener('pointermove', point);
      window.removeEventListener('scroll', rest);
      document.documentElement.style.cursor = '';
    };
  }, [world, things]);

  /** Takes the card out of the slot, then opens it. */
  const open = async (to: string) => {
    if (world && things?.card.visible) await world.tween(0.55, k => { slide.current = 1 + k; lay(); });
    navigate(to);
  };
  const press = (e: React.MouseEvent) => {
    if (!world || !things || (e.target as Element).closest('a, button')) return;
    if (world.hits(e, [things.card, things.box]).length) { if (path) open(path); else navigate('/citizen/report'); }
  };
  const openLink = (to: string) => (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    open(to);
  };

  /* ---------- the neighbourhood ---------- */

  const pins = useMemo(() => own.filter(r => Number.isFinite(r.latitude) && Number.isFinite(r.longitude)), [own]);
  const ownIds = useMemo(() => new Set(own.map(r => r.id)), [own]);
  const joinedIds = useMemo(() => new Set(joined.map(r => r.id)), [joined]);
  const latest = useMemo<[number, number] | null>(() => (pins[0] ? [pins[0].latitude, pins[0].longitude] : null), [pins[0]?.id]);
  const near = useNear(latest, ownIds, tickets !== null);
  const nearCount = near.reports?.length ?? 0;
  const score = avgUhs(wards ?? []);

  if (error && !tickets) {
    return <div className="desk"><div className="relative z-[1] pt-24"><LoadError title={t('Your reports did not load')} message={error} onRetry={load} /></div></div>;
  }

  const parts = words?.split(' / ') ?? [];
  const counts: [Pick, number, string][] = [
    ['open', own.filter(r => isOpenStatus(r.status) && !needsAnswer(r) && !isOverdue(r)).length, '{n} on the way'],
    ['late', own.filter(r => isOverdue(r)).length, '{n} late'],
  ];

  return (
    <>
      <div className="desk desk-home" onClick={press}>
        {/* Seen in 3D behind the box. In tall windows, and without 3D, these are the letters. */}
        <h1 className={flat ? 'desk-big' : 'desk-big desk-big-3d'} aria-label={parts.join(' ')}>
          {parts.map((part, i) => <span key={i} aria-hidden="true">{part}</span>)}
        </h1>
        {flat && <img src="/app/v2/letterbox.webp" alt="" className="desk-box" />}
        {!tickets && <p role="status" className="sr-only">{t('Loading your reports')}</p>}

        {news && (
          <div className="desk-foot desk-in">
            <div className="md:max-w-[33vw]">
              <p className="mb-[0.9em] max-w-[19em] leading-snug">{news.line}</p>
              <div className="desk-acts">
                {ask
                  ? <Link to={path!} onClick={openLink(path!)} className="desk-go">{t('Read the reply')}</Link>
                  : <Link to="/citizen/report" className="desk-go">{t('Write to your city')}</Link>}
                {ask ? <Link to="/citizen/report" className="desk-link">{t('Write to your city')}</Link> : path && <Link to={path} onClick={openLink(path)} className="desk-link">{t('Open it')}</Link>}
              </div>
            </div>
            <span className="desk-end flex flex-wrap justify-end gap-x-[1.3em] md:max-w-[34vw]">
              {counts.map(([pick, n, label]) => n > 0 && <Link key={pick} to="/citizen/postcards" state={{ pick }} className="desk-link">{t(label, { n })}</Link>)}
              <a href="#near" className="desk-link">{nearCount ? t('{n} open near you', { n: nearCount }) : t('Open near you')}</a>
              <MotionButton />
            </span>
          </div>
        )}
      </div>

      <div className="desk-sheet">
        <div className="mx-auto max-w-[1480px] space-y-24 px-[clamp(20px,3.5vw,56px)] pb-24 pt-20 text-lg">
          {tickets?.length === 0 && (
            <ol aria-label={t('How it works')} className="grid gap-10 md:grid-cols-3">
              {HOW.map(([title, detail]) => <li key={title}><h2 className="text-[2rem]">{t(title)}</h2><p className="mt-2 max-w-[24em] text-muted">{t(detail)}</p></li>)}
            </ol>
          )}

          <NearYou near={near} joinedIds={joinedIds} onJoin={(next, isIn) => setJoined(rows => (isIn ? [next, ...rows] : rows.filter(r => r.id !== next.id)))} />

          <div className="grid items-start gap-x-16 gap-y-20 lg:grid-cols-2">
            <section aria-label={t('The city today')}>
              <Link to="/citizen/ward-health" className="group block">
                <h2 className="text-[clamp(2rem,3vw,3rem)]">{t('The city today')}</h2>
                {!wards ? <div className="skeleton mt-3 h-[clamp(7rem,15vw,15rem)] w-3/4" role="status" aria-label={t('Loading area scores')} /> : <>
                <p className="mt-3 text-[clamp(7rem,15vw,15rem)] font-medium leading-[.85] tracking-[-.04em] text-forest [font-stretch:112%]">{score === null ? '?' : score.toFixed(0)}<span className="text-[.2em] tracking-normal text-muted"> / 100</span></p>
                <p className="mt-6"><span className="font-semibold">{t(uhsBand(score).label)}.</span> <span className="underline underline-offset-4 group-hover:decoration-2">{t('See every area')}</span></p>
                </>}
              </Link>
            </section>
            {joined.length > 0 && (
              <section aria-label={t('You joined')}>
                <h2 className="text-[clamp(2rem,3vw,3rem)]">{t('You joined')}</h2>
                <ul className="mt-5 border-t border-line">
                  {joined.map(r => (
                    <li key={r.id} className="border-b border-line">
                      <Link to={`/r/${r.id}`} className="block py-4 hover:bg-sage/20"><strong className="block text-xl font-semibold leading-tight">{reportName(r)}</strong><span className="text-muted">{statusDescription(r.status)}</span></Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {pins.length > 0 && (
            <section aria-label={t('Your reports on the map')}>
              <h2 className="mb-6 text-[clamp(2rem,3vw,3rem)]">{t('Your reports on the map')}</h2>
              <div className="isolate h-[52vh] min-h-80 overflow-hidden rounded-[6px]">
                <MapContainer key={pins.length} bounds={latLngBounds(pins.map(r => [r.latitude, r.longitude])).pad(0.2)} boundsOptions={{ maxZoom: 14 }} className="h-full w-full" scrollWheelZoom={false}>
                  <TileLayer attribution={mapTileAttribution} url={mapTileUrl} className={mapTileClassName} />
                  {pins.map(r => (
                    <Marker
                      key={r.id} position={[r.latitude, r.longitude]} icon={statusPin(r.status, !!deadlineFlag(r))}
                      title={`${reportName(r)}, ${statusLabel(r.status)}`} alt={`${reportName(r)}, ${statusLabel(r.status)}`}
                      eventHandlers={{
                        click: () => navigate(`/citizen/report/${r.id}`),
                        keypress: e => { if (e.originalEvent.key === 'Enter') navigate(`/citizen/report/${r.id}`); },
                      }}
                    />
                  ))}
                </MapContainer>
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
};
