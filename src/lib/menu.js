// Telas do menu, grupos e funções padrão; o menu de cada usuário depende do nível e da função personalizada
export const TELAS = [
  { id: 'inicio', grupo: 'vender', nome: 'Início', icone: 'inicio', papeis: ['administrador', 'gerente'] },
  { id: 'pdv', grupo: 'vender', nome: 'Frente de caixa', icone: 'pdv', papeis: ['administrador', 'gerente', 'operador'] },
  { id: 'comandas', grupo: 'vender', nome: 'Mesas e comandas', icone: 'mesa', papeis: ['administrador', 'gerente', 'operador'], segmento: 'restaurante' },
  { id: 'cozinha', grupo: 'vender', nome: 'Cozinha', icone: 'relogio', papeis: ['administrador', 'gerente', 'operador'], segmento: 'restaurante' },
  { id: 'caixa', grupo: 'vender', nome: 'Caixa', icone: 'caixa', papeis: ['administrador', 'gerente', 'operador'] },
  { id: 'os', grupo: 'vender', nome: 'Ordens de serviço', icone: 'configuracoes', papeis: ['administrador', 'gerente', 'operador'], segmento: ['servicos', 'varejo', 'outro'] },
  { id: 'orcamentos', grupo: 'vender', nome: 'Orçamentos', icone: 'nota', papeis: ['administrador', 'gerente', 'operador'] },
  { id: 'clientes', grupo: 'vender', nome: 'Clientes', icone: 'usuario', papeis: ['administrador', 'gerente', 'operador'] },
  { id: 'produtos', grupo: 'estoque', nome: 'Produtos', icone: 'produtos', papeis: ['administrador', 'gerente', 'operador'] },
  { id: 'precos', grupo: 'estoque', nome: 'Preços e promoções', icone: 'dinheiro', papeis: ['administrador', 'gerente'] },
  { id: 'compras', grupo: 'estoque', nome: 'Listas de compras', icone: 'nota', papeis: ['administrador', 'gerente'] },
  { id: 'entradas', grupo: 'estoque', nome: 'Entrada de mercadorias', icone: 'estoque', papeis: ['administrador', 'gerente'] },
  { id: 'estoque', grupo: 'estoque', nome: 'Inventário', icone: 'produtos', papeis: ['administrador', 'gerente', 'operador'] },
  { id: 'financeiro', grupo: 'gestao', nome: 'Financeiro', icone: 'grafico', papeis: ['administrador', 'gerente'] },
  { id: 'controlados', grupo: 'gestao', nome: 'Controlados', icone: 'alerta', papeis: ['administrador', 'gerente'], segmento: 'farmacia' },
  { id: 'notas', grupo: 'gestao', nome: 'Notas fiscais (NF-e)', icone: 'nota', papeis: ['administrador', 'gerente'] },
  { id: 'mdfe', grupo: 'gestao', nome: 'Manifestos (MDF-e)', icone: 'estoque', papeis: ['administrador', 'gerente'] },
  { id: 'fiscal', grupo: 'gestao', nome: 'Fiscal', icone: 'nota', papeis: ['administrador', 'gerente'] },
  { id: 'vendas', grupo: 'gestao', nome: 'Vendas', icone: 'vendas', papeis: ['administrador', 'gerente'] },
  { id: 'relatorios', grupo: 'gestao', nome: 'Relatórios', icone: 'grafico', papeis: ['administrador', 'gerente'] },
  { id: 'usuarios', grupo: 'sistema', nome: 'Usuários e funções', icone: 'usuario', papeis: ['administrador'] },
  { id: 'configuracoes', grupo: 'sistema', nome: 'Configurações', icone: 'configuracoes', papeis: ['administrador'] },
  { id: 'revenda', grupo: 'sistema', nome: 'Revenda', icone: 'usuario', papeis: [], revendedor: true },
]
export const GRUPOS = { vender: 'Vender', estoque: 'Estoque e compras', gestao: 'Gestão', sistema: 'Sistema' }
export const PAPEIS = { administrador: 'Administrador', gerente: 'Gerente', operador: 'Operador de caixa' }

// Telas que só o administrador acessa (não entram em funções personalizadas)
export const SO_ADMINISTRADOR = ['configuracoes', 'usuarios', 'revenda']

const doSegmento = (t, segmento) => !t.segmento || [].concat(t.segmento).includes(segmento)

// Telas que um nível (gerente ou operador) pode receber numa função personalizada
export function telasDoNivel(nivel, segmento) {
  return TELAS.filter((t) => !SO_ADMINISTRADOR.includes(t.id) && t.papeis.includes(nivel) && doSegmento(t, segmento))
}

// Menu do usuário: nível de acesso, segmento da empresa e, se houver, as telas escolhidas na função
export function telasDoPerfil(perfil) {
  return TELAS.filter((t) => {
    if (t.revendedor) return !!perfil.revendedor
    if (!t.papeis.includes(perfil.papel) || !doSegmento(t, perfil.empresa?.segmento)) return false
    if (perfil.papel !== 'administrador' && perfil.funcao) return (perfil.funcao.telas ?? []).includes(t.id)
    return true
  })
}

export const nomeFuncao = (perfil) => perfil.funcao?.nome || PAPEIS[perfil.papel] || perfil.papel
