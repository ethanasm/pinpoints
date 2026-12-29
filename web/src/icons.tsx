const line = { fill: "none", stroke: "currentColor", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": true } as const;

export const SearchIcon = () => (
  <svg class="icon teal" width="20" height="20" viewBox="0 0 20 20" stroke-width="2" {...line}><circle cx="8.5" cy="8.5" r="6" /><path d="M13 13l4.5 4.5" /></svg>
);
export const PinIcon = () => (
  <svg class="icon teal" width="20" height="24" viewBox="0 0 20 24" stroke-width="2" {...line}><path d="M10 22.5c4.5-5 8-8.7 8-12.7a8 8 0 1 0-16 0c0 4 3.5 7.7 8 12.7z" /><circle cx="10" cy="9.8" r="2.6" /></svg>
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
