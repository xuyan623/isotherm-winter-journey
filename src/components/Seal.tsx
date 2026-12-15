import type { CSSProperties } from 'react';
import { joinClassNames } from '../lib/format';
import styles from './Seal.module.css';

export interface SealProps {
  char: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  tone?: 'accent' | 'cinnabar' | 'ink' | 'outline';
  plain?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** A single-character winter seal. Decorative by default; pair it with the destination name in DOM. */
export function Seal({ char, size = 'md', tone = 'accent', plain = false, className, style }: SealProps) {
  return (
    <span
      className={joinClassNames(styles.seal, styles[size], styles[tone], plain && styles.plain, className)}
      style={style}
      aria-hidden="true"
    >
      <span>{char}</span>
    </span>
  );
}
