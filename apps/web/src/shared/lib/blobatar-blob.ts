export function blobatar(name: string, options?: { size?: number }): string {
  const size = options?.size || 32;
  const hash = nameToHash(name);
  const hue = hash % 360;
  const initials = getInitials(name);
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="45" fill="hsl(${hue}, 70%, 85%)" />
      <text x="50" y="55" font-family="Arial, sans-serif" font-size="25" text-anchor="middle" fill="#555">${initials}</text>
    </svg>
  `.trim();
}

function nameToHash(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
    hash = hash & hash;
  }
  return Math.abs(hash);
}

function getInitials(name: string): string {
  return (
    name
      .split(' ')
      .map((n) => n[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 2) || '?'
  );
}
