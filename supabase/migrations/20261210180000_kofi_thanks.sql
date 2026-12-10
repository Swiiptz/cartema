-- CARTEMA — cagnotte Ko-fi : remerciements et autres devises (10/12/2026).
--  * Nom affiché pour remercier un donateur (display_name) : le nom saisi sur Ko-fi, seulement si le don est public
--    (is_public). L'admin peut le changer (pour mettre le pseudo du joueur) ou l'effacer.
--  * Dons dans une autre devise : convertis en euros à un taux fixe approché (private.kofi_rates, réglable),
--    pour que le total en euros les compte. Devise inconnue : non comptée, signalée à l'admin.
--  * Ajustement admin : nom affiché facultatif.

alter table private.kofi_donations add column display_name text check (display_name is null or length(display_name) between 1 and 40);
alter table private.kofi_donations add column amount_eur numeric(10, 2);
update private.kofi_donations set amount_eur = amount where currency = 'EUR';

create table private.kofi_rates (
  currency text primary key check (currency ~ '^[A-Z]{3}$'),
  eur numeric(10, 4) not null check (eur > 0)
);
alter table private.kofi_rates enable row level security;
-- Taux approchés au 10/12/2026 (un euro de plus ou de moins sur un don n'a pas d'importance ici).
insert into private.kofi_rates (currency, eur) values ('EUR', 1), ('USD', 0.86), ('GBP', 1.17), ('CHF', 1.07), ('CAD', 0.62);

create or replace function public.kofi_webhook(data text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
  v_token text := (select verification_token from private.kofi_settings);
  v_amount numeric;
  v_currency text;
  v_name text;
begin
  begin v := data::jsonb; exception when others then raise exception 'invalid_payload'; end;
  if v_token is null or v->>'verification_token' is distinct from v_token then raise exception 'invalid_token'; end if;
  if coalesce(v->>'kofi_transaction_id', '') = '' then raise exception 'invalid_payload'; end if;
  begin v_amount := (v->>'amount')::numeric; exception when others then raise exception 'invalid_payload'; end;
  if v_amount is null or v_amount <= 0 or v_amount > 10000 then raise exception 'invalid_payload'; end if;
  v_currency := upper(left(coalesce(nullif(v->>'currency', ''), 'EUR'), 3));
  -- Nom gardé seulement pour un don public : c'est ce que le donateur a choisi de montrer.
  if coalesce((v->>'is_public')::boolean, false) then v_name := nullif(left(btrim(v->>'from_name'), 40), ''); end if;
  insert into private.kofi_donations (source, kofi_transaction_id, kind, amount, currency, amount_eur, display_name, received_at)
    values ('kofi', v->>'kofi_transaction_id', left(v->>'type', 40), round(v_amount, 2), v_currency,
            round(v_amount * (select r.eur from private.kofi_rates r where r.currency = v_currency), 2),
            v_name, coalesce((v->>'timestamp')::timestamptz, now()))
    on conflict (kofi_transaction_id) do nothing;
  return case when found then 'ok' else 'duplicate' end;
end $$;

create or replace function public.get_kofi_total() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('total', coalesce(sum(amount_eur), 0),
                            'count', count(*) filter (where source = 'kofi' and amount_eur is not null),
                            'other_currencies', count(*) filter (where amount_eur is null),
                            'last_at', max(received_at) filter (where source = 'kofi'),
                            -- Merci à… : un nom par donateur, le plus récent d'abord.
                            'thanks', coalesce((select jsonb_agg(n.display_name order by n.last desc)
                                                  from (select display_name, max(received_at) as last from private.kofi_donations
                                                         where display_name is not null and amount > 0
                                                         group by display_name order by last desc limit 100) n), '[]'::jsonb))
    from private.kofi_donations
$$;

create or replace function public.admin_kofi_donations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object('total', public.get_kofi_total(),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'source', d.source, 'kind', d.kind, 'amount', d.amount,
                                                           'currency', d.currency, 'amount_eur', d.amount_eur, 'name', d.display_name,
                                                           'received_at', d.received_at, 'note', d.note)
                                        order by d.received_at desc)
                         from (select * from private.kofi_donations order by received_at desc limit 200) d), '[]'::jsonb));
end $$;

drop function public.admin_kofi_adjust(numeric, text);
create function public.admin_kofi_adjust(p_amount numeric, p_note text, p_name text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_admin();
  v_name text := nullif(left(btrim(coalesce(p_name, '')), 40), '');
begin
  if p_amount is null or p_amount = 0 or abs(p_amount) > 10000 then raise exception 'invalid_amount'; end if;
  perform private.audit(v_uid, 'kofi_adjust', null, p_note, null, jsonb_build_object('amount', round(p_amount, 2), 'name', v_name));
  insert into private.kofi_donations (source, amount, amount_eur, note, display_name)
    values ('manual', round(p_amount, 2), round(p_amount, 2), trim(p_note), v_name);
end $$;

-- Change (ou efface, nom vide) le nom affiché d'un don.
create function public.admin_kofi_set_name(p_id bigint, p_name text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_admin();
  v_before text;
  v_name text := nullif(left(btrim(coalesce(p_name, '')), 40), '');
begin
  select display_name into v_before from private.kofi_donations where id = p_id;
  if not found then raise exception 'not_found'; end if;
  perform private.audit(v_uid, 'kofi_set_name', null, p_reason, jsonb_build_object('id', p_id, 'name', v_before),
                        jsonb_build_object('id', p_id, 'name', v_name));
  update private.kofi_donations set display_name = v_name where id = p_id;
end $$;

revoke execute on function public.admin_kofi_adjust(numeric, text, text), public.admin_kofi_set_name(bigint, text, text) from public, anon;
grant execute on function public.admin_kofi_adjust(numeric, text, text), public.admin_kofi_set_name(bigint, text, text) to authenticated;
