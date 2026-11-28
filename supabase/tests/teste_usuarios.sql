-- Testes: usuários e funções
-- Rodar depois de teste_base.sql (reaproveita empresas e usuários).
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create or replace function pg_temp.como(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.espera_erro(sql text, trecho text) returns void language plpgsql as $$
begin
  begin execute sql;
  exception when others then
    if position(trecho in sqlerrm) = 0 then raise exception 'Erro inesperado: % (esperado: %)', sqlerrm, trecho; end if;
    return;
  end;
  raise exception 'Deveria ter falhado: %', sql;
end $$;

-- Rodar depois de teste_listas.sql (usa o arroz e um caixa aberto)
select pg_temp.como('00000000-0000-0000-0000-00000000a001');
create temp table fx(id uuid, n text); grant all on fx to authenticated;
with x as (insert into public.funcoes(nome, nivel, telas, desconto_maximo) values (' Caixa ', 'operador', '{pdv,caixa,clientes,configuracoes,pdv}', 5) returning id) insert into fx select id, 'caixa' from x;
select pg_temp.espera_erro($q$insert into public.funcoes(nome, nivel) values ('caixa', 'operador')$q$, 'funcoes_nome');
select pg_temp.espera_erro($q$insert into public.funcoes(nome, nivel) values ('Gerente', 'gerente')$q$, 'função padrão');
select pg_temp.espera_erro($q$insert into public.funcoes(nome, nivel) values ('Dono', 'administrador')$q$, 'funcoes_nivel_check');
-- Operador recebe a função Caixa
update public.usuarios set funcao_id = (select id from fx) where id = '00000000-0000-0000-0000-00000000a002';
-- O administrador não tira o próprio acesso
select pg_temp.espera_erro($q$update public.usuarios set ativo = false where id = '00000000-0000-0000-0000-00000000a001'$q$, 'própria função');
select pg_temp.espera_erro($q$update public.usuarios set email = 'x@y.com' where id = '00000000-0000-0000-0000-00000000a002'$q$, 'não podem ser alterados');
select pg_temp.espera_erro($q$update public.funcoes set ativa = false where nome = 'Caixa'$q$, 'usuários ativos');
create temp table lu(r jsonb); grant all on lu to authenticated;
insert into lu select public.usuarios_empresa();

-- Operador não mexe em funções nem em usuários e não lista os usuários
select pg_temp.como('00000000-0000-0000-0000-00000000a002');
select pg_temp.espera_erro($q$select public.usuarios_empresa()$q$, 'Somente o administrador');
select pg_temp.espera_erro($q$insert into public.funcoes(nome, nivel) values ('Teste', 'gerente')$q$, 'row-level security');
-- Desconto: até 5% passa, acima não
create temp table vx(r jsonb); grant all on vx to authenticated;
insert into vx select public.finalizar_venda((select id from public.caixas where status = 'aberto' limit 1),
  '[{"produto_id":"00000000-0000-0000-0000-0000000d0a01","quantidade":2}]', '[{"forma":"dinheiro","valor":57}]', 3);
select pg_temp.espera_erro($q$select public.finalizar_venda((select id from public.caixas where status = 'aberto' limit 1),
  '[{"produto_id":"00000000-0000-0000-0000-0000000d0a01","quantidade":2,"desconto":2}]', '[{"forma":"dinheiro","valor":60}]', 2)$q$, 'máximo 5%)');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- Nível da função muda o papel de quem a usa; desativar o último administrador é barrado
update public.funcoes set nivel = 'gerente' where id = (select id from fx);
do $$ begin
  assert (select papel from public.usuarios where id = '00000000-0000-0000-0000-00000000a002') = 'gerente', 'papel segue a função';
  assert (select telas from public.funcoes where id = (select id from fx)) = '{caixa,clientes,pdv}', 'telas sem as do administrador';
  assert (select nome from public.funcoes where id = (select id from fx)) = 'Caixa', 'nome limpo';
  assert (select jsonb_array_length(r) from lu) >= 2, 'lista de usuários';
  assert (select (r->>'total')::numeric from vx) = 57, 'venda com 5% de desconto';
end $$;
select pg_temp.espera_erro($q$update public.usuarios set papel = 'operador' where id = '00000000-0000-0000-0000-00000000a001'$q$, 'pelo menos um administrador');
update public.funcoes set nivel = 'operador' where id = (select id from fx);
