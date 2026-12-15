import "server-only";
import { q } from "./db";

/** Search clients by name, phone (any of 3 numbers), client ID, legacy ID or pet name. */
export async function searchClients(term: string, limit = 50) {
  const t = term.trim();
  const digits = t.replace(/\D/g, "");
  return q<any>(
    `select c.id, c.code, c.name, c.mobile, c.address, c.legacy_code, c.merged_into,
            (select string_agg(p.name, ', ' order by p.name) from vc.pets p where p.client_id = c.id) pets,
            (select max(v.visit_at) from vc.visits v where v.client_id = c.id) last_visit,
            (select coalesce(sum(balance),0) from vc.invoices i where i.client_id = c.id and i.status = 'active') due
       from vc.clients c
      where c.merged_into is null and (
            $1 = '' or c.name ilike '%' || $1 || '%' or upper(c.code) = upper($1) or upper(c.legacy_code) = upper($1)
            or ($2 <> '' and length($2) >= 4 and (c.mobile_norm like '%' || $2 || '%' or regexp_replace(coalesce(c.whatsapp,'') || coalesce(c.alt_phone,''), '\\D', '', 'g') like '%' || $2 || '%'))
            or exists (select 1 from vc.pets p where p.client_id = c.id and (p.name ilike '%' || $1 || '%' or upper(p.code) = upper($1))))
      order by case when lower(c.name) = lower($1) then 0 else 1 end, c.name
      limit $3`,
    [t, digits, limit]
  );
}

export async function searchPets(term: string, species: string | null, limit = 60) {
  const t = term.trim();
  const digits = t.replace(/\D/g, "");
  return q<any>(
    `select p.id, p.code, p.name, p.species, p.breed, p.gender, p.dob, p.dob_estimated, p.active, p.deceased, p.microchip,
            c.id client_id, c.name client, c.mobile,
            (select max(v.visit_at) from vc.visits v where v.pet_id = p.id) last_visit,
            (select count(*)::int from vc.visits v where v.pet_id = p.id) visits
       from vc.pets p join vc.clients c on c.id = p.client_id
      where ($1 = '' or p.name ilike '%' || $1 || '%' or upper(p.code) = upper($1) or upper(p.legacy_code) = upper($1) or p.microchip = $1
             or p.breed ilike '%' || $1 || '%' or c.name ilike '%' || $1 || '%' or ($2 <> '' and length($2) >= 4 and c.mobile_norm like '%' || $2 || '%'))
        and ($3::text is null or p.species = $3)
      order by p.name limit $4`,
    [t, digits, species, limit]
  );
}
