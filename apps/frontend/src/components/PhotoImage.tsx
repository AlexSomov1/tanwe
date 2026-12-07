import { useEffect, useState } from "react";
import { apiFetchBlob } from "@/lib/api";
import { isUploadedPhoto } from "@/lib/photos";

/** Authenticated uploaded photos cannot use a plain <img src> request. */
export function PhotoImage({ url, alt, className }: { url: string; alt: string; className?: string }) {
  const [source, setSource] = useState<string | null>(isUploadedPhoto(url) ? null : url);

  useEffect(() => {
    if (!isUploadedPhoto(url)) { setSource(url); return; }
    let active = true;
    let objectUrl: string | null = null;
    setSource(null);
    void apiFetchBlob(url).then(blob => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setSource(objectUrl);
    }).catch(() => { if (active) setSource(null); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url]);

  return source ? <img src={source} alt={alt} className={className} /> : null;
}
