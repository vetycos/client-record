-- Copies records from the earlier Vetycos Client Record app (public.owners,
-- public.pets, public.visits, public.reminders) into VETYCOS CLOUD.
-- The legacy tables are only READ — never modified or deleted.
-- Safe to run repeatedly: rows already copied (matched by legacy_id) are skipped.

create or replace function vc.import_legacy() returns jsonb language plpgsql as $fn$
declare
  n_clients int := 0; n_pets int := 0; n_visits int := 0; n_reminders int := 0;
begin
  if to_regclass('public.owners') is null or to_regclass('public.pets') is null then
    return jsonb_build_object('legacy_found', false);
  end if;

  execute $q$
    insert into vc.clients (name, mobile, mobile_norm, whatsapp, email, address, notes,
                            legacy_code, legacy_id, registered_on, created_at)
    select o.name, o.mobile,
           nullif(right(regexp_replace(coalesce(o.mobile,''), '\D', '', 'g'), 10), ''),
           o.whatsapp, o.email, o.address, o.notes, o.code, o.id,
           (o.created_at at time zone 'Asia/Kolkata')::date, o.created_at
    from public.owners o
    on conflict (legacy_id) do nothing $q$;
  get diagnostics n_clients = row_count;

  execute $q$
    insert into vc.pets (client_id, name, species, breed, gender, dob, colour, weight_kg,
                         microchip, allergies, conditions, medical_notes, active,
                         legacy_code, legacy_id, created_at)
    select c.id, p.name, coalesce(nullif(p.species,''), 'Dog'), p.breed,
           case when lower(p.sex) in ('male','m') then 'Male'
                when lower(p.sex) in ('female','f') then 'Female'
                when p.sex is null or p.sex = '' then null else 'Unknown' end,
           p.dob, p.colour, p.weight,
           case when p.microchip is null or p.microchip = '' then null
                when exists (select 1 from vc.pets x where x.microchip = p.microchip) then null
                when (select count(*) from public.pets y where y.microchip = p.microchip) > 1 then null
                else p.microchip end,
           p.allergies, p.alerts,
           concat_ws(E'\n', p.notes,
             case when p.microchip is not null and p.microchip <> '' then 'Legacy microchip: ' || p.microchip end),
           p.active, p.code, p.id, p.created_at
    from public.pets p
    join vc.clients c on c.legacy_id = p.owner_id
    on conflict (legacy_id) do nothing $q$;
  get diagnostics n_pets = row_count;

  if to_regclass('public.visits') is not null then
    execute $q$
      insert into vc.visits (pet_id, client_id, visit_at, visit_type, doctor_name, purpose,
                             diagnosis, treatment, doctor_notes, legacy_amount, legacy_id, created_at)
      select pt.id, pt.client_id,
             (v.visit_date::timestamp + time '10:00') at time zone 'Asia/Kolkata',
             case when v.visit_type in ('consultation','vaccination','deworming','tick_flea','grooming',
                                        'surgery','follow_up','home_visit') then v.visit_type else 'other' end,
             v.staff, v.purpose, v.findings, v.treatment,
             concat_ws(E'\n', v.notes, case when v.next_action is not null then 'Next action: ' || v.next_action end,
                       case when v.visit_type = 'pickup_dropoff' then 'Legacy type: Pick & Drop' end),
             v.amount, v.id, v.created_at
      from public.visits v
      join vc.pets pt on pt.legacy_id = v.pet_id
      on conflict (legacy_id) do nothing $q$;
    get diagnostics n_visits = row_count;
  end if;

  if to_regclass('public.reminders') is not null then
    execute $q$
      insert into vc.reminders (pet_id, client_id, reminder_type, title, item_key, due_date, original_due_date,
                                status, contact_status, last_contacted_at, notes, completed_at,
                                completed_by_source, legacy_id, created_at)
      select pt.id, pt.client_id,
             case r.reminder_type when 'next_grooming' then 'grooming'
                                  when 'follow_up' then 'medical_followup'
                                  when 'vaccination' then 'vaccination'
                                  when 'deworming' then 'deworming'
                                  when 'tick_flea' then 'tick_flea'
                                  else 'other' end,
             coalesce(r.title, r.reminder_type), 'legacy:' || lower(coalesce(r.title, r.reminder_type)),
             r.due_date, r.due_date,
             case when r.status = 'done' then 'completed' else 'open' end,
             case when r.status = 'done' then 'completed'
                  when r.contacted_at is not null then 'spoke_to_client' else 'not_contacted' end,
             r.contacted_at,
             concat_ws(E'\n', r.notes, case when r.assigned_to is not null then 'Assigned to: ' || r.assigned_to end),
             r.completed_at, case when r.status = 'done' then 'legacy' end, r.id, r.created_at
      from public.reminders r
      join vc.pets pt on pt.legacy_id = r.pet_id
      on conflict (legacy_id) do nothing $q$;
    get diagnostics n_reminders = row_count;
  end if;

  return jsonb_build_object('legacy_found', true, 'clients', n_clients, 'pets', n_pets,
                            'visits', n_visits, 'reminders', n_reminders);
end
$fn$;

select vc.import_legacy();
