// Validações dos dados de um novo usuário (testáveis fora da Edge Function)
export class ErroUsuario extends Error {}

const PAPEIS = ["administrador", "gerente", "operador"];

export function validarSenha(v: unknown): string {
  const s = String(v ?? "");
  if (s.length < 8) throw new ErroUsuario("A senha precisa de pelo menos 8 caracteres.");
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) throw new ErroUsuario("Use letras e números na senha.");
  if (s.length > 72) throw new ErroUsuario("Senha longa demais (máximo 72 caracteres).");
  return s;
}

export function validarNovo(c: Record<string, unknown>) {
  const nome = String(c.nome ?? "").trim().replace(/\s+/g, " ");
  if (nome.length < 2) throw new ErroUsuario("Informe o nome do funcionário.");
  const email = String(c.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new ErroUsuario("E-mail inválido.");
  const funcao_id = c.funcao_id ? String(c.funcao_id) : null;
  const papel = String(c.papel ?? "operador");
  if (!funcao_id && !PAPEIS.includes(papel)) throw new ErroUsuario("Escolha a função do usuário.");
  return { nome, email, senha: validarSenha(c.senha), papel, funcao_id };
}
