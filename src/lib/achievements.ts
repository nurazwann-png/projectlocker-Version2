/** Shared rules for achievements (used by both the browser and the server). */

export const ACHIEVEMENT_LEVELS = ["Sekolah", "Zon", "Daerah", "Negeri", "Kebangsaan", "Antarabangsa"] as const;
export const AWARD_SUGGESTIONS = ["Johan", "Naib Johan", "Tempat Ketiga", "Emas", "Perak", "Gangsa", "Anugerah Khas", "Penyertaan"];

/** Slides, PDFs and pictures. */
export const ACHIEVEMENT_FILE_TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.ms-powerpoint": "PPT",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX",
  "image/jpeg": "JPG",
  "image/png": "PNG",
  "image/webp": "WEBP",
  "image/gif": "GIF",
  "video/mp4": "MP4",
  "video/webm": "WEBM",
  "video/quicktime": "MOV",
};
export const ACHIEVEMENT_FILE_ACCEPT = ".pdf,.ppt,.pptx,image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,.mov";
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const isVideo = (type: string) => type.startsWith("video/");
export const isImage = (type: string) => type.startsWith("image/");
export const maxBytesFor = (type: string) => (isVideo(type) ? MAX_VIDEO_BYTES : MAX_FILE_BYTES);
export const MAX_FILES = 10;
/** Each user's total space for achievement files (photos, videos, documents). */
export const STORAGE_QUOTA_BYTES = 500 * 1024 * 1024;

export interface AchievementFileData {
  id?: string;
  url: string;
  pathname: string;
  name: string;
  contentType: string;
  size: number;
  caption?: string | null;
  /** Small copy of a photo for cards and strips (photos uploaded before this have none). */
  thumbUrl?: string | null;
}

export interface AchievementData {
  id: string;
  projectId: string;
  title: string;
  award: string;
  year: number;
  level: string;
  /** Shown to visitors of share links / QR codes. */
  isPublic?: boolean;
  files: AchievementFileData[];
  createdAt: string;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
