import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight, CheckCircle2, CloudUpload, ExternalLink, Globe2, Lock, Rocket, ShieldCheck, TriangleAlert,
} from 'lucide-react';
import type { Project, Scene } from '../lib/studio';
import {
  api, categoryLabel, CATEGORY_OPTIONS, errorMessage, iframeSnippet, viewerUrl,
  type TourDetail, type TourInput, type Visibility,
} from '../lib/api';
import { useAuth } from '../platform/auth';
import { CopyButton, Modal, Notice, Spinner } from '../platform/ui';

const LINK_KEY_PREFIX = 'panocraft-cloud-tour:';

interface CloudLink { tourId: string; slug: string }

export function loadCloudLink(projectId: string): CloudLink | null {
  try {
    const raw = localStorage.getItem(LINK_KEY_PREFIX + projectId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CloudLink>;
    return parsed.tourId && parsed.slug ? { tourId: parsed.tourId, slug: parsed.slug } : null;
  } catch {
    return null;
  }
}

function saveCloudLink(projectId: string, link: CloudLink): void {
  try { localStorage.setItem(LINK_KEY_PREFIX + projectId, JSON.stringify(link)); } catch { /* mapping is a convenience */ }
}

function sceneIssue(scene: Scene): string | null {
  if (!scene.blob || !scene.blob.size) return 'Image data is missing — re-import this photo.';
  const ratio = scene.width / scene.height;
  if (scene.width < 1024) return `Too small (${scene.width}×${scene.height}). Panorama uploads need at least 1024 px width.`;
  if (ratio < 1.9 || ratio > 2.1) return `Not 2:1 (${scene.width}×${scene.height}). Cloud tours accept equirectangular panoramas only.`;
  return null;
}

function extensionFor(scene: Scene): string {
  const mime = (scene.mimeType || scene.blob.type || '').toLowerCase();
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  return 'jpg';
}

function uploadFilename(scene: Scene): string {
  const base = (scene.name || 'panorama').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'panorama';
  return `${base}.${extensionFor(scene)}`;
}

function cloudHotspots(scene: Scene): Record<string, unknown>[] {
  return scene.hotspots.map((hotspot) => ({
    id: hotspot.id,
    label: hotspot.label,
    targetSceneId: hotspot.targetSceneId,
    pitch: hotspot.pitch,
    yaw: hotspot.yaw,
    icon: hotspot.icon,
    iconDataUrl: hotspot.iconDataUrl,
    tint: hotspot.tint,
    width: hotspot.width,
    height: hotspot.height,
    opacity: hotspot.opacity,
    rotation: hotspot.rotation,
    rotationX: hotspot.rotationX,
    rotationY: hotspot.rotationY,
    rotationZ: hotspot.rotationZ,
    placementMode: hotspot.placementMode,
    scaleOnZoom: hotspot.scaleOnZoom,
    labelFontSize: hotspot.labelFontSize,
    labelColor: hotspot.labelColor,
    labelBackground: hotspot.labelBackground,
    labelBold: hotspot.labelBold,
    labelItalic: hotspot.labelItalic,
    labelAlignment: hotspot.labelAlignment,
    shadow: hotspot.shadow,
    onlyHover: hotspot.onlyHover,
    force2D: hotspot.force2D,
    action: hotspot.action,
    actionUrl: hotspot.actionUrl,
    actionInfo: hotspot.actionInfo,
    autoFaceBack: hotspot.autoFaceBack,
    arrivalYaw: hotspot.arrivalYaw,
    arrivalPitch: hotspot.arrivalPitch,
  }));
}

type Phase = 'form' | 'publishing' | 'done';

export function CloudPublishDialog({ project, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  const { user, loading, openAuth, refresh } = useAuth();
  const [phase, setPhase] = useState<Phase>('form');
  const [existing, setExisting] = useState<TourDetail | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [title, setTitle] = useState(project.name || 'Untitled tour');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('other');
  const [tags, setTags] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('public');
  const [autoRotate, setAutoRotate] = useState(false);
  const [publishNow, setPublishNow] = useState(true);
  const [statusText, setStatusText] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');
  const [result, setResult] = useState<TourDetail | null>(null);
  const assetCache = useRef<Map<string, string>>(new Map());
  const initializedFor = useRef('');

  const issues = useMemo(() => project.scenes.map((scene) => ({ scene, issue: sceneIssue(scene) })), [project.scenes]);
  const blocked = issues.filter((item) => item.issue);

  const hydrate = useCallback(async () => {
    const link = loadCloudLink(project.id);
    setPhase('form');
    setError('');
    setResult(null);
    setStatusText('');
    setProgress({ done: 0, total: 0 });
    setExisting(null);
    assetCache.current = new Map();
    if (!link) {
      setTitle(project.name || 'Untitled tour');
      setDescription('');
      setCategory('other');
      setTags('');
      setVisibility('public');
      setAutoRotate(false);
      setPublishNow(true);
      return;
    }
    setLoadingExisting(true);
    try {
      const { tour } = await api.tours.get(link.tourId);
      setExisting(tour);
      setTitle(tour.title);
      setDescription(tour.description);
      setCategory(tour.category);
      setTags(tour.tags.join(', '));
      setVisibility(tour.visibility);
      setAutoRotate(Boolean(tour.settings.autoRotate));
      setPublishNow(tour.status === 'published');
      const cache = new Map<string, string>();
      for (const scene of tour.scenes) {
        const local = project.scenes.find((item) => item.id === scene.id && item.size === scene.size && item.width === scene.width && item.height === scene.height);
        if (local) cache.set(local.id, scene.assetId);
      }
      assetCache.current = cache;
    } catch (err) {
      // The linked cloud tour may have been deleted on the server; start fresh but tell the user.
      setError(`The previously linked cloud tour could not be loaded (${errorMessage(err)}). Publishing will create a new tour.`);
      setTitle(project.name || 'Untitled tour');
    } finally {
      setLoadingExisting(false);
    }
  }, [project.id, project.name, project.scenes]);

  useEffect(() => {
    if (!open) { initializedFor.current = ''; return; }
    if (loading || !user) return;
    const key = `${project.id}:${project.name}:${project.scenes.length}:${user.id}`;
    if (initializedFor.current === key) return;
    initializedFor.current = key;
    void hydrate();
  }, [open, loading, user, project.id, project.name, project.scenes.length, hydrate]);

  const closeSafely = () => {
    if (phase === 'publishing') return;
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    if (!title.trim()) { setError('Give the cloud tour a title.'); return; }
    if (!project.scenes.length) { setError('Add at least one panorama scene first.'); return; }
    if (blocked.length) { setError('Some scenes cannot be uploaded as 360° panoramas. Fix them in Studio or remove them before publishing.'); return; }
    setError('');
    setPhase('publishing');
    setProgress({ done: 0, total: project.scenes.length });
    let created: TourDetail | null = existing;
    try {
      const scenePayload: NonNullable<TourInput['scenes']> = [];
      for (const [index, scene] of project.scenes.entries()) {
        let assetId = assetCache.current.get(scene.id);
        if (!assetId) {
          setStatusText(`Uploading scene ${index + 1} of ${project.scenes.length} — ${scene.name}`);
          const asset = await api.assets.upload(scene.blob, uploadFilename(scene), 'panorama');
          assetId = asset.id;
          assetCache.current.set(scene.id, assetId);
        } else {
          setStatusText(`Reusing uploaded scene ${index + 1} of ${project.scenes.length} — ${scene.name}`);
        }
        setProgress({ done: index + 1, total: project.scenes.length });
        const hasCoordinates = typeof scene.latitude === 'number' && Number.isFinite(scene.latitude) && typeof scene.longitude === 'number' && Number.isFinite(scene.longitude);
        scenePayload.push({
          id: scene.id,
          name: scene.name,
          assetId,
          heading: scene.heading,
          ...(hasCoordinates ? { latitude: scene.latitude as number, longitude: scene.longitude as number } : {}),
          hotspots: cloudHotspots(scene),
        });
      }
      const input: TourInput = {
        title: title.trim(),
        description: description.trim(),
        category,
        tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 12),
        visibility,
        scenes: scenePayload,
        startSceneId: project.startSceneId && project.scenes.some((scene) => scene.id === project.startSceneId) ? project.startSceneId : project.scenes[0].id,
        settings: { autoRotate, showControls: true },
      };
      setStatusText(existing ? 'Updating the cloud tour…' : 'Creating the cloud tour…');
      created = existing ? (await api.tours.update(existing.id, input)).tour : (await api.tours.create(input)).tour;
      setExisting(created);
      saveCloudLink(project.id, { tourId: created.id, slug: created.slug });
      if (publishNow && created.status !== 'published') {
        setStatusText('Publishing the hosted viewer…');
        created = (await api.tours.publish(created.id)).tour;
        setExisting(created);
      }
      setResult(created);
      setPhase('done');
      void refresh();
    } catch (err) {
      if (created && created.id) saveCloudLink(project.id, { tourId: created.id, slug: created.slug });
      setError(errorMessage(err));
      setPhase('form');
    }
  };

  const shareable = result ? result.status === 'published' && result.visibility !== 'private' : false;
  const wasPublished = existing?.status === 'published';

  return (
    <Modal
      open={open}
      onClose={closeSafely}
      size="lg"
      eyebrow="Panocraft Cloud"
      title={phase === 'done' ? (result?.status === 'published' ? 'Your tour is live' : 'Cloud tour saved') : existing ? 'Update cloud tour' : 'Publish to Panocraft Cloud'}
    >
      {loading && (
        <div className="pc-inline-busy"><Spinner size={16} /> Checking your session…</div>
      )}

      {!loading && !user && (
        <div className="pc-cloud-gate">
          <span className="pc-cloud-gate-icon"><CloudUpload size={28} /></span>
          <h3>Sign in to publish your tour</h3>
          <p>Publishing uploads your panorama scenes to Panocraft Cloud and creates a hosted viewer page with an embed code. You stay in control of visibility and can unpublish at any time.</p>
          <ul className="pc-tick-list">
            <li>Your local project in this browser is never replaced</li>
            <li>Identical images are deduplicated on the server</li>
            <li>Scenes upload with their hotspots, start scene and headings</li>
          </ul>
          <div className="pc-cloud-gate-actions">
            <button type="button" className="pc-btn pc-btn-primary pc-btn-lg" onClick={() => openAuth('login')}>Sign in to Panocraft Cloud <ArrowRight size={16} /></button>
            <button type="button" className="pc-btn pc-btn-outline" onClick={() => openAuth('register')}>Create account</button>
          </div>
          <p className="pc-field-hint"><ShieldCheck size={14} /> Nothing is uploaded until you confirm the publish step.</p>
        </div>
      )}

      {!loading && user && phase === 'form' && (
        loadingExisting ? <div className="pc-inline-busy"><Spinner size={16} /> Loading linked cloud tour…</div> : (
          <form className="pc-cloud-form" onSubmit={(event) => void submit(event)}>
            {existing && (
              <Notice kind="info">
                Linked to cloud tour <strong>“{existing.title}”</strong> <span className="pc-code-inline">/t/{existing.slug}</span>. Saving here updates that tour — it will not create a duplicate.
              </Notice>
            )}
            {error && <Notice kind="error">{error}</Notice>}
            <div className="pc-cloud-form-grid">
              <div className="pc-cloud-form-main">
                <label className="pc-field"><span>Tour title</span><input className="pc-input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Lakeside Glass Pavilion" required /></label>
                <label className="pc-field"><span>Description <small>optional</small></span><textarea className="pc-input pc-textarea" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} placeholder="Tell visitors what they will discover…" /></label>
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
                <label className="pc-field"><span>Tags <small>comma separated, optional</small></span><input className="pc-input" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="architecture, museum, interior" /></label>
                <div className="pc-check-list">
                  <label className="pc-check">
                    <input type="checkbox" checked={publishNow} onChange={(event) => setPublishNow(event.target.checked)} />
                    <span><strong>{wasPublished ? 'Keep tour published' : 'Publish hosted viewer immediately'}</strong><small>{wasPublished ? 'The tour is already live; leave this on to keep it live after updating.' : 'Off saves a draft you can publish later from the dashboard.'}</small></span>
                  </label>
                  <label className="pc-check">
                    <input type="checkbox" checked={autoRotate} onChange={(event) => setAutoRotate(event.target.checked)} />
                    <span><strong>Auto-rotate when the tour opens</strong><small>Gentle camera drift until the visitor interacts.</small></span>
                  </label>
                </div>
                <p className="pc-field-hint"><ShieldCheck size={14} /> Only the scenes, hotspots and details above are uploaded. Existing cloud tours are updated in place.</p>
              </div>

              <aside className="pc-cloud-preflight">
                <h3>Scene preflight <span className="pc-count-pill">{project.scenes.length}</span></h3>
                {project.scenes.length === 0 ? (
                  <p className="pc-muted">No scenes yet. Import panoramas in Studio first.</p>
                ) : (
                  <ul className="pc-preflight-list">
                    {issues.map(({ scene, issue }, index) => (
                      <li key={scene.id} className={issue ? 'has-issue' : 'is-ready'}>
                        <span className="pc-preflight-thumb"><img src={scene.imageUrl} alt="" /></span>
                        <span className="pc-preflight-text">
                          <strong>{index + 1}. {scene.name}</strong>
                          <small>{scene.width} × {scene.height} · {scene.hotspots.length} hotspot{scene.hotspots.length === 1 ? '' : 's'}</small>
                          {issue && <em><TriangleAlert size={12} /> {issue}</em>}
                        </span>
                        {!issue && <CheckCircle2 size={16} className="pc-preflight-ok" />}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="pc-preflight-foot">
                  {blocked.length > 0
                    ? <Notice kind="warn">{blocked.length} scene{blocked.length === 1 ? '' : 's'} not ready. Cloud tours require 2:1 equirectangular panoramas at least 1024 px wide.</Notice>
                    : project.scenes.length > 0 ? <span className="pc-ready-note"><CheckCircle2 size={14} /> All scenes pass panorama preflight.</span> : null}
                  {existing && <span className="pc-muted">Updating “{existing.title}” · {categoryLabel(existing.category)}</span>}
                </div>
              </aside>
            </div>
            <div className="pc-dialog-actions">
              <button type="button" className="pc-btn pc-btn-ghost" onClick={closeSafely}>Cancel</button>
              <button type="submit" className="pc-btn pc-btn-primary" disabled={!project.scenes.length || blocked.length > 0}>
                {existing ? <CloudUpload size={16} /> : <Rocket size={16} />}
                {existing
                  ? (publishNow && existing.status !== 'published' ? 'Update & publish' : 'Update cloud tour')
                  : (publishNow ? 'Upload & publish' : 'Upload as draft')}
              </button>
            </div>
          </form>
        )
      )}

      {phase === 'publishing' && (
        <div className="pc-publishing" role="status" aria-live="polite">
          <span className="pc-publishing-icon"><CloudUpload size={28} /></span>
          <h3>{statusText || 'Working on it…'}</h3>
          <p>Keep this tab open while scenes upload. Large panoramas can take a moment.</p>
          <div className="pc-progress" aria-hidden="true"><span style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }} /></div>
          <span className="pc-publishing-count">{progress.done} of {progress.total} scenes prepared</span>
        </div>
      )}

      {phase === 'done' && result && (
        <div className="pc-cloud-success">
          <div className="pc-cloud-success-head">
            <span className="pc-publishing-icon success"><CheckCircle2 size={28} /></span>
            <div>
              <h3>{result.status === 'published' ? '“' + result.title + '” is published' : '“' + result.title + '” is saved as a draft'}</h3>
              <p>
                {result.status === 'published'
                  ? result.visibility === 'public' && !result.hasPassword
                    ? 'It is live on its own page, embeddable anywhere, and listed in Explore.'
                    : result.visibility === 'unlisted'
                      ? 'It is live on its own page and embeddable anywhere. Unlisted tours are not shown in Explore.'
                      : result.visibility === 'private'
                        ? 'It is saved as published but private — only you can open it. Set visibility to Unlisted or Public in the dashboard to share.'
                        : 'It is live. Visitors will be asked for the password before the tour loads.'
                  : 'Turn on “Publish hosted viewer immediately” the next time you update, or publish it from the cloud dashboard.'}
              </p>
            </div>
          </div>
          {result.status === 'published' && result.visibility !== 'private' ? (
            <>
              <div className="pc-share-block">
                <label className="pc-field-label">Hosted viewer link</label>
                <div className="pc-copy-row">
                  <input className="pc-input" readOnly value={viewerUrl(result.slug)} onFocus={(event) => event.target.select()} aria-label="Hosted viewer link" />
                  <CopyButton text={viewerUrl(result.slug)} label="Copy link" />
                  <a className="pc-icon-btn pc-icon-btn-bordered" href={viewerUrl(result.slug)} target="_blank" rel="noreferrer noopener" title="Open hosted viewer" aria-label="Open hosted viewer"><ExternalLink size={16} /></a>
                </div>
              </div>
              <div className="pc-share-block">
                <label className="pc-field-label">Embed on your website</label>
                <textarea className="pc-input pc-textarea pc-code" readOnly rows={3} value={iframeSnippet(result.slug, result.title)} onFocus={(event) => event.target.select()} aria-label="Embed code" />
                <div className="pc-share-embed-actions">
                  <CopyButton text={iframeSnippet(result.slug, result.title)} label="Copy embed code" className="pc-btn pc-btn-primary pc-btn-sm" />
                  <a className="pc-btn pc-btn-outline pc-btn-sm" href={viewerUrl(result.slug, true)} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} /> Preview embed</a>
                </div>
              </div>
              {result.hasPassword && <Notice kind="info"><Lock size={14} /> This tour has a password. Visitors will be asked for it before the tour opens.</Notice>}
            </>
          ) : (
            <Notice kind="info">
              {result.status === 'published'
                ? 'Private tours are reachable only by you. Change visibility to Unlisted or Public from the dashboard to share.'
                : 'This cloud tour is a draft. Publish it from the dashboard whenever you are ready.'}
            </Notice>
          )}
          <div className="pc-dialog-actions pc-dialog-actions-split">
            <button type="button" className="pc-btn pc-btn-ghost" onClick={closeSafely}>Keep editing</button>
            <div className="pc-dialog-actions-right">
              <a className="pc-btn pc-btn-outline" href="#/tours" onClick={closeSafely}><Globe2 size={15} /> Cloud dashboard</a>
              {shareable && <a className="pc-btn pc-btn-primary" href={viewerUrl(result.slug)} target="_blank" rel="noreferrer noopener"><ExternalLink size={15} /> Open hosted tour</a>}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
