-- Usuários e funções: o administrador cadastra os funcionários e cria funções próprias (Caixa, Estoquista, Garçom...).
-- Cada função tem um nível de acesso (gerente ou operador), que continua valendo nas regras do banco,
-- e escolhe as telas que aparecem no menu e o desconto máximo permitido na venda.

create table if not exists public.funcoes (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id),
  nome             text not null,
  nivel            text not null check (nivel in ('gerente','operador')),
  telas            text[] not null default '{}',
  desconto_maximo  numeric(5,2) check (desconto_maximo is null or desconto_maximo between 0 and 100),
  ativa            boolean not null default true,
  criado_em        timestamptz not null default now()
);
create unique index if not exists funcoes_nome on public.funcoes(empresa_id, lower(nome));
alter table public.funcoes enable row level security;
drop trigger if exists funcoes_empresa on public.funcoes;
create trigger funcoes_empresa before insert or update on public.funcoes for each row execute function public.fixar_empresa();
drop policy if exists funcoes_select on public.funcoes;
create policy funcoes_select on public.funcoes for select to authenticated using (empresa_id = public.auth_empresa_id());
drop policy if exists funcoes_admin on public.funcoes;
create policy funcoes_admin on public.funcoes for all to authenticated
  using (empresa_id = public.auth_empresa_id() and public.auth_papel() = 'administrador')
  with check (empresa_id = public.auth_empresa_id() and public.auth_papel() = 'administrador');
grant select, insert, update on public.funcoes to authenticated;

alter table public.usuarios add column if not exists funcao_id uuid references public.funcoes(id);
alter table public.convites add column if not exists funcao_id uuid references public.funcoes(id);

create or replace function public.funcoes_regras()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.nome := trim(coalesce(new.nome, ''));
  if length(new.nome) < 2 then raise exception 'Dê um nome à função'; end if;
  if lower(new.nome) in ('administrador','gerente','operador','operador de caixa') then raise exception 'Este nome é de uma função padrão; escolha outro'; end if;
  new.telas := coalesce(array(select distinct x from unnest(new.telas) x where x not in ('configuracoes','usuarios','revenda') order by 1), '{}');
  if tg_op = 'UPDATE' then
    if not new.ativa and old.ativa and exists (select 1 from public.usuarios where funcao_id = new.id and ativo) then
      raise exception 'Há usuários ativos com esta função; troque a função deles antes de desativá-la';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists funcoes_regras on public.funcoes;
create trigger funcoes_regras before insert or update on public.funcoes for each row execute function public.funcoes_regras();

-- Mudou o nível da função: os usuários dela passam a ter o novo nível (depois de gravar a função)
create or replace function public.funcoes_nivel()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.usuarios set papel = new.nivel where funcao_id = new.id and papel <> new.nivel;
  return null;
end $$;
drop trigger if exists funcoes_nivel on public.funcoes;
create trigger funcoes_nivel after update of nivel on public.funcoes for each row when (new.nivel <> old.nivel) execute function public.funcoes_nivel();

-- Usuários: a função define o nível; ninguém tira o próprio acesso e a empresa nunca fica sem administrador ativo
create or replace function public.usuarios_regras()
returns trigger language plpgsql security definer set search_path = public as $$
declare f public.funcoes;
begin
  new.nome := trim(coalesce(new.nome, ''));
  if length(new.nome) < 2 then raise exception 'Informe o nome do usuário'; end if;
  if new.funcao_id is not null then
    select * into f from public.funcoes where id = new.funcao_id and empresa_id = new.empresa_id;
    if not found then raise exception 'Função inválida'; end if;
    if not f.ativa and (tg_op = 'INSERT' or new.funcao_id is distinct from old.funcao_id) then raise exception 'A função % está desativada', f.nome; end if;
    new.papel := f.nivel;
  end if;
  if tg_op = 'UPDATE' then
    if auth.uid() is not null then
      if new.id <> old.id or new.empresa_id <> old.empresa_id or lower(new.email) <> lower(old.email) then
        raise exception 'O e-mail e a empresa do usuário não podem ser alterados aqui';
      end if;
      if old.id = auth.uid() and (new.papel <> old.papel or not new.ativo) then
        raise exception 'Você não pode mudar a sua própria função nem desativar o seu acesso';
      end if;
    end if;
    if old.papel = 'administrador' and old.ativo and (new.papel <> 'administrador' or not new.ativo)
       and not exists (select 1 from public.usuarios where empresa_id = old.empresa_id and papel = 'administrador' and ativo and id <> old.id) then
      raise exception 'A empresa precisa de pelo menos um administrador ativo';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists usuarios_regras on public.usuarios;
create trigger usuarios_regras before insert or update on public.usuarios for each row execute function public.usuarios_regras();

-- Convite também leva a função
create or replace function public.vincular_convite()
returns trigger language plpgsql security definer set search_path = public as $$
declare c public.convites;
begin
  select * into c from public.convites where lower(email) = lower(new.email) and usado_em is null;
  if found then
    insert into public.usuarios(id, empresa_id, nome, email, papel, funcao_id)
    values (new.id, c.empresa_id, c.nome, new.email, c.papel, c.funcao_id)
    on conflict (id) do nothing;
    update public.convites set usado_em = now() where email = c.email;
  end if;
  return new;
end $$;
revoke execute on function public.vincular_convite() from public, anon, authenticated;

-- Lista para a tela Usuários (administrador): inclui o último acesso
create or replace function public.usuarios_empresa()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_emp uuid := public.auth_empresa_id();
begin
  if public.auth_papel() <> 'administrador' then raise exception 'Somente o administrador'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'id', u.id, 'nome', u.nome, 'email', u.email, 'papel', u.papel, 'ativo', u.ativo, 'funcao_id', u.funcao_id,
            'criado_em', u.criado_em, 'ultimo_acesso', a.last_sign_in_at, 'eu', u.id = auth.uid())
          order by u.ativo desc, u.nome), '[]'::jsonb)
            from public.usuarios u left join auth.users a on a.id = u.id
           where u.empresa_id = v_emp);
end $$;
revoke execute on function public.usuarios_empresa() from public, anon;
grant execute on function public.usuarios_empresa() to authenticated;

create or replace function public.finalizar_venda(
  p_caixa uuid, p_itens jsonb, p_pagamentos jsonb,
  p_desconto numeric default 0, p_cliente uuid default null, p_cpf text default null, p_tabela uuid default null,
  p_receitas jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_emp uuid := public.auth_empresa_id();
  v_papel text := public.auth_papel();
  v_venda uuid; v_num bigint; v_seq smallint := 0; v_item uuid;
  v_sub numeric := 0; v_total numeric; v_pago numeric := 0; v_dinheiro numeric := 0; v_troco numeric;
  it jsonb; pg jsonb; pr public.produtos; v_qtd numeric; v_preco numeric; v_desc numeric; v_vig jsonb;
  v_cli public.clientes; v_sit jsonb; v_conv public.convenios; v_tabela uuid;
  v_forma text; v_valor numeric; v_np int; v_venc date; v_parc numeric; i int;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_a_prazo numeric := 0;
  v_txid text;
  -- Taxa de serviço (mesas e comandas): percentual informado pelo fechamento da comanda
  v_pct_taxa numeric := coalesce(nullif(current_setting('pdv.taxa_servico', true), '')::numeric, 0);
  v_taxa numeric := 0;
  -- Desconto máximo da função do usuário (funções personalizadas)
  v_lim_desc numeric := (select f.desconto_maximo from public.usuarios u join public.funcoes f on f.id = u.funcao_id where u.id = auth.uid());
  v_bruto numeric := 0;
begin
  if v_emp is null then raise exception 'Usuário sem empresa vinculada'; end if;
  if not exists (select 1 from public.caixas where id = p_caixa and empresa_id = v_emp and status = 'aberto') then
    raise exception 'Caixa não está aberto';
  end if;
  if jsonb_array_length(coalesce(p_itens,'[]')) = 0 then raise exception 'Venda sem itens'; end if;
  if coalesce(p_desconto,0) < 0 then raise exception 'Desconto inválido'; end if;
  if p_cliente is not null then
    select * into v_cli from public.clientes where id = p_cliente and empresa_id = v_emp and ativo;
    if not found then raise exception 'Cliente não encontrado'; end if;
  end if;
  -- Tabela informada ou a do cliente
  v_tabela := coalesce(p_tabela, v_cli.tabela_preco_id);
  if v_tabela is not null and not exists (select 1 from public.tabelas_preco where id = v_tabela and empresa_id = v_emp and ativo) then
    raise exception 'Tabela de preço inválida';
  end if;

  v_num := public.proximo_numero(v_emp, 'venda');
  insert into public.vendas(empresa_id, caixa_id, numero, cliente_id, cpf_consumidor, subtotal, desconto, total, operador_id)
  values (v_emp, p_caixa, v_num, p_cliente, coalesce(nullif(p_cpf,''), nullif(v_cli.cpf_cnpj,'')), 0, 0, 0, auth.uid())
  returning id into v_venda;

  for it in select * from jsonb_array_elements(p_itens) loop
    select * into pr from public.produtos where id = (it->>'produto_id')::uuid and empresa_id = v_emp and ativo;
    if not found then raise exception 'Produto não encontrado'; end if;
    if pr.e_grade then raise exception 'Escolha o tamanho e a cor de %', pr.descricao; end if;
    v_qtd := (it->>'quantidade')::numeric;
    if v_qtd is null or v_qtd <= 0 then raise exception 'Quantidade inválida para %', pr.descricao; end if;
    v_vig := public.preco_vigente(pr.id, v_qtd, v_tabela);
    v_preco := coalesce((it->>'preco_unitario')::numeric, (v_vig->>'preco')::numeric);
    -- Preço combinado na ordem de serviço: a conferência é feita pela função de fechamento da OS
    if v_preco <> (v_vig->>'preco')::numeric and v_papel = 'operador' and coalesce(current_setting('pdv.preco_os', true), '') <> 'sim' then
      raise exception 'Preço de % mudou ou exige gerente (vigente %).', pr.descricao, to_char((v_vig->>'preco')::numeric, 'FM999G999G990D00');
    end if;
    v_desc := coalesce((it->>'desconto')::numeric, 0);
    if v_desc < 0 or v_desc > v_qtd * v_preco then raise exception 'Desconto inválido em %', pr.descricao; end if;
    v_seq := v_seq + 1;
    insert into public.venda_itens(empresa_id, venda_id, sequencia, produto_id, descricao, quantidade, preco_unitario, desconto, total,
                                   preco_base, preco_origem, promocao_id)
    values (v_emp, v_venda, v_seq, pr.id, pr.descricao, v_qtd, v_preco, v_desc, round(v_qtd * v_preco - v_desc, 2),
            pr.preco_venda,
            case when v_preco = (v_vig->>'preco')::numeric then v_vig->>'origem' else 'manual' end,
            case when v_preco = (v_vig->>'preco')::numeric then (v_vig->>'promocao_id')::uuid end)
    returning id into v_item;
    perform public.baixar_item_venda(v_emp, v_venda, v_item, pr, v_qtd, (it->>'lote_id')::uuid);
    v_sub := v_sub + round(v_qtd * v_preco - v_desc, 2);
    v_bruto := v_bruto + round(v_qtd * v_preco, 2);
  end loop;

  -- Medicamentos controlados: exige receita para cada produto controlado vendido (inclusive dentro de kit)
  perform public.registrar_receitas(v_emp, v_venda, p_receitas);

  v_total := round(v_sub - coalesce(p_desconto,0), 2);
  if v_total < 0 then raise exception 'Desconto maior que o total'; end if;
  if v_lim_desc is not null and v_bruto > 0 and v_bruto - v_total > round(v_bruto * v_lim_desc / 100, 2) then
    raise exception 'Desconto acima do limite da sua função (máximo %). Peça a um gerente.', replace(trim_scale(v_lim_desc)::text, '.', ',') || '%';
  end if;
  if v_pct_taxa > 0 then
    v_taxa := round(v_total * v_pct_taxa / 100, 2);
    v_total := v_total + v_taxa;
  end if;

  for pg in select * from jsonb_array_elements(coalesce(p_pagamentos,'[]')) loop
    v_forma := pg->>'forma';
    v_valor := round((pg->>'valor')::numeric, 2);
    if v_valor is null or v_valor <= 0 then raise exception 'Valor de pagamento inválido'; end if;

    if v_forma in ('crediario','convenio','vale') then
      if p_cliente is null then raise exception 'Identifique o cliente para receber em %', v_forma; end if;
      if v_cli.bloqueado then raise exception 'Cliente bloqueado para venda a prazo'; end if;
      v_sit := public.situacao_cliente(p_cliente);
    end if;

    if v_forma = 'crediario' then
      if (v_sit->>'em_atraso')::numeric > 0 and v_papel = 'operador' then
        raise exception 'Cliente com parcelas em atraso: venda no crediário exige gerente';
      end if;
      if v_valor + v_a_prazo > (v_sit->>'disponivel')::numeric then
        raise exception 'Limite de crédito insuficiente (disponível %)', to_char((v_sit->>'disponivel')::numeric, 'FM999G999G990D00');
      end if;
      v_a_prazo := v_a_prazo + v_valor;
      v_np := greatest(1, least(24, coalesce((pg->>'parcelas')::int, 1)));
      v_venc := coalesce((pg->>'primeiro_vencimento')::date, v_hoje + 30);
      if v_venc < v_hoje then raise exception 'Primeiro vencimento no passado'; end if;
      for i in 1..v_np loop
        v_parc := case when i < v_np then trunc(v_valor / v_np, 2) else v_valor - trunc(v_valor / v_np, 2) * (v_np - 1) end;
        insert into public.contas_receber(empresa_id, cliente_id, venda_id, origem, parcela, parcelas, valor, vencimento)
        values (v_emp, p_cliente, v_venda, 'crediario', i, v_np, v_parc, (v_venc + make_interval(months => i - 1))::date);
      end loop;
    elsif v_forma = 'convenio' then
      select * into v_conv from public.convenios where id = v_cli.convenio_id and ativo;
      if not found then raise exception 'Cliente sem convênio ativo'; end if;
      insert into public.contas_receber(empresa_id, cliente_id, venda_id, origem, valor, vencimento)
      values (v_emp, p_cliente, v_venda, 'convenio', v_valor, public.vencimento_convenio(v_conv.dia_fechamento, v_conv.dias_vencimento, v_hoje));
    elsif v_forma = 'vale' then
      if v_valor > (v_sit->>'vale')::numeric then raise exception 'Saldo de vale-troca insuficiente'; end if;
      insert into public.creditos_cliente(empresa_id, cliente_id, valor, origem, referencia_id)
      values (v_emp, p_cliente, -v_valor, 'venda', v_venda);
    end if;

    -- Cartão na maquininha: bandeira, autorização e NSU vão para a NFC-e (grupo card)
    if v_forma in ('debito','credito') and nullif(pg->>'bandeira','') is not null
       and (pg->>'bandeira') !~ '^(0[1-9]|1[0-9]|2[0-7]|99)$' then
      raise exception 'Bandeira do cartão inválida';
    end if;
    -- PIX dinâmico: a cobrança precisa estar paga no banco, com o mesmo valor, e não pode ser usada duas vezes
    v_txid := nullif(pg->>'pix_txid','');
    if v_txid is not null then
      if v_forma <> 'pix' then raise exception 'Cobrança PIX informada em outra forma de pagamento'; end if;
      update public.pix_cobrancas set venda_id = v_venda
       where empresa_id = v_emp and txid = v_txid and status = 'concluida' and venda_id is null and valor = v_valor;
      if not found then raise exception 'A cobrança PIX % não está paga, tem outro valor ou já foi usada', v_txid; end if;
    end if;
    insert into public.venda_pagamentos(empresa_id, venda_id, forma, valor, autorizacao, bandeira, nsu, credenciadora_cnpj, pix_txid)
    values (v_emp, v_venda, v_forma, v_valor, nullif(left(pg->>'autorizacao', 20),''),
            case when v_forma in ('debito','credito') then nullif(pg->>'bandeira','') end,
            case when v_forma in ('debito','credito') then nullif(left(pg->>'nsu', 20),'') end,
            case when v_forma in ('debito','credito') then nullif(regexp_replace(coalesce(pg->>'credenciadora_cnpj',''), '\D', '', 'g'),'') end,
            v_txid);
    v_pago := v_pago + v_valor;
    if v_forma = 'dinheiro' then v_dinheiro := v_dinheiro + v_valor; end if;
  end loop;
  if v_pago < v_total then raise exception 'Pagamento insuficiente'; end if;
  v_troco := v_pago - v_total;
  if v_troco > v_dinheiro then raise exception 'Troco só pode sair de pagamento em dinheiro'; end if;

  update public.vendas set subtotal = v_sub, desconto = coalesce(p_desconto,0), total = v_total, troco = v_troco, taxa_servico = v_taxa where id = v_venda;
  return jsonb_build_object('venda_id', v_venda, 'numero', v_num, 'total', v_total, 'troco', v_troco, 'taxa_servico', v_taxa);
end $$;
grant execute on function public.finalizar_venda(uuid, jsonb, jsonb, numeric, uuid, text, uuid, jsonb) to authenticated;
revoke execute on function public.finalizar_venda(uuid, jsonb, jsonb, numeric, uuid, text, uuid, jsonb) from anon, public;


