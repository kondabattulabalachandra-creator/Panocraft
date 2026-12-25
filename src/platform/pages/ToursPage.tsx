import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3, Cloud, CopyPlus, ExternalLink, Eye, FilePenLine, Globe2, KeyRound, Link2,
  Plus, RefreshCw, Share2, ShieldCheck, Sparkles, Trash2, TriangleAlert, Unlock, WifiOff,
} from 'lucide-react';
import {
  api, ApiError, categoryLabel, CATEGORY_OPTIONS, errorMessage, formatNumber, relativeTime, resolveUrl,
  viewerUrl, type TourStats, type TourSummary, type Visibility,
} from '../../lib/api';
import { SiteLayout } from '../SiteLayout';
import { useAuth } from '../auth';
import { CopyButton, Modal, Notice, PageLoader, Spinner, StatusBadge, VisibilityBadge } from '../ui';

type DialogState =
  | { type: 'share' | 'edit' | 'password' | 'slug' | 'stats' | 'delete' | 'duplicate'; tour: TourSummary }
  | null;

interface Toast {
  kind: 'success' | 'error' | 'info';
  text: string;
}

export function ToursPage() {
  const { user, stats, loading, reachable, refresh, logout, openAuth } = useAuth();
  const [tours, setTours] = useState<TourSummary[] | null>(null);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState<unknown>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => { document.title = 'Cloud dashboard — Panocraft'; }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadTours = useCallback(async () => {
    setLoadState('loading');
    setError(null);
    try {
      const result = await api.tours.list();
      setTours(result.tours);
      setLoadState('ready');
    } catch (err) {
      setError(err);
      setLoadState('error');
    }
  }, []);

  useEffect(() => {
    if (!user) { setTours(null); setLoadState('idle'); return; }
    void loadTours();
  }, [user, reloadKey, loadTours]);

  const reload = () => { setReloadKey((value) => value + 1); void refresh(); };

  const quickToggle = async (tour: TourSummary): Promise<void> => {
    const publishing = tour.status !== 'published';
    setToast(null);
    try {
      const result = publishing ? await api.tours.publish(tour.id) : await api.tours.unpublish(tour.id);
      setTours((items) => items?.map((item) => (item.id === tour.id ? { ...item, ...result.tour } : item)) ?? null);
      setToast({ kind: 'success', text: publishing ? `“${tour.title}” is live.` : `“${tour.title}” is now a draft.` });
      void refresh();
    } catch (err) {
      setToast({ kind: 'error', text: errorMessage(err) });
    }
  };

  if (loading) return <SiteLayout active="tours"><PageLoader label="Checking your session…" /></SiteLayout>;

  if (!user) {
    return (
      <SiteLayout active="tours">
        <section className="pc-page-hero pc-cloud-hero">
          <div className="pc-container">
            <span className="pc-eyebrow light">Panocraft Cloud</span>
            <h1>Your tours, hosted and ready to share</h1>
            <p>Sign in to publish tours from Studio, manage links and embeds, protect tours with a password and watch your views grow.</p>
          </div>
        </section>
        <section className="pc-section">
          <div className="pc-container pc-gate-grid">
            <div className="pc-gate-benefits">
              {[
                { icon: Globe2, title: 'Hosted pages & embeds', copy: 'Every published tour gets a clean full-screen viewer at /t/your-slug and an embed code for any website.' },
                { icon: KeyRound, title: 'Privacy on your terms', copy: 'Keep tours private, share an unlisted link, or add a password that you can rotate at any time.' },
                { icon: Sparkles, title: 'Explore & insights', copy: 'Public tours can appear in the Explore gallery. See total views, embeds, 30-day trends and top referrers.' },
              ].map((item) => (
                <div className="pc-gate-benefit" key={item.title}>
                  <span className="pc-feature-icon"><item.icon size={19} /></span>
                  <div><h3>{item.title}</h3><p>{item.copy}</p></div>
                </div>
              ))}
            </div>
            <div className="pc-gate-card">
              <span className="pc-gate-icon"><Cloud size={26} /></span>
              <h2>Sign in to Panocraft Cloud</h2>
              <p>Use one account for hosted tours, embeds, password protection and the upcoming Street View Publisher sync.</p>
              {reachable === false && (
                <Notice kind="warn">
                  The cloud server is not reachable from this page. If you are viewing the static site, start the Panocraft API or set its address in the sign-in dialog&rsquo;s &ldquo;Cloud server address&rdquo; section.
                </Notice>
              )}
              <div className="pc-gate-actions">
                <button type="button" className="pc-btn pc-btn-primary pc-btn-lg" onClick={() => openAuth('login')}>Sign in</button>
                <button type="button" className="pc-btn pc-btn-outline pc-btn-lg" onClick={() => openAuth('register')}>Create account</button>
              </div>
              <p className="pc-gate-foot"><ShieldCheck size={14} /> Editing in Studio stays local until you choose to publish.</p>
            </div>
          </div>
        </section>
      </SiteLayout>
    );
  }

  const published = tours?.filter((tour) => tour.status === 'published').length ?? 0;
  const visibleTours = showAll || !tours || tours.length <= 6 ? tours : tours.slice(0, 6);

  return (
    <SiteLayout active="tours">
      <section className="pc-page-hero pc-cloud-hero pc-cloud-hero-signed">
        <div className="pc-container pc-cloud-head">
          <div>
            <span className="pc-eyebrow light">Cloud dashboard</span>
            <h1>Welcome back, {user.name.split(' ')[0]}</h1>
            <p>Publish from Studio, manage what is live, and keep an eye on how your tours are explored.</p>
          </div>
          <div className="pc-cloud-head-actions">
            <a className="pc-btn pc-btn-primary" href="#/studio"><Plus size={16} /> Create in Studio</a>
            {user.role === 'admin' && <a className="pc-btn pc-btn-ghost-light" href="#/admin">Admin</a>}
            <button type="button" className="pc-btn pc-btn-ghost-light" onClick={() => void logout()}>Sign out</button>
          </div>
        </div>
      </section>

      <section className="pc-section pc-cloud-section">
        <div className="pc-container">
          <div className="pc-stat-grid">
            <div className="pc-stat-card">
              <span className="pc-stat-icon"><Cloud size={18} /></span>
              <span className="pc-stat-label">Cloud tours</span>
              <strong>{formatNumber(stats?.tours ?? tours?.length ?? 0)}</strong>
              <small>{published} published · {Math.max(0, (tours?.length ?? 0) - published)} draft</small>
            </div>
            <div className="pc-stat-card">
              <span className="pc-stat-icon mint"><Eye size={18} /></span>
              <span className="pc-stat-label">Total views</span>
              <strong>{formatNumber(stats?.totalViews ?? 0)}</strong>
              <small>Counted on hosted and embed pages</small>
            </div>
            <div className="pc-stat-card">
              <span className="pc-stat-icon amber"><Globe2 size={18} /></span>
              <span className="pc-stat-label">Public in Explore</span>
              <strong>{tours?.filter((tour) => tour.status === 'published' && tour.visibility === 'public' && !tour.hasPassword).length ?? 0}</strong>
              <small>Published, public and no password</small>
            </div>
            <div className="pc-stat-card">
              <span className="pc-stat-icon violet"><ShieldCheck size={18} /></span>
              <span className="pc-stat-label">Protected</span>
              <strong>{tours?.filter((tour) => tour.hasPassword).length ?? 0}</strong>
              <small>Password-protected tours</small>
            </div>
          </div>

          <div className="pc-section-head pc-section-head-row pc-cloud-list-head">
            <div>
              <h2>Your cloud tours</h2>
              <p>Tours you publish from Studio appear here. You can also duplicate or delete them at any time.</p>
            </div>
            <button type="button" className="pc-btn pc-btn-outline pc-btn-sm" onClick={reload}><RefreshCw size={15} /> Refresh</button>
          </div>

          {loadState === 'loading' && !tours && <PageLoader label="Loading your tours…" />}

          {loadState === 'error' && (
            <div className="pc-empty-panel">
              <span className="pc-empty-icon"><WifiOff size={26} /></span>
              <h2>Could not load your tours</h2>
              <p>{errorMessage(error)}</p>
              <div className="pc-empty-actions">
                <button type="button" className="pc-btn pc-btn-primary" onClick={reload}><RefreshCw size={15} /> Try again</button>
              </div>
            </div>
          )}

          {loadState === 'ready' && tours && tours.length === 0 && (
            <div className="pc-empty-panel">
              <span className="pc-empty-icon"><Cloud size={26} /></span>
              <h2>No cloud tours yet</h2>
              <p>Build a tour in Studio, then use the <strong>Cloud</strong> button in the editor to upload your scenes and publish a hosted page. It only takes a couple of clicks.</p>
              <div className="pc-empty-actions">
                <a className="pc-btn pc-btn-primary" href="#/studio">Open Studio to publish <ExternalLink size={15} /></a>
              </div>
            </div>
          )}

          {tours && tours.length > 0 && (
            <div className="pc-cloud-list">
              {(visibleTours || []).map((tour) => (
                <CloudTourRow
                  key={tour.id}
                  tour={tour}
                  onPublishToggle={() => quickToggle(tour)}
                  onDialog={(type) => setDialog({ type, tour })}
                />
              ))}
              {tours.length > 6 && (
                <button type="button" className="pc-btn pc-btn-ghost pc-btn-block" onClick={() => setShowAll((value) => !value)}>
                  {showAll ? 'Show fewer tours' : `Show all ${tours.length} tours`}
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {dialog && dialog.type === 'share' && <ShareDialog tour={dialog.tour} onClose={() => setDialog(null)} />}
      {dialog && dialog.type === 'edit' && <EditDialog tour={dialog.tour} onClose={() => setDialog(null)} onDone={(text) => { setDialog(null); setToast({ kind: 'success', text }); reload(); }} />}
      {dialog && dialog.type === 'password' && <PasswordDialog tour={dialog.tour} onClose={() => setDialog(null)} onDone={(text) => { setDialog(null); setToast({ kind: 'success', text }); reload(); }} />}
      {dialog && dialog.type === 'slug' && <SlugDialog tour={dialog.tour} onClose={() => setDialog(null)} onDone={(text) => { setDialog(null); setToast({ kind: 'success', text }); reload(); }} />}
      {dialog && dialog.type === 'stats' && <StatsDialog tour={dialog.tour} onClose={() => setDialog(null)} />}
      {dialog && dialog.type === 'delete' && (
        <DeleteDialog
          tour={dialog.tour}
          onClose={() => setDialog(null)}
          onDone={() => { const title = dialog.tour.title; setDialog(null); setToast({ kind: 'success', text: `“${title}” was deleted from the cloud.` }); reload(); }}
        />
      )}
      {dialog && dialog.type === 'duplicate' && (
        <DuplicateDialog tour={dialog.tour} onClose={() => setDialog(null)} onDone={(title) => { setDialog(null); setToast({ kind: 'success', text: `Draft “${title}” created.` }); reload(); }} />
      )}

      {toast && (
        <div className="pc-toast-wrap" aria-live="polite">
          <Notice kind={toast.kind} onDismiss={() => setToast(null)}>{toast.text}</Notice>
        </div>
      )}
    </SiteLayout>
  );
}

function CloudTourRow({ tour, onPublishToggle, onDialog }: { tour: TourSummary; onPublishToggle: () => Promise<void>; onDialog: (type: 'share' | 'edit' | 'password' | 'slug' | 'stats' | 'delete' | 'duplicate') => void }) {
  const [busy, setBusy] = useState(false);
  const cover = resolveUrl(tour.coverUrl);
  const reachable = tour.status === 'published' && tour.visibility !== 'private' && !tour.hasPassword;
  const toggle = async () => {
    setBusy(true);
    try { await onPublishToggle(); } finally { setBusy(false); }
  };
  return (
    <article className="pc-cloud-row">
      <div className="pc-cloud-cover">
        {cover ? <img src={cover} alt="" loading="lazy" /> : <span className="pc-cloud-cover-fallback">{tour.title.slice(0, 1).toUpperCase()}</span>}
      </div>
      <div className="pc-cloud-info">
        <div className="pc-cloud-title-row">
          <h3>{tour.title}</h3>
          <StatusBadge status={tour.status} />
          <VisibilityBadge visibility={tour.visibility} hasPassword={tour.hasPassword} />
          {tour.featured && <span className="pc-badge pc-badge-amber">Featured</span>}
        </div>
        <div className="pc-cloud-meta">
          <span>{categoryLabel(tour.category)}</span>
          <span>{tour.sceneCount} scene{tour.sceneCount === 1 ? '' : 's'}</span>
          <span><Eye size={13} /> {formatNumber(tour.viewCount)} views</span>
          <span>Updated {relativeTime(tour.updatedAt)}</span>
        </div>
        <div className="pc-cloud-slug"><Link2 size={13} /> /t/{tour.slug}</div>
      </div>
      <div className="pc-cloud-actions">
        <button type="button" className={`pc-btn pc-btn-sm ${tour.status === 'published' ? 'pc-btn-outline' : 'pc-btn-primary'}`} onClick={() => void toggle()} disabled={busy}>
          {busy ? <Spinner size={14} /> : tour.status === 'published' ? <Unlock size={14} /> : <Globe2 size={14} />}
          {tour.status === 'published' ? 'Unpublish' : 'Publish'}
        </button>
        <button type="button" className="pc-btn pc-btn-outline pc-btn-sm" onClick={() => onDialog('share')}><Share2 size={14} /> Share</button>
        <div className="pc-cloud-icon-row">
          <button type="button" className="pc-icon-btn pc-icon-btn-bordered" title="Edit details" aria-label="Edit details" onClick={() => onDialog('edit')}><FilePenLine size={16} /></button>
          <button type="button" className="pc-icon-btn pc-icon-btn-bordered" title="View stats" aria-label="View stats" onClick={() => onDialog('stats')}><BarChart3 size={16} /></button>
          <button type="button" className="pc-icon-btn pc-icon-btn-bordered" title="Password protection" aria-label="Password protection" onClick={() => onDialog('password')}><KeyRound size={16} /></button>
          <button type="button" className="pc-icon-btn pc-icon-btn-bordered" title="Change link address" aria-label="Change link address" onClick={() => onDialog('slug')}><Link2 size={16} /></button>
          <button type="button" className="pc-icon-btn pc-icon-btn-bordered" title="Duplicate" aria-label="Duplicate tour" onClick={() => onDialog('duplicate')}><CopyPlus size={16} /></button>
          <button type="button" className="pc-icon-btn pc-icon-btn-bordered pc-danger-icon" title="Delete tour" aria-label="Delete tour" onClick={() => onDialog('delete')}><Trash2 size={16} /></button>
        </div>
      </div>
      {tour.status === 'published' && !reachable && (
        <p className="pc-cloud-row-note">
          {tour.visibility === 'private' ? 'Private tours can only be previewed by you — set visibility to Unlisted or Public to share.' : tour.hasPassword ? 'Visitors will be asked for the password before the tour opens.' : ''}
        </p>
      )}
    </article>
  );
}

function DialogActions({ children }: { children: React.ReactNode }) {
  return <div className="pc-dialog-actions">{children}</div>;
}

function ShareDialog({ tour, onClose }: { tour: TourSummary; onClose: () => void }) {
  const link = viewerUrl(tour.slug);
  const embed = viewerUrl(tour.slug, true);
  const snippet = `<iframe src="${embed}" title="${tour.title.replace(/"/g, '&quot;')}" width="960" height="540" style="border:0;border-radius:16px" loading="lazy" allow="fullscreen; accelerometer; gyroscope" allowfullscreen></iframe>`;
  const isShareable = tour.status === 'published' && tour.visibility !== 'private';
  return (
    <Modal open onClose={onClose} title="Share this tour" eyebrow={tour.title} size="md">
      {!isShareable && (
        <Notice kind="warn">
          This tour is {tour.status !== 'published' ? 'still a draft' : 'private'}. {tour.status !== 'published' ? 'Publish it' : 'Change its visibility to Unlisted or Public'} before sharing the link; otherwise visitors will see a not-found page.
        </Notice>
      )}
      {tour.hasPassword && isShareable && (
        <Notice kind="info">This tour is password protected. Share the password separately — visitors will be asked for it before the tour loads.</Notice>
      )}
      <div className="pc-share-block">
        <label className="pc-field-label">Hosted viewer link</label>
        <div className="pc-copy-row">
          <input className="pc-input" readOnly value={link} onFocus={(event) => event.target.select()} aria-label="Hosted tour link" />
          <CopyButton text={link} label="Copy link" />
          <a className="pc-icon-btn pc-icon-btn-bordered" href={link} target="_blank" rel="noreferrer noopener" title="Open hosted viewer" aria-label="Open hosted viewer"><ExternalLink size={16} /></a>
        </div>
      </div>
      <div className="pc-share-block">
        <label className="pc-field-label">Website embed code</label>
        <textarea className="pc-input pc-textarea pc-code" readOnly rows={4} value={snippet} onFocus={(event) => event.target.select()} aria-label="Embed iframe code" />
        <div className="pc-share-embed-actions">
          <CopyButton text={snippet} label="Copy embed code" className="pc-btn pc-btn-primary pc-btn-sm" />
          <a className="pc-btn pc-btn-outline pc-btn-sm" href={embed} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} /> Preview embed</a>
        </div>
      </div>
      <DialogActions><button type="button" className="pc-btn pc-btn-ghost" onClick={onClose}>Close</button></DialogActions>
    </Modal>
  );
}

function EditDialog({ tour, onClose, onDone }: { tour: TourSummary; onClose: () => void; onDone: (message: string) => void }) {
  const [title, setTitle] = useState(tour.title);
  const [description, setDescription] = useState(tour.description);
  const [category, setCategory] = useState(tour.category);
  const [tags, setTags] = useState(tour.tags.join(', '));
  const [visibility, setVisibility] = useState<Visibility>(tour.visibility);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) { setError('A title is required.'); return; }
    setBusy(true); setError('');
    try {
      const cleanTags = tags.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 12);
      await api.tours.update(tour.id, { title: title.trim(), description: description.trim(), category, tags: cleanTags, visibility });
      onDone('Tour details updated.');
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Edit tour details" eyebrow="Cloud tour" size="md">
      <form className="pc-form" onSubmit={(event) => void submit(event)}>
        <label className="pc-field"><span>Title</span><input className="pc-input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} autoFocus /></label>
        <label className="pc-field"><span>Description</span><textarea className="pc-input pc-textarea" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} placeholder="What will visitors discover here?" /></label>
        <div className="pc-field-row">
          <label className="pc-field"><span>Category</span>
            <select className="pc-input" value={category} onChange={(event) => setCategory(event.target.value)}>
              {CATEGORY_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
          <label className="pc-field"><span>Visibility</span>
            <select className="pc-input" value={visibility} onChange={(event) => setVisibility(event.target.value as Visibility)}>
              <option value="private">Private — only me</option>
              <option value="unlisted">Unlisted — anyone with the link</option>
              <option value="public">Public — listed in Explore</option>
            </select>
          </label>
        </div>
        <label className="pc-field"><span>Tags <small>comma separated, up to 12</small></span><input className="pc-input" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="architecture, museum, interior" /></label>
        <p className="pc-field-hint"><ShieldCheck size={14} /> Public tours appear in Explore only when published, public and not password protected. Changing visibility updates access immediately.</p>
        {error && <Notice kind="error">{error}</Notice>}
        <DialogActions>
          <button type="button" className="pc-btn pc-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="pc-btn pc-btn-primary" disabled={busy}>{busy && <Spinner size={15} />} Save changes</button>
        </DialogActions>
      </form>
    </Modal>
  );
}

function PasswordDialog({ tour, onClose, onDone }: { tour: TourSummary; onClose: () => void; onDone: (message: string) => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const setPasswordValue = async (value: string | null) => {
    setBusy(true); setError('');
    try {
      await api.tours.setPassword(tour.id, value);
      onDone(value ? 'Password protection is on. Previous unlocks were invalidated.' : 'Password protection removed.');
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 4) { setError('Use at least 4 characters for the password.'); return; }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    void setPasswordValue(password);
  };
  return (
    <Modal open onClose={onClose} title={tour.hasPassword ? 'Change or remove password' : 'Protect with a password'} eyebrow={tour.title} size="sm">
      <form className="pc-form" onSubmit={submit}>
        <Notice kind="info">
          {tour.hasPassword ? 'A password is already set. Enter a new one to replace it, or remove protection entirely.' : 'Visitors must enter this password to open the hosted tour or its embeds. Password-protected tours never appear in Explore.'}
        </Notice>
        <label className="pc-field"><span>New password</span><input className="pc-input" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 4 characters" maxLength={128} autoFocus /></label>
        <label className="pc-field"><span>Confirm password</span><input className="pc-input" type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} maxLength={128} /></label>
        {error && <Notice kind="error">{error}</Notice>}
        <DialogActions>
          {tour.hasPassword ? <button type="button" className="pc-btn pc-btn-danger-soft" disabled={busy} onClick={() => void setPasswordValue(null)}>Remove password</button> : <button type="button" className="pc-btn pc-btn-ghost" onClick={onClose}>Cancel</button>}
          <button type="submit" className="pc-btn pc-btn-primary" disabled={busy}>{busy && <Spinner size={15} />} {tour.hasPassword ? 'Update password' : 'Set password'}</button>
        </DialogActions>
      </form>
    </Modal>
  );
}

function SlugDialog({ tour, onClose, onDone }: { tour: TourSummary; onClose: () => void; onDone: (message: string) => void }) {
  const [slug, setSlug] = useState(tour.slug);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [suggested, setSuggested] = useState('');
  const submit = async (event: FormEvent, override?: string) => {
    event.preventDefault();
    const value = (override ?? slug).trim();
    if (value.length < 2) { setError('Use at least two letters or numbers.'); return; }
    setBusy(true); setError(''); setSuggested('');
    try {
      await api.tours.setSlug(tour.id, value);
      onDone('Link address updated. Old links will no longer work.');
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError && err.code === 'slug_taken' && err.details && typeof (err.details as { suggested?: unknown }).suggested === 'string') {
        setSuggested((err.details as { suggested: string }).suggested);
      }
    } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Change link address" eyebrow={tour.title} size="sm">
      <form className="pc-form" onSubmit={(event) => void submit(event)}>
        <Notice kind="warn">Changing the address breaks existing shared links and embeds. Update them after saving.</Notice>
        <label className="pc-field"><span>Link address</span>
          <div className="pc-slug-input"><span>/t/</span><input className="pc-input" value={slug} onChange={(event) => setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'))} maxLength={80} autoFocus /></div>
        </label>
        {error && (
          <Notice kind="error">
            {error}
            {suggested && <button type="button" className="pc-link-btn pc-suggested-link" onClick={(event) => { setSlug(suggested); void submit(event as unknown as FormEvent, suggested); }}>Use “{suggested}”</button>}
          </Notice>
        )}
        <DialogActions>
          <button type="button" className="pc-btn pc-btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="pc-btn pc-btn-primary" disabled={busy}>{busy && <Spinner size={15} />} Save address</button>
        </DialogActions>
      </form>
    </Modal>
  );
}

function StatsDialog({ tour, onClose }: { tour: TourSummary; onClose: () => void }) {
  const [stats, setStats] = useState<TourStats | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    api.tours.stats(tour.id)
      .then((result) => { if (!cancelled) setStats(result.stats); })
      .catch((err) => { if (!cancelled) setError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, [tour.id]);
  const max = Math.max(1, ...(stats?.series.map((day) => day.views) || [1]));
  return (
    <Modal open onClose={onClose} title="Tour insights" eyebrow={tour.title} size="lg">
      {error && <Notice kind="error">{error}</Notice>}
      {!stats && !error && <PageLoader label="Loading stats…" />}
      {stats && (
        <>
          <div className="pc-stats-mini-grid">
            <div><span>Total views</span><strong>{formatNumber(stats.totalViews)}</strong></div>
            <div><span>Embed views</span><strong>{formatNumber(stats.embedViews)}</strong></div>
            <div><span>Last 30 days</span><strong>{formatNumber(stats.last30Days)}</strong></div>
          </div>
          <div className="pc-stats-chart">
            <div className="pc-stats-chart-head"><h3>Views · last 30 days</h3><span>UTC days</span></div>
            <div className="pc-bars" role="img" aria-label={`Bar chart of views over the last 30 days, total ${stats.last30Days}`}>
              {stats.series.map((day) => (
                <span key={day.date} className={`pc-bar${day.views ? ' has-views' : ''}`} style={{ height: `${day.views ? Math.max(8, Math.round((day.views / max) * 100)) : 3}%` }} title={`${day.date}: ${day.views} view${day.views === 1 ? '' : 's'}`} />
              ))}
            </div>
            <div className="pc-bars-axis"><span>{stats.series[0]?.date.slice(5)}</span><span>{stats.series[stats.series.length - 1]?.date.slice(5)}</span></div>
          </div>
          <div className="pc-referrers">
            <h3>Top referrers</h3>
            {stats.referrers.length === 0 ? <p className="pc-muted">No visits recorded yet. Share the hosted link or embed to start collecting insights.</p> : (
              <ul>
                {stats.referrers.map((row) => (
                  <li key={row.referrer}><span className="pc-referrer-name">{row.referrer}</span><span className="pc-referrer-bar"><i style={{ width: `${Math.max(4, Math.round((row.views / Math.max(1, stats.referrers[0].views)) * 100))}%` }} /></span><strong>{formatNumber(row.views)}</strong></li>
                ))}
              </ul>
            )}
          </div>
          <DialogActions><button type="button" className="pc-btn pc-btn-primary" onClick={onClose}>Done</button></DialogActions>
        </>
      )}
    </Modal>
  );
}

function DeleteDialog({ tour, onClose, onDone }: { tour: TourSummary; onClose: () => void; onDone: () => void }) {
  const [confirmTitle, setConfirmTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remove = async () => {
    setBusy(true); setError('');
    try { await api.tours.remove(tour.id); onDone(); }
    catch (err) { setError(errorMessage(err)); setBusy(false); }
  };
  const matches = confirmTitle.trim() === tour.title;
  return (
    <Modal open onClose={onClose} title="Delete cloud tour?" eyebrow={tour.title} size="sm">
      <div className="pc-danger-panel">
        <span className="pc-danger-icon"><TriangleAlert size={20} /></span>
        <p>This removes the hosted page, embeds, password and view history for <strong>{tour.title}</strong>. Your local project in Studio is not affected. This cannot be undone.</p>
      </div>
      <label className="pc-field"><span>Type the tour title to confirm</span><input className="pc-input" value={confirmTitle} onChange={(event) => setConfirmTitle(event.target.value)} placeholder={tour.title} autoFocus /></label>
      {error && <Notice kind="error">{error}</Notice>}
      <DialogActions>
        <button type="button" className="pc-btn pc-btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="pc-btn pc-btn-danger" disabled={!matches || busy} onClick={() => void remove()}>{busy && <Spinner size={15} />} Delete permanently</button>
      </DialogActions>
    </Modal>
  );
}

function DuplicateDialog({ tour, onClose, onDone }: { tour: TourSummary; onClose: () => void; onDone: (title: string) => void }) {
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    api.tours.duplicate(tour.id)
      .then((result) => { if (!cancelled) onDone(result.tour.title); })
      .catch((err) => { if (!cancelled) setError(errorMessage(err)); });
    return () => { cancelled = true; };
    // Duplicate runs once when the confirmation dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Modal open onClose={onClose} title="Duplicate tour" eyebrow={tour.title} size="sm">
      {error ? <Notice kind="error">{error}</Notice> : <div className="pc-inline-busy"><Spinner size={16} /> Creating a draft copy…</div>}
      {error && <DialogActions><button type="button" className="pc-btn pc-btn-primary" onClick={onClose}>Close</button></DialogActions>}
    </Modal>
  );
}

