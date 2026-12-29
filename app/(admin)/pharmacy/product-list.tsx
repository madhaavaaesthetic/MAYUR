"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Trash2 } from "lucide-react";
import Link from "@/components/ui/link";
import { Badge } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { deleteProducts, restoreProduct } from "./actions";

export type ProductRow = { id: string; name: string; detail: string; active: boolean };

/**
 * Pharmacy → Products list. With pharmacy.delete each row gets a tick box and a Delete button, and the
 * ticked rows can be deleted together. Nothing is deleted until the confirmation box is accepted.
 */
export function ProductList({ rows, canDelete }: { rows: ProductRow[]; canDelete: boolean }) {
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
