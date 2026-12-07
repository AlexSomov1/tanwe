import { apiFetch } from "./api";

export const isUploadedPhoto = (url: string) => /^\/api\/photos\/[a-zA-Z0-9_-]+$/.test(url);

/** Resize and normalize files from Photos or Files before sending them. */
export async function preparePhoto(file: File): Promise<Blob> {
  if (file.size > 25 * 1024 * 1024) throw new Error("Фото слишком большое. Выбери файл до 25 МБ");
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    try {
      await image.decode();
    } catch {
      throw new Error("Не удалось открыть изображение. Попробуй другое фото");
    }
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    if (!longest) throw new Error("Не удалось открыть изображение. Попробуй другое фото");
    const scale = Math.min(1, 1600 / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Не удалось обработать фото на этом устройстве");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob || blob.size > 5 * 1024 * 1024) throw new Error("Не удалось подготовить фото. Попробуй другое изображение");
    return blob;
  } finally {
    URL.revokeObjectURL(source);
  }
}

export async function uploadPhoto(path: string, file: File) {
  const body = await preparePhoto(file);
  return apiFetch<{ photoUrl: string }>(path, { method: "PUT", body, headers: { "Content-Type": "image/jpeg" } });
}
