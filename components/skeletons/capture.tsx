"use client";

import { Skeleton } from "boneyard-js/react";

/** Wraps one fixture so `boneyard-js build` can find it ([data-boneyard]) and snapshot its boxes. */
export function CaptureSlot({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <section className="mb-24">
      <Skeleton name={name} loading={false}>
        {children}
      </Skeleton>
    </section>
  );
}
