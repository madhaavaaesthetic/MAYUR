/**
 * Single source for appointment/payment status labels and colors (docs/DESIGN.md §4).
 * Calendar cards, legend chips and badges all read from here.
 */

export const APPOINTMENT_STATUSES = {
  draft: { label: "Draft", color: "var(--color-status-draft)", tint: "transparent", dashed: true },
  tentative: { label: "Tentative", color: "var(--color-status-draft)", tint: "transparent", dashed: true },
  scheduled: { label: "Scheduled", color: "var(--color-status-scheduled)", tint: "var(--color-status-scheduled-tint)" },
  confirmed: { label: "Confirmed", color: "var(--color-status-confirmed)", tint: "var(--color-status-confirmed-tint)" },
  checked_in: { label: "Checked in", color: "var(--color-status-checked-in)", tint: "var(--color-status-checked-in-tint)" },
  engaged: { label: "In treatment", color: "var(--color-status-engaged)", tint: "var(--color-status-engaged-tint)" },
  completed: { label: "Completed", color: "var(--color-status-completed)", tint: "var(--color-status-completed-tint)" },
  no_show: { label: "No-show", color: "var(--color-status-no-show)", tint: "var(--color-status-no-show-tint)" },
  cancelled: { label: "Cancelled", color: "var(--color-status-cancelled)", tint: "var(--color-status-cancelled-tint)" },
  deleted: { label: "Deleted", color: "var(--color-status-cancelled)", tint: "var(--color-status-cancelled-tint)" },
  past_dated: { label: "Past-dated", color: "var(--color-status-scheduled)", tint: "transparent", dashed: true },
} as const;

export type AppointmentStatus = keyof typeof APPOINTMENT_STATUSES;

export const PAYMENT_STATUSES = {
  pending: { label: "Pending", color: "var(--color-status-no-show)", tint: "var(--color-status-no-show-tint)" },
  partial: { label: "Partial", color: "var(--color-status-scheduled)", tint: "var(--color-status-scheduled-tint)" },
  paid: { label: "Paid", color: "var(--color-status-completed)", tint: "var(--color-status-completed-tint)" },
} as const;

export type PaymentStatus = keyof typeof PAYMENT_STATUSES;

export const APPOINTMENT_TYPES = {
  consultation: { label: "Consultation", tint: "var(--color-type-consultation)" },
  counselling: { label: "Counselling", tint: "var(--color-type-counselling)" },
  procedure: { label: "Procedure", tint: "var(--color-type-procedure)" },
  follow_up: { label: "Follow-up", tint: "var(--color-type-follow-up)" },
} as const;

export type AppointmentType = keyof typeof APPOINTMENT_TYPES;
