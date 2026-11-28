import { describe, it, expect } from 'vitest'
import { validarNovo, validarSenha } from '../../supabase/functions/usuarios/regras.ts'

describe('cadastro de usuários', () => {
  it('senha exige 8 caracteres com letras e números', () => {
    expect(() => validarSenha('abc12')).toThrow('8 caracteres')
    expect(() => validarSenha('abcdefgh')).toThrow('letras e números')
    expect(validarSenha('caixa2026')).toBe('caixa2026')
  })
  it('limpa nome e e-mail e exige função', () => {
    expect(validarNovo({ nome: '  Ana   Souza ', email: ' Ana@Loja.com.BR ', senha: 'loja2026', papel: 'gerente' }))
      .toEqual({ nome: 'Ana Souza', email: 'ana@loja.com.br', senha: 'loja2026', papel: 'gerente', funcao_id: null })
    expect(() => validarNovo({ nome: 'Ana', email: 'ana@', senha: 'loja2026' })).toThrow('E-mail inválido')
    expect(() => validarNovo({ nome: 'Ana', email: 'a@b.com', senha: 'loja2026', papel: 'dono' })).toThrow('Escolha a função')
    expect(validarNovo({ nome: 'Ana', email: 'a@b.com', senha: 'loja2026', funcao_id: 'f1' }).funcao_id).toBe('f1')
  })
})

import { gerarSenha } from '../pages/Usuarios.jsx'
import { validarSenha as valida } from '../../supabase/functions/usuarios/regras.ts'
describe('senha gerada', () => {
  it('sempre passa na regra de senha', () => {
    for (let i = 0; i < 200; i++) {
      const s = gerarSenha()
      expect(s).toMatch(/^[a-z]{6}\d{4}$/)
      expect(valida(s)).toBe(s)
    }
  })
})
