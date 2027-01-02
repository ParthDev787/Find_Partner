import { environment } from '../../../environments/environment';

const PALETTE = [
  ['#fde2e4', '#9d174d'],
  ['#e0f2fe', '#075985'],
  ['#dcfce7', '#166534'],
  ['#fef3c7', '#92400e'],
  ['#ede9fe', '#5b21b6'],
  ['#ffedd5', '#9a3412'],
  ['#cffafe', '#155e75'],
  ['#fce7f3', '#831843'],
  ['#e2e8f0', '#1e293b'],
  ['#fae8ff', '#86198f'],
  ['#ecfccb', '#3f6212'],
  ['#ffe4e6', '#9f1239']
] as const;

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildInitialsAvatar(name?: string | null, seed?: string | null): string {
  const label = (name || seed || 'U').trim();
  const parts = label.split(/\s+/).filter(Boolean);
  const rawInitials = (
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`
      : label.slice(0, 2)
  ).toUpperCase();
  const initials = escapeXml(rawInitials);

  const hashSource = (seed || label).toLowerCase();
  let hash = 0;
  for (let i = 0; i < hashSource.length; i++) {
    hash = ((hash << 5) - hash + hashSource.charCodeAt(i)) | 0;
  }
  const [bg, fg] = PALETTE[Math.abs(hash) % PALETTE.length];

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">` +
    `<rect width="120" height="120" rx="24" fill="${bg}"/>` +
    `<text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" ` +
    `font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="44" font-weight="800" fill="${fg}">${initials}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function resolveMemberAvatar(url?: string | null, name?: string | null, seed?: string | null): string {
  if (!url) return buildInitialsAvatar(name, seed);
  return url.startsWith('/uploads/') ? `${environment.websiteApiBaseUrl}${url}` : url;
}
