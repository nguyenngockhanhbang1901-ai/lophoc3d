/** The lessons' picture store (see media.functions.ts); plain values, safe for any module. */
export const LESSON_MEDIA_BUCKET = "lesson-media";
export const MAX_LESSON_MEDIA_BYTES = 10 * 1024 * 1024;
export const LESSON_MEDIA_EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;
export type LessonMediaType = keyof typeof LESSON_MEDIA_EXT;
export const LESSON_MEDIA_TYPES = Object.keys(LESSON_MEDIA_EXT) as LessonMediaType[];
export type MediaUploadSlot = { path: string; token: string; url: string };
