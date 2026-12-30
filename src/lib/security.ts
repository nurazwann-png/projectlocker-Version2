/** Data security measures a project owner can tick. Stored by id; labels live in i18n as `secm.<id>`. */
export const SECURITY_MEASURES = [
  "https",
  "login",
  "roles",
  "passwordHash",
  "encryption",
  "backup",
  "validation",
  "minimalData",
  "pdpa",
  "auditLog",
  "updates",
] as const;

export type SecurityMeasure = (typeof SECURITY_MEASURES)[number];

export function cleanMeasures(value: unknown): SecurityMeasure[] {
  if (!Array.isArray(value)) return [];
  return SECURITY_MEASURES.filter((m) => value.includes(m));
}
