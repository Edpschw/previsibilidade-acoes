-- Real Terms — contas e carteiras dos usuários no Supabase (aba Carteira, carteira.js).
--
-- Rode no SQL Editor do projeto do Supabase (ou pelo conector do Supabase). É idempotente: pode rodar de novo.
--
-- Use um projeto do Supabase SÓ para as contas, separado da base de dados do site (o segredo DATABASE_URL de
-- scripts/carregar_base.py). A chave publicável deste projeto vai no site, à vista de todos; se as tabelas da base
-- estivessem no mesmo projeto, sem regras por linha, ficariam abertas para leitura e escrita pela API.
--
-- Segurança: Row Level Security (regras de acesso por linha). Cada pessoa logada só lê, cria, altera e apaga as
-- próprias linhas; quem não entrou (papel anon) não vê nada. O dono de cada linha vem do login (auth.uid()), nunca
-- do navegador, e não pode ser trocado depois.

-- ---------------------------------------------------------------- lançamentos

create table if not exists public.transacao (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ticker      text not null check (ticker ~ '^[A-Z0-9]{4,8}$'),
  tipo        text not null check (tipo in ('compra', 'venda')),
  data        date not null check (data >= date '1990-01-01'),
  quantidade  numeric(20, 6) not null check (quantidade > 0 and quantidade <= 10000000000),
  preco       numeric(18, 6) not null check (preco > 0 and preco <= 10000000),
  custos      numeric(18, 2) not null default 0 check (custos >= 0 and custos <= 10000000),
  criado_em   timestamptz not null default now()
);
comment on table public.transacao is 'Compras e vendas de ações de cada usuário (aba Carteira do Real Terms). Preço e custos em R$.';

create index if not exists transacao_dono_data on public.transacao (user_id, data);

-- ---------------------------------------------------------------- acesso: só o dono

alter table public.transacao enable row level security;

drop policy if exists "transacao: dono lê" on public.transacao;
create policy "transacao: dono lê" on public.transacao
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "transacao: dono cria" on public.transacao;
create policy "transacao: dono cria" on public.transacao
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "transacao: dono altera" on public.transacao;
create policy "transacao: dono altera" on public.transacao
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "transacao: dono apaga" on public.transacao;
create policy "transacao: dono apaga" on public.transacao
  for delete to authenticated using ((select auth.uid()) = user_id);

-- quem não entrou não tem nada; quem entrou só escreve os campos do lançamento (id, dono e data de registro vêm do banco)
revoke all on public.transacao from anon, authenticated;
grant select, delete on public.transacao to authenticated;
grant insert (ticker, tipo, data, quantidade, preco, custos) on public.transacao to authenticated;
grant update (ticker, tipo, data, quantidade, preco, custos) on public.transacao to authenticated;

-- ---------------------------------------------------------------- limite por conta (o mesmo de carteira.js)

create or replace function public.transacao_limite() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.transacao where user_id = new.user_id) >= 5000 then
    raise exception 'limite de lançamentos por conta (5000)' using errcode = 'P0001';
  end if;
  return new;
end
$$;
revoke all on function public.transacao_limite() from public, anon, authenticated;

drop trigger if exists transacao_limite on public.transacao;
create trigger transacao_limite before insert on public.transacao
  for each row execute function public.transacao_limite();

-- Reversão atômica com as permissões e as políticas por linha da sessão.
create or replace function public.desfazer_importacao(ids uuid[], esperado jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  atual jsonb;
  removidas integer;
begin
  if auth.uid() is null or coalesce(cardinality(ids),0) not between 1 and 5000 then
    raise exception 'lote_invalido';
  end if;
  -- Trava as linhas em ordem fixa e confere inclusive as outras operações.
  select jsonb_object_agg(t.id::text, jsonb_build_array(t.ticker,t.tipo,t.data,t.quantidade,t.preco,t.custos))
    into atual
    from (select * from public.transacao where user_id = auth.uid() order by id for update) t;
  if atual is null or atual is distinct from esperado then
    raise exception 'carteira_alterada';
  end if;
  delete from public.transacao where user_id = auth.uid() and id = any(ids);
  get diagnostics removidas = row_count;
  if removidas <> cardinality(ids) then
    raise exception 'carteira_alterada';
  end if;
  return removidas;
end
$$;
revoke all on function public.desfazer_importacao(uuid[], jsonb) from public, anon;
grant execute on function public.desfazer_importacao(uuid[], jsonb) to authenticated;

-- Caixa opcional. O navegador informa o titular para impedir gravação em outra sessão.
create table if not exists public.caixa_carteira (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revisao uuid not null,
  extrato jsonb not null check (
    jsonb_typeof(extrato) = 'object'
    and extrato ? 'mov' and jsonb_typeof(extrato->'mov') = 'array'
    and jsonb_array_length(extrato->'mov') between 1 and 5000
    and extrato ? 'ajustes' and jsonb_typeof(extrato->'ajustes') = 'object'
    and octet_length(extrato::text) <= 1500000
  )
);
alter table public.caixa_carteira enable row level security;
revoke all on public.caixa_carteira from public, anon, authenticated;
grant select, insert, delete on public.caixa_carteira to authenticated;
grant update (extrato,revisao) on public.caixa_carteira to authenticated;
drop policy if exists "caixa do titular" on public.caixa_carteira;
create policy "caixa do titular" on public.caixa_carteira for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Divisão das posições em estratégias, sem alterar as transações nem o caixa.
create table if not exists public.estrategias_carteira (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revisao uuid not null,
  extrato jsonb not null check (
    jsonb_typeof(extrato) = 'object'
    and extrato ? 'grupos' and jsonb_typeof(extrato->'grupos') = 'array'
    and jsonb_array_length(extrato->'grupos') between 1 and 50
    and extrato ? 'partes' and jsonb_typeof(extrato->'partes') = 'array'
    and jsonb_array_length(extrato->'partes') <= 5000
    and octet_length(extrato::text) <= 1000000
  )
);
alter table public.estrategias_carteira enable row level security;
revoke all on public.estrategias_carteira from public, anon, authenticated;
grant select, insert, delete on public.estrategias_carteira to authenticated;
grant update (extrato,revisao) on public.estrategias_carteira to authenticated;
drop policy if exists "estratégias do titular" on public.estrategias_carteira;
create policy "estratégias do titular" on public.estrategias_carteira for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Pesquisa voluntária, uma resposta por dia e conta.
create table if not exists public.pesquisa_excel (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dia date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  interesse boolean not null,
  primary key(user_id,dia)
);
alter table public.pesquisa_excel enable row level security;
revoke all on public.pesquisa_excel from public, anon, authenticated;
grant select, delete on public.pesquisa_excel to authenticated;
grant insert (interesse) on public.pesquisa_excel to authenticated;
drop policy if exists "consultar resposta" on public.pesquisa_excel;
create policy "consultar resposta" on public.pesquisa_excel for select to authenticated
  using ((select auth.uid())=user_id);
drop policy if exists "retirar resposta" on public.pesquisa_excel;
create policy "retirar resposta" on public.pesquisa_excel for delete to authenticated
  using ((select auth.uid())=user_id);
drop policy if exists "participar uma vez por dia" on public.pesquisa_excel;
create policy "participar uma vez por dia" on public.pesquisa_excel for insert to authenticated
  with check ((select auth.uid())=user_id and dia between date '2026-12-27' and date '2027-01-25');

-- A proteção de sessão e exclusão deve permanecer ativa ao reaplicar a base.
-- Uma linha por sessão, sem dados da carteira.
begin;
create schema if not exists rt_privado;
revoke all on schema rt_privado from public, anon;
grant usage on schema rt_privado to authenticated;

create table if not exists rt_privado.atividade (
  sessao uuid primary key references auth.sessions(id) on delete cascade,
  instante timestamptz not null
);
alter table rt_privado.atividade enable row level security;
revoke all on rt_privado.atividade from public, anon, authenticated;

-- A renovação do token não conta como interação e não reinicia o prazo.
create or replace function rt_privado.sessao_valida(recente boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
    left join rt_privado.atividade a on a.sessao = s.id
    where s.id = (auth.jwt()->>'session_id')::uuid and s.user_id = auth.uid()
      and coalesce(a.instante,s.created_at) > now() - interval '30 minutes'
      and (not recente or s.created_at > now() - interval '5 minutes')
      and (auth.jwt()->>'aal' = 'aal2' or not exists (
        select 1 from auth.mfa_factors f where f.user_id = s.user_id and f.status = 'verified'
      ))
  )
$$;
revoke all on function rt_privado.sessao_valida(boolean) from public, anon;
grant execute on function rt_privado.sessao_valida(boolean) to authenticated;

create or replace function public.registrar_atividade_carteira()
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not rt_privado.sessao_valida() then return false; end if;
  insert into rt_privado.atividade(sessao,instante)
    values ((auth.jwt()->>'session_id')::uuid,now())
    on conflict (sessao) do update set instante=greatest(rt_privado.atividade.instante, excluded.instante);
  return true;
end
$$;
revoke all on function public.registrar_atividade_carteira() from public, anon;
grant execute on function public.registrar_atividade_carteira() to authenticated;

-- Restritivas. As políticas de titularidade continuam obrigatórias.
do $$
declare t text;
begin
  foreach t in array array['transacao','caixa_carteira','estrategias_carteira','pesquisa_excel'] loop
    execute format('drop policy if exists sessao_ativa on public.%I',t);
    execute format('create policy sessao_ativa on public.%I as restrictive for all to authenticated
      using ((select rt_privado.sessao_valida())) with check ((select rt_privado.sessao_valida()))',t);
  end loop;
end $$;

create or replace function public.apagar_minha_conta() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not rt_privado.sessao_valida(true) then raise exception 'login_recente_necessario'; end if;
  delete from auth.users where id = auth.uid();
end
$$;
revoke all on function public.apagar_minha_conta() from public, anon;
grant execute on function public.apagar_minha_conta() to authenticated;
commit;
