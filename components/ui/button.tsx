import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const variants = {
  primary: "bg-primary text-white shadow-[0_1px_2px_rgb(10_42_94/0.18)] hover:bg-primary-hover",
  secondary: "bg-surface text-primary border border-border hover:border-primary/40 hover:bg-primary-tint/60",
  ghost: "text-text-muted hover:bg-surface-sunken hover:text-text",
  destructive: "bg-destructive text-white hover:bg-crimson/90",
  /** Outline danger: cancel / remove / void when the action is not the main one. */
  danger: "bg-surface text-destructive border border-destructive/35 hover:bg-status-no-show-tint hover:border-destructive/60",
} as const;

const sizes = {
  md: "h-10 px-5 text-sm",
  sm: "h-9 px-3.5 text-[13px]",
  /** Row-level actions inside lists and tables. */
  xs: "h-7 px-2.5 text-xs",
} as const;

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

/** Class string for buttons and for links styled as buttons. */
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(
    "inline-flex select-none items-center justify-center gap-1.5 rounded-full font-semibold whitespace-nowrap",
    "transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out",
    "active:translate-y-px active:scale-[0.98]",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
    "[&_svg]:size-4 [&_svg]:shrink-0",
    variants[variant],
    sizes[size],
    className,
  );
}

/** Round icon-only button (remove a row, close, clear) with a finger-sized target. Always pair with an aria-label. */
export function iconButtonClass(tone: "default" | "danger" = "default", className?: string) {
  return cn(
    "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors duration-150",
    "active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    "disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4",
    tone === "danger" ? "hover:bg-status-no-show-tint hover:text-destructive" : "hover:bg-surface-sunken hover:text-text",
    className,
  );
}

/**
 * Button with an optional `pending` state: shows a spinner, keeps its width, and blocks a second click
 * while the action runs (so nothing is saved twice).
 */
export function Button({
  variant = "primary",
  size = "md",
  pending = false,
  className,
  disabled,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; pending?: boolean }) {
  return (
    <button className={buttonClass(variant, size, className)} disabled={disabled || pending} aria-busy={pending || undefined} {...props}>
      {pending && <Loader2 className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
