type IconProps = { className?: string };

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  viewBox: '0 0 24 24',
  'aria-hidden': true,
};

export function HomeIcon(_: IconProps) {
  return (
    <svg {...base}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5.5 9.5V21h13V9.5" />
      <path d="M10 21v-6h4v6" />
    </svg>
  );
}

export function BookIcon(_: IconProps) {
  return (
    <svg {...base}>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 1 4 18.5z" />
      <path d="M4 17.5h16" />
      <path d="M8 7h8M8 10.5h5" />
    </svg>
  );
}

export function StudyIcon(_: IconProps) {
  return (
    <svg {...base}>
      <rect x="3" y="5" width="12" height="15" rx="2" />
      <path d="M8 2.5h10.5A2.5 2.5 0 0 1 21 5v12.5" />
      <path d="M7 9.5h4M7 13h4M7 16.5h2.5" />
    </svg>
  );
}

export function ChatIcon(_: IconProps) {
  return (
    <svg {...base}>
      <path d="M21 12a8.5 8.5 0 0 1-8.5 8.5H5l-2 2v-6.2A8.5 8.5 0 1 1 21 12z" />
      <path d="M8 11h8M8 14.5h5" />
    </svg>
  );
}

export function UserIcon(_: IconProps) {
  return (
    <svg {...base}>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </svg>
  );
}

export function BellIcon(_: IconProps) {
  return (
    <svg {...base}>
      <path d="M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6" />
      <path d="M10 20a2.2 2.2 0 0 0 4 0" />
    </svg>
  );
}

export function SettingsIcon(_: IconProps) {
  return (
    <svg {...base}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.2 7l1.9 1.1M17.9 15.9l1.9 1.1M2.5 12h2.2M19.3 12h2.2M4.2 17l1.9-1.1M17.9 8.1 19.8 7" />
    </svg>
  );
}

export function SearchIcon(_: IconProps) {
  return (
    <svg {...base}>
      <circle cx="11" cy="11" r="7" />
      <path d="m16.2 16.2 4.3 4.3" />
    </svg>
  );
}

export function SendIcon(_: IconProps) {
  return (
    <svg {...base}>
      <path d="M21 3 10.5 13.5" />
      <path d="M21 3 14.5 21l-4-7.5L3 9.5z" />
    </svg>
  );
}

export function BackIcon(_: IconProps) {
  return (
    <svg {...base} viewBox="0 0 24 24">
      <path d="M15 4 7 12l8 8" />
    </svg>
  );
}

export function PlusIcon(_: IconProps) {
  return (
    <svg {...base}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
