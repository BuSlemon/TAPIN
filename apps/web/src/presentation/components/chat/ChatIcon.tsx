import type { ReactElement, SVGProps } from 'react';

export type ChatIconName =
  | 'back'
  | 'sliders'
  | 'user-plus'
  | 'users'
  | 'plus'
  | 'search'
  | 'chevron-up'
  | 'chevron-down'
  | 'chevron-right'
  | 'close'
  | 'copy'
  | 'note'
  | 'trash'
  | 'send'
  | 'pencil'
  | 'check'
  | 'refresh';

const PATHS: Record<ChatIconName, ReactElement> = {
  back: <path d="M15 4 7 12l8 8" />,
  sliders: (
    <>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2.2" />
      <circle cx="10" cy="17" r="2.2" />
    </>
  ),
  'user-plus': (
    <>
      <circle cx="9.5" cy="8" r="3.5" />
      <path d="M3.5 20c.6-3.2 3-5.2 6-5.2s5.4 2 6 5.2" />
      <path d="M18 7v6M15 10h6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3 20c.5-3 2.8-4.9 6-4.9s5.5 1.9 6 4.9" />
      <path d="M16 5.6a3.2 3.2 0 0 1 0 6.2M17.5 15.4c2 .6 3.2 2.2 3.5 4.6" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m16 16 4 4" />
    </>
  ),
  'chevron-up': <path d="m6 15 6-6 6 6" />,
  'chevron-down': <path d="m6 9 6 6 6-6" />,
  'chevron-right': <path d="m9 6 6 6-6 6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  copy: (
    <>
      <rect x="8" y="8" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </>
  ),
  note: (
    <>
      <path d="M5 4h11l3 3v13H5z" />
      <path d="M8 9h8M8 13h8M8 17h5" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  send: <path d="M12 19V5M6 11l6-6 6 6" />,
  pencil: (
    <>
      <path d="m4 20 1-4L16 5l3 3L8 19z" />
      <path d="m14 7 3 3" />
    </>
  ),
  check: <path d="m5 12 5 5L19 7" />,
  refresh: (
    <>
      <path d="M20 11a8 8 0 1 0-2.3 5.7" />
      <path d="M20 5v6h-6" />
    </>
  )
};

interface ChatIconProps extends SVGProps<SVGSVGElement> {
  name: ChatIconName;
  size?: number;
}

export function ChatIcon({ name, size = 20, ...rest }: ChatIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
