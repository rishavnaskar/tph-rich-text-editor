import type { ReactNode } from 'react';

const svg = (children: ReactNode, viewBox = '0 0 24 24') => (
  <svg
    viewBox={viewBox}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const BoldIcon = () =>
  svg(
    <>
      <path d="M6.5 4h6a3.75 3.75 0 0 1 0 7.5h-6z" />
      <path d="M6.5 11.5h6.75a4.25 4.25 0 0 1 0 8.5H6.5z" />
    </>,
  );

export const ItalicIcon = () =>
  svg(
    <>
      <path d="M15 4h-5" />
      <path d="M14 20H9" />
      <path d="M13.5 4 10.5 20" />
    </>,
  );

export const CodeIcon = () =>
  svg(
    <>
      <path d="m9 17-5-5 5-5" />
      <path d="m15 7 5 5-5 5" />
    </>,
  );

export const LinkIcon = () =>
  svg(
    <>
      <path d="M10.5 13.5a4 4 0 0 0 5.66 0l2.83-2.83a4 4 0 0 0-5.66-5.66l-1.3 1.3" />
      <path d="M13.5 10.5a4 4 0 0 0-5.66 0l-2.83 2.83a4 4 0 1 0 5.66 5.66l1.3-1.3" />
    </>,
  );

export const UndoIcon = () =>
  svg(
    <>
      <path d="M3.5 8.5h9a5.5 5.5 0 0 1 0 11H8" />
      <path d="m7 4.5-3.5 4 3.5 4" />
    </>,
  );

export const RedoIcon = () =>
  svg(
    <>
      <path d="M20.5 8.5h-9a5.5 5.5 0 0 0 0 11H16" />
      <path d="m17 4.5 3.5 4-3.5 4" />
    </>,
  );

export const BulletIcon = () =>
  svg(
    <>
      <path d="M9 6.5h11M9 12h11M9 17.5h11" />
      <circle cx="4.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="17.5" r="1.1" fill="currentColor" stroke="none" />
    </>,
  );

export const OrderedIcon = () =>
  svg(
    <>
      <path d="M10 6.5h10M10 12h10M10 17.5h10" />
      <path
        d="M4 5.2 5.2 4.6v3.2M3.6 12h2.2l-2.2 2.6h2.2M3.6 16.6h2.2v1.6H4.2v1.6h1.6"
        strokeWidth="1.5"
      />
    </>,
  );

export const QuoteIcon = () =>
  svg(
    <>
      <path d="M5 15V9.5A2.5 2.5 0 0 1 7.5 7H9" />
      <path d="M5 15h4V9" />
      <path d="M14 15V9.5A2.5 2.5 0 0 1 16.5 7H18" />
      <path d="M14 15h4V9" />
    </>,
  );

export const TrashIcon = () =>
  svg(
    <>
      <path d="M4 6.5h16" />
      <path d="M9 6.5V4.8h6v1.7" />
      <path d="M6.5 6.5 7.4 20h9.2l.9-13.5" />
    </>,
  );

export const OpenIcon = () =>
  svg(
    <>
      <path d="M13.5 4.5H19.5v6" />
      <path d="M19.5 4.5 11 13" />
      <path d="M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
    </>,
  );

export const SunIcon = () =>
  svg(
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4" />
    </>,
  );

export const MoonIcon = () =>
  svg(<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5" />);

export const PanelIcon = () =>
  svg(
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="M14.5 4.5v15" />
    </>,
  );

export const TextIcon = () =>
  svg(
    <>
      <path d="M5 6.5V5h14v1.5" />
      <path d="M12 5v14" />
      <path d="M9.5 19h5" />
    </>,
  );

export const HeadingIcon = ({ level }: { level: number }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M4 5v14M13 5v14M4 12h9"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <text
      x="16"
      y="19"
      fontSize="10"
      fontWeight="700"
      fill="currentColor"
      fontFamily="var(--font-ui)"
    >
      {level}
    </text>
  </svg>
);
