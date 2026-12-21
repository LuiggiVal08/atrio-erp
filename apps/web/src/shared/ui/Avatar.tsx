import { blobatar } from '@/shared/lib/blobatar-blob';

type AvatarProps = {
  name: string;
  imageUrl?: string | null;
  size?: number;
  className?: string;
  alt?: string;
};

export function Avatar({ name, imageUrl, size = 32, className = '', alt }: AvatarProps) {
  const label = alt ?? name;

  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={label}
        width={size}
        height={size}
        className={`shrink-0 rounded-full object-cover ${className}`.trim()}
        style={{ width: size, height: size }}
      />
    );
  }

  const svg = blobatar(name, { size });
  const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

  return (
    <img
      src={dataUrl}
      alt={label}
      width={size}
      height={size}
      className={`inline-flex shrink-0 overflow-hidden rounded-full ${className}`.trim()}
      style={{ width: size, height: size }}
    />
  );
}
