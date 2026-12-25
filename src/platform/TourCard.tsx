import { ArrowUpRight, Eye, Images, MapPin } from 'lucide-react';
import { categoryLabel, formatNumber, resolveUrl, viewerUrl, type ExploreItem } from '../lib/api';

const FALLBACK_TONES = ['tone-teal', 'tone-amber', 'tone-violet', 'tone-rose'];

export function ExploreCard({ item, index = 0 }: { item: ExploreItem; index?: number }) {
  const cover = resolveUrl(item.coverUrl);
  const href = viewerUrl(item.slug);
  return (
    <article className="pc-tour-card">
      <a className="pc-tour-cover" href={href} target="_blank" rel="noreferrer noopener" aria-label={`Open ${item.title} in the 360° viewer`}>
        {cover ? (
          <img src={cover} alt="" loading="lazy" />
        ) : (
          <span className={`pc-tour-cover-fallback ${FALLBACK_TONES[index % FALLBACK_TONES.length]}`}><span>{item.title}</span></span>
        )}
        <span className="pc-tour-cover-shade" />
        <span className="pc-chip pc-tour-category">{categoryLabel(item.category)}</span>
        {item.featured && <span className="pc-chip pc-tour-featured">Featured</span>}
        <span className="pc-tour-open"><ArrowUpRight size={16} /> View 360°</span>
      </a>
      <div className="pc-tour-body">
        <h3><a href={href} target="_blank" rel="noreferrer noopener">{item.title}</a></h3>
        {item.description ? <p>{item.description}</p> : <p className="pc-muted">A 360° walkthrough on Panocraft.</p>}
        <div className="pc-tour-meta">
          <span><MapPin size={13} /> {item.ownerName}</span>
          <span><Images size={13} /> {item.sceneCount} scene{item.sceneCount === 1 ? '' : 's'}</span>
          <span><Eye size={13} /> {formatNumber(item.viewCount)}</span>
        </div>
      </div>
    </article>
  );
}

export function ExploreCardSkeleton() {
  return (
    <div className="pc-tour-card pc-skeleton-card" aria-hidden="true">
      <div className="pc-skeleton pc-skeleton-cover" />
      <div className="pc-tour-body">
        <div className="pc-skeleton pc-skeleton-line" style={{ width: '65%' }} />
        <div className="pc-skeleton pc-skeleton-line" style={{ width: '90%' }} />
        <div className="pc-skeleton pc-skeleton-line" style={{ width: '45%' }} />
      </div>
    </div>
  );
}
