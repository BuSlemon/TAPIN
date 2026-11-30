import type { CSSProperties } from 'react';

/** 导航图标：几何路径直接取自 TAPIN UI.sketch 的矢量图层（Polygon 点坐标换算）。 */
export type NavIconName = 'home' | 'dictionary' | 'ai' | 'community' | 'settings';

const NAV_ART: Record<NavIconName, { box: [number, number]; shapes: { pts: string; tone?: 'soft' }[] }> = {
  home: {
    box: [60, 66],
    shapes: [
      { pts: '1,0 59,0 60,1 60,11 59,12 1,12 0,11 0,1' },
      { pts: '36,7 36,65 35,66 25,66 24,65 24,7 25,6 35,6', tone: 'soft' },
    ],
  },
  dictionary: {
    box: [50, 60],
    shapes: [
      { pts: '50,1 50,59 49,60 1,60 0,59 0,1 1,0 49,0' },
      { pts: '1,5 44,5 45,6 45,59 44,60 1,60 0,59 0,6', tone: 'soft' },
      { pts: '1,40 4,40 5,41 5,59 4,60 1,60 0,59 0,41' },
    ],
  },
  ai: {
    box: [50, 39],
    shapes: [
      { pts: '1,4 49,4 50,5 50,38 49,39 1,39 0,38 0,5', tone: 'soft' },
      { pts: '1,37 49,37 50,38 49,39 1,39 0,38' },
      { pts: '33,19 35,19 36,20 36,28 35,29 33,29 32,28 32,20' },
      { pts: '12,19 14,19 15,20 15,28 14,29 12,29 11,28 11,20' },
      { pts: '20,0 30,0 31,1 31,3 30,4 20,4 19,3 19,1' },
    ],
  },
  community: {
    box: [63, 64],
    shapes: [
      { pts: '63,24 63,57 62,58 14,58 13,57 13,24 14,23 62,23', tone: 'soft' },
      { pts: '27,0 50,0 51,1 51,19 50,20 27,20 26,19 26,1', tone: 'soft' },
      { pts: '14,6 37,6 38,7 38,25 37,26 14,26 13,25 13,7' },
      { pts: '50,30 50,63 49,64 1,64 0,63 0,30 1,29 49,29' },
    ],
  },
  settings: {
    box: [46, 46],
    shapes: [
      { pts: '46,19 46,27 45,28 1,28 0,27 0,19 1,18 45,18' },
      { pts: '19,0 27,0 28,1 28,45 27,46 19,46 18,45 18,1' },
      { pts: '37.85,2.49 43.51,8.15 43.51,9.56 9.56,43.51 8.15,43.51 2.49,37.85 2.49,36.44 36.44,2.49' },
      { pts: '2.49,8.15 8.15,2.49 9.56,2.49 43.51,36.43 43.51,37.85 37.85,43.51 36.44,43.51 2.49,9.56' },
      { pts: '28,19 28,27 27,28 19,28 18,27 18,19 19,18 27,18', tone: 'soft' },
    ],
  },
};

export function NavIcon({ name, size = 100, className }: { name: NavIconName; size?: number; className?: string }) {
  const art = NAV_ART[name];
  return (
    <svg
      className={className}
      width={size}
      height={Math.round((size * art.box[1]) / art.box[0])}
      viewBox={`0 0 ${art.box[0]} ${art.box[1]}`}
      aria-hidden="true"
      focusable="false"
    >
      {art.shapes.map((shape, index) => (
        <polygon key={index} points={shape.pts} fill="currentColor" opacity={shape.tone === 'soft' ? 0.55 : 1} />
      ))}
    </svg>
  );
}

/** 品牌 Logo：Sketch logo 组 80×80 的 3 条黄色矢量（已按图层坐标与旋转还原）。 */
export function Logo({ size = 80, className, style }: { size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 80 80"
      aria-hidden="true"
      focusable="false"
    >
      <polygon fill="var(--t-brand-bright)" points="45,6.49 80,6.49 78.13,12.45 75.63,18.68 45,18.68" />
      <polygon fill="var(--t-brand-bright)" points="0,6.22 35.56,6.22 30.96,18.76 0,18.76" />
      <polygon fill="var(--t-brand-bright)" points="45,18.68 45,80 31.66,80 31.66,59.44" />
    </svg>
  );
}

export type IconName =
  | 'arrow-left'
  | 'arrow-right'
  | 'chevron-right'
  | 'chevron-down'
  | 'plus'
  | 'search'
  | 'close'
  | 'check'
  | 'edit'
  | 'trash'
  | 'send'
  | 'user'
  | 'users'
  | 'lock'
  | 'settings'  | 'volume'
  | 'bell'
  | 'sparkle'
  | 'book'
  | 'note'
  | 'chart'
  | 'calendar'
  | 'play'
  | 'pause'
  | 'refresh'
  | 'filter'
  | 'eye'
  | 'eye-off'
  | 'more'
  | 'logout'
  | 'download'
  | 'upload'
  | 'info'
  | 'warning'
  | 'check-circle'
  | 'x-circle';

const PATHS: Record<IconName, React.ReactNode> = {
  'arrow-left': <path d="M15 5l-7 7 7 7M8 12h11" />,
  'arrow-right': <path d="M9 5l7 7-7 7M16 12H5" />,
  'chevron-right': <path d="M9 5l7 7-7 7" />,
  'chevron-down': <path d="M5 9l7 7 7-7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M15.5 15.5L20 20" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  edit: <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 6.5l3 3" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />,
  send: <path d="M4 12l16-7-7 16-2.5-6.5L4 12z" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 20c.6-3.6 3.6-5.6 7.5-5.6s6.9 2 7.5 5.6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3 19c.5-3.2 3-5 6-5s5.5 1.8 6 5" />
      <path d="M16 5.6a3.2 3.2 0 0 1 0 6M18 19c-.2-2.2-1-3.8-2.4-4.8" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="1.4" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  volume: <path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4v-5zM15.5 8.5a5 5 0 0 1 0 7M18 6.5a8 8 0 0 1 0 11" />,
  settings: (
    <>
      <path d="M4 7h8M17 7h3M4 17h3M12 17h8" />
      <circle cx="14.5" cy="7" r="2.4" />
      <circle cx="9.5" cy="17" r="2.4" />
    </>
  ),
  bell: <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16zM10 20.5a2.2 2.2 0 0 0 4 0" />,
  sparkle: <path d="M12 3l2.1 5.4L19.5 10l-5.4 2.1L12 17.5l-2.1-5.4L4.5 10l5.4-1.6L12 3zM18.5 16.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1z" />,
  book: <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21V5.5zM4 18.5A2.5 2.5 0 0 1 6.5 16H20" />,
  note: <path d="M5 3.5h11l3.5 3.5v13.5H5V3.5zM15.5 3.5V7H19M8.5 11h7M8.5 15h7" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="15" rx="1.4" />
      <path d="M4 10h16M8.5 3v5M15.5 3v5" />
    </>
  ),
  play: <path d="M8 5.5l11 6.5-11 6.5v-13z" />,
  pause: <path d="M8 5.5v13M16 5.5v13" />,
  refresh: <path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v4.5h-4.5" />,
  filter: <path d="M3.5 6h17L14 13v6l-4 2v-8L3.5 6z" />,
  eye: (
    <>
      <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  'eye-off': <path d="M3 3l18 18M9.9 5.2A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.3 4.1M6.2 6.4C3.6 8.2 2 12 2 12s3.6 7 10 7a10.7 10.7 0 0 0 4-.8M9.9 9.9a3 3 0 0 0 4.2 4.2" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" />,
  logout: <path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9" />,
  download: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14" />,
  upload: <path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.6v.1" />
    </>
  ),
  warning: <path d="M12 3.5L22 20H2L12 3.5zM12 9.5v5M12 17.6v.1" />,
  'check-circle': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.2l2.8 2.8L16.5 9" />
    </>
  ),
  'x-circle': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </>
  ),
};

export function Icon({
  name,
  size = 20,
  strokeWidth = 1.7,
  className,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
