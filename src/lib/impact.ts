/** Who a project helps and what difference it makes. Labels live in i18n as `imp.who.<id>`. */
export const BENEFICIARIES = ["students", "teachers", "parents", "schoolLeaders", "officers", "community"] as const;
export const IMPACT_MAX = 200;

export interface Impact {
  who?: (typeof BENEFICIARIES)[number][];
  statement?: string;
}

export function cleanImpact(value: unknown): Impact {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    who: Array.isArray(v.who) ? BENEFICIARIES.filter((b) => (v.who as unknown[]).includes(b)) : [],
    statement: typeof v.statement === "string" ? v.statement.trim().slice(0, IMPACT_MAX) : "",
  };
}

export const hasImpact = (i?: Impact) => !!i && !!(i.who?.length || i.statement);
