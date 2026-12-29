/** A report as a postcard: its name, its postmark, its two sides, and what the city writes back. */
import { t } from '../../lib/i18n';
import { isOpenStatus, isOverdue, isResolvedStatus } from '../../lib/ticketStatus';
import { dueWords, lateWords } from '../../lib/time';
import type { PublicTicket, Ticket } from '../../lib/types';
import { loadPicture, photoSide, wordSide, writtenSide, type Mark } from '../desk/paper';
import { needsAnswer } from './AskFixed';
import { kindName } from './kinds';

export type AnyReport = Ticket | PublicTicket;

export const isVideo = (url: string) => /\.(mp4|mov|webm)(\?|$)/i.test(url);

/** The first sentence, short enough for a title. */
export function reportName(report: AnyReport): string {
  const first = (report.description ?? '').split(/[.!?।\n]/)[0].replace(/^(there is|there's|this is) (an? )?/i, '').trim();
  if (!first) return kindName(report.category);
  const short = first.length > 46 ? `${first.slice(0, 45).replace(/\s\S*$/, '')}…` : first;
  return short[0].toUpperCase() + short.slice(1);
}

const MARKS: Record<string, string> = {
  reported: 'Received', assigned: 'Passed on', in_progress: 'Crew sent', needs_review: 'In check', resolved: 'Fixed', verified: 'Fixed',
};

export function markOf(report: AnyReport): Mark {
  const again = 'reopened_count' in report && !!report.reopened_count && isOpenStatus(report.status) && report.status !== 'needs_review';
  const at = report.status === 'reported' ? report.created_at : ('updated_at' in report && report.updated_at) || report.created_at;
  const repaired = 'priority_score' in report && needsAnswer(report);
  const word = again ? t('Sent back') : repaired ? t('Repaired') : t(MARKS[report.status] ?? 'Received');
  return { word, date: at ? new Date(at) : new Date(), done: repaired || isResolvedStatus(report.status) };
}

/** The picture side with the given photo. Words take its place where there is none, or where it does not load. */
export async function pictureSide(report: AnyReport, url: string | null | undefined, mark: Mark | null): Promise<HTMLCanvasElement> {
  if (url && !isVideo(url)) {
    try {
      return photoSide(await loadPicture(url), mark);
    } catch {
      // the words below still say what it is about
    }
  }
  return wordSide(reportName(report), url && isVideo(url) ? t('There is a video with it') : kindName(report.category), mark);
}

export const pictureOf = (report: AnyReport): string | null => ('original_media_url' in report && report.original_media_url) || null;

/** An address in the three lines of a card. */
export function addressLines(first: string, address?: string | null): string[] {
  const parts = (address ?? '').split(',').map(p => p.trim()).filter(Boolean);
  return [first, parts[0] ?? '', parts.slice(1, 3).join(', ')];
}

export const ownSide = (report: AnyReport, mark: Mark | null): HTMLCanvasElement =>
  writtenSide({ text: report.description || t('No description was written.'), to: [t('To the city'), kindName(report.category)], mark });

/** Where a report stands, in a few words. */
export function headline(report: Ticket): string {
  if (needsAnswer(report)) return t('Repaired. Please check.');
  if (isResolvedStatus(report.status)) return report.resident_verdict === 'fixed' ? t('Fixed, confirmed by you') : t('Fixed');
  const due = report.expected_resolution_at;
  return !due ? t('On its way') : isOverdue(report) ? lateWords(due) : dueWords(due);
}

const LETTERS: Record<string, string> = {
  reported: 'We have your postcard. Next we pass it on to the right team.',
  assigned: 'Your postcard is with an officer now. A crew comes next.',
  in_progress: 'A crew is working on it. We send you a photo when it is done.',
  needs_review: 'The crew says it is done. We are checking their photo.',
  resolved: 'We repaired it. Please go and have a look.',
  verified: 'We repaired it and checked it. Please go and have a look.',
};

/** What the city's card says. */
export function cityLetter(report: Ticket): string {
  if (report.is_duplicate) return t('Someone wrote to us about this before you. We work on both cards together.');
  if (report.resident_verdict === 'fixed') return t('Thank you for looking. This one is closed.');
  if (needsAnswer(report) && report.closure_media_url) return t('Thank you for writing. The crew sent this photo of the repair. Please go and have a look.');
  const text = t(LETTERS[report.status] ?? LETTERS.reported);
  return isOverdue(report) ? `${t('We are late, and we are sorry.')} ${text}` : text;
}
