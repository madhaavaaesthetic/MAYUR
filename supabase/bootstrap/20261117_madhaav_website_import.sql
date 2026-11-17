-- Client data imported from the Madhaav Aesthetic website source (d:\Freelance\madhav\madhaav-web,
-- src/lib/site.ts, src/data/{doctors,categories,treatments-*,keywords}.ts). Run once on 2026-11-17 via MCP.
-- Not a migration: client data, kept as a record. Re-running would fail on unique keys (by design).
--
-- Deliberately NOT imported: prices. The site's ranges are "typical Indian market ranges", not Madhaav
-- prices, so they are kept only as a note in each service description. Branch prices stay empty
-- until the clinic sets them, and website-derived packages are created INACTIVE for review.
-- Assumptions to confirm with the client are marked  -- CONFIRM.

do $$
declare
  biz uuid;
  bam uuid; tna uuid; bhw uuid;
  c_restore uuid; c_regrow uuid; c_skin uuid; c_derm uuid; c_well uuid; c_consult uuid;
  d_mannu uuid; d_kapil uuid; d_vinay uuid; d_rajesh uuid;
  svc record; pkg uuid; tpl uuid; i int; w int;
begin
  select id into biz from public.businesses where name = 'Madhaav Aesthetic';
  select id into bam from public.branches where business_id = biz and code = 'BAM';

  -- ── Business ──
  update public.businesses set legal_name = 'Madhaav Aesthetic and Cure Vibe Clinic' where id = biz;

  -- ── Branches (site.ts) ──
  update public.branches set
    name = 'Berhampur',
    phone = '+919116004333',
    address = jsonb_build_object(
      'line1', 'Room No. 36, BDA Complex, New Bus Stand', 'locality', 'Aurobinda Nagar',
      'city', 'Brahmapur', 'district', 'Ganjam', 'state', 'Odisha', 'state_code', 'OD', 'postal_code', '760004',
      'geo', jsonb_build_object('lat', 19.3129609, 'lng', 84.8023602),
      'maps_url', 'https://maps.google.com/?cid=7195382621818988740',
      'note', 'Flagship clinic with an operation theatre for FUE hair transplants.')
  where id = bam;

  insert into public.branches (business_id, code, name, invoice_prefix, phone, address)
  values (biz, 'TNA', 'Thane West', 'MAY/TNA', '+919769765901', jsonb_build_object(  -- CONFIRM code TNA
      'line1', 'Shop No. 5, Nakhwa Enclave, Opp. Naupada Police Station', 'locality', 'Vishnu Nagar, Naupada',
      'city', 'Thane', 'district', 'Thane', 'state', 'Maharashtra', 'state_code', 'MH', 'postal_code', '400602',
      'geo', jsonb_build_object('lat', 19.1890295, 'lng', 72.9678343),
      'maps_url', 'https://maps.google.com/?cid=5733233205223239754',
      'hfr_id', 'IN2710050569'))
  returning id into tna;

  insert into public.branches (business_id, code, name, invoice_prefix, phone, address)
  values (biz, 'BHW', 'Bhiwadi', 'MAY/BHW', '+919116004222', jsonb_build_object(  -- renamed to BW on 2026-11-18 (user)
      'line1', 'First Floor, D-11, Madhav Marg, Bhagat Singh Colony', 'locality', 'U.I.T.',
      'city', 'Bhiwadi', 'district', 'Khairthal-Tijara', 'state', 'Rajasthan', 'state_code', 'RJ', 'postal_code', '301019',
      'geo', jsonb_build_object('lat', 28.2057328, 'lng', 76.8113928),
      'maps_url', 'https://maps.google.com/?cid=16550247746303103683',
      'note', 'Dedicated laser suite and treatment rooms. Nearest clinic for Delhi NCR.'))
  returning id into bhw;

  -- ── Hours: Mon–Sun 10:00–20:00 with a 13:00–16:00 break, all branches ──
  for w in 0..6 loop
    insert into public.working_hours (branch_id, weekday, opens_at, closes_at)
      select b, w, '10:00', '20:00' from unnest(array[bam, tna, bhw]) b;
    insert into public.working_hour_breaks (branch_id, weekday, starts_at, ends_at, label)
      select b, w, '13:00', '16:00', 'Afternoon break' from unnest(array[bam, tna, bhw]) b;
  end loop;

  -- ── Rooms (starting set from the site's clinic notes) ── CONFIRM actual rooms
  insert into public.rooms (branch_id, name, space_type) values
    (bam, 'Consultation Room', 'consultation'), (bam, 'Procedure Room', 'procedure'), (bam, 'Operation Theatre', 'ot'),
    (tna, 'Consultation Room', 'consultation'), (tna, 'Procedure Room', 'procedure'),
    (bhw, 'Consultation Room', 'consultation'), (bhw, 'Laser Suite', 'laser'), (bhw, 'Treatment Room', 'procedure');

  -- ── Business settings (site.ts + booking.ts) ──
  insert into public.settings (business_id, branch_id, key, value) values
    (biz, null, 'contact.email', '"support@madhaavaaesthetic.com"'),
    (biz, null, 'contact.phone', '"+919116004333"'),
    (biz, null, 'contact.alt_phones', '["+919116004222", "+919769765901", "+919337339712"]'),
    (biz, null, 'contact.whatsapp', '"+919116004333"'),
    (biz, null, 'contact.website', '"https://madhaavaaesthetic.com"'),
    (biz, null, 'brand.display_name', '"Madhaav Aesthetic & Cure Vibe Clinics"'),
    (biz, null, 'brand.tagline', '"Timeless Beauty, Expertly Delivered."'),
    (biz, null, 'social.instagram', '"https://www.instagram.com/madhaav_aesthetics/"'),
    (biz, null, 'social.threads', '"https://www.threads.net/@madhaav_aesthetics"'),
    (biz, null, 'social.justdial', '"https://www.justdial.com/Berhampur-Odisha/Madhaav-Aesthetic-Cure-Vibe-Clinics-Near-New-Bus-Stand-Aurobinda-Nagar/9999PX680-X680-210501140505-D6T4_BZDET"'),
    (biz, null, 'booking.slot_minutes', '30'),
    (biz, null, 'booking.slot_capacity', '2'),
    (biz, null, 'booking.days_ahead', '21'),
    (biz, null, 'booking.min_notice_minutes', '60'),
    (biz, null, 'promo.free_consultation_weekday', '3'),
    (biz, null, 'payments.emi_partners', '["SaveIN", "Bajaj Finserv Health"]'),
    (biz, bam, 'contact.whatsapp', '"+919116004333"'),
    (biz, tna, 'contact.whatsapp', '"+919116004333"'),
    (biz, bhw, 'contact.whatsapp', '"+919116004222"'),
    (biz, bam, 'reviews.google_url', '"https://maps.google.com/?cid=7195382621818988740"'),
    (biz, tna, 'reviews.google_url', '"https://maps.google.com/?cid=5733233205223239754"'),
    (biz, bhw, 'reviews.google_url', '"https://maps.google.com/?cid=16550247746303103683"');

  -- ── Doctors (doctors.ts) — profiles without logins; logins are linked later ──
  insert into public.staff_profiles (business_id, role_key, home_branch_id, full_name, specialization)
    values (biz, 'super_admin', bam, 'Dr. Mannu Singgh', 'Founder · Trichologist & Dermatologist')  -- CONFIRM owner = super admin
    returning id into d_mannu;
  insert into public.staff_profiles (business_id, role_key, home_branch_id, full_name, specialization)
    values (biz, 'doctor', tna, 'Dr. Kapil Patil', 'Hair Transplant Surgeon (MBBS, PGDMT) · visiting from Mumbai')
    returning id into d_kapil;
  insert into public.staff_profiles (business_id, role_key, home_branch_id, full_name, specialization)
    values (biz, 'doctor', tna, 'Dr. Vinay Chouksey', 'Hair Transplant · Laser & Cosmetic Surgeon (MS) · visiting from Mumbai')
    returning id into d_vinay;
  insert into public.staff_profiles (business_id, role_key, home_branch_id, full_name, specialization)
    values (biz, 'doctor', bam, 'Dr. Rajesh Kumar Behera', 'Aesthetic Treatment Consultant (MBBS)')  -- CONFIRM home branch
    returning id into d_rajesh;
  insert into public.staff_branches (staff_id, branch_id) values
    (d_mannu, tna), (d_mannu, bhw),          -- "Berhampur · Thane · Bhiwadi"
    (d_kapil, bam), (d_kapil, bhw),          -- visiting surgeons: all clinics  -- CONFIRM
    (d_vinay, bam), (d_vinay, bhw);

  -- ── Service categories (categories.ts) + a consultation category ──
  insert into public.service_categories (business_id, name, sort) values (biz, 'Consultation', 0) returning id into c_consult;
  insert into public.service_categories (business_id, name, sort) values (biz, 'Hair Restoration', 1) returning id into c_restore;
  insert into public.service_categories (business_id, name, sort) values (biz, 'Hair Regrowth', 2) returning id into c_regrow;
  insert into public.service_categories (business_id, name, sort) values (biz, 'Skin & Glow', 3) returning id into c_skin;
  insert into public.service_categories (business_id, name, sort) values (biz, 'Clinical Dermatology', 4) returning id into c_derm;
  insert into public.service_categories (business_id, name, sort) values (biz, 'Cure Vibe Wellness', 5) returning id into c_well;

  -- ── Services (22 website treatments + consultation) ──
  -- Duration = the site's per-session time (upper bound) so bookings don't overrun.
  -- GST: 18% on cosmetic/aesthetic services; 0% on medical (consultation-based) care, which is
  -- exempt as healthcare by a clinical establishment.  -- CONFIRM all GST rates + SAC codes with the CA.
  insert into public.services (business_id, category_id, code, name, duration_minutes, gst_rate, requires_staff_role, description)
  select biz, cat, code, name, mins, gst, role, descr from (values
    (c_consult, 'CONSULT', 'Consultation', 30, 0, 'doctor', 'Doctor consultation (free on Wednesdays per the website).'),
    (c_restore, 'HT',      'Hair Transplant', 480, 18, 'doctor', 'Procedure 6–8 hrs, usually 1 session. Market guide on website: ₹45,000 – ₹1,00,000 per procedure.'),
    (c_restore, 'FUE',     'FUE Hair Transplant', 480, 18, 'doctor', 'Up to ~3,500 grafts per session. Market guide on website: ₹35 – ₹70 per graft.'),
    (c_restore, 'BEARD',   'Beard & Moustache Transplant', 360, 18, 'doctor', 'Procedure 4–6 hrs, 800–2,000 grafts. Market guide on website: ₹40,000 – ₹1,20,000 per procedure.'),
    (c_restore, 'SMP',     'Scalp Micro-Pigmentation (SMP)', 240, 18, null, '2–3 sessions of 2–4 hrs. Market guide on website: ₹30,000 – ₹1,00,000 per course.'),
    (c_regrow,  'HAIRLOSS','Hair Loss & Hair Fall Treatment', 30, 0, 'doctor', 'Trichoscopy + labs; medical plan. Market guide on website: ₹2,000 – ₹6,000 per month (in-clinic sessions extra).'),
    (c_regrow,  'FHL',     'Female Hair Loss Treatment', 30, 0, 'doctor', 'PCOS · thyroid · iron work-up; medical plan. Market guide on website: ₹2,000 – ₹6,000 per month.'),
    (c_regrow,  'PRP',     'PRP Hair Treatment', 60, 18, null, 'Session 45–60 min; course 4–6 sessions every 4 weeks. Market guide on website: ₹3,000 – ₹8,000 per session.'),
    (c_regrow,  'GFC',     'GFC Hair Treatment', 45, 18, null, 'Session ~45 min; course 3–6 sessions every 4–6 weeks. Market guide on website: ₹5,000 – ₹7,000 per session.'),
    (c_regrow,  'EXO',     'Duta-Exosome Hair Regrowth Therapy', 40, 18, null, 'Session ~40 min; course 3–4 sessions every 4–6 weeks. Market guide on website: ₹10,000 – ₹25,000 per session.'),
    (c_regrow,  'QR678',   'QR678 Neo Hair Treatment', 30, 18, null, 'Session ~30 min; course 6–8 sessions every 3–4 weeks. Market guide on website: ₹6,000 – ₹15,000 per session.'),
    (c_regrow,  'ALOPECIA','Alopecia Areata Treatment', 30, 0, 'doctor', 'Autoimmune; first regrowth 4–8 weeks. Market guide on website: ₹1,500 – ₹5,000 per session.'),
    (c_skin,    'LHR',     'Laser Hair Reduction', 60, 18, null, 'Session 15–90 min by area; course 6–8 sessions every 4–6 weeks. Market guide on website: ₹4,000 – ₹6,000 per session.'),
    (c_skin,    'HYDRA',   'Hydrafacial', 60, 18, null, 'Session 45–60 min; ideal every 3–4 weeks. Market guide on website: ₹3,000 – ₹8,000 per session.'),
    (c_skin,    'CARBON',  'Carbon Peel (Laser Toning)', 40, 18, null, 'Session ~40 min; course 4–6 sessions every 2–3 weeks. Market guide on website: ₹2,500 – ₹6,000 per session.'),
    (c_skin,    'CHEMPEEL','Chemical Peels', 30, 18, null, 'Session 20–30 min; course 4–6 peels every 2–4 weeks. Market guide on website: ₹1,500 – ₹5,000 per session.'),
    (c_skin,    'PIGMENT', 'Pigmentation & Melasma Treatment', 45, 18, null, 'Cosmelan, peels, laser. Market guide on website: ₹2,500 – ₹8,000 per session.'),
    (c_skin,    'TATTOO',  'Laser Tattoo Removal', 30, 18, null, 'Session 10–30 min; 4–10 sessions every 6–8 weeks. Market guide on website: ₹2,000 – ₹8,000 per session.'),
    (c_derm,    'ACNE',    'Acne & Acne Scar Treatment', 30, 18, null, 'Medical + procedures. Market guide on website: ₹1,500 – ₹5,000 per session (peel / procedure).'),
    (c_derm,    'ECZEMA',  'Eczema Treatment', 30, 0, 'doctor', 'Consultation-based; medicines typically ₹500 – ₹3,000 per month (website).'),
    (c_derm,    'PSORIASIS','Psoriasis Treatment', 30, 0, 'doctor', 'Consultation-based; medicines typically ₹800 – ₹4,000 per month (website).'),
    (c_derm,    'FUNGAL',  'Fungal Infection Treatment', 30, 0, 'doctor', 'Consultation-based; course 2–12 weeks; medicines typically ₹500 – ₹2,500 per month (website).'),
    (c_well,    'IBS',     'IBS Care (Irritable Bowel Syndrome)', 30, 0, 'doctor', 'Diet + lifestyle + Rx; review every 4–6 weeks. Consultation-based (website).')
  ) as v (cat, code, name, mins, gst, role, descr);

  -- ── Package drafts from the website's course/interval stats (INACTIVE until priced & approved) ──
  -- sessions = upper end of the course; gap = lower end of the interval (minimum safe spacing).
  for svc in
    select s.id as service_id, s.category_id, v.code, v.name, v.sessions, v.gap, v.note
    from (values
      ('PRP',      'PRP Hair Therapy – 6 sessions',        6, 28, 'Website: course 4–6 sessions, every 4 weeks.'),
      ('GFC',      'GFC Hair Therapy – 6 sessions',        6, 28, 'Website: course 3–6 sessions, every 4–6 weeks.'),
      ('EXO',      'Exosome Hair Therapy – 4 sessions',    4, 28, 'Website: course 3–4 sessions, every 4–6 weeks.'),
      ('QR678',    'QR678 Neo – 8 sessions',               8, 21, 'Website: course 6–8 sessions, every 3–4 weeks.'),
      ('LHR',      'Laser Hair Reduction – 8 sessions',    8, 28, 'Website: course 6–8 sessions, every 4–6 weeks.'),
      ('CARBON',   'Carbon Peel – 6 sessions',             6, 14, 'Website: course 4–6 sessions, every 2–3 weeks.'),
      ('CHEMPEEL', 'Chemical Peel – 6 sessions',           6, 14, 'Website: course 4–6 peels, every 2–4 weeks.'),
      ('TATTOO',   'Laser Tattoo Removal – 6 sessions',    6, 42, 'Website: 4–10 sessions, every 6–8 weeks.')
    ) as v (code, name, sessions, gap, note)
    join public.services s on s.business_id = biz and s.code = v.code
  loop
    insert into public.packages (business_id, category_id, code, name, total_sessions, gst_rate, kind, is_active, description)
      values (biz, svc.category_id, 'PKG-' || svc.code, svc.name, svc.sessions, 18, 'indication', false,
              'Draft from website — set branch prices and confirm the plan before activating. ' || svc.note)
      returning id into pkg;
    for i in 1..svc.sessions loop
      insert into public.package_session_templates (package_id, seq, name, gap_days)
        values (pkg, i, 'Session ' || i, case when i = 1 then 0 else svc.gap end)
        returning id into tpl;
      insert into public.package_session_template_services (template_id, service_id) values (tpl, svc.service_id);
    end loop;
  end loop;
end $$;
