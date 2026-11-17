import { cn } from "@/lib/utils";

const variants = {
  primary: "bg-primary text-white hover:bg-primary-hover",
  secondary: "bg-surface text-text border border-border hover:bg-surface-sunken",
  ghost: "text-text hover:bg-blush/50",
  destructive: "bg-destructive text-white hover:bg-crimson/90",
} as const;

const sizes = {
  md: "h-10 px-5 text-sm",
  sm: "h-8 px-3.5 text-[13px]",
} as const;

export type ButtonVariant = keyof typeof variants;

/** Class string for buttons and for links styled as buttons. */
export function buttonClass(variant: ButtonVariant = "primary", size: keyof typeof sizes = "md", className?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-colors duration-150",
    "disabled:pointer-events-none disabled:opacity-55",
    variants[variant],
    sizes[size],
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: keyof typeof sizes }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}
