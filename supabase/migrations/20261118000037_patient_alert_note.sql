-- 037 · Patient alert note (TrueAtoms "customer note — visible before appointments"): a short
-- instruction staff must see before every visit (allergy, sensitivity, VIP, prefers female staff…).
alter table public.patients add column alert_note text check (alert_note is null or length(alert_note) <= 300);
comment on column public.patients.alert_note is 'Shown as a banner on appointments, consultations and tasks, and flagged on calendar cards.';
