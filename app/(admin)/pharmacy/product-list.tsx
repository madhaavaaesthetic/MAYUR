"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Pencil, RotateCcw, Trash2 } from "lucide-react";
import Link from "@/components/ui/link";
import { Badge } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { FormMessage, Input } from "@/components/ui/form";
import { cn, formatDate } from "@/lib/utils";
import { deleteProducts, restoreProduct, setBatchExpiry } from "./actions";

/** Expiry at the current branch: earliest recorded expiry of stock on hand, and whether some stock has none recorded. */
export type ProductExpiry = { next: string | null; missing: boolean; inStock: boolean; branch?: string | null };
export type ProductRow = { id: string; name: string; detail: string; active: boolean; expiry?: ProductExpiry };

/** Days from today (YYYY-MM-DD strings, both in clinic time) to the date. */
const daysTo = (d: string, today: string) => Math.round((Date.parse(d) - Date.parse(today)) / 86_400_000);

/** The expiry chip on a product row. */
export function ExpiryChip({ expiry, today, allBranches }: { expiry?: ProductExpiry; today: string; allBranches?: boolean }) {
  if (!expiry || !expiry.inStock) return <span className="shrink-0 text-xs text-text-muted">{allBranches ? "No stock" : "No stock here"}</span>;
  const chip = (tone: string, text: string) => <span className={cn("shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", tone)}>{text}</span>;
  const missing = expiry.missing && <span className="block text-[11px] text-status-scheduled">Some stock has no expiry</span>;
  if (!expiry.next) return chip("bg-surface-sunken text-text-muted", "No expiry recorded");
  const d = daysTo(expiry.next, today);
  const at = expiry.branch ? ` · ${expiry.branch}` : "";
  return (
    <span className="shrink-0 text-right">
      {d < 0
        ? chip("bg-destructive/10 text-destructive", `Expired ${formatDate(expiry.next)}${at}`)
        : d <= 90
          ? chip("bg-status-scheduled-tint text-status-scheduled", `Exp ${formatDate(expiry.next)}${at}`)
          : chip("bg-surface-sunken text-text", `Exp ${formatDate(expiry.next)}${at}`)}
      {missing}
    </span>
  );
}

/**
 * Pharmacy → Products list. With pharmacy.delete each row gets a tick box and a Delete button, and the
 * ticked rows can be deleted together. Nothing is deleted until the confirmation box is accepted.
 */
export function ProductList({ rows, canDelete, today, allBranches = false }: { rows: ProductRow[]; canDelete: boolean; today: string; allBranches?: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<ProductRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Rows that vanished (deleted, or the list refreshed) drop out of the selection.
  useEffect(() => {
    setPicked((s) => {
      const ids = new Set(rows.map((r) => r.id));
      const next = new Set([...s].filter((id) => ids.has(id)));
      return next.size === s.size ? s : next;
    });
  }, [rows]);

  const all = rows.length > 0 && picked.size === rows.length;
  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const ask = (list: ProductRow[]) => (setError(null), setNotice(null), setConfirm(list));

  const run = () => {
    if (!confirm) return;
    const ids = confirm.map((r) => r.id);
    start(async () => {
      const res = await deleteProducts(ids);
      if (res.error) return setError(res.error);
      setConfirm(null);
      setPicked((s) => new Set([...s].filter((id) => !ids.includes(id))));
      const parts = [
        res.deleted ? `${res.deleted} deleted` : null,
        res.archived ? `${res.archived} with stock or bill history moved to Deleted products (history kept)` : null,
      ].filter(Boolean);
      setNotice(parts.length ? `Done: ${parts.join(", ")}.` : "Nothing to delete: those products were already removed.");
      router.refresh();
    });
  };

  return (
    <>
      {canDelete && rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface-sunken px-5 py-2 text-sm">
          <label className="flex cursor-pointer items-center gap-2 font-medium">
            <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={all} onChange={() => setPicked(all ? new Set() : new Set(rows.map((r) => r.id)))} aria-label="Select all products" />
            {picked.size ? `${picked.size} selected` : "Select all"}
          </label>
          {picked.size > 0 && (
            <>
              <Button type="button" size="sm" variant="destructive" onClick={() => ask(rows.filter((r) => picked.has(r.id)))}>
                <Trash2 className="size-4" aria-hidden /> Delete selected ({picked.size})
              </Button>
              <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setPicked(new Set())}>
                Clear
              </button>
            </>
          )}
        </div>
      )}
      {notice && (
        <div className="border-b border-border px-5 py-2">
          <FormMessage tone="success">{notice}</FormMessage>
        </div>
      )}
      <ul className="divide-y divide-border">
        {rows.map((p) => (
          <li key={p.id} className={cn("flex items-center gap-3 px-5 py-3 text-sm", picked.has(p.id) && "bg-destructive/5")}>
            {canDelete && (
              <input type="checkbox" className="size-4 shrink-0 accent-[var(--color-primary)]" checked={picked.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Select ${p.name}`} />
            )}
            <Link href={`/pharmacy/products/${p.id}`} className="min-w-0 flex-1 hover:underline">
              <span className="font-semibold">{p.name}</span>
              {!p.active && <Badge className="ml-2">Inactive</Badge>}
              <span className="block text-xs text-text-muted">{p.detail}</span>
            </Link>
            <ExpiryChip expiry={p.expiry} today={today} allBranches={allBranches} />
            {canDelete && (
              <button type="button" className={buttonClass("ghost", "xs", "shrink-0 gap-1 text-destructive hover:text-destructive")} onClick={() => ask([p])} aria-label={`Delete ${p.name}`}>
                <Trash2 className="size-4" aria-hidden /> <span className="hidden sm:inline">Delete</span>
              </button>
            )}
          </li>
        ))}
        {!rows.length && <li className="px-5 py-4 text-sm text-text-muted">No products yet. Add them, then enter opening stock under Count &amp; write-off.</li>}
      </ul>
      {confirm && <ConfirmDelete list={confirm} pending={pending} error={error} onCancel={() => (setConfirm(null), setError(null))} onConfirm={run} />}
    </>
  );
}

function ConfirmDelete({ list, pending, error, onCancel, onConfirm }: { list: ProductRow[]; pending: boolean; error: string | null; onCancel: () => void; onConfirm: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel, pending]);
  const one = list.length === 1;
  const shown = list.slice(0, 6);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4 print:hidden" role="alertdialog" aria-modal="true" aria-labelledby="del-title" aria-describedby="del-desc" onClick={(e) => e.target === e.currentTarget && !pending && onCancel()}>
      <div className="w-full max-w-md rounded-[var(--radius-card)] border border-border bg-surface p-6 shadow-[var(--shadow-pop)]">
        <h2 id="del-title" className="text-lg font-semibold text-text">
          {one ? `Delete ${list[0]!.name}?` : `Delete ${list.length} products?`}
        </h2>
        {!one && (
          <ul className="mt-3 max-h-40 list-disc overflow-y-auto pl-5 text-sm text-text">
            {shown.map((p) => (
              <li key={p.id}>{p.name}</li>
            ))}
            {list.length > shown.length && <li className="list-none text-text-muted">and {list.length - shown.length} more</li>}
          </ul>
        )}
        <p id="del-desc" className="mt-3 text-sm text-text-muted">
          {one ? "It will be removed from the product list and from every picker." : "They will be removed from the product list and from every picker."} A product
          that was never used is deleted for good. A product with stock, purchases, bills or prescriptions keeps that history and moves to Deleted products, where it can
          be restored.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancelRef} type="button" disabled={pending} className={buttonClass("ghost", "sm")} onClick={onCancel}>
            Cancel
          </button>
          <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={onConfirm}>
            {pending ? "Deleting…" : one ? "Delete product" : `Delete ${list.length} products`}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Restore button for an archived product (Deleted products list and the product page). */
export function RestoreProductButton({ id }: { id: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        className={buttonClass("ghost", "sm")}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await restoreProduct(id);
            if (res.error) setError(res.error);
            else router.refresh();
          })
        }
      >
        <RotateCcw className="size-4" aria-hidden /> {pending ? "Restoring…" : "Restore"}
      </button>
      {error && (
        <span role="alert" className="max-w-xs text-right text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}

/**
 * Expiry of one stock batch on the product page. Staff with pharmacy.edit can fill in a missing expiry;
 * changing a recorded one needs pharmacy.approve (the database enforces both).
 */
export function BatchExpiry({ batchId, expiry, today, canAdd, canChange }: { batchId: string; expiry: string | null; today: string; canAdd: boolean; canChange: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(expiry ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const editable = expiry ? canChange : canAdd;

  if (open)
    return (
      <span className="flex flex-col items-end gap-1">
        <span className="flex items-center gap-1.5">
          <Input type="date" aria-label="Expiry date" className="h-8 w-40" value={value} min="2000-01-01" onChange={(e) => setValue(e.target.value)} autoFocus />
          <Button
            type="button"
            size="xs"
            pending={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                if (!value) return setError("Pick the expiry date.");
                const res = await setBatchExpiry(batchId, value);
                if (res.error) return setError(res.error);
                setOpen(false);
                router.refresh();
              })
            }
          >
            Save
          </Button>
          <button type="button" disabled={pending} className={buttonClass("ghost", "xs")} onClick={() => (setOpen(false), setValue(expiry ?? ""), setError(null))}>
            Cancel
          </button>
        </span>
        {error && (
          <span role="alert" className="max-w-xs text-right text-xs text-destructive">
            {error}
          </span>
        )}
      </span>
    );

  if (!expiry)
    return editable ? (
      <button type="button" className={buttonClass("secondary", "xs", "gap-1")} onClick={() => setOpen(true)}>
        <CalendarClock className="size-3.5" aria-hidden /> Add expiry
      </button>
    ) : (
      <span className="text-xs text-text-muted">No expiry recorded</span>
    );

  const expired = expiry < today;
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("text-xs", expired ? "font-semibold text-destructive" : daysTo(expiry, today) <= 90 ? "font-medium text-status-scheduled" : "text-text-muted")}>exp {formatDate(expiry)}</span>
      {expired && <Badge tone="danger">Expired</Badge>}
      {editable && (
        <button type="button" className={buttonClass("ghost", "xs", "px-1.5")} onClick={() => setOpen(true)} aria-label="Change expiry date" title="Change expiry date">
          <Pencil className="size-3.5" aria-hidden />
        </button>
      )}
    </span>
  );
}
