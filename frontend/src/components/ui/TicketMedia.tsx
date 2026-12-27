import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';

const withoutQuery = (url: string) => url.split('?')[0];

/**
 * A photo, video or voice note from a ticket. Signed URLs differ on every
 * response, so the first one is kept until it fails or the file changes; that
 * way a background refresh does not restart playback.
 */
export function TicketMedia({ url, kind, alt, onReload }: {
  url: string;
  kind: 'photo' | 'audio';
  alt: string;
  onReload: () => void;
}) {
  const [src, setSrc] = useState(url);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (failed || withoutQuery(url) !== withoutQuery(src)) {
      setSrc(url);
      if (url !== src) setFailed(false);
    }
  }, [url]);

  if (failed) {
    return (
      <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg bg-sage/25 p-4">
        <ImageOff size={14} aria-hidden="true" />
        {kind === 'audio' ? 'The voice note could not be played.' : 'The file could not be loaded.'}
        <button type="button" className="link font-semibold" onClick={() => { setSrc(url); setFailed(false); onReload(); }}>
          Try again
        </button>
      </div>
    );
  }

  if (kind === 'audio') {
    return <audio src={src} controls aria-label={alt} onError={() => setFailed(true)} className="w-full" />;
  }
  if (/\.(mp4|mov|webm)(\?|$)/i.test(src)) {
    return <video src={src} controls aria-label={alt} onError={() => setFailed(true)} className="w-full max-h-[460px] rounded-xl bg-sage/30 object-contain" />;
  }
  return (
    <a href={src} target="_blank" rel="noreferrer" aria-label={`${alt} (opens full size)`}>
      <img src={src} alt={alt} onError={() => setFailed(true)} className="w-full max-h-[460px] rounded-xl bg-sage/30 object-contain" />
    </a>
  );
}
