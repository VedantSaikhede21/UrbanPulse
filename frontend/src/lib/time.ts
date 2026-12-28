import { locale, t } from './i18n';

/** "3 days ago". Empty when there is no usable time. */
export function timeAgo(iso?: string | null): string {
  const at = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(at)) return '';
  const mins = Math.floor((Date.now() - at) / 60000);
  if (mins < 1) return t('just now');
  const [n, unit] = mins < 60 ? [mins, 'minute'] : mins < 1440 ? [Math.floor(mins / 60), 'hour'] : [Math.floor(mins / 1440), 'day'];
  return t(n === 1 ? `1 ${unit} ago` : `{n} ${unit}s ago`, { n });
}

export function formatWhen(iso?: string | null): string {
  return iso ? new Date(iso).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

export const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

/** "tonight by 8:40 pm", "tomorrow by 3 pm", "by Friday, 2 January". */
export function dueWords(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  const time = at.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return at.getHours() >= 18 ? t('Due tonight by {time}', { time }) : t('Due today by {time}', { time });
  if (days === 1) return t('Due tomorrow by {time}', { time });
  return t('Due by {day}', { day: at.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }) });
}

/** "2 days late", for a deadline in the past. */
export function lateWords(iso: string, now: Date = new Date()): string {
  const mins = Math.max(1, Math.floor((now.getTime() - Date.parse(iso)) / 60000));
  const [n, unit] = mins < 60 ? [mins, 'minute'] : mins < 1440 ? [Math.floor(mins / 60), 'hour'] : [Math.floor(mins / 1440), 'day'];
  return t(n === 1 ? `1 ${unit} late` : `{n} ${unit}s late`, { n });
}
