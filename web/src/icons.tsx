import { BRAND, MARK } from "../../shared/look.ts";

const line = { fill: "none", stroke: "currentColor", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": true } as const;

export const SearchIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><circle cx="8.5" cy="8.5" r="6" /><path d="M13 13l4.5 4.5" /></svg>
);
export const PinIcon = () => (
  <svg class="icon" width="20" height="24" viewBox="0 0 20 24" stroke-width="2" {...line}><path d="M10 22.5c4.5-5 8-8.7 8-12.7a8 8 0 1 0-16 0c0 4 3.5 7.7 8 12.7z" /><circle cx="10" cy="9.8" r="2.6" /></svg>
);
export const CloseIcon = ({ size = 16 }: { size?: number }) => (
  <svg class="icon" width={size} height={size} viewBox="0 0 16 16" stroke-width="2.4" {...line}><path d="M2 2l12 12M14 2L2 14" /></svg>
);
export const DownIcon = () => (
  <svg class="icon" width="12" height="8" viewBox="0 0 12 8" stroke-width="2.2" {...line}><path d="M1 1.5l5 5 5-5" /></svg>
);
export const BackIcon = () => (
  <svg class="icon" width="8" height="12" viewBox="0 0 8 12" stroke-width="2.2" {...line}><path d="M6.5 1l-5 5 5 5" /></svg>
);
export const TickIcon = () => (
  <svg class="icon" width="12" height="10" viewBox="0 0 12 10" stroke-width="2.4" {...line}><path d="M1.5 5l3 3 6-6.5" /></svg>
);
export const SwapIcon = () => (
  <svg class="icon" width="16" height="14" viewBox="0 0 16 14" stroke-width="2" {...line}><path d="M2 4.5h12M11 1.5l3 3-3 3M14 9.5H2M5 6.5l-3 3 3 3" /></svg>
);
export const PlaneIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="1.8" {...line}><path d="M17.6 2.4c-1-1-2.500-.8-3.400.1L11.500 5.200 4.200 3.300 2.800 4.700l5.900 3.300-2.700 2.700-2.300-.3-1.100 1.100 3.200 1.700 1.700 3.200 1.100-1.100-.3-2.300 2.700-2.700 3.300 5.900 1.400-1.400-1.900-7.300 2.700-2.700c.9-.9 1.100-2.400.1-3.400z" /></svg>
);
export const RouteIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><path d="M4 12.500c0-9 12-9 12 0" /><circle cx="4" cy="14.500" r="2" /><circle cx="16" cy="14.500" r="2" /></svg>
);
export const WarnIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><path d="M10 3l8 14H2zM10 8.500v4M10 15v.1" /></svg>
);
export const TrainIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="1.8" {...line}><rect x="4" y="2.500" width="12" height="12" rx="3" /><path d="M4 8.500h12M7 11.600v.1M13 11.600v.1M6.500 14.500l-2 3.200M13.500 14.500l2 3.200" /></svg>
);
export const CityIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="1.8" {...line}><path d="M2.500 17.500V8h5v9.500M7.500 17.500V3h6v14.500M13.500 17.500V9.500h4v8M1.500 17.500h17M10.500 6.500v.1M10.500 10v.1M10.500 13.500v.1" /></svg>
);
export const BedIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><path d="M2 16V5M2 13h16v3M18 13v-2a3 3 0 0 0-3-3H9v5" /><circle cx="5.500" cy="9.500" r="1.500" /></svg>
);
export const NextIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2.200" {...line}><path d="M7.500 4l6 6-6 6" /></svg>
);
export const PreviousIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2.200" {...line}><path d="M12.500 4l-6 6 6 6" /></svg>
);
export const PlusIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><path d="M10 4v12M4 10h12" /></svg>
);
export const MinusIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><path d="M4 10h12" /></svg>
);
export const MoonIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><path d="M16.500 12A7 7 0 0 1 8 3.500 7 7 0 1 0 16.500 12z" /></svg>
);
export const PersonIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><circle cx="10" cy="6.500" r="3.500" /><path d="M3 17.500c.8-3.500 3.500-5 7-5s6.200 1.500 7 5" /></svg>
);
export const LeaveIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><path d="M8 3H4.500A1.500 1.500 0 0 0 3 4.500v11A1.500 1.500 0 0 0 4.500 17H8M13 6l4 4-4 4M17 10H8" /></svg>
);
export const SunIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><circle cx="10" cy="10" r="3.500" /><path d="M10 1.500v2M10 16.500v2M1.500 10h2M16.500 10h2M4 4l1.400 1.400M14.600 14.600L16 16M16 4l-1.400 1.400M5.400 14.600L4 16" /></svg>
);
export const PlayIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden><path d="M5 3.200v13.600a1 1 0 0 0 1.500.9l11-6.800a1 1 0 0 0 0-1.800l-11-6.800A1 1 0 0 0 5 3.200z" /></svg>
);
export const PauseIcon = () => (
  <svg class="icon" width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden><rect x="4" y="3" width="4.500" height="14" rx="1.500" /><rect x="11.500" y="3" width="4.500" height="14" rx="1.500" /></svg>
);
/** The app's icon, for the start button. */
export const Mark = ({ size }: { size: number }) => (
  <svg class="icon" width={size} height={size} viewBox="0 0 1024 1024" aria-hidden><rect width="1024" height="1024" rx="230" fill={BRAND.teal} /><path d="M307 804V416a205 205 0 1 1 205 205a205 205 0 0 1-205-205" fill="none" stroke={BRAND.cream} stroke-width={MARK.stroke} stroke-linecap="round" stroke-linejoin="round" /><circle cx="512" cy="416" r={MARK.dot} fill={BRAND.coral} /></svg>
);

// Explore's, which only the new look has (icons.next.tsx takes them from here).
const Line = ({ size, children }: { size: number; children: preact.ComponentChildren }) => (
  <svg class="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden>{children}</svg>
);
export const ExploreIcon = () => <Line size={20}><circle cx="12" cy="12" r="9" /><path d="M15.8 8.2l-2.1 5.5-5.5 2.1 2.1-5.5z" /></Line>;
export const CalendarIcon = () => <Line size={16}><rect x="3.5" y="5" width="17" height="15.5" rx="2.8" /><path d="M8 3v3.5M16 3v3.5M3.5 10h17" /><path d="M8 14h2M14 14h2M8 17.2h2" /></Line>;
export const SlidersIcon = () => <Line size={16}><path d="M4 7h2.5M10.5 7H20M4 12h9.5M17.5 12H20M4 17h4.5M12.5 17H20" /><circle cx="8.5" cy="7" r="2" /><circle cx="15.5" cy="12" r="2" /><circle cx="10.5" cy="17" r="2" /></Line>;
export const HeartIcon = () => <Line size={20}><path d="M12 20.2S3.8 14.9 3.8 8.9a4.7 4.7 0 0 1 8.2-3.1 4.7 4.7 0 0 1 8.2 3.1c0 6-8.2 11.3-8.2 11.3z" /></Line>;
export const FullHeartIcon = () => <svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="var(--saved-heart)" aria-hidden><path d="M12 20.6S3.4 15.1 3.4 8.8a5.1 5.1 0 0 1 8.6-3.4 5.1 5.1 0 0 1 8.6 3.4c0 6.3-8.6 11.8-8.6 11.8z" /></svg>;
