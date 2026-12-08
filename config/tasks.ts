/** Care-task vocabulary shared by the assign form, task list and task page. */

export const TASK_KINDS = {
  procedure: { label: "Procedure", defaultRole: "technician", hint: "Laser, PRP, peel, hair-transplant assistance…" },
  dispense: { label: "Dispense prescription", defaultRole: "pharmacist", hint: "Pharmacy prepares and hands over the medicines." },
  counselling: { label: "Counselling / quotation", defaultRole: "counsellor", hint: "Explain the plan, prepare a quotation." },
  investigation: { label: "Investigation / lab", defaultRole: "front_desk", hint: "Arrange tests and collect reports." },
  follow_up: { label: "Book follow-up", defaultRole: "front_desk", hint: "Call the patient and book the next visit." },
  billing: { label: "Billing / dues", defaultRole: "front_desk", hint: "Raise an invoice or collect dues." },
  other: { label: "Other", defaultRole: "front_desk", hint: "" },
} as const;
export type TaskKind = keyof typeof TASK_KINDS;

/** Roles a task can be sent to (anyone of the role in that branch can pick it up). */
export const TASK_ROLES = {
  technician: "Technicians",
  therapist: "Therapists",
  doctor: "Doctors",
  pharmacist: "Pharmacists",
  counsellor: "Counsellors",
  front_desk: "Front desk",
  branch_manager: "Branch managers",
} as const;

export const TASK_STATUSES = {
  open: { label: "To do", tone: "warning" },
  in_progress: { label: "In progress", tone: "info" },
  done: { label: "Done", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
} as const;
export type TaskStatus = keyof typeof TASK_STATUSES;

export const TASK_OUTCOMES = ["Completed as planned", "Partly completed", "Not done — patient declined", "Not done — contraindication found", "Referred back to doctor"] as const;

export type TaskDetails = {
  steps?: string[];
  parameters?: { label: string; value: string }[];
  service_id?: string | null;
  /** Products the doctor chose when prescribing the procedure. */
  products?: { product_id: string; qty: number }[];
};
export type TaskReport = {
  notes?: string;
  steps_done?: string[];
  parameters?: { label: string; value: string }[];
  consumables?: string;
  body_part_ids?: string[];
  outcome?: string;
  complications?: string;
};
