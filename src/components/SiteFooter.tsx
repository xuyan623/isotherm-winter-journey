import { BrandMark } from './BrandMark';
import { Icon } from './Icon';
import styles from './SiteFooter.module.css';

export interface SiteFooterProps {
  onOpenSources: () => void;
  onNavigateTop: () => void;
}

/** Quiet closing colophon: one invitation, two actions and the necessary qualifications. */
export function SiteFooter({ onOpenSources, onNavigateTop }: SiteFooterProps) {
  return (
    <footer className={styles.footer} aria-labelledby="footer-title">
      <div className={styles.top}>
        <div className={styles.identity}>
          <BrandMark className={styles.brand} />
          <h2 id="footer-title" className={styles.tagline}>
            这个寒假，去 0℃ 的哪一边？
          </h2>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.action} onClick={onOpenSources} data-testid="open-sources">
            <Icon name="info" size={18} />
            <span>影像与数据来源</span>
          </button>
          <button type="button" className={styles.action} onClick={onNavigateTop}>
            <Icon name="arrow-up" size={18} />
            <span>回到开场</span>
          </button>
        </div>
      </div>
      <p className={styles.giant} aria-hidden="true">
        等温线
      </p>
      <div className={styles.colophon}>
        <span>14 个冬境 · 42 个影像时刻</span>
        <span>写意气候图 · 非实时天气 · 非标准地图 · 非报价</span>
        <span>ISOTHERM / WINTER IN CHINA</span>
      </div>
    </footer>
  );
}
