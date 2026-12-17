import type { SVGProps } from 'react'

const PATHS = {
  play: <path d="M7 4.5v15a1 1 0 0 0 1.5.86l13-7.5a1 1 0 0 0 0-1.72l-13-7.5A1 1 0 0 0 7 4.5Z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="5" y="4" width="5" height="16" rx="1" fill="currentColor" stroke="none" />
      <rect x="14" y="4" width="5" height="16" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v6M12 7.5v.5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20.5 20.5-4.5-4.5" />
    </>
  ),
  bell: <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9ZM10 20a2.2 2.2 0 0 0 4 0" />,
  chevronLeft: <path d="m15 5-7 7 7 7" />,
  chevronRight: <path d="m9 5 7 7-7 7" />,
  chevronDown: <path d="m5 9 7 7 7-7" />,
  arrowRight: <path d="M4 12h16M14 6l6 6-6 6" />,
  arrowLeft: <path d="M20 12H4M10 6l-6 6 6 6" />,
  close: <path d="M5 5l14 14M19 5 5 19" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  home: <path d="M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5" />,
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  live: (
    <>
      <rect x="3" y="6" width="13" height="12" rx="2" />
      <path d="m16 10.5 5-3v9l-5-3" />
    </>
  ),
  chat: <path d="M4 5h16v11H9l-5 4V5Z" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20.5c1-4 4.2-6 8-6s7 2 8 6" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
    </>
  ),
  volume: <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />,
  mute: <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4ZM16 9.5l5 5M21 9.5l-5 5" />,
  full: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  fullExit: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />,
  back10: (
    <>
      <path d="M12 5a8 8 0 1 1-7.4 5" />
      <path d="M12 2 8.5 5 12 8" />
    </>
  ),
  fwd10: (
    <>
      <path d="M12 5a8 8 0 1 0 7.4 5" />
      <path d="m12 2 3.5 3L12 8" />
    </>
  ),
  next: (
    <>
      <path d="M5 5v14l10-7L5 5Z" fill="currentColor" stroke="none" />
      <path d="M18.5 5v14" />
    </>
  ),
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.5M4 12h.5M4 18h.5" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 7v5.5l3.5 2" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.5 6.6A16.500 16.500 0 0 0 2 12s3.600 7 10 7a9.500 9.500 0 0 0 4-.9M9.900 9.900a3 3 0 0 0 4.200 4.200" />,
  logout: <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />,
  shield: <path d="M12 3 4.500 6v6c0 4.500 3.200 7.700 7.500 9 4.300-1.300 7.500-4.500 7.500-9V6L12 3Z" />,
  calendar: (
    <>
      <rect x="3.500" y="5" width="17" height="15.500" rx="2" />
      <path d="M3.500 10h17M8 3v4M16 3v4" />
    </>
  ),
  speed: (
    <>
      <path d="M4.500 17a8.500 8.500 0 1 1 15 0" />
      <path d="m12 14 4-5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.500" width="14" height="10" rx="2" />
      <path d="M8 10.500V7.500a4 4 0 0 1 8 0v3" />
    </>
  ),
  sound: <path d="M4 9.500v5h3.500L12 19V5L7.500 9.500H4ZM15.500 9a4.200 4.200 0 0 1 0 6" />,
  alert: (
    <>
      <path d="M12 3.5 2.5 20h19L12 3.5Z" />
      <path d="M12 10v4.5M12 17v.5" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
    </>
  ),
  trash: <path d="M4 6.5h16M9.5 6.5V4h5v2.500M6 6.500l1 14h10l1-14M10 10.500v6M14 10.500v6" />,
  send: <path d="M20.500 3.500 3 10.500l7 3 3 7 7.500-17ZM10 13.500l4-4" />,
  flag: <path d="M5 21V4h13l-2.500 4.500L18 13H5" />,
  edit: <path d="M4 20h4L19.500 8.500l-4-4L4 16v4ZM13.500 6.500l4 4" />,
  video: (
    <>
      <rect x="2.500" y="6" width="13" height="12" rx="1" />
      <path d="m15.500 10.500 6-3.500v10l-6-3.500" />
    </>
  ),
  reel: (
    <>
      <rect x="6" y="2.500" width="12" height="19" rx="1" />
      <path d="M10.500 9v6l4.500-3-4.500-3Z" />
    </>
  ),
  layers: <path d="m12 3.500 9 5-9 5-9-5 9-5ZM3 13l9 5 9-5M3 17l9 5 9-5" />,
  wallet: (
    <>
      <path d="M3.500 6.500h15v-3h-13a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h15v-14h-17" />
      <path d="M16 13.500h.500" />
    </>
  ),
  plus: <path d="M12 4.500v15M4.500 12h15" />,
  pin: <path d="M9 3.500h6l-1 6 3.500 3.500h-11L10 9.500l-1-6ZM12 13v7.500" />,
  file: <path d="M6 3h8l4.500 4.500V21H6V3ZM14 3v4.500h4.500M9 12.500h6M9 16.500h6" />,
  gauge: (
    <>
      <path d="M3.500 17a8.500 8.500 0 1 1 17 0" />
      <path d="m12 15 3.500-6" />
    </>
  ),
  inbox: <path d="M3.500 13.500 6 4.500h12l2.500 9v6h-17v-6ZM3.500 13.500h5l1 2.500h5l1-2.500h5" />,
  refresh: <path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300M19.500 4v4.500H15" />,
  upload: <path d="M12 16V4M6.500 9.500 12 4l5.500 5.500M4 20h16" />,
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <path d="m3.500 6 8.500 7 8.500-7" />
    </>
  ),
  external: <path d="M13.500 4H20v6.500M20 4l-9 9M17.500 14v6h-13v-13h6" />,
  trendUp: <path d="m3 17 6-6 4 4 8-8M15 7h6v6" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.500" />
      <path d="M12 12h.010" />
    </>
  ),
  star: <path d="m12 3.500 2.600 5.600 6.100.700-4.500 4.200 1.200 6-5.400-3-5.400 3 1.200-6-4.500-4.200 6.100-.700L12 3.500Z" />,
  sparkles: <path d="M10 4.500 11.500 9l4.500 1.500-4.500 1.500L10 16.500 8.500 12 4 10.500 8.500 9 10 4.500ZM18 14l.800 2.200L21 17l-2.200.800L18 20l-.800-2.200L15 17l2.200-.800L18 14Z" />,
  route: (
    <>
      <circle cx="6" cy="18" r="2.500" />
      <circle cx="18" cy="6" r="2.500" />
      <path d="M8.500 18H14a3.500 3.500 0 0 0 0-7h-4a3.500 3.500 0 0 1 0-7h5.500" />
    </>
  ),
  phone: <path d="M5 3.500h4l1.500 5-2.500 1.500a11 11 0 0 0 6 6l1.500-2.500 5 1.500v4a1.500 1.500 0 0 1-1.500 1.500A16.500 16.500 0 0 1 3.500 5 1.500 1.500 0 0 1 5 3.500Z" />,
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M8.500 8.500h.010M15.500 8.500h.010M12 12h.010M8.500 15.500h.010M15.500 15.500h.010" />
    </>
  ),
  clip: <path d="m20 11.500-8 8a5 5 0 0 1-7-7l8.500-8.500a3.300 3.300 0 0 1 4.700 4.700L9.700 17.200a1.700 1.700 0 0 1-2.400-2.400L15 7" />,
  chevronUp: <path d="m5 15 7-7 7 7" />,
  heart: <path d="M12 20.500 4.200 12.700a4.800 4.800 0 0 1 6.800-6.800l1 1 1-1a4.800 4.800 0 0 1 6.800 6.800L12 20.500Z" />,
  reply: <path d="M9.500 6 4 11.500 9.500 17M4.500 11.500H14a6 6 0 0 1 6 6V19" />,
  more: <path d="M5.500 12h.010M12 12h.010M18.500 12h.010" strokeWidth={3} />,
  card: (
    <>
      <rect x="2.500" y="5" width="19" height="14" rx="1" />
      <path d="M2.500 10h19M6.500 15h4" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15.500" r="4.500" />
      <path d="m11.500 12.500 8.500-8.500M16.500 7.500l3 3M14 10l2 2" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.500 7.500v9M9.500 7.500h3.200a2.250 2.250 0 0 1 0 4.500H9.500h3.800a2.250 2.250 0 0 1 0 4.500H9.500M11 6v1.500M13 6v1.500M11 16.500V18M13 16.500V18" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3" y="7.500" width="18" height="12" rx="1" />
      <path d="M9 7.500v-2a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4.500" width="18" height="15" rx="1" />
      <path d="m3.500 16.500 5-5 4.500 4.500 3-3 4.500 4.500M15.500 9h.010" />
    </>
  ),
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 22, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  )
}
