import Link from "@/components/ui/link";
import { ArrowLeft } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** "Back to …" button. One look everywhere, so people always know how to go back a step. */
export function BackLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={buttonClass("ghost", "sm", cn("-ml-2 self-start print:hidden", className))}>
      <ArrowLeft aria-hidden />
      {children}
    </Link>
  );
}
