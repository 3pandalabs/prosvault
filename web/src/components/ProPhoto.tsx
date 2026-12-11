"use client";

import { useState } from "react";
import { API_URL } from "@/lib/api";

/** Public URL for a portfolio photo key (served by the API's no-auth 302 route). */
export function portfolioPhotoUrl(key: string): string {
  return `${API_URL}/uploads/public?key=${encodeURIComponent(key)}`;
}

type ProPhotoProps = {
  photoKey: string;
  alt: string;
  className?: string;
};

/**
 * Renders a pro's portfolio photo from its R2 key via the public image route.
 * Remote keys can't use next/image, so this is a plain <img>. Broken/failed
 * loads hide themselves so a bad key never leaves a broken-image icon behind.
 */
export function ProPhoto({ photoKey, alt, className }: ProPhotoProps) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={portfolioPhotoUrl(photoKey)}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
