-- Emergency protocol step 4 pointed to Operations → Equipment; issues are reported under Issues & requests.
update public.settings
set value = to_jsonb(replace(value #>> '{}', 'report it (Operations → Equipment)', 'report it (Operations → Issues & requests)'))
where key = 'emergency.protocol' and jsonb_typeof(value) = 'string';
