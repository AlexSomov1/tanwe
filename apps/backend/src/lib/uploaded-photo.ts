export function uploadedPhotoId(url: string | null): string | null {
  return url?.match(/^\/api\/photos\/([a-zA-Z0-9_-]{1,64})$/)?.[1] ?? null;
}
