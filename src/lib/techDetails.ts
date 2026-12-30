/**
 * Optional "how it's hosted and looked after" answers on a project.
 * Values are stored as ids; labels live in i18n as `td.<group>.<id>`.
 */
export const HOST_PROVIDERS = ["vercel", "netlify", "gcp", "aws", "azure", "firebase", "githubPages", "govServer", "other"] as const;
export const APP_TYPES = ["webApp", "staticSite", "pwa", "mobileApp"] as const;
export const DATABASES = ["postgres", "mysql", "firebase", "supabase", "mongodb", "sheets", "none", "other"] as const;
export const DEPLOY_OPTIONS = ["auto", "manual"] as const;
export const DOMAIN_OPTIONS = ["custom", "provider"] as const;
export const MONITORING = ["userReports", "analytics", "uptime", "errorTracking", "serverLogs", "none"] as const;
export const BACKUP_OPTIONS = ["auto", "manual", "none"] as const;
export const UPDATE_OPTIONS = ["active", "occasional", "inactive"] as const;
export const USER_SCALE = ["lt50", "to500", "to5000", "gt5000"] as const;

export interface TechDetails {
  host?: (typeof HOST_PROVIDERS)[number];
  hostOther?: string;
  appTypes?: (typeof APP_TYPES)[number][];
  domain?: (typeof DOMAIN_OPTIONS)[number];
  database?: (typeof DATABASES)[number];
  databaseOther?: string;
  deploy?: (typeof DEPLOY_OPTIONS)[number];
  monitoring?: (typeof MONITORING)[number][];
  backup?: (typeof BACKUP_OPTIONS)[number];
  updates?: (typeof UPDATE_OPTIONS)[number];
  users?: (typeof USER_SCALE)[number];
}

const one = <T extends string>(list: readonly T[], v: unknown): T | undefined =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined;
const many = <T extends string>(list: readonly T[], v: unknown): T[] =>
  Array.isArray(v) ? list.filter((x) => v.includes(x)) : [];

/** Keeps only known answers, so stored data always matches the options above. */
export function cleanTechDetails(value: unknown): TechDetails {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const host = one(HOST_PROVIDERS, v.host);
  const out: TechDetails = {
    host,
    hostOther: host === "other" && typeof v.hostOther === "string" ? v.hostOther.trim().slice(0, 60) : undefined,
    appTypes: many(APP_TYPES, v.appTypes),
    domain: one(DOMAIN_OPTIONS, v.domain),
    database: one(DATABASES, v.database),
    databaseOther: v.database === "other" && typeof v.databaseOther === "string" ? v.databaseOther.trim().slice(0, 60) : undefined,
    deploy: one(DEPLOY_OPTIONS, v.deploy),
    monitoring: many(MONITORING, v.monitoring),
    backup: one(BACKUP_OPTIONS, v.backup),
    updates: one(UPDATE_OPTIONS, v.updates),
    users: one(USER_SCALE, v.users),
  };
  // "none" can't sit alongside real monitoring
  if (out.monitoring!.length > 1) out.monitoring = out.monitoring!.filter((m) => m !== "none");
  return out;
}

export const hasHosting = (d?: TechDetails) => !!d && !!(d.host || d.appTypes?.length || d.domain || d.database || d.deploy);
export const hasCare = (d?: TechDetails) => !!d && !!(d.monitoring?.length || d.backup || d.updates || d.users);
