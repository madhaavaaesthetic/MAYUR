-- 056 · M8 security pass: trigger functions are never called directly; no EXECUTE for anon / public.
revoke all on function app.appointments_before_write(), app.appointments_after_write(), app.patients_before_write(), app.audit_row(),
  app.notify_external_booking(), app.appointments_assign_ref(), app.wallet_apply(), app.package_session_follow_appointment(), app.photos_consent_gate()
  from public, anon;
