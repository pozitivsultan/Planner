// Реестр действий и маршрутов, общие для всех экранов.
import { state } from './store.js';
export const act = {};     // data-act="имя" → функция(el, event)
export const routes = {};  // 'study' → (parts, query) => ({title, back?, tab?, html, after?})
export const rerender = () => window.dispatchEvent(new Event('ap-render'));
export const theme = () => state.settings?.theme || 'light';
export function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}
export const href = (parts, query) => '#/' + parts.map(encodeURIComponent).join('/') + (query && Object.keys(query).length ? '?' + new URLSearchParams(query) : '');
export const go = (parts, query) => { location.hash = href(parts, query); };
