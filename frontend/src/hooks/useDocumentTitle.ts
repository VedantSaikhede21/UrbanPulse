import { useEffect } from 'react';

const BRAND = 'UrbanPulse';
const HOME = 'UrbanPulse: report street problems in Navi Mumbai';
const SITE = 'https://urban-pulse-eight.vercel.app';

/** Sets a tag in the head and returns how to put it back. */
function setTag(selector: string, attribute: string, value: string, create: () => HTMLElement): () => void {
  const found = document.head.querySelector<HTMLElement>(selector);
  const tag = found ?? document.head.appendChild(create());
  const before = tag.getAttribute(attribute) ?? '';
  tag.setAttribute(attribute, value);
  return () => (found ? tag.setAttribute(attribute, before) : tag.remove());
}

/**
 * Keeps `document.title` consistent as "<Page> | UrbanPulse" without ever
 * repeating the brand, and restores the app default on unmount.
 *
 * A page that anyone can open also passes a description: search engines show
 * it, and the page then names its own address as the one to list.
 */
export function useDocumentTitle(title: string, description?: string) {
  useEffect(() => {
    const next = title.includes(BRAND) ? title : `${title} | ${BRAND}`;
    document.title = next;
    return () => {
      document.title = HOME;
    };
  }, [title]);

  useEffect(() => {
    if (!description) return;
    const undo = [
      setTag('meta[name="description"]', 'content', description, () => Object.assign(document.createElement('meta'), { name: 'description' })),
      setTag('link[rel="canonical"]', 'href', SITE + window.location.pathname, () => Object.assign(document.createElement('link'), { rel: 'canonical' })),
    ];
    return () => undo.forEach(put => put());
  }, [description]);
}
