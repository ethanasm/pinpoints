// The new look's icons, in place of icons.tsx (tools/site/next.ts): one grid of 24 and one thickness of line, from the approved design.
import type { ComponentChildren } from "preact";

export { CalendarIcon, CityIcon, ExploreIcon, FullHeartIcon, HeartIcon, Mark, SlidersIcon, SwapIcon, WarnIcon } from "./icons.tsx";

const Line = ({ size, children }: { size: number; children: ComponentChildren }) => (
  <svg class="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden>{children}</svg>
);
const Solid = ({ children }: { children: ComponentChildren }) => <svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>{children}</svg>;

export const SearchIcon = () => <Line size={20}><circle cx="10.5" cy="10.5" r="6.8" /><path d="M15.6 15.6L20.5 20.5" /></Line>;
export const PinIcon = () => <Line size={22}><path d="M12 21.5c4.6-4.9 7.5-8.2 7.5-11.8a7.5 7.5 0 1 0-15 0c0 3.6 2.9 6.9 7.5 11.8z" /><circle cx="12" cy="9.7" r="2.5" /></Line>;
export const CloseIcon = ({ size = 16 }: { size?: number }) => <Line size={size + 4}><path d="M6 6l12 12M18 6L6 18" /></Line>;
export const DownIcon = () => <Line size={16}><path d="M6 9.2l6 6 6-6" /></Line>;
export const BackIcon = () => <Line size={16}><path d="M15 5.5L8.5 12 15 18.5" /></Line>;
export const TickIcon = () => <Line size={16}><path d="M5 12.5l4.6 4.6L19 7.2" /></Line>;
export const PlaneIcon = () => <Line size={20}><path d="M20.6 3.4c-1.1-1.1-2.8-.9-3.9.2L13.5 6.8 5.2 4.5 3.6 6.1l6.8 3.9-3.2 3.2-2.7-.4-1.3 1.3 3.7 2 2 3.7 1.3-1.3-.4-2.7 3.2-3.2 3.9 6.8 1.6-1.6-2.3-8.3 3.2-3.2c1.1-1.1 1.3-2.8.2-3.9z" /></Line>;
export const RouteIcon = () => <Line size={20}><path d="M5 14.5c0-9.5 14-9.5 14 0" /><circle cx="5" cy="16.8" r="2.2" /><circle cx="19" cy="16.8" r="2.2" /></Line>;
export const TrainIcon = () => <Line size={20}><rect x="5" y="3" width="14" height="13" rx="3.5" /><path d="M5 10h14" /><circle cx="8.5" cy="13" r="0.8" fill="currentColor" stroke="none" /><circle cx="15.5" cy="13" r="0.8" fill="currentColor" stroke="none" /><path d="M8 16l-2.2 4.5M16 16l2.2 4.5M7.2 19h9.6" /></Line>;
export const BedIcon = () => <Line size={20}><path d="M3 19V7" /><path d="M3 15h18v4" /><path d="M21 15v-2.5A2.5 2.5 0 0 0 18.5 10H10v5" /><circle cx="6.8" cy="11.2" r="1.6" /></Line>;
export const PreviousIcon = () => <Line size={20}><path d="M15 5.5L8.5 12 15 18.5" /></Line>;
export const PlusIcon = () => <Line size={20}><path d="M12 5v14M5 12h14" /></Line>;
export const MinusIcon = () => <Line size={20}><path d="M5 12h14" /></Line>;
export const MoonIcon = () => <Line size={20}><path d="M19.8 14.4A8.2 8.2 0 0 1 9.6 4.2a8.2 8.2 0 1 0 10.2 10.2z" /></Line>;
export const PersonIcon = () => <Line size={20}><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20c1-3.8 3.9-5.5 7.5-5.5s6.5 1.7 7.5 5.5" /></Line>;
export const LeaveIcon = () => <Line size={20}><path d="M9.5 4H5.8A1.8 1.8 0 0 0 4 5.8v12.4A1.8 1.8 0 0 0 5.8 20h3.7" /><path d="M15.5 7.5L20 12l-4.5 4.5" /><path d="M20 12H9.5" /></Line>;
export const SunIcon = () => <Line size={20}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6" /></Line>;
export const NextIcon = () => <Line size={20}><path d="M9 5.5l6.5 6.5L9 18.5" /></Line>;
export const PlayIcon = () => <Solid><path d="M6.5 4.8v14.4a1.2 1.2 0 0 0 1.8 1l12-7.2a1.2 1.2 0 0 0 0-2l-12-7.2a1.2 1.2 0 0 0-1.8 1z" /></Solid>;
export const PauseIcon = () => <Solid><rect x="5.5" y="4" width="4.8" height="16" rx="1.6" /><rect x="13.7" y="4" width="4.8" height="16" rx="1.6" /></Solid>;
