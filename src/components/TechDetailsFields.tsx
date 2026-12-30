"use client";

import { ICheck } from "./icons";
import { useT, type TKey } from "@/lib/i18n";
import { BENEFICIARIES, IMPACT_MAX, type Impact } from "@/lib/impact";
import {
  APP_TYPES, BACKUP_OPTIONS, DATABASES, DEPLOY_OPTIONS, DOMAIN_OPTIONS, HOST_PROVIDERS, MONITORING, UPDATE_OPTIONS, USER_SCALE,
  type TechDetails,
} from "@/lib/techDetails";

type Props = { value: TechDetails; onChange: (next: TechDetails) => void };

/** Tick-box chips. `single` lets one stay picked (clicking it again clears it). */
function Choices<T extends string>({ group, options, picked, single, onPick, prefix = "td" }: {
  group: string; prefix?: string; options: readonly T[]; picked: T[]; single?: boolean; onPick: (next: T[]) => void;
}) {
  const t = useT();
  return (
    <div className={`v-sec-pick${single ? " is-single" : ""}`} role={single ? "radiogroup" : "group"}>
      {options.map((o) => {
        const on = picked.includes(o);
        return (
          <button key={o} type="button" role={single ? "radio" : undefined} aria-checked={single ? on : undefined} aria-pressed={single ? undefined : on}
            className={on ? "is-on" : ""}
            onClick={() => onPick(single ? (on ? [] : [o]) : on ? picked.filter((x) => x !== o) : [...picked, o])}>
            <span className="v-sec-box">{on && <ICheck />}</span>{t(`${prefix}.${group}.${o}` as TKey)}
          </button>
        );
      })}
    </div>
  );
}

function Q({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="v-field">
      <span className="v-label"><span>{label}</span>{hint && <span className="v-hint">{hint}</span>}</span>
      {children}
    </div>
  );
}

export function HostingFields({ value, onChange }: Props) {
  const t = useT();
  return (
    <>
      <Q label={t("td.hostQ")}>
        <Choices group="host" single options={HOST_PROVIDERS} picked={value.host ? [value.host] : []}
          onPick={([h]) => onChange({ ...value, host: h, hostOther: h === "other" ? value.hostOther : undefined })} />
        {value.host === "other" && (
          <input className="v-input" style={{ marginTop: 8, maxWidth: 320 }} maxLength={60} placeholder={t("td.hostOtherPh")}
            value={value.hostOther ?? ""} onChange={(e) => onChange({ ...value, hostOther: e.target.value })} />
        )}
      </Q>
      <Q label={t("td.appTypesQ")}>
        <Choices group="appTypes" options={APP_TYPES} picked={value.appTypes ?? []} onPick={(v) => onChange({ ...value, appTypes: v })} />
      </Q>
      <Q label={t("td.domainQ")}>
        <Choices group="domain" single options={DOMAIN_OPTIONS} picked={value.domain ? [value.domain] : []} onPick={([d]) => onChange({ ...value, domain: d })} />
      </Q>
      <Q label={t("td.databaseQ")}>
        <Choices group="database" single options={DATABASES} picked={value.database ? [value.database] : []}
          onPick={([d]) => onChange({ ...value, database: d, databaseOther: d === "other" ? value.databaseOther : undefined })} />
        {value.database === "other" && (
          <input className="v-input" style={{ marginTop: 8, maxWidth: 320 }} maxLength={60} placeholder={t("td.databaseOtherPh")}
            value={value.databaseOther ?? ""} onChange={(e) => onChange({ ...value, databaseOther: e.target.value })} />
        )}
      </Q>
      <Q label={t("td.deployQ")}>
        <Choices group="deploy" single options={DEPLOY_OPTIONS} picked={value.deploy ? [value.deploy] : []} onPick={([d]) => onChange({ ...value, deploy: d })} />
      </Q>
    </>
  );
}

export function CareFields({ value, onChange }: Props) {
  const t = useT();
  return (
    <>
      <Q label={t("td.monitoringQ")}>
        <Choices group="monitoring" options={MONITORING} picked={value.monitoring ?? []}
          onPick={(next) => {
            // "No monitoring yet" and real monitoring exclude each other: keep whichever was just ticked.
            const added = next.find((m) => !(value.monitoring ?? []).includes(m));
            onChange({ ...value, monitoring: added === "none" ? ["none"] : next.filter((m) => m !== "none") });
          }} />
      </Q>
      <Q label={t("td.backupQ")}>
        <Choices group="backup" single options={BACKUP_OPTIONS} picked={value.backup ? [value.backup] : []} onPick={([b]) => onChange({ ...value, backup: b })} />
      </Q>
      <Q label={t("td.updatesQ")}>
        <Choices group="updates" single options={UPDATE_OPTIONS} picked={value.updates ? [value.updates] : []} onPick={([u]) => onChange({ ...value, updates: u })} />
      </Q>
      <Q label={t("td.usersQ")}>
        <Choices group="users" single options={USER_SCALE} picked={value.users ? [value.users] : []} onPick={([u]) => onChange({ ...value, users: u })} />
      </Q>
    </>
  );
}

export function ImpactFields({ value, onChange }: { value: Impact; onChange: (next: Impact) => void }) {
  const t = useT();
  const statement = value.statement ?? "";
  return (
    <>
      <Q label={t("imp.whoQ")}>
        <Choices prefix="imp" group="who" options={BENEFICIARIES} picked={value.who ?? []} onPick={(who) => onChange({ ...value, who })} />
      </Q>
      <Q label={t("imp.statementQ")} hint={`${statement.length}/${IMPACT_MAX}`}>
        <textarea className="v-input" rows={2} maxLength={IMPACT_MAX} placeholder={t("imp.statementPh")}
          value={statement} onChange={(e) => onChange({ ...value, statement: e.target.value })} />
      </Q>
    </>
  );
}
