import { useEffect, useState } from 'react';

export type Route =
  | { page: 'projects' }
  | { page: 'editor'; projectId: string }
  | { page: 'compare'; projectId: string; a: string; b: string };

export function parseHash(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const q = new URLSearchParams(query);
  if (parts[0] === 'p' && parts[1]) {
    if (parts[2] === 'compare') return { page: 'compare', projectId: parts[1], a: q.get('a') ?? 'draft', b: q.get('b') ?? 'draft' };
    return { page: 'editor', projectId: parts[1] };
  }
  return { page: 'projects' };
}

export const navigate = (hash: string) => {
  window.location.hash = hash;
};

export function useHashRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
