"use client";

import { useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { FormMessage, Input, Select } from "@/components/ui/form";
import { linkFamily, unlinkFamily } from "@/app/(admin)/patients/actions";

export type FamilyLink = { id: string; name: string; code: string; relation: string; guardian: boolean; direction: "manages" | "managed_by" };

const RELATIONS = ["child", "spouse", "parent", "sibling", "grandparent", "other"];

/** Family links on the patient profile; "can manage in the portal" lets this patient open and book for the relative. */
export function FamilyEditor({ patientId, links, canEdit }: { patientId: string; links: FamilyLink[]; canEdit: boolean }) {
  const router = useRouter();
  const [lookup, setLookup] = useState("");
  const [relation, setRelation] = useState("child");
  const [guardian, setGuardian] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; ok?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      setOk(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else {
        setOk(r.ok ?? null);
        after?.();
        router.refresh();
      }
    });
  return (
    <div className="flex flex-col gap-3 p-5 text-sm">
      {links.length ? (
        <ul className="flex flex-col gap-2">
          {links.map((l) => (
            <li key={`${l.direction}-${l.id}`} className="flex flex-wrap items-center gap-2">
              <Link href={`/patients/${l.id}`} className="font-semibold text-text hover:underline">
                {l.name}
              </Link>
              <span className="font-mono text-xs text-text-muted">{l.code}</span>
              <span className="text-text-muted">· {l.direction === "manages" ? l.relation : `${l.relation} of`}</span>
              {l.guardian && <Badge tone="info">{l.direction === "manages" ? "Manages in portal" : "Managed by them"}</Badge>}
              {canEdit && l.direction === "manages" && (
                <button type="button" disabled={pending} onClick={() => run(() => unlinkFamily(patientId, l.id))} className="ml-auto text-xs text-text-muted hover:text-destructive">
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-text-muted">No family members linked.</p>
      )}
      {canEdit && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          {error && <FormMessage>{error}</FormMessage>}
          {ok && <FormMessage tone="success">{ok}</FormMessage>}
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Relative's patient number or mobile" placeholder="Patient number or mobile" value={lookup} onChange={(e) => setLookup(e.target.value)} className="min-w-48 flex-1" />
            <Select aria-label="Relation" value={relation} onChange={(e) => setRelation(e.target.value)} className="w-36">
              {RELATIONS.map((r) => (
                <option key={r} value={r}>
                  {r[0]!.toUpperCase() + r.slice(1)}
                </option>
              ))}
            </Select>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} /> This patient can open and book for them in the patient portal
          </label>
          <Button type="button" size="sm" variant="secondary" className="self-end" pending={pending} onClick={() => run(() => linkFamily(patientId, lookup, relation, guardian), () => setLookup(""))}>
            Link family member
          </Button>
        </div>
      )}
    </div>
  );
}
