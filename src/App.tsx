import { lazy, Suspense, useEffect } from 'react';
import { AuthProvider } from './platform/auth';
import { useHashRoute, type RouteInfo } from './lib/router';
import { LandingPage } from './platform/pages/LandingPage';
import { ExplorePage } from './platform/pages/ExplorePage';
import { ToursPage } from './platform/pages/ToursPage';
import { PublisherPage } from './platform/pages/PublisherPage';
import { AdminPage } from './platform/pages/AdminPage';
import { SiteLayout } from './platform/SiteLayout';

const StudioApp = lazy(() => import('./studio/StudioApp'));

const PAGE_TITLES: Record<string, string> = {
  '/': 'Panocraft — Create. Connect. Explore. Publish.',
  '/explore': 'Explore 360° tours — Panocraft',
  '/tours': 'Cloud dashboard — Panocraft',
  '/publisher': 'Street View Publisher — Panocraft',
  '/admin': 'Admin — Panocraft',
  '/studio': 'Panocraft Studio — 360° Tour Editor',
};

function NotFoundPage({ route }: { route: RouteInfo }) {
  useEffect(() => { document.title = 'Page not found — Panocraft'; }, []);
  return (
    <SiteLayout active="home">
      <section className="pc-page-hero">
        <div className="pc-container">
          <span className="pc-eyebrow light">404</span>
          <h1>That page is off the map</h1>
          <p>We could not find <code className="pc-code-inline">{route.path}</code>. Try Explore, the Cloud dashboard, or open Studio to keep creating.</p>
          <div className="pc-hero-cta">
            <a className="pc-btn pc-btn-primary" href="#/">Back home</a>
            <a className="pc-btn pc-btn-ghost-light" href="#/explore">Explore tours</a>
            <a className="pc-btn pc-btn-ghost-light" href="#/studio">Open Studio</a>
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}

function StudioFallback() {
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#f5f6f3', color: '#3b5d50', fontFamily: "Manrope, system-ui, sans-serif", fontWeight: 600 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 18, height: 18, borderRadius: '50%', border: '2px solid #0f8f83', borderTopColor: 'transparent', animation: 'pcSpin 0.9s linear infinite', display: 'inline-block' }} />
        Opening Studio…
      </div>
    </div>
  );
}

function RoutedApp() {
  const route = useHashRoute();

  useEffect(() => {
    const title = PAGE_TITLES[route.path];
    if (title && route.path !== '/studio') document.title = title;
    if (route.path !== '/studio') window.scrollTo({ top: 0 });
  }, [route.path]);

  if (route.path === '/studio') {
    return (
      <Suspense fallback={<StudioFallback />}>
        <StudioApp />
      </Suspense>
    );
  }

  if (route.path === '/') return <LandingPage />;
  if (route.path === '/explore') return <ExplorePage route={route} />;
  if (route.path === '/tours') return <ToursPage />;
  if (route.path === '/publisher') return <PublisherPage />;
  if (route.path === '/admin') return <AdminPage />;
  return <NotFoundPage route={route} />;
}

export default function App() {
  return (
    <AuthProvider>
      <RoutedApp />
    </AuthProvider>
  );
}
