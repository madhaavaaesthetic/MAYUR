"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { forwardRef } from "react";

type Props = React.ComponentProps<typeof NextLink>;

/**
 * App-wide Link. Next's default prefetches every link that scrolls into view; on a page with a sidebar,
 * lists and filter chips that is 10–20 full server renders at once, which overruns the Worker's CPU
 * budget and shows up as random 503s (health check, 23 Nov 2026). Here a page is warmed only when the
 * pointer rests on, or a finger touches, its link — one request, just before the click.
 * Pass `prefetch` explicitly to get Next's own behaviour for a specific link.
 */
const Link = forwardRef<HTMLAnchorElement, Props>(function Link({ prefetch, onMouseEnter, onTouchStart, ...props }, ref) {
  const router = useRouter();
  if (prefetch !== undefined) return <NextLink ref={ref} prefetch={prefetch} onMouseEnter={onMouseEnter} onTouchStart={onTouchStart} {...props} />;
  const warm = () => {
    const href = typeof props.href === "string" ? props.href : props.href?.pathname ? `${props.href.pathname}${props.href.search ?? ""}` : null;
    if (href && href.startsWith("/") && !href.startsWith("//")) {
      try {
        router.prefetch(href);
      } catch {
        /* prefetch is an optimisation only */
      }
    }
  };
  return (
    <NextLink
      ref={ref}
      prefetch={false}
      onMouseEnter={(e) => {
        onMouseEnter?.(e);
        warm();
      }}
      onTouchStart={(e) => {
        onTouchStart?.(e);
        warm();
      }}
      {...props}
    />
  );
});

export default Link;
