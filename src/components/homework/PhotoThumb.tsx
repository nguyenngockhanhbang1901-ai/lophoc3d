import { useEffect, useState } from "react";

/** A photo in small: its small copy when there is one, the photo itself when not (or when that fails). */
export function PhotoThumb({
  photo,
  alt,
  className,
}: {
  photo: { url: string; small?: string | undefined };
  alt: string;
  className: string;
}) {
  const [src, setSrc] = useState(photo.small ?? photo.url);
  useEffect(() => setSrc(photo.small ?? photo.url), [photo.small, photo.url]);
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => {
        if (src !== photo.url) setSrc(photo.url);
      }}
    />
  );
}
