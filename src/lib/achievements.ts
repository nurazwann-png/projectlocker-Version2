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
};
export const ACHIEVEMENT_FILE_ACCEPT = ".pdf,.ppt,.pptx,image/jpeg,image/png,image/webp,image/gif";
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FILES = 10;

export interface AchievementFileData {
  id?: string;
  url: string;
  pathname: string;
  name: string;
  contentType: string;
  size: number;
}

export interface AchievementData {
  id: string;
  projectId: string;
  title: string;
  award: string;
  year: number;
  level: string;
  files: AchievementFileData[];
  createdAt: string;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
