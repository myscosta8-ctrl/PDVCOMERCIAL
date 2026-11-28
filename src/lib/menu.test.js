import { describe, it, expect } from 'vitest'
import { telasDoPerfil, telasDoNivel, nomeFuncao } from './menu.js'

const ids = (l) => l.map((t) => t.id)
const empresa = { segmento: 'farmacia' }
describe('menu por função', () => {
  it('administrador vê tudo do segmento, inclusive usuários', () => {
    const t = ids(telasDoPerfil({ papel: 'administrador', empresa }))
    expect(t).toContain('usuarios'); expect(t).toContain('controlados'); expect(t).not.toContain('comandas')
  })
  it('função personalizada mostra só as telas marcadas, dentro do nível', () => {
    const perfil = { papel: 'operador', empresa, funcao: { nome: 'Caixa', telas: ['pdv', 'caixa', 'financeiro'] } }
    expect(ids(telasDoPerfil(perfil))).toEqual(['pdv', 'caixa'])
    expect(nomeFuncao(perfil)).toBe('Caixa')
  })
  it('sem função, vale o nível padrão', () => {
    expect(ids(telasDoPerfil({ papel: 'operador', empresa }))).not.toContain('financeiro')
    expect(nomeFuncao({ papel: 'gerente' })).toBe('Gerente')
  })
  it('telas de uma função nunca incluem as do administrador', () => {
    const t = ids(telasDoNivel('gerente', 'farmacia'))
    expect(t).not.toContain('usuarios'); expect(t).not.toContain('configuracoes'); expect(t).toContain('financeiro')
  })
})
