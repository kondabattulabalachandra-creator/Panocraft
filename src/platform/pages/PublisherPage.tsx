import { ArrowRight, Check, Compass, Layers3, MapPin, Rocket, Smartphone, UploadCloud } from 'lucide-react';
import { SiteLayout } from '../SiteLayout';

const STEPS = [
  { icon: UploadCloud, title: '1 · Add 360° photos', copy: 'Drop in full-sphere JPG, PNG or WebP photos. Panocraft checks the 2:1 shape, reads EXIF GPS and heading, and keeps everything locally in your browser.' },
  { icon: MapPin, title: '2 · Place on the map', copy: 'Pin every photo on a fast Leaflet + OpenStreetMap map, fine-tune heading with a compass dial, set the floor and link nearby shots into a walkable route.' },
  { icon: Compass, title: '3 · Preview the walk', copy: 'Step through connected photos in a live Pannellum preview to confirm the route reads naturally before anything is uploaded.' },
  { icon: Rocket, title: '4 · Publish to Google Maps', copy: 'Connect your own Google account, publish connected photos through the Street View Publish API, and manage published items from one clear list.' },
];

export function PublisherPage() {
  return (
    <SiteLayout active="publisher">
      <section className="pc-page-hero pc-publisher-hero">
        <div className="pc-container pc-publisher-hero-grid">
          <div>
            <span className="pc-pill amber"><Rocket size={14} /> Next milestone · in active build</span>
            <h1>Street View Publisher, <span className="pc-grad">without the busywork.</span></h1>
            <p>A focused workspace for taking 360° photos from your camera to Google Maps: map placement, heading, connections, preview and a simple publish step — designed mobile-first.</p>
            <div className="pc-hero-cta">
              <a className="pc-btn pc-btn-primary pc-btn-lg" href="#/studio">Open Studio meanwhile <ArrowRight size={16} /></a>
              <a className="pc-btn pc-btn-ghost-light pc-btn-lg" href="#/tours">Cloud dashboard</a>
            </div>
          </div>
          <div className="pc-publisher-teaser" aria-hidden="true">
            <div className="pc-teaser-map">
              <span className="pc-teaser-road road-1" /><span className="pc-teaser-road road-2" /><span className="pc-teaser-road road-3" />
              <span className="pc-teaser-pin pin-1">1</span><span className="pc-teaser-pin pin-2">2</span><span className="pc-teaser-pin pin-3">3</span>
              <svg viewBox="0 0 200 100" className="pc-teaser-path"><path d="M34 66 C 62 26, 92 86, 124 46 S 164 34, 176 58" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="7 7" strokeLinecap="round" /></svg>
            </div>
            <div className="pc-teaser-panel">
              <span className="pc-teaser-panel-title"><Layers3 size={15} /> Photo 2 · Heading 142°</span>
              <div className="pc-teaser-dial"><Compass size={26} /><span /></div>
              <div className="pc-teaser-fields"><span /><span /><span /></div>
            </div>
            <span className="pc-float-card float-teaser"><span className="pc-float-icon amber"><MapPin size={16} /></span><div><strong>Publish to Google Maps</strong><small>One guided flow, your own account</small></div></span>
          </div>
        </div>
      </section>

      <section className="pc-section">
        <div className="pc-container">
          <div className="pc-section-head">
            <span className="pc-eyebrow">The planned flow</span>
            <h2>Four steps from camera roll to Street View</h2>
            <p>This page is being replaced by the real Publisher workspace in the next milestone. Here is the workflow it will deliver.</p>
          </div>
          <div className="pc-publisher-steps">
            {STEPS.map((step) => (
              <article key={step.title} className="pc-publisher-step">
                <span className="pc-feature-icon"><step.icon size={20} /></span>
                <h3>{step.title}</h3>
                <p>{step.copy}</p>
              </article>
            ))}
          </div>
          <div className="pc-publisher-notes">
            <div>
              <h3>Already available today</h3>
              <ul className="pc-tick-list">
                <li>360° tour editor with hotspots, preview and local autosave</li>
                <li>Hosted viewer pages, embeds, passwords and Explore</li>
                <li>An early Google Street View tab inside Studio (your own OAuth client)</li>
              </ul>
            </div>
            <div>
              <h3>Planned for the Publisher milestone</h3>
              <ul className="pc-tick-list">
                <li>Local photo library with EXIF GPS &amp; heading detection</li>
                <li>Map placement, heading dial, floors and symmetric connections</li>
                <li>Google OAuth setup guide, batch progress and published-photo management</li>
                <li>Mobile layout: map + bottom-sheet inspector, large touch targets</li>
              </ul>
            </div>
          </div>
          <p className="pc-publisher-foot"><Smartphone size={15} /> Designed to work comfortably on a phone: import from the camera roll, place on the map with a thumb, check the preview, publish. <Check size={15} /> No Google secret keys are ever stored by Panocraft.</p>
        </div>
      </section>
    </SiteLayout>
  );
}
