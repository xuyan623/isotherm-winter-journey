import type { ReactNode, SVGProps } from 'react';
import type { IconName } from '../types/domain';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  /** Rendered pixel size; the SVG uses a 24 × 24 viewBox. */
  size?: number | string;
  strokeWidth?: number;
  /** When provided, exposes the icon as an image with an accessible name. */
  title?: string;
}

const paths: Record<IconName, ReactNode> = {
  /* Experience glyphs */
  snow: (
    <>
      <path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8" />
      <path d="m9.3 4.4 2.7 2 2.7-2M9.3 19.6l2.7-2 2.7 2M4.3 10.2l3.2.6-.7-3.1M19.7 13.8l-3.2-.6.7 3.1M4.3 13.8l3.2-.6-.7 3.1M19.7 10.2l-3.2.6.7-3.1" />
    </>
  ),
  ice: <path d="m12 2.8 7.8 5.6-3 9.7H7.2l-3-9.7L12 2.8Zm0 0v18.1M4.9 8.6 12 12l7.1-3.4M7.2 18.1l4.8-6.1 4.8 6.1" />,
  mountain: (
    <>
      <path d="m2.5 19.5 7-12.5 4 6.8 2.2-3.6 5.8 9.3h-19Z" />
      <path d="m9.5 7 2.5 3.2 1.7-1.3M15.2 12.2l1.4 1.8 1.9-1.1" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4.1" />
      <path d="M12 2.3v2.5M12 19.2v2.5M2.3 12h2.5M19.2 12h2.5M5.1 5.1l1.8 1.8M17.1 17.1l1.8 1.8M18.9 5.1l-1.8 1.8M6.9 17.1l-1.8 1.8" />
    </>
  ),
  sea: <path d="M2.5 8.5c2.2-2.3 4.3-2.3 6.5 0s4.3 2.3 6.5 0 4.3-2.3 6.5 0M2.5 13c2.2-2.3 4.3-2.3 6.5 0s4.3 2.3 6.5 0 4.3-2.3 6.5 0M2.5 17.5c2.2-2.3 4.3-2.3 6.5 0s4.3 2.3 6.5 0 4.3-2.3 6.5 0" />,
  bowl: (
    <>
      <path d="M4 11.5h16a8 8 0 0 1-16 0ZM9 20h6M8 7.2c-1.3-1.4.9-2.1.2-3.7M12.4 7.2c-1.3-1.4.9-2.1.2-3.7M16.6 7.2c-1.3-1.4.9-2.1.2-3.7" />
    </>
  ),
  tea: (
    <>
      <path d="M4 8.5h12v5.2a5.2 5.2 0 0 1-5.2 5.2H9.2A5.2 5.2 0 0 1 4 13.7V8.5ZM16 10h1.6a2.8 2.8 0 0 1 0 5.6H16M3 21h14M8 5.5c-1-1 .8-1.7 0-3M12 5.5c-1-1 .8-1.7 0-3" />
    </>
  ),
  camera: (
    <>
      <path d="M3 7.3h4l1.4-2.4h7.2L17 7.3h4v12.2H3V7.3Z" />
      <circle cx="12" cy="13.1" r="3.6" />
      <path d="M18.3 10.2h.1" />
    </>
  ),
  walk: <path d="M8.2 3.5c1.4 0 2.3 1 2.3 2.3S9.2 8 8.2 8 6 7 6 5.8s.8-2.3 2.2-2.3ZM6.2 9.5h4.3l1.3 5.2 2.7 5.7M10.5 9.5l-1 4.8 2.3 2.3v4.1M7.5 11.8l3 6.4h-4M16.1 4.2c1.3.1 2 1.1 1.9 2.4s-1.1 2.1-2.4 2-2-1.1-1.9-2.4 1.1-2.1 2.4-2ZM14.5 10.2h3.2l2 4.2 1.2 5.3M17.7 10.2l-2.2 4.5 2.1 3v4.4M13.4 12.5l2.2 5.8h3.2" />,
  spring: (
    <>
      <path d="M3 15.5c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0M3 19.7c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0M8 11.5c-1.6-1.8 1.2-2.7.3-4.9M12.3 11.5c-1.6-1.8 1.2-2.7.3-4.9M16.6 11.5c-1.6-1.8 1.2-2.7.3-4.9" />
    </>
  ),
  star: <path d="m12 2.5 2.4 6.6 6.6 2.4-6.6 2.4-2.4 6.6-2.4-6.6L3 11.5l6.6-2.4L12 2.5ZM19.2 16.8l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7.7-1.9Z" />,
  lantern: (
    <>
      <path d="M12 2v2.8M8 7.2c0-1.4 1.7-2.4 4-2.4s4 1 4 2.4M7 7.2h10l1.4 4.6-1.4 4.7H7l-1.4-4.7L7 7.2ZM9.5 16.5 9 20M14.5 16.5l.5 3.5M12 16.5V21M12 2v20" />
    </>
  ),
  flower: <path d="M12 11.5c-2.2-2.3-2.1-5.3 0-7 2.1 1.7 2.2 4.7 0 7Zm0 0c2.9-1.1 5.4.2 6.2 2.9-2.9 1-5.3-.1-6.2-2.9Zm0 0c1.6 2.7.9 5.7-1.7 7-1.7-2.5-.8-5.4 1.7-7Zm0 0c-2.9 1.1-5.3-.2-6.1-2.9 2.9-1.1 5.2 0 6.1 2.9Zm0 0c-.8 3 .9 5.7 3.9 6.1.6-3-1-5.5-3.9-6.1Zm0 0c.8-3-1-5.7-3.9-6.1-.7 3 .9 5.5 3.9 6.1Z" />,
  forest: <path d="m6 3.2 3.2 5H7.5L10.4 12H8l4 5.5v3.2M13.4 5.5 16 9.5h-1.8l2.3 4.5h-2.2l3.2 4.2v2.5M2.8 17.5h10.6M13 22h8.2" />,
  boat: (
    <>
      <path d="M12 3v11M12 5.3 18 14h-6M12 8l-5.3 6H12M3 16.8c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M4.5 20.5h15" />
    </>
  ),
  ski: (
    <>
      <path d="m4 4 4 15.2c.2.8 1 1.3 1.8 1.1M9.5 4l4 15.2c.2.8 1 1.3 1.8 1.1M19.5 3l-7 12M16 3.8l3.5-.8" />
      <path d="M5.7 13.5 9 12.3M11.2 13.5l3.3-1.2" />
    </>
  ),
  city: <path d="M3 21V9.2h5.5V21M8.5 21V4h7v17M15.5 21V9.8H21V21M2 21h20M11 7.5h2M11 11h2M11 14.5h2M5.2 12.2h.1M5.2 15.8h.1M18 13h.1M18 16.5h.1" />,
  fire: <path d="M12.5 2.8c.4 3.5 4.9 4.6 4.9 9.8a5.4 5.4 0 0 1-10.8 0c0-2.1 1.2-3.5 2.1-4.2.2 1.8 1.1 2.7 2 3.1-.1-3.6 1.2-6.3 1.8-8.7ZM12 21.3c1.5 0 2.7-1.2 2.7-2.8 0-1.5-1.3-2.3-2.7-4.1-1.4 1.8-2.7 2.6-2.7 4.1 0 1.6 1.2 2.8 2.7 2.8Z" />,

  /* Interface glyphs */
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.7 8.3-2.1 5.3-5.3 2.1 2.1-5.3 5.3-2.1ZM12 2.5v1.2M12 20.3v1.2M2.5 12h1.2M20.3 12h1.2" />
    </>
  ),
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" transform="rotate(8 12 12)" />
      <circle cx="9" cy="9" r=".9" fill="currentColor" stroke="none" /><circle cx="15" cy="10" r=".9" fill="currentColor" stroke="none" /><circle cx="9.6" cy="15" r=".9" fill="currentColor" stroke="none" /><circle cx="15.3" cy="15.8" r=".9" fill="currentColor" stroke="none" /><circle cx="12.3" cy="12.5" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  'arrow-left': <path d="M20 12H4m6-6-6 6 6 6" />,
  'arrow-right': <path d="M4 12h16m-6-6 6 6-6 6" />,
  'arrow-up': <path d="M12 20V4m-6 6 6-6 6 6" />,
  'arrow-down': <path d="M12 4v16m-6-6 6 6 6-6" />,
  close: <path d="m5 5 14 14M19 5 5 19" />,
  swap: <path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="13" />
      <path d="M16 8V3H4v13h4" />
    </>
  ),
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 20h16" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.2h.1" />
    </>
  ),
  grip: (
    <g fill="currentColor" stroke="none">
      <circle cx="8" cy="7" r="1.3" /><circle cx="16" cy="7" r="1.3" /><circle cx="8" cy="12" r="1.3" /><circle cx="16" cy="12" r="1.3" /><circle cx="8" cy="17" r="1.3" /><circle cx="16" cy="17" r="1.3" />
    </g>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5.5" width="17" height="15" />
      <path d="M3.5 10h17M8 3v5M16 3v5" />
    </>
  ),
  wallet: (
    <>
      <path d="M3.5 6.5h15v13h-15a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2h13v2" />
      <path d="M18.5 10.5h4v5h-4a2.5 2.5 0 0 1 0-5Z" />
    </>
  ),
  thermo: <path d="M10 13.8V5a2 2 0 0 1 4 0v8.8a4.3 4.3 0 1 1-4 0ZM12 8v7.8" />,
  crowd: <path d="M12 8.3a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2ZM7 9.7a2.2 2.2 0 1 0 0-4.4M17 9.7a2.2 2.2 0 1 0 0-4.4M7 20.5v-4a5 5 0 0 1 10 0v4M2.8 19.8v-3.3a3.8 3.8 0 0 1 4.2-3.8M21.2 19.8v-3.3a3.8 3.8 0 0 0-4.2-3.8" />,
  calm: <path d="M4.5 16.5c4.5 0 7-1.4 9.2-4.1 1.3-1.6 2.6-3.1 5.3-4.4-1 4.8-3.5 8.3-8.1 9.5M4.5 20c5.6-.1 9.7-1.8 13-5.4M11 11.5c-1.3-2.4-3-3.9-5.6-4.6" />,
  sparkle: <path d="m10 2.5 1.8 4.8 4.7 1.9-4.7 1.8L10 15.8l-1.8-4.8L3.5 9.2l4.7-1.9L10 2.5ZM18.5 14l.9 2.4 2.6.9-2.6.9-.9 2.4-.9-2.4-2.6-.9 2.6-.9.9-2.4Z" />,
  plane: <path d="m21.5 2.5-7 19-3.2-8.3-8.3-3.2 18.5-7.5ZM11.3 13.2l4.5-4.5" />,
  train: (
    <>
      <rect x="5.5" y="2.8" width="13" height="15.4" rx="3" />
      <path d="M8.5 7.3h7M8 13.5h.1M16 13.5h.1M7.5 18.2 5 21.5M16.5 18.2 19 21.5M8 21.5h8" />
    </>
  ),
  road: <path d="M7 21c0-6 10-6 10-12a5 5 0 0 0-10 0c0 2 2 3 2 5M16 21h1M3 21h18" />,
};

export function Icon({ name, size = 24, strokeWidth = 1.6, title, ...rest }: IconProps) {
  const labelled = Boolean(title);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={labelled ? undefined : true}
      role={labelled ? 'img' : undefined}
      focusable="false"
      {...rest}
    >
      {labelled ? <title>{title}</title> : null}
      {paths[name]}
    </svg>
  );
}
