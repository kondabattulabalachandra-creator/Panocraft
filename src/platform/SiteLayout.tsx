import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, ExternalLink, LayoutDashboard, LogIn, Menu, X } from 'lucide-react';
import { PanocraftLogo } from './brand';
import { useAuth } from './auth';

export type NavKey = 'home' | 'explore' | 'studio' | 'publisher' | 'tours' | 'admin';

const GITHUB_URL = 'https://github.com/kondabattulabalachandra-creator/Panocraft';

export function SiteLayout({ active, children }: { active: NavKey; children: ReactNode }) {
  const { user, loading, openAuth } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.body.classList.add('pc-platform-body');
    return () => { document.body.classList.remove('pc-platform-body'); };
  }, []);

  useEffect(() => { setMenuOpen(false); }, [active]);

  const navLinks: { key: NavKey; href: string; label: string; badge?: string }[] = [
    { key: 'explore', href: '#/explore', label: 'Explore' },
    { key: 'studio', href: '#/studio', label: 'Studio' },
    { key: 'publisher', href: '#/publisher', label: 'Street View Publisher', badge: 'Soon' },
  ];

  return (
    <div className="pc-site">
      <header className="pc-header">
        <div className="pc-container pc-header-inner">
          <a className="pc-logo-link" href="#/" aria-label="Panocraft home">
            <PanocraftLogo />
          </a>
          <nav className="pc-nav" aria-label="Primary">
            {navLinks.map((link) => (
              <a key={link.key} href={link.href} className={`pc-nav-link${active === link.key ? ' active' : ''}`} aria-current={active === link.key ? 'page' : undefined}>
                {link.label}
                {link.badge && <span className="pc-nav-badge">{link.badge}</span>}
              </a>
            ))}
          </nav>
          <div className="pc-header-actions">
            {!loading && user ? (
              <a className="pc-user-chip" href="#/tours" title="Open your cloud dashboard">
                <span className="pc-avatar">{user.name.slice(0, 1).toUpperCase()}</span>
                <span className="pc-user-chip-name">{user.name.split(' ')[0]}</span>
                <LayoutDashboard size={15} />
              </a>
            ) : (
              <button type="button" className="pc-btn pc-btn-ghost pc-header-signin" onClick={() => openAuth('login')}>
                <LogIn size={15} /> Sign in
              </button>
            )}
            <a className="pc-btn pc-btn-primary" href="#/studio">
              Open Studio <ArrowRight size={15} />
            </a>
            <button type="button" className="pc-icon-btn pc-menu-toggle" aria-expanded={menuOpen} aria-label={menuOpen ? 'Close menu' : 'Open menu'} onClick={() => setMenuOpen((value) => !value)}>
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="pc-mobile-menu">
            {navLinks.map((link) => (
              <a key={link.key} href={link.href} className={active === link.key ? 'active' : ''} onClick={() => setMenuOpen(false)}>
                {link.label}{link.badge && <span className="pc-nav-badge">{link.badge}</span>}
              </a>
            ))}
            <a href="#/tours" className={active === 'tours' ? 'active' : ''} onClick={() => setMenuOpen(false)}>Cloud dashboard</a>
            {active === 'explore' ? null : <a href="#/explore" onClick={() => setMenuOpen(false)}>Explore gallery</a>}
            {user ? (
              <a href="#/tours" className="pc-mobile-menu-cta" onClick={() => setMenuOpen(false)}>My dashboard · {user.name.split(' ')[0]}</a>
            ) : (
              <button type="button" className="pc-mobile-menu-cta" onClick={() => { setMenuOpen(false); openAuth('login'); }}>Sign in to Panocraft Cloud</button>
            )}
          </div>
        )}
      </header>

      <main className="pc-main">{children}</main>

      <footer className="pc-footer">
        <div className="pc-container pc-footer-grid">
          <div className="pc-footer-brand">
            <PanocraftLogo tone="light" />
            <p>Create immersive 360° tours, host them anywhere, and publish to the places your audience already explores.</p>
            <p className="pc-footer-tagline">Create. Connect. Explore. Publish.</p>
          </div>
          <div className="pc-footer-col">
            <h4>Product</h4>
            <a href="#/studio">Tour Studio</a>
            <a href="#/publisher">Street View Publisher</a>
            <a href="#/explore">Explore gallery</a>
            <a href="#/tours">Cloud dashboard</a>
          </div>
          <div className="pc-footer-col">
            <h4>Platform</h4>
            <a href="#/studio">Local-first editor</a>
            <a href="#/">Hosted viewer &amp; embeds</a>
            <a href="#/">Password-protected tours</a>
            <span className="pc-footer-soon">Mobile editing — rolling out</span>
          </div>
          <div className="pc-footer-col">
            <h4>Open source stack</h4>
            <span>React · Vite · Pannellum</span>
            <span>Express · SQLite · Zod</span>
            <span>Leaflet · OpenStreetMap</span>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer noopener">GitHub repository <ExternalLink size={12} /></a>
          </div>
        </div>
        <div className="pc-container pc-footer-bottom">
          <span>© {new Date().getFullYear()} Panocraft. Built with open web technology.</span>
          <span>Your panoramas stay on your device until you choose to publish.</span>
        </div>
      </footer>
    </div>
  );
}
