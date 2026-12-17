"use client";

import { useLinkStatus } from "next/link";

export function LinkPendingIndicator() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={`nav-link-pending ${pending ? "is-pending" : ""}`} />;
}
