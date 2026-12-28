import { Share2 } from 'lucide-react';
import { t } from '../../lib/i18n';
import { useToast } from '../ui/Toast';

/** Shares the public page of a report, or copies its link where sharing is not built in. */
export const Share = ({ id, title, className = 'btn' }: { id: string; title: string; className?: string }) => {
  const { toast } = useToast();
  const share = async () => {
    const url = `${window.location.origin}/r/${id}`;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast({ type: 'success', title: t('Link copied'), message: t('Anyone can open it. Your name is not on it.') });
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') toast({ type: 'error', title: t('The link could not be copied'), message: url });
    }
  };
  return <button type="button" onClick={share} className={className}><Share2 size={19} aria-hidden="true" />{t('Share')}</button>;
};
