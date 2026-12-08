import type { SVGProps } from 'react';

export type MobileNavIconName = 'relatorios' | 'agenda' | 'ponto' | 'reembolsos' | 'menu';

export function MobileNavIcon({ name, active = false, ...props }: SVGProps<SVGSVGElement> & { name: MobileNavIconName; active?: boolean }) {
  const detail = active ? '#183f4c' : 'currentColor';
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}>
      {name === 'relatorios' && <>
        <rect x="5" y="4" width="14" height="18" rx="2" fill={active ? 'currentColor' : 'none'} />
        <rect x="9" y="2" width="6" height="4" rx="1" fill={active ? detail : 'none'} />
        <path d="M9 10h6M9 14h6M9 18h4" stroke={detail} />
      </>}
      {name === 'agenda' && <>
        <rect x="3" y="5" width="18" height="16" rx="3" fill={active ? 'currentColor' : 'none'} />
        <path d="M7 3v4M17 3v4" />
        <path d="M3 10h18" stroke={detail} />
        <path d="M7 14h.01M12 14h.01M17 14h.01M7 18h.01M12 18h.01M17 18h.01" stroke={detail} strokeWidth="2.4" />
      </>}
      {name === 'ponto' && <>
        <circle cx="11" cy="11" r="9" fill={active ? 'currentColor' : 'none'} />
        <path d="M11 6v5l3 2" stroke={detail} />
        <circle cx="18" cy="18" r="5" fill={active ? detail : '#101f2c'} />
        <path d="m15.5 18 1.6 1.6 3.4-3.4" />
      </>}
      {name === 'reembolsos' && <>
        <path d="M5 3h14v19l-3.5-2-3.5 2-3.5-2L5 22Z" fill={active ? 'currentColor' : 'none'} />
        <path d="M9 8h6M9 12h6M9 16h3" stroke={detail} />
      </>}
      {name === 'menu' && <>
        {[ [3,3], [14,3], [3,14], [14,14] ].map(([x,y]) => <rect key={`${x}-${y}`} x={x} y={y} width="7" height="7" rx="1.8" fill={active ? 'currentColor' : 'none'} />)}
      </>}
    </svg>
  );
}
