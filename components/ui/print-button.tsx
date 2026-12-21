"use client";

import { Printer } from "lucide-react";
import { buttonClass } from "@/components/ui/button";

/** Prints the current page (pages hide their chrome with print: classes). */
export function PrintButton({ label = "Print" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass("secondary", "sm", "print:hidden")}>
      <Printer className="size-3.5" aria-hidden /> {label}
    </button>
  );
}
