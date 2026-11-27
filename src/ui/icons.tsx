import type { SVGProps } from "react";

const base = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
type P = SVGProps<SVGSVGElement>;

/** The mark: an envelope on a blue tile, with a paycheque split into the five envelope colours inside it. */
export const Logo = (p: P) => (
  <svg viewBox="0 0 64 64" aria-hidden {...p}>
    <defs><linearGradient id="logo-tile" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4a6cf2" /><stop offset="1" stopColor="#1e36a8" /></linearGradient></defs>
    <rect width="64" height="64" rx="15" fill="url(#logo-tile)" />
    <rect x="10.500" y="16.500" width="43" height="31" rx="6.500" fill="#fff" />
    <path d="M13 21l16.300 12.600a4.400 4.400 0 0 0 5.400 0L51 21" fill="none" stroke="#1e36a8" strokeWidth="3.200" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="16" y="38.500" width="9" height="4.200" rx="2.100" fill="#2848cc" /><rect x="26.600" y="38.500" width="6.400" height="4.200" rx="2.100" fill="#12a273" />
    <rect x="34.600" y="38.500" width="4.600" height="4.200" rx="2.100" fill="#e0408c" /><rect x="40.800" y="38.500" width="3.400" height="4.200" rx="1.700" fill="#7448dc" /><rect x="45.800" y="38.500" width="2.800" height="4.200" rx="1.400" fill="#f5b92e" />
  </svg>
);
export const IconPay = (p: P) => <svg {...base} {...p}><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6.5 9.5v.01M17.5 14.5v.01" /></svg>;
export const IconBills = (p: P) => <svg {...base} {...p}><rect x="4" y="5" width="16" height="16" rx="2" /><path d="M8 3v4M16 3v4M4 10h16M8.5 15l2.2 2.2 4.8-4.7" /></svg>;
export const IconOwed = (p: P) => <svg {...base} {...p}><circle cx="9" cy="8" r="3.2" /><path d="M3 20c.6-3.4 3-5.2 6-5.2s5.4 1.800 6 5.2M17 8h5M19.500 5.500L22 8l-2.500 2.500" /></svg>;
export const IconFund = (p: P) => <svg {...base} {...p}><path d="M12 3l8 3.200v5.300c0 4.600-3.200 8.100-8 9.500-4.800-1.400-8-4.900-8-9.500V6.200z" /><path d="M9 12l2.200 2.200L15.200 10" /></svg>;
export const IconSpend = (p: P) => <svg {...base} {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>;
export const IconFree = (p: P) => <svg {...base} {...p}><path d="M12 3v18M16.500 7.500c-.8-1.200-2.400-2-4.500-2-2.600 0-4.500 1.300-4.500 3.300 0 4.400 9.300 2 9.300 6.500 0 2-2 3.300-4.800 3.300-2.300 0-4.200-.9-5-2.400" /></svg>;
export const IconFood = (p: P) => <svg {...base} {...p}><path d="M5 9h14l-1.500 10h-11zM8.500 9l3.500-6 3.500 6" /></svg>;
export const IconGear = (p: P) => <svg {...base} {...p}><circle cx="12" cy="12" r="3" /><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100" /></svg>;
export const IconPlus = (p: P) => <svg {...base} {...p}><path d="M12 5v14M5 12h14" /></svg>;
export const IconX = (p: P) => <svg {...base} {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>;
export const IconLeft = (p: P) => <svg {...base} {...p}><path d="M15 5l-7 7 7 7" /></svg>;
export const IconRight = (p: P) => <svg {...base} {...p}><path d="M9 5l7 7-7 7" /></svg>;
export const IconAlert = (p: P) => <svg {...base} {...p}><path d="M12 3.500l9.500 16.500h-19zM12 10v4.500M12 17.300v.01" /></svg>;
export const IconUpload = (p: P) => <svg {...base} {...p}><path d="M12 16V4M7 8.500L12 4l5 4.500M4 15v3.500A1.500 1.500 0 0 0 5.500 20h13a1.500 1.500 0 0 0 1.500-1.500V15" /></svg>;
export const IconSun = (p: P) => <svg {...base} {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300L7 7M17 17l1.700 1.700M5.300 18.700L7 17M17 7l1.700-1.700" /></svg>;
export const IconMoon = (p: P) => <svg {...base} {...p}><path d="M20 14.500A8.300 8.300 0 0 1 9.500 4a8.300 8.300 0 1 0 10.500 10.500z" /></svg>;
export const IconDevice = (p: P) => <svg {...base} {...p}><rect x="3" y="4.500" width="18" height="12" rx="2" /><path d="M8.500 20h7M12 16.500V20" /></svg>;
