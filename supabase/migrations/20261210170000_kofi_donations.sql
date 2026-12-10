-- CARTEMA — cagnotte Ko-fi automatique (10/12/2026).
--  * Ko-fi prévient le serveur à chaque don (webhook) : Caddy transmet /kofi à public.kofi_webhook(data), au format
--    application/x-www-form-urlencoded que Ko-fi envoie (un champ « data » contenant du JSON).
--  * Le don n'est retenu que si son jeton de vérification est celui de private.kofi_settings (posé sur le serveur
--    par serveur/kofi-jeton.sh, jamais dans le dépôt). Un même don (kofi_transaction_id) n'est compté qu'une fois.
--  * Rien d'identifiant n'est gardé : ni nom, ni e-mail, ni message. Seulement montant, devise, type et date.
--  * Total public (get_kofi_total), en euros seulement ; ajustements à la main par l'admin (remboursement, don reçu
--    ailleurs), journalisés.
--  * Au passage : les illustrations peuvent de nouveau être enregistrées depuis le nouveau serveur
--    (private.assert_art n'acceptait que les adresses *.supabase.co).

create table private.kofi_settings (
  id boolean primary key default true check (id),
  verification_token text not null
);
alter table private.kofi_settings enable row level security;

create table private.kofi_donations (
  id bigint generated always as identity primary key,
  source text not null check (source in ('kofi', 'manual')),
  kofi_transaction_id text unique,
  kind text,
  amount numeric(10, 2) not null,
  currency text not null default 'EUR',
  received_at timestamptz not null default now(),
  note text,
  check ((source = 'kofi') = (kofi_transaction_id is not null))
);
alter table private.kofi_donations enable row level security;

-- Pose ou change le jeton de vérification (appelé sur le serveur seulement).
create function private.set_kofi_token(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_token is null or length(trim(p_token)) < 8 then raise exception 'invalid_token'; end if;
  insert into private.kofi_settings (id, verification_token) values (true, trim(p_token))
    on conflict (id) do update set verification_token = excluded.verification_token;
end $$;
revoke execute on function private.set_kofi_token(text) from public, anon, authenticated;

-- Avis de Ko-fi. Renvoie 'ok', 'duplicate' ; refuse un jeton faux ou un contenu illisible.
create function public.kofi_webhook(data text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
  v_token text := (select verification_token from private.kofi_settings);
  v_amount numeric;
begin
  begin v := data::jsonb; exception when others then raise exception 'invalid_payload'; end;
  if v_token is null or v->>'verification_token' is distinct from v_token then raise exception 'invalid_token'; end if;
  if coalesce(v->>'kofi_transaction_id', '') = '' then raise exception 'invalid_payload'; end if;
  begin v_amount := (v->>'amount')::numeric; exception when others then raise exception 'invalid_payload'; end;
  if v_amount is null or v_amount <= 0 or v_amount > 10000 then raise exception 'invalid_payload'; end if;
  insert into private.kofi_donations (source, kofi_transaction_id, kind, amount, currency, received_at)
    values ('kofi', v->>'kofi_transaction_id', left(v->>'type', 40), round(v_amount, 2),
            upper(left(coalesce(nullif(v->>'currency', ''), 'EUR'), 3)),
            coalesce((v->>'timestamp')::timestamptz, now()))
    on conflict (kofi_transaction_id) do nothing;
  return case when found then 'ok' else 'duplicate' end;
end $$;
revoke execute on function public.kofi_webhook(text) from public;
grant execute on function public.kofi_webhook(text) to anon, authenticated;

-- Total des dons en euros (public : affiché sur la page Soutenir, même sans compte).
create function public.get_kofi_total() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('total', coalesce(sum(amount) filter (where currency = 'EUR'), 0),
                            'count', count(*) filter (where source = 'kofi' and currency = 'EUR'),
                            'other_currencies', count(*) filter (where currency <> 'EUR'),
                            'last_at', max(received_at) filter (where source = 'kofi'))
    from private.kofi_donations
$$;
revoke execute on function public.get_kofi_total() from public;
grant execute on function public.get_kofi_total() to anon, authenticated;

-- Admin : liste et ajustement à la main (montant négatif pour un remboursement).
create function public.admin_kofi_donations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object('total', public.get_kofi_total(),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'source', d.source, 'kind', d.kind, 'amount', d.amount,
                                                           'currency', d.currency, 'received_at', d.received_at, 'note', d.note)
                                        order by d.received_at desc)
                         from (select * from private.kofi_donations order by received_at desc limit 200) d), '[]'::jsonb));
end $$;

create function public.admin_kofi_adjust(p_amount numeric, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_admin();
begin
  if p_amount is null or p_amount = 0 or abs(p_amount) > 10000 then raise exception 'invalid_amount'; end if;
  perform private.audit(v_uid, 'kofi_adjust', null, p_note, null, jsonb_build_object('amount', round(p_amount, 2)));
  insert into private.kofi_donations (source, amount, note) values ('manual', round(p_amount, 2), trim(p_note));
end $$;
revoke execute on function public.admin_kofi_donations(), public.admin_kofi_adjust(numeric, text) from public, anon;
grant execute on function public.admin_kofi_donations(), public.admin_kofi_adjust(numeric, text) to authenticated;

-- ---------------------------------------------------------------- Illustrations sur le nouveau serveur
create or replace function private.assert_art(p_path text, p_meta jsonb) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_path is not null and p_path !~ '^(/illustrations/[A-Za-z0-9._/-]+|https://([a-z0-9]+\.supabase\.co|vps-0f335ab3\.vps\.ovh\.net)/storage/v1/object/public/illustrations/[A-Za-z0-9._/-]+)$'
     or p_path like '%..%' then
    raise exception 'invalid_art_path';
  end if;
  if jsonb_typeof(coalesce(p_meta, '{}'::jsonb)) <> 'object'
     or coalesce(p_meta->>'layout', 'portrait') not in ('portrait', 'full', 'cover', 'fullart')
     or (p_meta ? 'offsetY' and (jsonb_typeof(p_meta->'offsetY') <> 'number' or abs((p_meta->>'offsetY')::numeric) > 40)) then
    raise exception 'invalid_art_meta';
  end if;
end $$;
