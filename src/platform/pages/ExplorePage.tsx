import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, RefreshCw, Search, SlidersHorizontal, WifiOff, X } from 'lucide-react';
import { api, ApiError, categoryLabel, errorMessage, type CategoryCount, type ExploreResponse } from '../../lib/api';
import { CATEGORY_OPTIONS } from '../../lib/api';
import { routeHref, type RouteInfo } from '../../lib/router';
import { SiteLayout } from '../SiteLayout';
import { ExploreCard, ExploreCardSkeleton } from '../TourCard';
import { Notice } from '../ui';

const PAGE_SIZE = 9;
const SORTS = [
  { id: 'trending', label: 'Trending' },
  { id: 'newest', label: 'Newest first' },
  { id: 'featured', label: 'Featured first' },
];

export function ExplorePage({ route }: { route: RouteInfo }) {
  const initial = useRef(route.query).current;
  const [draftQuery, setDraftQuery] = useState(initial.get('q') || '');
  const [query, setQuery] = useState(initial.get('q') || '');
  const [category, setCategory] = useState(initial.get('category') || 'all');
  const [sort, setSort] = useState(['newest', 'featured', 'trending'].includes(initial.get('sort') || '') ? (initial.get('sort') as string) : 'trending');
  const [page, setPage] = useState(Math.max(1, Number(initial.get('page')) || 1));
  const [data, setData] = useState<ExploreResponse | null>(null);
  const [categories, setCategories] = useState<CategoryCount[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    document.title = 'Explore 360° tours — Panocraft';
    api.explore.categories().then((result) => setCategories(result.categories)).catch(() => { /* chips still show standard categories */ });
  }, []);

  useEffect(() => {
    const next = routeHref('/explore', { q: query || undefined, category: category === 'all' ? undefined : category, sort: sort === 'trending' ? undefined : sort, page: page > 1 ? page : undefined });
    const current = `#${window.location.hash.replace(/^#/, '') || '/'}`;
    if (next !== current) {
      try { window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${next}`); } catch { /* ignore */ }
    }
  }, [query, category, sort, page]);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setError(null);
    api.explore.tours({ q: query || undefined, category: category === 'all' ? undefined : category, sort, page, limit: PAGE_SIZE })
      .then((result) => { if (!cancelled) { setData(result); setState('ready'); } })
      .catch((err) => { if (!cancelled) { setError(err); setState('error'); } });
    return () => { cancelled = true; };
  }, [query, category, sort, page, reloadKey]);

  const categoryChips = useMemo(() => {
    const counts = new Map(categories.map((item) => [item.id, item.count]));
    return [{ id: 'all', label: 'All tours', count: categories.reduce((sum, item) => sum + item.count, 0) }, ...CATEGORY_OPTIONS.map((item) => ({ id: item.id, label: categoryLabel(item.id), count: counts.get(item.id) || 0 }))];
  }, [categories]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(draftQuery.trim());
  };

  const clearFilters = () => {
    setDraftQuery(''); setQuery(''); setCategory('all'); setSort('trending'); setPage(1);
  };

  const offline = error instanceof ApiError && (error.status === 0 || error.code === 'network_error' || error.status === 404 || error.code === 'http_error' || error.code === 'invalid_response');
  const hasFilters = Boolean(query) || category !== 'all' || sort !== 'trending';

  const goToPage = (next: number) => {
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <SiteLayout active="explore">
      <section className="pc-page-hero pc-explore-hero">
        <div className="pc-container">
          <span className="pc-eyebrow light">Explore</span>
          <h1>Walk through places people have crafted in 360°</h1>
          <p>Public tours published on Panocraft Cloud — real estate, hospitality, exhibitions, industrial spaces and more. Tap any cover to step inside.</p>
        </div>
      </section>

      <section className="pc-section pc-explore-section">
        <div className="pc-container">
          <div className="pc-explore-toolbar">
            <form className="pc-search" onSubmit={submitSearch} role="search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                value={draftQuery}
                onChange={(event) => setDraftQuery(event.target.value)}
                placeholder="Search tours, places, tags or creators"
                aria-label="Search public tours"
                maxLength={80}
              />
              {draftQuery && (
                <button type="button" className="pc-search-clear" onClick={() => { setDraftQuery(''); if (query) { setPage(1); setQuery(''); } }} aria-label="Clear search">
                  <X size={15} />
                </button>
              )}
              <button type="submit" className="pc-btn pc-btn-primary pc-btn-sm">Search</button>
            </form>
            <label className="pc-select-wrap">
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span className="visually-hidden">Sort tours</span>
              <select className="pc-select" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
                {SORTS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
          </div>

          <div className="pc-chip-row" role="group" aria-label="Filter by category">
            {categoryChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className={`pc-filter-chip${category === chip.id ? ' active' : ''}`}
                aria-pressed={category === chip.id}
                onClick={() => { setCategory(chip.id); setPage(1); }}
              >
                {chip.label}
                {chip.id !== 'all' && <span className="pc-filter-count">{chip.count}</span>}
              </button>
            ))}
          </div>

          {state === 'ready' && data && (
            <div className="pc-results-bar">
              <span>
                {data.total === 0 ? 'No tours found' : `${data.total} public tour${data.total === 1 ? '' : 's'}`}
                {query && <> for &ldquo;{query}&rdquo;</>}
                {category !== 'all' && <> in {categoryLabel(category)}</>}
              </span>
              {hasFilters && <button type="button" className="pc-link-btn" onClick={clearFilters}>Clear filters</button>}
            </div>
          )}

          {state === 'loading' && (
            <div className="pc-tour-grid pc-tour-grid-explore" aria-busy="true" aria-label="Loading tours">
              {Array.from({ length: 6 }).map((_, index) => <ExploreCardSkeleton key={index} />)}
            </div>
          )}

          {state === 'error' && (
            <div className="pc-empty-panel">
              <span className="pc-empty-icon">{offline ? <WifiOff size={26} /> : <Compass size={26} />}</span>
              <h2>{offline ? 'The Explore gallery needs a Panocraft server' : 'Could not load the gallery'}</h2>
              <p>
                {offline
                  ? 'You are viewing the static frontend, so there is no gallery API to query. Run the Panocraft backend locally (npm run server:seed && npm run server:dev) or point the app at your hosted API in the sign-in dialog. Studio works without a server.'
                  : errorMessage(error)}
              </p>
              <div className="pc-empty-actions">
                <button type="button" className="pc-btn pc-btn-outline" onClick={() => setReloadKey((value) => value + 1)}><RefreshCw size={15} /> Try again</button>
                <a className="pc-btn pc-btn-primary" href="#/studio">Open Studio instead <ArrowRight size={15} /></a>
              </div>
            </div>
          )}

          {state === 'ready' && data && data.items.length === 0 && (
            <div className="pc-empty-panel">
              <span className="pc-empty-icon"><Compass size={26} /></span>
              <h2>No tours match those filters</h2>
              <p>{hasFilters ? 'Try a different search or category — or clear the filters to see everything in the gallery.' : 'Published public tours will appear here as soon as creators share them.'}</p>
              <div className="pc-empty-actions">
                {hasFilters ? <button type="button" className="pc-btn pc-btn-primary" onClick={clearFilters}>Clear filters</button> : <a className="pc-btn pc-btn-primary" href="#/studio">Create the first one <ArrowRight size={15} /></a>}
              </div>
            </div>
          )}

          {state === 'ready' && data && data.items.length > 0 && (
            <>
              <div className="pc-tour-grid pc-tour-grid-explore">
                {data.items.map((item, index) => <ExploreCard key={item.id} item={item} index={index} />)}
              </div>
              {data.totalPages > 1 && (
                <nav className="pc-pagination" aria-label="Gallery pages">
                  <button type="button" className="pc-btn pc-btn-outline pc-btn-sm" disabled={page <= 1} onClick={() => goToPage(page - 1)}><ArrowLeft size={15} /> Previous</button>
                  <span className="pc-pagination-status">Page {data.page} of {data.totalPages}</span>
                  <button type="button" className="pc-btn pc-btn-outline pc-btn-sm" disabled={!data.hasMore} onClick={() => goToPage(page + 1)}>Next <ArrowRight size={15} /></button>
                </nav>
              )}
            </>
          )}

          {state === 'error' && offline && (
            <Notice kind="info">
              Looking for something to explore offline? Open <a href="#/studio" className="pc-inline-link">Studio</a> and add the sample walkthrough from the empty canvas — it builds a local demo tour in your browser.
            </Notice>
          )}
        </div>
      </section>
    </SiteLayout>
  );
}

