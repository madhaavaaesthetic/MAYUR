"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, CalendarPlus, Heart, Home, Minus, Plus, ShoppingBag, Star, UserRound } from "lucide-react";
import { Button, buttonClass, iconButtonClass } from "@/components/ui/button";
import { FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { formatINR } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  bookVisit,
  cancelOrder,
  cancelVisit,
  checkPromo,
  markAllRead,
  notifyMe,
  payOrder,
  placeOrder,
  rateVisit,
  requestMyData,
  rescheduleVisit,
  sendRequest,
  setCartQty,
  switchProfile,
  toggleFavorite,
} from "@/app/(portal)/p/portal-actions";
import { publicCancel, publicReschedule } from "@/app/r/[token]/actions";

type R = { error?: string; ok?: string; url?: string; id?: string; reviewUrl?: string | null; discount?: number };

function useRun() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<R>, after?: (r: R) => void) =>
    start(async () => {
      setError(null);
      setOk(null);
      const res = await fn();
      if (res.url) {
        window.location.href = res.url;
        return;
      }
      if (res.error) setError(res.error);
      if (res.ok) setOk(res.ok);
      after?.(res);
      router.refresh();
    });
  return { error, ok, pending, run, router };
}

// ───────────── Shell ─────────────

export function ProfileSwitcher({ profiles, active }: { profiles: { id: string; name: string; relation: string }[]; active: string }) {
  const { pending, run } = useRun();
  if (profiles.length < 2) return null;
  return (
    <Select
      aria-label="Whose record"
      value={active}
      disabled={pending}
      onChange={(e) => run(() => switchProfile(e.target.value))}
      className="h-8 max-w-[11rem] text-xs"
    >
      {profiles.map((p) => (
        <option key={p.id} value={p.id}>
          {p.relation === "self" ? `Me (${p.name.split(" ")[0]})` : `${p.name.split(" ")[0]} · ${p.relation}`}
        </option>
      ))}
    </Select>
  );
}

/** Registers the portal service worker (offline shell) and offers "Install app" where the browser supports it. */
export function PwaSupport() {
  const [prompt, setPrompt] = useState<(Event & { prompt: () => Promise<void> }) | null>(null);
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/p/sw.js", { scope: "/p/" }).catch(() => undefined);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as Event & { prompt: () => Promise<void> });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  if (!prompt) return null;
  return (
    <button type="button" onClick={() => prompt.prompt().finally(() => setPrompt(null))} className={buttonClass("secondary", "xs")}>
      Install app
    </button>
  );
}

export function MarkAllRead() {
  const { pending, run } = useRun();
  return (
    <button type="button" disabled={pending} onClick={() => run(() => markAllRead())} className={buttonClass("secondary", "sm")}>
      Mark all read
    </button>
  );
}

export function RequestForm() {
  const [kind, setKind] = useState<"family" | "profile" | "callback" | "other">("callback");
  const [text, setText] = useState("");
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <Select aria-label="Request" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
        <option value="callback">Please call me</option>
        <option value="family">Add a family member to my account</option>
        <option value="profile">Change my details (phone, address…)</option>
        <option value="other">Something else</option>
      </Select>
      <Textarea
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        placeholder={kind === "family" ? "Their name, relation and mobile number" : kind === "profile" ? "What should we change?" : "How can we help?"}
      />
      <Button type="button" size="sm" className="self-end" pending={pending} disabled={text.trim().length < 3} onClick={() => run(() => sendRequest(kind, text), () => setText(""))}>
        Send to the clinic
      </Button>
    </div>
  );
}

// ───────────── Slots (book / reschedule) ─────────────

export type PortalDay = { date: string; state: string; label?: string; slots: { start: number; status: string }[] };
const hhmm = (m: number) => {
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function SlotPicker({
  days,
  mode,
  book,
  appointmentId,
  token,
}: {
  days: PortalDay[];
  mode: "book" | "reschedule" | "token";
  book?: { branchId: string; serviceId: string; staffId: string | null };
  appointmentId?: string;
  token?: string;
}) {
  const firstOpen = days.find((d) => d.slots.some((s) => s.status === "open"))?.date ?? days[0]?.date ?? "";
  const [date, setDate] = useState(firstOpen);
  const [slot, setSlot] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const { error, ok, pending, run, router } = useRun();
  const current = days.find((d) => d.date === date);
  const open = (current?.slots ?? []).filter((s) => s.status === "open");

  const submit = () => {
    if (slot == null) return;
    if (mode === "book" && book) run(() => bookVisit({ ...book, date, start: slot, note }), (r) => r.id && !r.error && router.push(`/p/visits?booked=${r.id}`));
    if (mode === "reschedule" && appointmentId) run(() => rescheduleVisit(appointmentId, date, slot), (r) => !r.error && router.push("/p/visits?moved=1"));
    if (mode === "token" && token) run(() => publicReschedule(token, date, slot));
  };

  if (ok && mode === "token") return <FormMessage tone="success">{ok}</FormMessage>;
  return (
    <div className="flex flex-col gap-4">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [contain:inline-size]" role="listbox" aria-label="Day">
        {days.map((d) => {
          const any = d.slots.some((s) => s.status === "open");
          return (
            <button
              key={d.date}
              type="button"
              disabled={!any}
              onClick={() => (setDate(d.date), setSlot(null))}
              className={cn(
                "flex min-w-16 flex-col items-center rounded-[var(--radius-control)] border px-2 py-2 text-xs",
                d.date === date ? "border-primary bg-primary text-white" : "border-border bg-surface text-text",
                !any && "opacity-40",
              )}
            >
              <span className="font-semibold">{dayLabel(d.date).split(" ")[0]}</span>
              <span>{dayLabel(d.date).split(" ").slice(1).join(" ")}</span>
              {!any && <span className="text-[10px]">{d.state === "full" ? "Full" : d.label ?? "Closed"}</span>}
            </button>
          );
        })}
      </div>
      {open.length ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {open.map((s) => (
            <button
              key={s.start}
              type="button"
              onClick={() => setSlot(s.start)}
              className={cn("rounded-[var(--radius-control)] border px-2 py-2 text-sm tabular-nums", slot === s.start ? "border-primary bg-primary text-white" : "border-border bg-surface hover:border-primary")}
            >
              {hhmm(s.start)}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-text-muted">No free times on this day. Try another day.</p>
      )}
      {mode === "book" && (
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Anything the doctor should know? (optional)" />
      )}
      <Button type="button" pending={pending} disabled={slot == null} onClick={submit}>
        {pending
          ? mode === "book"
            ? "Booking…"
            : "Moving…"
          : mode === "book"
            ? slot == null
              ? "Choose a time"
              : `Book ${dayLabel(date)} · ${hhmm(slot)}`
            : slot == null
              ? "Choose a new time"
              : `Move to ${dayLabel(date)} · ${hhmm(slot)}`}
      </Button>
    </div>
  );
}

export function CancelVisitButton({ id, token }: { id?: string; token?: string }) {
  const [sure, setSure] = useState(false);
  const router = useRouter();
  const { error, ok, pending, run } = useRun();
  if (ok) return <span className="text-xs font-semibold text-status-completed">{ok}</span>;
  return (
    <span className="flex flex-col gap-1">
      {sure ? (
        <span className="flex items-center gap-2 text-xs">
          Cancel this visit?
          <button type="button" disabled={pending} className={buttonClass("danger", "xs")} onClick={() => run(() => (token ? publicCancel(token) : cancelVisit(id!)), (r) => !r.error && !token && router.replace("/p/visits?cancelled=1"))}>
            {pending ? "Cancelling…" : "Yes, cancel"}
          </button>
          <button type="button" className={buttonClass("ghost", "xs")} onClick={() => setSure(false)}>
            Keep it
          </button>
        </span>
      ) : (
        <button type="button" className={buttonClass("danger", "xs")} onClick={() => setSure(true)}>
          Cancel visit
        </button>
      )}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

export function RateVisit({ appointmentId }: { appointmentId: string }) {
  const [rating, setRating] = useState(0);
  const [comments, setComments] = useState("");
  const [rec, setRec] = useState<boolean | null>(null);
  const [review, setReview] = useState<string | null>(null);
  const { error, ok, pending, run } = useRun();
  if (ok)
    return (
      <div className="flex flex-col gap-2 text-sm">
        <FormMessage tone="success">{ok}</FormMessage>
        {review && (
          <a href={review} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "sm", "self-start")}>
            Share it on Google
          </a>
        )}
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} stars`} onClick={() => setRating(n)}>
            <Star className={cn("size-7", n <= rating ? "fill-current text-gold" : "text-border")} aria-hidden />
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={rec === true} onChange={(e) => setRec(e.target.checked)} /> I would recommend the clinic
      </label>
      <Textarea rows={2} value={comments} onChange={(e) => setComments(e.target.value)} maxLength={1000} placeholder="Tell us more (optional)" />
      <Button type="button" size="sm" className="self-start" pending={pending} disabled={!rating} onClick={() => run(() => rateVisit({ appointmentId, rating, wouldRecommend: rec, comments }), (r) => setReview(r.reviewUrl ?? null))}>
        Send feedback
      </Button>
    </div>
  );
}

// ───────────── Shop ─────────────

export function AddToCart({ productId, inCart, max }: { productId: string; inCart: number; max: number }) {
  const [qty, setQty] = useState(Math.max(1, inCart));
  const { error, ok, pending, run } = useRun();
  const limit = Math.min(20, Math.max(0, max));
  if (limit <= 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <div className="flex items-center rounded-full border border-border">
          <button type="button" aria-label="Fewer" className="p-2" onClick={() => setQty((q) => Math.max(1, q - 1))}>
            <Minus className="size-4" aria-hidden />
          </button>
          <span className="w-8 text-center tabular-nums">{qty}</span>
          <button type="button" aria-label="More" className="p-2" onClick={() => setQty((q) => Math.min(limit, q + 1))}>
            <Plus className="size-4" aria-hidden />
          </button>
        </div>
        <Button type="button" pending={pending} onClick={() => run(() => setCartQty(productId, qty))}>
          {inCart ? "Update cart" : "Add to cart"}
        </Button>
      </div>
      {ok && (
        <p className="text-sm text-status-completed">
          {ok}{" "}
          <Link href="/p/shop/cart" className="font-semibold underline">
            View cart
          </Link>
        </p>
      )}
      {error && <FormMessage>{error}</FormMessage>}
    </div>
  );
}

export function FavoriteButton({ productId, on }: { productId: string; on: boolean }) {
  const { pending, run } = useRun();
  return (
    <button type="button" disabled={pending} aria-pressed={on} aria-label={on ? "Remove from favourites" : "Add to favourites"} onClick={() => run(() => toggleFavorite(productId))} className="p-1">
      <Heart className={cn("size-5", on ? "fill-current text-destructive" : "text-text-muted")} aria-hidden />
    </button>
  );
}

export function NotifyMeButton({ productId, branchId }: { productId: string; branchId: string }) {
  const { error, ok, pending, run } = useRun();
  if (ok) return <p className="text-sm text-status-completed">{ok}</p>;
  return (
    <div>
      <Button type="button" variant="secondary" size="sm" pending={pending} onClick={() => run(() => notifyMe(productId, branchId))}>
        Notify me when available
      </Button>
      {error && <FormMessage>{error}</FormMessage>}
    </div>
  );
}

export function CartQty({ productId, qty }: { productId: string; qty: number }) {
  const { pending, run } = useRun();
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center rounded-full border border-border">
        <button type="button" aria-label="Fewer" disabled={pending} className="p-1.5" onClick={() => run(() => setCartQty(productId, qty - 1))}>
          <Minus className="size-3.5" aria-hidden />
        </button>
        <span className="w-6 text-center text-sm tabular-nums">{qty}</span>
        <button type="button" aria-label="More" disabled={pending} className="p-1.5" onClick={() => run(() => setCartQty(productId, qty + 1))}>
          <Plus className="size-3.5" aria-hidden />
        </button>
      </div>
      <button type="button" disabled={pending} className={iconButtonClass("danger")} onClick={() => run(() => setCartQty(productId, 0))}>
        Remove
      </button>
    </div>
  );
}

export function Checkout({ subtotal, branches, defaultBranch, online }: { subtotal: number; branches: { id: string; name: string }[]; defaultBranch: string; online: boolean }) {
  const [branch, setBranch] = useState(defaultBranch);
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState<{ code: string; discount: number } | null>(null);
  const [mode, setMode] = useState<"online" | "at_pickup">(online ? "online" : "at_pickup");
  const [notes, setNotes] = useState("");
  const promo = useRun();
  const { error, ok, pending, run, router } = useRun();
  const total = useMemo(() => subtotal - (applied?.discount ?? 0), [subtotal, applied]);
  return (
    <div className="flex flex-col gap-4">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">Collect from</span>
        <Select value={branch} onChange={(e) => setBranch(e.target.value)}>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </label>
      <div className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">Promo code</span>
        <div className="flex gap-2">
          <Input aria-label="Promo code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={20} placeholder="e.g. WELCOME10" />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-10"
            disabled={promo.pending || code.trim().length < 3}
            onClick={() => promo.run(() => checkPromo(code), (r) => setApplied(r.discount != null && !r.error ? { code: code.trim(), discount: r.discount } : null))}
          >
            Apply
          </Button>
        </div>
        {promo.error && <span role="alert" className="text-xs text-destructive">{promo.error}</span>}
        {applied && <span className="text-xs text-status-completed">{applied.code}: − {formatINR(applied.discount)}</span>}
      </div>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-semibold">Payment</legend>
        <label className={cn("flex items-center gap-2", !online && "opacity-50")}>
          <input type="radio" name="pay" checked={mode === "online"} disabled={!online} onChange={() => setMode("online")} /> Pay online now (UPI / card)
          {!online && <span className="text-xs text-text-muted">· coming soon</span>}
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="pay" checked={mode === "at_pickup"} onChange={() => setMode("at_pickup")} /> Pay when I collect
        </label>
      </fieldset>
      <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Note for the pharmacy (optional)" />
      <dl className="grid grid-cols-2 gap-1 text-sm tabular-nums">
        <dt className="text-text-muted">Items</dt>
        <dd className="text-right">{formatINR(subtotal)}</dd>
        {applied && (
          <>
            <dt className="text-text-muted">Discount</dt>
            <dd className="text-right">− {formatINR(applied.discount)}</dd>
          </>
        )}
        <dt className="font-semibold">To pay</dt>
        <dd className="text-right font-semibold">{formatINR(total)}</dd>
      </dl>
      <p className="-mt-2 text-xs text-text-muted">Prices include GST. Collect at the clinic; a GST invoice is given at pickup.</p>
      <Button type="button" pending={pending} onClick={() => run(() => placeOrder(branch, applied?.code ?? "", mode, notes), (r) => r.id && !r.url && router.push(`/p/shop/orders?placed=${r.id}`))}>
        {mode === "online" ? `Place order & pay ${formatINR(total)}` : "Place order"}
      </Button>
    </div>
  );
}

export function OrderActions({ id, canPay, canCancel }: { id: string; canPay: boolean; canCancel: boolean }) {
  const { error, pending, run } = useRun();
  const [sure, setSure] = useState(false);
  const router = useRouter();
  return (
    <span className="flex flex-wrap items-center gap-3">
      {canPay && (
        <Button type="button" size="sm" pending={pending} onClick={() => run(() => payOrder(id))}>
          Pay now
        </Button>
      )}
      {canCancel &&
        (sure ? (
          <span className="flex items-center gap-2 text-xs">
            Cancel this order?
            <button type="button" disabled={pending} className={buttonClass("danger", "xs")} onClick={() => run(() => cancelOrder(id), (r) => !r.error && router.replace("/p/shop/orders"))}>
              {pending ? "Cancelling…" : "Yes, cancel"}
            </button>
            <button type="button" className={buttonClass("ghost", "xs")} onClick={() => setSure(false)}>
              Keep it
            </button>
          </span>
        ) : (
          <button type="button" className={buttonClass("danger", "xs")} onClick={() => setSure(true)}>
            Cancel order
          </button>
        ))}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

const NAV = [
  { href: "/p", label: "Home", icon: "home" },
  { href: "/p/book", label: "Book", icon: "book" },
  { href: "/p/visits", label: "Visits", icon: "visits" },
  { href: "/p/shop", label: "Shop", icon: "shop" },
  { href: "/p/me", label: "Me", icon: "me" },
] as const;

export function BottomNav({ shop }: { shop: boolean }) {
  const pathname = usePathname();
  const items = NAV.filter((n) => shop || n.href !== "/p/shop");
  const Icon = ({ k }: { k: (typeof NAV)[number]["icon"] }) => {
    const C = { home: Home, book: CalendarPlus, visits: CalendarDays, shop: ShoppingBag, me: UserRound }[k];
    return <C className="size-5" aria-hidden />;
  };
  return (
    <nav aria-label="Portal" className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto flex max-w-2xl justify-around">
        {items.map((n) => {
          const active = n.href === "/p" ? pathname === "/p" : pathname === n.href || pathname.startsWith(`${n.href}/`);
          return (
            <li key={n.href}>
              <Link href={n.href} aria-current={active ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 px-3 py-2 text-[11px] font-semibold", active ? "text-primary" : "text-text-muted")}>
                <Icon k={n.icon} />
                {n.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function DataRequestForm() {
  const [kind, setKind] = useState<"correction" | "erasure">("correction");
  const [notes, setNotes] = useState("");
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <Select aria-label="Request" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
        <option value="correction">Correct my data</option>
        <option value="erasure">Delete my data</option>
      </Select>
      {kind === "erasure" && (
        <p className="text-xs text-text-muted">
          We remove your name and contact details and close your portal account. Bills and medical records are kept as the law requires, but no longer show who you are.
        </p>
      )}
      <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder={kind === "correction" ? "What is wrong and what it should be" : "Reason (optional details)"} />
      <Button type="button" size="sm" variant="secondary" className="self-end" pending={pending} disabled={notes.trim().length < 5} onClick={() => run(() => requestMyData(kind, notes), () => setNotes(""))}>
        Send request
      </Button>
    </div>
  );
}
