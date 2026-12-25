import { useEffect, useState } from 'react';

export interface RouteInfo {
  /** Hash path without the leading `#`, e.g. `/studio` (never empty). */
  path: string;
  query: URLSearchParams;
  /** Full hash including query string, e.g. `#/tours?tab=stats`. */
  hash: string;
}

function readLocation(): RouteInfo {
  let raw = window.location.hash.replace(/^#/, '');
  if (!raw) raw = '/';
  if (!raw.startsWith('/')) raw = `/${raw}`;
  const index = raw.indexOf('?');
  const path = (index >= 0 ? raw.slice(0, index) : raw).replace(/\/+$/, '') || '/';
  const query = new URLSearchParams(index >= 0 ? raw.slice(index + 1) : '');
  return { path, query, hash: `#${raw}` };
}

/** Tiny hash-based router: works on static hosts without server rewrites. */
export function useHashRoute(): RouteInfo {
  const [route, setRoute] = useState<RouteInfo>(readLocation);
  useEffect(() => {
    const onChange = () => setRoute(readLocation());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const target = to.startsWith('#') ? to : `#${to.startsWith('/') ? '' : '/'}${to}`;
  if (window.location.hash === target) return;
  try {
    if (options.replace) {
      const url = `${window.location.pathname}${window.location.search}${target}`;
      window.history.replaceState(null, '', url);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else {
      window.location.hash = target;
    }
  } catch {
    window.location.hash = target;
  }
}

/** Build an in-app hash link with query parameters. */
export function routeHref(path: string, params: Record<string, string | number | undefined | null> = {}): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return `#${path.startsWith('/') ? path : `/${path}`}${text ? `?${text}` : ''}`;
}
