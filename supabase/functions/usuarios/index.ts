// Edge Function "usuarios": o administrador da empresa cria o acesso de um funcionário (e-mail e senha inicial)
// e redefine a senha de quem esqueceu. Não depende do cadastro aberto nem de e-mail de confirmação.
// Ações (POST JSON):
//   { acao: "criar", nome, email, senha, papel?, funcao_id? }
//   { acao: "senha", usuario_id, senha }
//   { acao: "criar_convidado", email, senha }   — revenda: cria o login de quem já tem convite (ex.: administrador de empresa nova)
import { createClient } from "@supabase/supabase-js";
import { validarNovo, validarSenha, ErroUsuario } from "./regras.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const servico = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

async function administrador(req: Request) {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
  const { data, error } = await servico.auth.getUser(token);
  if (error || !data.user) throw new ErroUsuario("Sessão inválida. Entre novamente.");
  // Mesmas regras do banco: usuário ativo, empresa ativa e não suspensa
  const cliente = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const [{ data: papel }, { data: empresa }] = await Promise.all([cliente.rpc("auth_papel"), cliente.rpc("auth_empresa_id")]);
  if (papel !== "administrador" || !empresa) throw new ErroUsuario("Somente o administrador da empresa cadastra usuários.");
  return { id: data.user.id, empresa_id: empresa as string };
}

async function criar(adm: { id: string; empresa_id: string }, corpo: Record<string, unknown>) {
  const d = validarNovo(corpo);
  let papel = d.papel;
  if (d.funcao_id) {
    const { data: f } = await servico.from("funcoes").select("id, nivel, ativa").eq("id", d.funcao_id).eq("empresa_id", adm.empresa_id).maybeSingle();
    if (!f || !f.ativa) throw new ErroUsuario("Função inválida ou desativada.");
    papel = f.nivel;
  }
  const { data: existente } = await servico.from("usuarios").select("id").ilike("email", d.email).maybeSingle();
  if (existente) throw new ErroUsuario("Este e-mail já tem acesso ao sistema.");
  const { data: criado, error } = await servico.auth.admin.createUser({
    email: d.email, password: d.senha, email_confirm: true, user_metadata: { nome: d.nome },
  });
  if (error || !criado.user) {
    const msg = String(error?.message ?? "");
    if (/already|registered|exists/i.test(msg)) throw new ErroUsuario("Este e-mail já tem um login no sistema. Use outro e-mail.");
    if (/password/i.test(msg)) throw new ErroUsuario("Senha fraca: use pelo menos 8 caracteres com letras e números.");
    throw new Error(msg || "Falha ao criar o login");
  }
  const { error: e2 } = await servico.from("usuarios").insert({
    id: criado.user.id, empresa_id: adm.empresa_id, nome: d.nome, email: d.email, papel, funcao_id: d.funcao_id, ativo: true,
  });
  if (e2) {
    await servico.auth.admin.deleteUser(criado.user.id);
    throw new ErroUsuario(e2.message);
  }
  await servico.from("auditoria").insert({ empresa_id: adm.empresa_id, usuario_id: adm.id, acao: "usuario_criado", entidade: "usuarios", entidade_id: criado.user.id, detalhes: { nome: d.nome, email: d.email, papel } });
  return { id: criado.user.id, email: d.email };
}

async function senha(adm: { id: string; empresa_id: string }, corpo: Record<string, unknown>) {
  const nova = validarSenha(corpo.senha);
  const id = String(corpo.usuario_id ?? "");
  const { data: u } = await servico.from("usuarios").select("id, nome").eq("id", id).eq("empresa_id", adm.empresa_id).maybeSingle();
  if (!u) throw new ErroUsuario("Usuário não encontrado.");
  const { error } = await servico.auth.admin.updateUserById(id, { password: nova });
  if (error) throw new ErroUsuario(/password/i.test(error.message) ? "Senha fraca: use pelo menos 8 caracteres com letras e números." : error.message);
  await servico.from("auditoria").insert({ empresa_id: adm.empresa_id, usuario_id: adm.id, acao: "senha_redefinida", entidade: "usuarios", entidade_id: id, detalhes: { nome: u.nome } });
  return { ok: true };
}

// Revenda: o convite já diz a empresa, o nome e a função; aqui só nasce o login com a senha inicial,
// e o gatilho do banco transforma o convite em usuário
async function criarConvidado(req: Request, corpo: Record<string, unknown>) {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
  const { data, error } = await servico.auth.getUser(token);
  if (error || !data.user) throw new ErroUsuario("Sessão inválida. Entre novamente.");
  const { data: rev } = await servico.from("revendedores").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!rev) throw new ErroUsuario("Somente a revenda cria o acesso de convidados.");
  const email = String(corpo.email ?? "").trim().toLowerCase();
  const senhaInicial = validarSenha(corpo.senha);
  const { data: convite } = await servico.from("convites").select("email, empresa_id").ilike("email", email).is("usado_em", null).maybeSingle();
  if (!convite) throw new ErroUsuario("Não há convite pendente para este e-mail.");
  const { data: criado, error: e1 } = await servico.auth.admin.createUser({ email, password: senhaInicial, email_confirm: true });
  if (e1 || !criado.user) {
    if (/already|registered|exists/i.test(String(e1?.message))) throw new ErroUsuario("Este e-mail já tem um login. Ele pode entrar com a senha que já usa.");
    throw new Error(String(e1?.message ?? "Falha ao criar o login"));
  }
  const { data: u } = await servico.from("usuarios").select("id").eq("id", criado.user.id).maybeSingle();
  if (!u) {
    await servico.auth.admin.deleteUser(criado.user.id);
    throw new ErroUsuario("O convite não foi aplicado. Confira o e-mail e tente de novo.");
  }
  await servico.from("auditoria").insert({ empresa_id: convite.empresa_id, usuario_id: data.user.id, acao: "usuario_criado", entidade: "usuarios", entidade_id: criado.user.id, detalhes: { email, via: "revenda" } });
  return { id: criado.user.id, email };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const corpo = await req.json().catch(() => ({}));
    if (corpo.acao === "criar_convidado") return resposta(await criarConvidado(req, corpo));
    const adm = await administrador(req);
    if (corpo.acao === "criar") return resposta(await criar(adm, corpo));
    if (corpo.acao === "senha") return resposta(await senha(adm, corpo));
    throw new ErroUsuario("Ação desconhecida.");
  } catch (e) {
    if (e instanceof ErroUsuario) return resposta({ erro: e.message }, 400);
    console.error(e);
    return resposta({ erro: "Não foi possível concluir agora. Tente de novo." }, 500);
  }
});
