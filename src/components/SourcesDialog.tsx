import { useEffect, useRef } from 'react';
import { MOMENTS, MOMENT_LABEL, SITE_NOTES } from '../data/taxonomy';
import { getPhoto } from '../lib/media';
import type { Destination, MediaEntry } from '../types/domain';
import { Icon } from './Icon';
import { Seal } from './Seal';
import styles from './SourcesDialog.module.css';

export interface SourcesDialogProps {
  destinations: Destination[];
  media: Record<string, MediaEntry>;
  onClose: () => void;
}

const NOTES: { term: string; detail: string }[] = [
  { term: '气候参考', detail: SITE_NOTES.weather },
  { term: '预算估算', detail: SITE_NOTES.budget },
  { term: '编辑倾向', detail: SITE_NOTES.scores },
  { term: '底图边界', detail: SITE_NOTES.map },
  { term: '影像处理', detail: SITE_NOTES.photos },
  { term: '服务范围', detail: SITE_NOTES.noBooking },
];

/** Tabular archive sheet for photo credits, climate references and estimation notes. */
export function SourcesDialog({ destinations, media, onClose }: SourcesDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    const wasLocked = document.body.classList.contains('is-locked');
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('is-locked');
    return () => {
      if (dialog.open) dialog.close();
      if (!wasLocked) document.body.classList.remove('is-locked');
      // Unmounting the native dialog can leave focus on <body>; return it to
      // the button that opened this archive sheet once the DOM has settled.
      const opener = openerRef.current;
      if (opener?.isConnected) window.requestAnimationFrame(() => opener.focus({ preventScroll: true }));
    };
  }, []);

  const creditCount = Object.keys(media).length;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="sources-title"
      data-testid="sources-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.sheet}>
        <header className={styles.header}>
          <div>
            <p className={styles.kicker}>档案 · COLOPHON</p>
            <h2 id="sources-title" className={styles.title}>影像与数据来源</h2>
          </div>
          <button type="button" className={styles.closeButton} onClick={onClose} aria-label="关闭来源说明">
            <Icon name="close" size={22} />
          </button>
        </header>

        <div className={styles.body}>
          <section aria-labelledby="sources-method">
            <h3 id="sources-method" className={styles.sectionTitle}>数字怎样得来</h3>
            <dl className={styles.notes}>
              {NOTES.map((note) => (
                <div className={styles.noteRow} key={note.term}>
                  <dt>{note.term}</dt>
                  <dd>{note.detail}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="sources-climate">
            <h3 id="sources-climate" className={styles.sectionTitle}>温区参考依据</h3>
            <ul className={styles.climateList}>
              {destinations.map((destination) => (
                <li key={destination.id}>
                  <strong>{destination.name}</strong>
                  <span>{destination.climateSource}</span>
                </li>
              ))}
            </ul>
            <p className={styles.footnote}>逐项链接、查阅日期与口径说明见项目内 docs/content-sources.md。</p>
          </section>

          <section aria-labelledby="sources-photos">
            <div className={styles.sectionHead}>
              <h3 id="sources-photos" className={styles.sectionTitle}>影像来源</h3>
              <span className={styles.count}>{creditCount} 张</span>
            </div>
            <div className={styles.creditGroups}>
              {destinations.map((destination) => {
                const entries = MOMENTS.map((moment) => getPhoto(media, destination.id, moment.key)).filter(
                  (entry): entry is MediaEntry => Boolean(entry),
                );
                return (
                  <details key={destination.id} className={styles.creditGroup} data-accent={destination.accent}>
                    <summary>
                      <Seal char={destination.seal} size="sm" />
                      <span className={styles.groupName}>{destination.name}</span>
                      <span className={styles.groupCount}>{entries.length} 张</span>
                    </summary>
                    {entries.length ? (
                      <ul className={styles.creditList}>
                        {entries.map((entry) => (
                          <li key={entry.key} className={styles.creditRow}>
                            <span
                              className={styles.thumb}
                              role="img"
                              aria-label={entry.alt}
                              style={{
                                backgroundColor: entry.color,
                                backgroundImage: entry.lqip ? `url(${entry.lqip})` : undefined,
                              }}
                            />
                            <div className={styles.creditText}>
                              <p className={styles.creditTitle}>
                                <span>{MOMENT_LABEL[entry.moment]}</span>
                                {entry.alt}
                              </p>
                              <p className={styles.creditMeta}>
                                <span>{entry.credit.author}</span>
                                {entry.credit.licenseUrl ? (
                                  <a href={entry.credit.licenseUrl} target="_blank" rel="noreferrer noopener">
                                    {entry.credit.license}
                                  </a>
                                ) : (
                                  <span>{entry.credit.license}</span>
                                )}
                                <a href={entry.credit.sourceUrl} target="_blank" rel="noreferrer noopener">
                                  原始来源 ↗
                                </a>
                              </p>
                              {entry.credit.title ? <p className={styles.creditWork}>{entry.credit.title}</p> : null}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className={styles.footnote}>影像清单生成中。</p>
                    )}
                  </details>
                );
              })}
            </div>
            {creditCount === 0 ? <p className={styles.footnote}>影像清单生成中。</p> : null}
          </section>

          <section aria-labelledby="sources-other">
            <h3 id="sources-other" className={styles.sectionTitle}>字体与制作</h3>
            <p className={styles.smallPrint}>
              思源宋体 Noto Serif SC 与思源黑体 Noto Sans SC 通过 Fontsource 自托管，SIL Open Font License 1.1。
              原创界面、等温场着色器、粒子与登机牌票面均为本项目代码生成。
            </p>
          </section>
        </div>
      </div>
    </dialog>
  );
}
