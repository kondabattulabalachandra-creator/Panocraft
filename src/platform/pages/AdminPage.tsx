import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Database, Eye, FileImage, HardDrive, RefreshCw, Search, ShieldCheck, Star, Trash2, Users } from 'lucide-react';
import {
  api, categoryLabel, errorMessage, formatBytes, formatNumber, relativeTime,
  type AdminOverviewResponse, type AdminTourSummary,
} from '../../lib/api';
import { SiteLayout } from '../SiteLayout';
import { useAuth } from '../auth';
import { Notice, PageLoader, Spinner, StatusBadge } from '../ui';

export function AdminPage() {
  const { user, loading, openAuth } = useAuth();
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [tours, setTours] = useState<AdminTourSummary[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => { document.title = 'Admin — Panocraft'; }, []);

  const load = useCallback(async (search = query, statusFilter = status) => {
    setState('loading'); setError('');
    try {
      const [overviewResult, toursResult] = await Promise.all([api.admin.overview(), api.admin.tours({ q: search || undefined, status: statusFilter || undefined })]);
      setOverview(overviewResult);
      setTours(toursResult.tours);
      setState('ready');
    } catch (err) {
      setError(errorMessage(err));
      setState('error');
    }
  }, [query, status]);

  useEffect(() => {
    if (user?.role === 'admin') void load('', '');
    // Initial admin load only; subsequent loads are triggered by the search form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role]);

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    void load(query, status);
  };

  const toggleFeatured = async (tour: AdminTourSummary) => {
    setBusyId(tour.id); setMessage('');
    try {
      await api.admin.feature(tour.id, !tour.featured);
      setTours((items) => items.map((item) => item.id === tour.id ? { ...item, featured: !item.featured } : item));
      setMessage(`“${tour.title}” ${tour.featured ? 'removed from' : 'added to'} featured tours.`);
    } catch (err) { setMessage(errorMessage(err)); } finally { setBusyId(''); }
  };

  const removeTour = async (tour: AdminTourSummary) => {
    if (!window.confirm(`Delete “${tour.title}” by ${tour.owner.name}? This removes the hosted tour for everyone.`)) return;
    setBusyId(tour.id); setMessage('');
    try {
      await api.admin.remove(tour.id);
      setTours((items) => items.filter((item) => item.id !== tour.id));
      setMessage(`Deleted “${tour.title}”.`);
    } catch (err) { setMessage(errorMessage(err)); } finally { setBusyId(''); }
  };

  if (loading) return <SiteLayout active="admin"><PageLoader label="Checking your session…" /></SiteLayout>;

  if (!user || user.role !== 'admin') {
    return (
      <SiteLayout active="admin">
        <section className="pc-page-hero pc-cloud-hero">
          <div className="pc-container">
            <span className="pc-eyebrow light">Administration</span>
            <h1>Platform overview &amp; moderation</h1>
            <p>Only Panocraft administrators can open this area.</p>
          </div>
        </section>
        <section className="pc-section">
          <div className="pc-container">
            <div className="pc-empty-panel">
              <span className="pc-empty-icon"><ShieldCheck size={26} /></span>
              <h2>{user ? 'Administrator access required' : 'Sign in as an administrator'}</h2>
              <p>{user ? 'Your account does not have admin access. Use the seeded admin account or ask the server owner to promote your user.' : 'Sign in with an admin account to see users, tours, storage and moderation tools.'}</p>
              <div className="pc-empty-actions">
                {user ? <a className="pc-btn pc-btn-primary" href="#/tours">Back to dashboard</a> : <button type="button" className="pc-btn pc-btn-primary" onClick={() => openAuth('login')}>Sign in</button>}
              </div>
            </div>
          </div>
        </section>
      </SiteLayout>
    );
  }

  return (
    <SiteLayout active="admin">
      <section className="pc-page-hero pc-cloud-hero pc-cloud-hero-signed">
        <div className="pc-container pc-cloud-head">
          <div>
            <span className="pc-eyebrow light">Administration</span>
            <h1>Platform overview</h1>
            <p>Users, cloud tours, storage and moderation across this Panocraft server.</p>
          </div>
          <div className="pc-cloud-head-actions">
            <a className="pc-btn pc-btn-ghost-light" href="#/tours">My dashboard</a>
            <button type="button" className="pc-btn pc-btn-primary" onClick={() => void load(query, status)}><RefreshCw size={15} /> Refresh</button>
          </div>
        </div>
      </section>

      <section className="pc-section">
        <div className="pc-container">
          {state === 'loading' && !overview && <PageLoader label="Loading platform data…" />}
          {state === 'error' && <Notice kind="error">{error}</Notice>}
          {overview && (
            <>
              <div className="pc-admin-stats">
                <div className="pc-stat-card"><span className="pc-stat-icon"><Users size={18} /></span><span className="pc-stat-label">Users</span><strong>{formatNumber(overview.overview.users)}</strong><small>{overview.overview.admins} admin{overview.overview.admins === 1 ? '' : 's'}</small></div>
                <div className="pc-stat-card"><span className="pc-stat-icon mint"><Database size={18} /></span><span className="pc-stat-label">Tours</span><strong>{formatNumber(overview.overview.tours)}</strong><small>{overview.overview.publishedTours} published · {overview.overview.publicTours} public</small></div>
                <div className="pc-stat-card"><span className="pc-stat-icon amber"><Eye size={18} /></span><span className="pc-stat-label">Total views</span><strong>{formatNumber(overview.overview.totalViews)}</strong><small>{formatNumber(overview.overview.viewsLast30Days)} in the last 30 days</small></div>
                <div className="pc-stat-card"><span className="pc-stat-icon violet"><FileImage size={18} /></span><span className="pc-stat-label">Uploaded images</span><strong>{formatNumber(overview.overview.assets)}</strong><small>{formatBytes(overview.overview.assetBytes)} on disk</small></div>
                <div className="pc-stat-card"><span className="pc-stat-icon"><HardDrive size={18} /></span><span className="pc-stat-label">Publisher projects</span><strong>{formatNumber(overview.overview.publisherProjects)}</strong><small>Cloud-synced workspaces</small></div>
              </div>

              <div className="pc-admin-grid">
                <section className="pc-admin-panel">
                  <div className="pc-admin-panel-head">
                    <div><h2>All tours</h2><p>Search, feature or remove any cloud tour.</p></div>
                    <form className="pc-admin-search" onSubmit={onSearch}>
                      <div className="pc-search pc-search-sm">
                        <Search size={15} aria-hidden="true" />
                        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title, slug, owner email" aria-label="Search tours" />
                      </div>
                      <select className="pc-select" value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status">
                        <option value="">All statuses</option>
                        <option value="published">Published</option>
                        <option value="draft">Draft</option>
                      </select>
                      <button type="submit" className="pc-btn pc-btn-primary pc-btn-sm">Apply</button>
                    </form>
                  </div>
                  {message && <Notice kind="info" onDismiss={() => setMessage('')}>{message}</Notice>}
                  {state === 'loading' && overview && <p className="pc-muted pc-inline-busy"><Spinner size={14} /> Refreshing tours…</p>}
                  {tours.length === 0 ? (
                    <p className="pc-muted">No tours match the current filters.</p>
                  ) : (
                    <div className="pc-admin-table-wrap">
                      <table className="pc-admin-table">
                        <thead><tr><th>Tour</th><th>Owner</th><th>Status</th><th>Views</th><th>Updated</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
                        <tbody>
                          {tours.map((tour) => (
                            <tr key={tour.id}>
                              <td>
                                <strong>{tour.title}</strong>
                                <span className="pc-admin-sub">/{tour.slug} · {categoryLabel(tour.category)} · {tour.visibility}{tour.hasPassword ? ' · password' : ''}</span>
                              </td>
                              <td><span>{tour.owner.name}</span><span className="pc-admin-sub">{tour.owner.email}</span></td>
                              <td><StatusBadge status={tour.status} /></td>
                              <td>{formatNumber(tour.viewCount)}</td>
                              <td>{relativeTime(tour.updatedAt || tour.createdAt)}</td>
                              <td>
                                <div className="pc-admin-actions">
                                  <button type="button" className={`pc-icon-btn pc-icon-btn-bordered${tour.featured ? ' pc-star-on' : ''}`} title={tour.featured ? 'Remove from featured' : 'Feature this tour'} aria-label={tour.featured ? 'Remove from featured' : 'Feature this tour'} disabled={busyId === tour.id} onClick={() => void toggleFeatured(tour)}><Star size={15} /></button>
                                  <button type="button" className="pc-icon-btn pc-icon-btn-bordered pc-danger-icon" title="Delete tour" aria-label="Delete tour" disabled={busyId === tour.id} onClick={() => void removeTour(tour)}><Trash2 size={15} /></button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <aside className="pc-admin-panel">
                  <div className="pc-admin-panel-head"><div><h2>Recent users</h2><p>Newest accounts on this server.</p></div></div>
                  <ul className="pc-recent-users">
                    {overview.recentUsers.map((item) => (
                      <li key={item.id}>
                        <span className="pc-avatar">{item.name.slice(0, 1).toUpperCase()}</span>
                        <div><strong>{item.name}</strong><span>{item.email}</span></div>
                        <small>{item.role === 'admin' ? 'Admin' : relativeTime(item.createdAt)}</small>
                      </li>
                    ))}
                  </ul>
                </aside>
              </div>
            </>
          )}
        </div>
      </section>
    </SiteLayout>
  );
}
