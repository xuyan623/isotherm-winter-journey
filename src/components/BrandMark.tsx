import { joinClassNames } from '../lib/format';
import styles from './BrandMark.module.css';

export interface BrandMarkProps {
  compact?: boolean;
  className?: string;
}

/** Wordmark and isotherm glyph. The glyph is a tiny drawn temperature line, not an icon-library icon. */
export function BrandMark({ compact = false, className }: BrandMarkProps) {
  return (
    <span className={joinClassNames(styles.brand, compact && styles.compact, className)}>
      <svg className={styles.glyph} viewBox="0 0 36 36" aria-hidden="true" focusable="false">
        <circle cx="18" cy="18" r="16.25" fill="none" stroke="currentColor" strokeOpacity=".32" />
        <path d="M4.8 19.6c4.6-5.6 7.2-6 11.2-2.1 4.1 4 7.2 2 14.6-4.5" fill="none" stroke="url(#brand-line)" strokeWidth="2.1" strokeLinecap="round" />
        <circle cx="12.2" cy="19" r="2.25" fill="currentColor" />
        <circle cx="23.4" cy="15.7" r="1.5" fill="#ff6b3d" />
        <defs>
          <linearGradient id="brand-line" x1="5" y1="18" x2="31" y2="18" gradientUnits="userSpaceOnUse">
            <stop stopColor="#b8f1ec" />
            <stop offset=".52" stopColor="#ffd27a" />
            <stop offset="1" stopColor="#ff6b3d" />
          </linearGradient>
        </defs>
      </svg>
      <span className={styles.word}>等温线</span>
      {!compact ? <span className={styles.latin}>ISOTHERM</span> : null}
    </span>
  );
}
