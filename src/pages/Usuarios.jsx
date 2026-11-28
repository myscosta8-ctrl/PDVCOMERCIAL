import { useEffect, useMemo, useState } from 'react'
import { supabase, mensagemErro } from '../lib/supabase.js'
import { chamarFuncao } from '../lib/servidor.js'
import { dataHora, lerNumero } from '../lib/formato.js'
import { useSessao } from '../lib/sessao.js'
import { GRUPOS, PAPEIS, telasDoNivel } from '../lib/menu.js'
import { Botao, Cabecalho, Campo, Etiqueta, Lista, TelaSuspensa, Vazio, useAviso } from '../components/ui.jsx'

const NIVEIS = {
  operador: { texto: 'Operador', ajuda: 'Vende e atende: caixa, orçamentos, clientes, consulta de produtos. Preço abaixo da tabela e cancelamentos pedem um gerente.' },
  gerente: { texto: 'Gerente', ajuda: 'Também compras, estoque, preços, financeiro, notas fiscais, relatórios e cancelamentos. Não mexe nas configurações da empresa.' },
}
const PADRAO = [
  { valor: 'administrador', texto: 'Administrador', detalhe: 'Acesso a tudo, inclusive usuários e configurações' },
  { valor: 'gerente', texto: 'Gerente', detalhe: NIVEIS.gerente.ajuda },
  { valor: 'operador', texto: 'Operador de caixa', detalhe: NIVEIS.operador.ajuda },
]
const quem = (n) => (n === 1 ? '1 usuário' : `${n} usuários`)

// Senha inicial fácil de ditar: duas sílabas, quatro números
export function gerarSenha() {
  const s = ['ba', 'be', 'ca', 'co', 'da', 'de', 'fa', 'lu', 'ma', 'mo', 'na', 'pa', 'ri', 'sa', 'to', 'vi']
  const r = crypto.getRandomValues(new Uint32Array(3))
  return s[r[0] % 16] + s[r[1] % 16] + s[(r[0] >>> 8) % 16] + String(r[2] % 10000).padStart(4, '0')
}

export default function Usuarios() {
  const avisar = useAviso()
  const perfil = useSessao()
  const [usuarios, setUsuarios] = useState(null)
  const [funcoes, setFuncoes] = useState([])
  const [editUsuario, setEditUsuario] = useState(null)
  const [editFuncao, setEditFuncao] = useState(null)
  const [mostrar, setMostrar] = useState('ativos')

  const carregar = async () => {
    const [{ data, error }, { data: fs }] = await Promise.all([
      supabase.rpc('usuarios_empresa'),
      supabase.from('funcoes').select('*').order('nome'),
    ])
    if (error) { avisar(mensagemErro(error), 'erro'); return }
    setUsuarios(data ?? []); setFuncoes(fs ?? [])
  }
  useEffect(() => { carregar() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const nomeFuncaoDe = (u) => funcoes.find((f) => f.id === u.funcao_id)?.nome || PAPEIS[u.papel]
  const lista = (usuarios ?? []).filter((u) => (mostrar === 'ativos' ? u.ativo : mostrar === 'inativos' ? !u.ativo : true))
  const usoFuncao = (id) => (usuarios ?? []).filter((u) => u.funcao_id === id && u.ativo).length

  return (
    <div className="mx-auto max-w-7xl">
      <Cabecalho titulo="Usuários e funções" descricao="Cadastre os funcionários e defina o que cada função pode ver e fazer">
        <Botao variante="secundario" icone="mais" onClick={() => setEditFuncao({ nome: '', nivel: 'operador', telas: ['pdv', 'caixa', 'clientes'], desconto_maximo: '', ativa: true })}>Nova função</Botao>
        <Botao icone="mais" onClick={() => setEditUsuario({ nome: '', email: '', senha: gerarSenha(), escolha: 'operador' })}>Novo usuário</Botao>
      </Cabecalho>

      <section className="cartao overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-papel-200 p-4 dark:border-noite-700">
          <h2 className="titulo-secao">Usuários</h2>
          <div className="w-52"><Lista valor={mostrar} onMudar={setMostrar} opcoes={[{ valor: 'ativos', texto: 'Ativos' }, { valor: 'inativos', texto: 'Desativados' }, { valor: 'todos', texto: 'Todos' }]} /></div>
        </div>
        {usuarios === null ? <p className="p-5 text-sm text-tinta-400">Carregando…</p> : !lista.length ? (
          <Vazio icone="usuario" titulo="Nenhum usuário neste filtro" texto="Cadastre os funcionários com Novo usuário." />
        ) : (
          <div className="overflow-x-auto">
            <table className="tabela w-full text-[0.95rem]">
              <thead><tr><th>Nome</th><th>E-mail</th><th>Função</th><th>Nível de acesso</th><th>Último acesso</th><th>Situação</th></tr></thead>
              <tbody>
                {lista.map((u) => (
                  <tr key={u.id} className="cursor-pointer" onClick={() => setEditUsuario({ ...u, escolha: u.funcao_id || u.papel })}>
                    <td className="font-semibold">{u.nome}{u.eu && <span className="ml-2 text-xs font-normal text-tinta-400">(você)</span>}</td>
                    <td>{u.email}</td>
                    <td>{nomeFuncaoDe(u)}</td>
                    <td>{NIVEIS[u.papel]?.texto ?? 'Administrador'}</td>
                    <td>{u.ultimo_acesso ? dataHora(u.ultimo_acesso) : <span className="text-tinta-400">Nunca entrou</span>}</td>
                    <td><Etiqueta tom={u.ativo ? 'neutro' : 'critico'}>{u.ativo ? 'Ativo' : 'Desativado'}</Etiqueta></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cartao mt-4 overflow-hidden">
        <div className="border-b border-papel-200 p-4 dark:border-noite-700">
          <h2 className="titulo-secao">Funções</h2>
          <p className="mt-1 text-sm text-tinta-400">As três funções padrão sempre existem. Crie funções próprias para liberar só as telas que cada funcionário usa.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="tabela w-full text-[0.95rem]">
            <thead><tr><th>Função</th><th>Nível de acesso</th><th>Telas</th><th className="text-right">Desconto máximo</th><th className="text-right">Usuários</th><th>Situação</th></tr></thead>
            <tbody>
              {PADRAO.map((p) => (
                <tr key={p.valor}>
                  <td className="font-semibold">{p.texto}</td>
                  <td>{p.texto === 'Operador de caixa' ? 'Operador' : p.texto}</td>
                  <td className="text-tinta-400">Todas do nível</td>
                  <td className="num text-right text-tinta-400">Sem limite</td>
                  <td className="num text-right">{(usuarios ?? []).filter((u) => u.papel === p.valor && !u.funcao_id && u.ativo).length}</td>
                  <td><Etiqueta>Padrão</Etiqueta></td>
                </tr>
              ))}
              {funcoes.map((f) => (
                <tr key={f.id} className="cursor-pointer" onClick={() => setEditFuncao({ ...f, desconto_maximo: f.desconto_maximo == null ? '' : String(f.desconto_maximo).replace('.', ',') })}>
                  <td className="font-semibold">{f.nome}</td>
                  <td>{NIVEIS[f.nivel].texto}</td>
                  <td>{f.telas.length} {f.telas.length === 1 ? 'tela' : 'telas'}</td>
                  <td className="num text-right">{f.desconto_maximo == null ? 'Sem limite' : `${String(Number(f.desconto_maximo)).replace('.', ',')}%`}</td>
                  <td className="num text-right">{usoFuncao(f.id)}</td>
                  <td><Etiqueta tom={f.ativa ? 'neutro' : 'critico'}>{f.ativa ? 'Personalizada' : 'Desativada'}</Etiqueta></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editUsuario && <FormUsuario inicial={editUsuario} funcoes={funcoes} eu={perfil.id} onFechar={() => setEditUsuario(null)} onSalvo={() => { setEditUsuario(null); carregar() }} />}
      {editFuncao && <FormFuncao inicial={editFuncao} segmento={perfil.empresa?.segmento} emUso={editFuncao.id ? usoFuncao(editFuncao.id) : 0} onFechar={() => setEditFuncao(null)} onSalvo={() => { setEditFuncao(null); carregar() }} />}
    </div>
  )
}

function FormUsuario({ inicial, funcoes, eu, onFechar, onSalvo }) {
  const avisar = useAviso()
  const [u, setU] = useState(inicial)
  const [novaSenha, setNovaSenha] = useState('')
  const [salvando, setSalvando] = useState('')
  const [criado, setCriado] = useState(null)
  const novo = !u.id
  const proprio = u.id === eu
  const m = (c) => (e) => setU((x) => ({ ...x, [c]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }))
  const opcoes = [
    ...PADRAO.map((p) => ({ valor: p.valor, texto: p.texto })),
    ...funcoes.filter((f) => f.ativa || f.id === inicial.funcao_id).map((f) => ({ valor: f.id, texto: `${f.nome} (${NIVEIS[f.nivel].texto.toLowerCase()})` })),
  ]
  const escolha = (v) => (PADRAO.some((p) => p.valor === v) ? { papel: v, funcao_id: null } : { funcao_id: v })
  const descricao = PADRAO.find((p) => p.valor === u.escolha)?.detalhe
    ?? (() => { const f = funcoes.find((x) => x.id === u.escolha); return f ? `${NIVEIS[f.nivel].texto}; ${f.telas.length} tela(s) liberada(s)${f.desconto_maximo != null ? `; desconto até ${String(Number(f.desconto_maximo)).replace('.', ',')}%` : ''}.` : '' })()

  const salvar = async () => {
    setSalvando('salvar')
    if (novo) {
      const r = await chamarFuncao('usuarios', { acao: 'criar', nome: u.nome, email: u.email, senha: u.senha, ...escolha(u.escolha) })
      setSalvando('')
      if (r.erro) { avisar(r.erro, 'erro'); return }
      setCriado({ email: r.dados.email, senha: u.senha })
      return
    }
    const { error } = await supabase.from('usuarios').update({ nome: u.nome, ativo: u.ativo, ...escolha(u.escolha) }).eq('id', u.id)
    setSalvando('')
    if (error) { avisar(mensagemErro(error), 'erro'); return }
    avisar('Usuário atualizado.'); onSalvo()
  }
  const trocarSenha = async () => {
    setSalvando('senha')
    const r = await chamarFuncao('usuarios', { acao: 'senha', usuario_id: u.id, senha: novaSenha })
    setSalvando('')
    if (r.erro) { avisar(r.erro, 'erro'); return }
    avisar(`Senha de ${u.nome} redefinida. Passe a nova senha para ele.`); setNovaSenha('')
  }

  if (criado) return (
    <TelaSuspensa aberta titulo="Usuário criado" subtitulo="Passe estes dados ao funcionário" largura="max-w-md" onFechar={onSalvo}
      rodape={<Botao onClick={onSalvo}>Concluir</Botao>}>
      <dl className="space-y-3 rounded-xl border border-papel-200 p-4 dark:border-noite-700">
        <div><dt className="text-sm text-tinta-400">Endereço</dt><dd className="font-semibold">{window.location.origin}{window.location.pathname}</dd></div>
        <div><dt className="text-sm text-tinta-400">E-mail</dt><dd className="font-semibold">{criado.email}</dd></div>
        <div><dt className="text-sm text-tinta-400">Senha inicial</dt><dd className="num text-lg font-semibold">{criado.senha}</dd></div>
      </dl>
      <p className="mt-3 text-sm text-tinta-400">Esta senha não aparece de novo. Se ele esquecer, redefina aqui na tela de usuários.</p>
    </TelaSuspensa>
  )

  return (
    <TelaSuspensa aberta titulo={novo ? 'Novo usuário' : u.nome} subtitulo={novo ? 'O funcionário entra com o e-mail e a senha inicial que você definir' : u.email}
      largura="max-w-xl" onFechar={onFechar}
      rodape={<>
        <Botao variante="secundario" onClick={onFechar}>Cancelar</Botao>
        <Botao onClick={salvar} carregando={salvando === 'salvar'}>{novo ? 'Criar usuário' : 'Salvar'}</Botao>
      </>}>
      <div className="space-y-4">
        <Campo rotulo="Nome"><input className="campo" value={u.nome} onChange={m('nome')} /></Campo>
        {novo && <Campo rotulo="E-mail (é o login)"><input className="campo" type="email" autoComplete="off" value={u.email} onChange={m('email')} /></Campo>}
        {novo && (
          <Campo rotulo="Senha inicial">
            <div className="flex gap-2">
              <input className="campo num flex-1" autoComplete="new-password" value={u.senha} onChange={m('senha')} />
              <Botao variante="secundario" onClick={() => setU((x) => ({ ...x, senha: gerarSenha() }))}>Gerar outra</Botao>
            </div>
          </Campo>
        )}
        <Campo rotulo="Função">
          <fieldset disabled={proprio} className={proprio ? 'opacity-60' : ''}><Lista valor={u.escolha} opcoes={opcoes} onMudar={m('escolha')} /></fieldset>
        </Campo>
        {descricao && <p className="-mt-2 text-sm text-tinta-400">{descricao}</p>}
        {proprio && <p className="text-sm text-tinta-400">Você não pode mudar a sua própria função nem desativar o seu acesso.</p>}
        {!novo && !proprio && (
          <label className="flex items-center gap-2 text-[0.95rem]">
            <input type="checkbox" className="h-4 w-4 accent-caixa-600" checked={u.ativo} onChange={m('ativo')} />
            Acesso ativo (desmarque para bloquear a entrada deste usuário)
          </label>
        )}
        {!novo && (
          <div className="border-t border-papel-200 pt-4 dark:border-noite-700">
            <h3 className="titulo-secao">Redefinir senha</h3>
            <div className="mt-2 flex gap-2">
              <input className="campo num flex-1" autoComplete="new-password" placeholder="Nova senha (8 ou mais, com letras e números)" value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} />
              <Botao variante="secundario" onClick={() => setNovaSenha(gerarSenha())}>Gerar</Botao>
              <Botao variante="secundario" onClick={trocarSenha} carregando={salvando === 'senha'} disabled={!novaSenha}>Redefinir</Botao>
            </div>
          </div>
        )}
      </div>
    </TelaSuspensa>
  )
}

function FormFuncao({ inicial, segmento, emUso, onFechar, onSalvo }) {
  const avisar = useAviso()
  const [f, setF] = useState(inicial)
  const [salvando, setSalvando] = useState(false)
  const disponiveis = useMemo(() => telasDoNivel(f.nivel, segmento), [f.nivel, segmento])
  const marcadas = f.telas.filter((t) => disponiveis.some((d) => d.id === t))
  const alterna = (id) => setF((x) => ({ ...x, telas: x.telas.includes(id) ? x.telas.filter((t) => t !== id) : [...x.telas, id] }))

  const salvar = async () => {
    const desconto = f.desconto_maximo === '' ? null : lerNumero(f.desconto_maximo)
    if (desconto != null && (Number.isNaN(desconto) || desconto < 0 || desconto > 100)) { avisar('Desconto máximo: informe de 0 a 100%, ou deixe vazio para não limitar.', 'erro'); return }
    if (!marcadas.length) { avisar('Marque pelo menos uma tela.', 'erro'); return }
    setSalvando(true)
    const dados = { nome: f.nome, nivel: f.nivel, telas: marcadas, desconto_maximo: desconto, ativa: f.ativa }
    const { error } = f.id ? await supabase.from('funcoes').update(dados).eq('id', f.id) : await supabase.from('funcoes').insert(dados)
    setSalvando(false)
    if (error) { avisar(/funcoes_nome/.test(error.message) ? 'Já existe uma função com este nome.' : mensagemErro(error), 'erro'); return }
    avisar(f.id ? 'Função atualizada. Quem a usa vê a mudança ao entrar de novo.' : 'Função criada.'); onSalvo()
  }

  return (
    <TelaSuspensa aberta titulo={f.id ? `Função ${inicial.nome}` : 'Nova função'} subtitulo="Escolha o nível de acesso, as telas do menu e o limite de desconto"
      largura="max-w-3xl" onFechar={onFechar}
      rodape={<>
        <Botao variante="secundario" onClick={onFechar}>Cancelar</Botao>
        <Botao onClick={salvar} carregando={salvando}>{f.id ? 'Salvar' : 'Criar função'}</Botao>
      </>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Nome da função"><input className="campo" value={f.nome} placeholder="Ex.: Caixa, Estoquista, Garçom, Técnico" onChange={(e) => setF((x) => ({ ...x, nome: e.target.value }))} /></Campo>
        <Campo rotulo="Nível de acesso">
          <Lista valor={f.nivel} opcoes={Object.entries(NIVEIS).map(([valor, n]) => ({ valor, texto: n.texto }))} onMudar={(v) => setF((x) => ({ ...x, nivel: v }))} />
        </Campo>
      </div>
      <p className="mt-2 text-sm text-tinta-400">{NIVEIS[f.nivel].ajuda}{emUso > 0 && ` Mudar o nível vale para ${quem(emUso)} desta função.`}</p>

      <div className="mt-5 border-t border-papel-200 pt-4 dark:border-noite-700">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="titulo-secao">Telas liberadas</h3>
          <span className="text-sm text-tinta-400">{marcadas.length} de {disponiveis.length}</span>
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {Object.entries(GRUPOS).map(([g, nomeGrupo]) => {
            const doGrupo = disponiveis.filter((t) => t.grupo === g)
            if (!doGrupo.length) return null
            return (
              <div key={g}>
                <p className="mb-1.5 text-sm font-semibold text-tinta-400">{nomeGrupo}</p>
                <div className="space-y-1.5">
                  {doGrupo.map((t) => (
                    <label key={t.id} className="flex items-center gap-2 text-[0.95rem]">
                      <input type="checkbox" className="h-4 w-4 accent-caixa-600" checked={f.telas.includes(t.id)} onChange={() => alterna(t.id)} />
                      {t.nome}
                    </label>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mt-5 grid gap-4 border-t border-papel-200 pt-4 sm:grid-cols-2 dark:border-noite-700">
        <Campo rotulo="Desconto máximo na venda (%)">
          <input className="campo num" inputMode="decimal" placeholder="Vazio = sem limite" value={f.desconto_maximo} onChange={(e) => setF((x) => ({ ...x, desconto_maximo: e.target.value }))} />
        </Campo>
        <p className="self-end pb-2 text-sm text-tinta-400">Soma dos descontos dos itens e do total. Acima do limite, a venda pede um gerente.</p>
      </div>
      {f.id && (
        <label className="mt-4 flex items-center gap-2 text-[0.95rem]">
          <input type="checkbox" className="h-4 w-4 accent-caixa-600" checked={f.ativa} onChange={(e) => setF((x) => ({ ...x, ativa: e.target.checked }))} />
          Função ativa {emUso > 0 && <span className="text-sm text-tinta-400">(para desativar, troque antes a função de {quem(emUso)})</span>}
        </label>
      )}
    </TelaSuspensa>
  )
}
