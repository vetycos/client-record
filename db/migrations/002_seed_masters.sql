-- Master data required to operate. Prices and clinical intervals are NOT
-- seeded: they are configured by management / the veterinarians in Settings.

insert into vc.branches (code, name, address, phone) values
  ('SN', 'Shastri Nagar', 'Shastri Nagar, Jammu', null),
  ('MM', 'Marble Market', 'Marble Market, Jammu', null)
on conflict (code) do nothing;

insert into vc.settings (key, value) values
  ('clinic', '{"name":"VETYCOS","tagline":"Veterinary Clinic & Pet Care","city":"Jammu, J&K","phone":"","email":"","gstin":"","invoice_footer":"Thank you for trusting Vetycos with your pet''s care."}'),
  ('billing', '{"allow_negative_stock": false}'),
  ('messaging', '{"whatsapp_template":"Hello {client}, this is a reminder from VETYCOS that {pet}''s {type} is due on {due}. Please call us to book a visit."}')
on conflict (key) do nothing;

insert into vc.product_categories (name, batch_tracked, sort) values
  ('Veterinary Medicines', true, 1),
  ('Vaccines', true, 2),
  ('Injections', true, 3),
  ('Surgical Supplies', false, 4),
  ('Pet Food', false, 5),
  ('Pet Accessories', false, 6),
  ('Grooming Products', false, 7),
  ('General Pet Shop Products', false, 8),
  ('Consumables', false, 9)
on conflict (name) do nothing;

insert into vc.service_categories (name, kind, sort) values
  ('Dr Bhavya – Consultation', 'consultation', 1),
  ('Dr Kamil – Consultation', 'consultation', 2),
  ('Grooming', 'grooming', 3),
  ('Pet Shop', 'pet_shop', 4),
  ('Medicine', 'medicine', 5),
  ('Vaccination', 'vaccination', 6),
  ('Ultrasound', 'ultrasound', 7),
  ('Surgery', 'surgery', 8),
  ('Home Visit', 'home_visit', 9),
  ('Other Services', 'other', 10)
on conflict (name) do nothing;

-- Vaccine names only. Schedules/intervals are configured by the veterinarian
-- under Settings → Vaccines & protocols.
insert into vc.vaccines (name, species, diseases) values
  ('Rabies', '{Dog,Cat}', 'Rabies'),
  ('DHPPi/L (combination)', '{Dog}', 'Distemper, Hepatitis, Parvovirus, Parainfluenza, Leptospirosis'),
  ('Leptospirosis', '{Dog}', 'Leptospirosis'),
  ('Bordetella (Kennel Cough)', '{Dog}', 'Bordetella bronchiseptica'),
  ('Canine Coronavirus', '{Dog}', 'Canine coronavirus'),
  ('Feline Tricat (FVRCP)', '{Cat}', 'Rhinotracheitis, Calicivirus, Panleukopenia')
on conflict (name) do nothing;
