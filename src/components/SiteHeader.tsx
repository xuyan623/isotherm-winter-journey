import { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark';
import { joinClassNames } from '../lib/format';
import styles from './SiteHeader.module.css';

export type NavSection = 'atlas' | 'gallery' | 'duel' | 'trip';
export type NavTarget = NavSection | 'top';

interface NavItem {
  id: NavSection;
  label: string;
  shortLabel: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: 'atlas', label: '寻冬', shortLabel: '寻冬' },
  { id: 'gallery', label: '冬境长卷', shortLabel: '长卷' },
  { id: 'duel', label: '冰火对决', shortLabel: '对决' },
  { id: 'trip', label: '登机牌', shortLabel: '登机牌' },
] as const;

export interface SiteHeaderProps {
  tripCount: number;
  onNavigate: (target: NavTarget) => void;
}

/** Fixed wordmark and chapter navigation, shared by every chapter. */
export function SiteHeader({ tripCount, onNavigate }: SiteHeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<NavSection>('atlas');

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 28);
      // Chapters below the fold are lazy-loaded, so read their live positions
      // on scroll rather than capturing a static element list at mount.
      const probe = window.innerHeight * 0.42;
      let current: NavSection = 'atlas';
      for (const item of NAV_ITEMS) {
        const section = document.getElementById(item.id);
        if (section && section.getBoundingClientRect().top <= probe) current = item.id;
      }
      setActive(current);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  const go = (target: NavTarget) => {
    if (target !== 'top') setActive(target);
    onNavigate(target);
  };

  return (
    <header className={joinClassNames(styles.header)} data-scrolled={scrolled ? 'true' : 'false'} data-testid="site-header">
      <button type="button" className={styles.brandButton} onClick={() => go('top')} aria-label="等温线 ISOTHERM，回到开场">
        <BrandMark />
      </button>
      <nav className={styles.nav} aria-label="章节导航">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={styles.navLink}
            data-active={active === item.id ? 'true' : 'false'}
            data-testid={`nav-${item.id}`}
            aria-current={active === item.id ? 'location' : undefined}
            onClick={() => go(item.id)}
          >
            <span className={styles.fullLabel}>{item.label}</span>
            <span className={styles.shortLabel}>{item.shortLabel}</span>
            {item.id === 'trip' ? (
              <span className={styles.badge} data-empty={tripCount === 0 ? 'true' : 'false'} aria-label={`${tripCount} 站`}>
                {tripCount}
              </span>
            ) : null}
          </button>
        ))}
      </nav>
    </header>
  );
}
