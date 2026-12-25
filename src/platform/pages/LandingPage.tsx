import { useEffect, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, Boxes, Compass, Globe2, ImagePlus, Layers3, Link2, LockKeyhole,
  MapPinned, MousePointerClick, Rocket, Share2, ShieldCheck, Smartphone, Sparkles, UploadCloud, Wand2,
} from 'lucide-react';
import { api, type ExploreItem } from '../../lib/api';
import { SiteLayout } from '../SiteLayout';
import { ExploreCard, ExploreCardSkeleton } from '../TourCard';

const VERBS = [
  { key: 'create', word: 'Create', icon: Wand2, copy: 'Drop in 2:1 panoramas, arrange scenes and place hotspots with a live preview. Everything is editable offline.' },
  { key: 'connect', word: 'Connect', icon: Link2, copy: 'Link rooms, streets and floors into one seamless walkthrough. Visitors move by tapping markers — no learning curve.' },
  { key: 'explore', word: 'Explore', icon: Compass, copy: 'Publish to the Panocraft gallery and let anyone browse public tours from a fast, full-screen 360° viewer.' },
  { key: 'publish', word: 'Publish', icon: Rocket, copy: 'Share a hosted link, embed on any site, protect with a password — or send connected photos to Google Maps.' },
];

const STEPS = [
  { n: '01', icon: ImagePlus, title: 'Import your panoramas', copy: 'Pick JPG, PNG or WebP equirectangular photos. Panocraft checks dimensions and flags anything that is not close to 2:1 before you publish.' },
  { n: '02', icon: MousePointerClick, title: 'Compose the walkthrough', copy: 'Set a start scene, add navigation hotspots and fine-tune their look. Undo, redo and autosave have your back.' },
  { n: '03', icon: Share2, title: 'Publish and share', copy: 'Send the tour to Panocraft Cloud for a hosted page and embed code, or export a self-contained tour ZIP that runs anywhere.' },
];

export function LandingPage() {
  const [preview, setPreview] = useState<ExploreItem[] | null>(null);
  const [previewState, setPreviewState] = useState<'loading' | 'ready' | 'empty' | 'offline'>('loading');

  useEffect(() => {
    let cancelled = false;
    document.title = 'Panocraft — Create. Connect. Explore. Publish.';
    api.explore.tours({ sort: 'featured', limit: 3 })
      .then((result) => {
        if (cancelled) return;
        setPreview(result.items);
        setPreviewState(result.items.length ? 'ready' : 'empty');
      })
      .catch(() => {
        if (cancelled) return;
        setPreview([]);
        setPreviewState('offline');
      });
    return () => { cancelled = true; };
  }, []);

  return (
    <SiteLayout active="home">
      {/* Hero */}
      <section className="pc-hero">
        <div className="pc-hero-bg" aria-hidden="true">
          <span className="pc-orb pc-orb-a" />
          <span className="pc-orb pc-orb-b" />
          <span className="pc-grid" />
        </div>
        <div className="pc-container pc-hero-grid">
          <div className="pc-hero-copy">
            <span className="pc-pill"><Sparkles size={14} /> Create. Connect. Explore. Publish.</span>
            <h1>Turn 360° photos into <span className="pc-grad">places people can explore.</span></h1>
            <p className="pc-hero-lede">
              Panocraft is a local-first 360° tour studio with cloud hosting, embeds and a modern Street View Publisher.
              Craft a walkthrough on your device, then share it with a link or publish it to Google Maps.
            </p>
            <div className="pc-hero-cta">
              <a className="pc-btn pc-btn-primary pc-btn-lg" href="#/studio">Start creating — free <ArrowRight size={17} /></a>
              <a className="pc-btn pc-btn-outline pc-btn-lg" href="#/explore"><Compass size={17} /> Explore tours</a>
            </div>
            <div className="pc-hero-trust">
              <span><ShieldCheck size={15} /> No account needed to edit</span>
              <span><Smartphone size={15} /> Works on phones and tablets</span>
              <span><Boxes size={15} /> Open-source stack</span>
            </div>
          </div>

          <div className="pc-hero-visual" aria-hidden="true">
            <div className="pc-viewer-mock">
              <div className="pc-viewer-scene">
                <span className="pc-scene-sun" />
                <span className="pc-scene-hill hill-one" />
                <span className="pc-scene-hill hill-two" />
                <span className="pc-scene-glass" />
                <span className="pc-scene-floor" />
                <div className="pc-mock-top">
                  <span className="pc-mock-brand"><span className="pc-mock-dot" /> Panocraft</span>
                  <span className="pc-mock-title">Lakeside Glass Pavilion</span>
                  <span className="pc-mock-chip">6 scenes</span>
                </div>
                <div className="pc-mock-hotspot hotspot-main"><span className="pc-mock-pin"><ArrowRight size={16} /></span><span className="pc-mock-label">Enter the glass hall</span></div>
                <div className="pc-mock-hotspot hotspot-side"><span className="pc-mock-pin small"><ArrowRight size={13} /></span><span className="pc-mock-label">Garden terrace</span></div>
                <div className="pc-mock-bottom">
                  <span><MousePointerClick size={13} /> Drag to look around</span>
                  <span>Scroll to zoom</span>
                </div>
                <span className="pc-mock-compass"><Compass size={18} /></span>
              </div>
            </div>
            <div className="pc-float-card float-hosted">
              <span className="pc-float-icon"><Globe2 size={17} /></span>
              <div><strong>Hosted &amp; embedded</strong><small>panocraft.link/t/your-tour</small></div>
            </div>
            <div className="pc-float-card float-password">
              <span className="pc-float-icon amber"><LockKeyhole size={16} /></span>
              <div><strong>Password protected</strong><small>Share privately when you need</small></div>
            </div>
            <div className="pc-float-card float-angles">
              <span className="pc-float-dot" /><span>2:1 preflight passed</span>
            </div>
          </div>
        </div>
        <div className="pc-container">
          <div className="pc-hero-strip">
            <div><strong>Local-first</strong><span>Edit offline in your browser</span></div>
            <div><strong>Cloud when you want</strong><span>Publish links, embeds &amp; Explore</span></div>
            <div><strong>Google Maps ready</strong><span>Street View Publisher in active build</span></div>
            <div><strong>No lock-in</strong><span>Backup files and portable tour ZIPs</span></div>
          </div>
        </div>
      </section>

      {/* Four verbs */}
      <section className="pc-section pc-section-verbs">
        <div className="pc-container">
          <div className="pc-section-head">
            <span className="pc-eyebrow">The whole workflow</span>
            <h2>Four verbs. One craft.</h2>
            <p>From the first panorama to a public link, Panocraft keeps every step in one calm workspace.</p>
          </div>
          <div className="pc-verbs-grid">
            {VERBS.map((verb, index) => (
              <article className="pc-verb-card" key={verb.key}>
                <div className="pc-verb-top">
                  <span className="pc-verb-icon"><verb.icon size={20} /></span>
                  <span className="pc-verb-index">0{index + 1}</span>
                </div>
                <h3>{verb.word}</h3>
                <p>{verb.copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Product pillars */}
      <section className="pc-section pc-section-pillars">
        <div className="pc-container">
          <div className="pc-section-head">
            <span className="pc-eyebrow">The platform</span>
            <h2>Everything from import to launch</h2>
            <p>Three pieces that work together — and each one earns its place.</p>
          </div>
          <div className="pc-pillar-grid">
            <article className="pc-pillar pc-pillar-studio">
              <div className="pc-pillar-art art-studio" aria-hidden="true">
                <span className="art-panel left"><span /><span /><span /></span>
                <span className="art-scene"><Wand2 size={30} /></span>
                <span className="art-panel right"><span /><span /></span>
              </div>
              <div className="pc-pillar-body">
                <div className="pc-pillar-title"><h3>Tour Studio</h3><span className="pc-chip pc-chip-green">Available now</span></div>
                <p>A focused editor for multi-scene 360° tours. Import panoramas, drag-reorder scenes, place navigation hotspots and preview the walkthrough instantly.</p>
                <ul className="pc-tick-list">
                  <li>Undo / redo, autosave to IndexedDB</li>
                  <li>Backup files &amp; standalone tour ZIP export</li>
                  <li>Responsive layout with touch-friendly inspector</li>
                </ul>
                <a className="pc-text-link" href="#/studio">Open Studio <ArrowRight size={15} /></a>
              </div>
            </article>

            <article className="pc-pillar pc-pillar-cloud">
              <div className="pc-pillar-art art-cloud" aria-hidden="true">
                <span className="art-globe"><Globe2 size={34} /></span>
                <span className="art-url">/t/lakeside-glass-pavilion</span>
                <span className="art-badge"><LockKeyhole size={13} /> Private link</span>
              </div>
              <div className="pc-pillar-body">
                <div className="pc-pillar-title"><h3>Panocraft Cloud</h3><span className="pc-chip pc-chip-green">Available now</span></div>
                <p>Publish a tour from Studio and get a hosted viewer page plus an embed code. Control visibility, passwords and see how many people explored it.</p>
                <ul className="pc-tick-list">
                  <li>Hosted pages, responsive embeds, public Explore</li>
                  <li>Private, unlisted or password-protected access</li>
                  <li>View counts, 30-day chart and referrers</li>
                </ul>
                <a className="pc-text-link" href="#/tours">Open cloud dashboard <ArrowRight size={15} /></a>
              </div>
            </article>

            <article className="pc-pillar pc-pillar-publisher">
              <div className="pc-pillar-art art-publisher" aria-hidden="true">
                <span className="art-map"><MapPinned size={30} /></span>
                <span className="art-route route-a" /><span className="art-route route-b" />
                <span className="art-pin pin-a">1</span><span className="art-pin pin-b">2</span><span className="art-pin pin-c">3</span>
              </div>
              <div className="pc-pillar-body">
                <div className="pc-pillar-title"><h3>Street View Publisher</h3><span className="pc-chip pc-chip-amber">Next milestone</span></div>
                <p>A dedicated workspace for connected 360° photos. Place each shot on a map, set heading and links, preview the walk, then publish to Google Street View with your own account.</p>
                <ul className="pc-tick-list">
                  <li>EXIF GPS &amp; heading detection, map placement</li>
                  <li>Walkthrough preview with connected photos</li>
                  <li>Simple Google Maps publishing &amp; status tracking</li>
                </ul>
                <a className="pc-text-link" href="#/publisher">See what&rsquo;s coming <ArrowRight size={15} /></a>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="pc-section pc-section-steps">
        <div className="pc-container pc-steps-wrap">
          <div className="pc-steps-copy">
            <span className="pc-eyebrow">How it works</span>
            <h2>From raw panoramas to a tour in minutes</h2>
            <p>No timeline, no render queue. Everything updates live while you edit, and your originals never leave your device unless you publish them.</p>
            <a className="pc-btn pc-btn-primary" href="#/studio">Start your first tour <ArrowRight size={16} /></a>
          </div>
          <ol className="pc-steps">
            {STEPS.map((step) => (
              <li key={step.n}>
                <span className="pc-step-n">{step.n}</span>
                <span className="pc-step-icon"><step.icon size={19} /></span>
                <div><h3>{step.title}</h3><p>{step.copy}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Live from Explore */}
      <section className="pc-section pc-section-live">
        <div className="pc-container">
          <div className="pc-section-head pc-section-head-row">
            <div>
              <span className="pc-eyebrow">Explore</span>
              <h2>Fresh from the community gallery</h2>
              <p>Published public tours appear here automatically — searchable by category and sorted by what people are exploring.</p>
            </div>
            <a className="pc-btn pc-btn-outline" href="#/explore">Browse all tours <ArrowUpRight size={16} /></a>
          </div>
          {previewState === 'loading' && (
            <div className="pc-tour-grid">{Array.from({ length: 3 }).map((_, index) => <ExploreCardSkeleton key={index} />)}</div>
          )}
          {previewState === 'ready' && preview && (
            <div className="pc-tour-grid">{preview.map((item, index) => <ExploreCard key={item.id} item={item} index={index} />)}</div>
          )}
          {(previewState === 'offline' || previewState === 'empty') && (
            <div className="pc-gallery-fallback">
              <span className="pc-gallery-fallback-icon"><UploadCloud size={26} /></span>
              <div>
                <h3>{previewState === 'offline' ? 'The cloud gallery is not connected' : 'No public tours yet'}</h3>
                <p>
                  {previewState === 'offline'
                    ? 'This is the static preview of Panocraft. Start the Panocraft server locally (or point the app at a hosted API) to see published tours here. Studio editing works right now without a server.'
                    : 'Be the first: create a tour in Studio, publish it to Panocraft Cloud with public visibility, and it will show up in Explore.'}
                </p>
                <div className="pc-gallery-fallback-actions">
                  <a className="pc-btn pc-btn-primary" href="#/studio">Create in Studio <ArrowRight size={15} /></a>
                  <a className="pc-btn pc-btn-outline" href="#/explore">About Explore</a>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Differentiators */}
      <section className="pc-section pc-section-better">
        <div className="pc-container">
          <div className="pc-section-head">
            <span className="pc-eyebrow">Why Panocraft</span>
            <h2>Crafted to be quick, private and yours</h2>
          </div>
          <div className="pc-feature-grid">
            <div className="pc-feature"><span className="pc-feature-icon"><ShieldCheck size={19} /></span><h3>Local-first by design</h3><p>Editing runs entirely in your browser. No upload, account or server round-trip is needed to import photos and build a tour.</p></div>
            <div className="pc-feature"><span className="pc-feature-icon"><Smartphone size={19} /></span><h3>Mobile-friendly editing</h3><p>Scenario-based panels, large touch targets and a bottom-sheet inspector keep the Studio usable on a phone and on tablets.</p></div>
            <div className="pc-feature"><span className="pc-feature-icon"><Layers3 size={19} /></span><h3>One tour, many destinations</h3><p>Host it on Panocraft Cloud, embed it on any website, export a portable ZIP — or publish the same photos to Street View.</p></div>
            <div className="pc-feature"><span className="pc-feature-icon"><Boxes size={19} /></span><h3>Open-source foundations</h3><p>Built on Pannellum, React, Vite, Express, SQLite, Leaflet and OpenStreetMap. Self-host the whole stack — your data stays under your control.</p></div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="pc-cta-band-wrap">
        <div className="pc-container">
          <div className="pc-cta-band">
            <div className="pc-cta-band-glow" aria-hidden="true" />
            <span className="pc-eyebrow light">Ready when you are</span>
            <h2>Your next 360° tour starts with one panorama.</h2>
            <p>Open Studio and build locally for free. Sign in only when you want a hosted link, an embed or Google Maps publishing.</p>
            <div className="pc-hero-cta">
              <a className="pc-btn pc-btn-primary pc-btn-lg" href="#/studio">Open Panocraft Studio <ArrowRight size={17} /></a>
              <a className="pc-btn pc-btn-ghost-light pc-btn-lg" href="#/tours">Cloud dashboard</a>
            </div>
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}
