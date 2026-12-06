// v13: auto-limpeza de propriedades (lotes/eventos/contas concluidos com mais de 24 h) para nao estourar a cota. CONTADORES preservado.
// v9 (sem aviso de signOut) — aviso 'suspensa pelo Google' (motivo diferente de ADMIN). Fluxo de reset/signOut/reativar inalterado.
// Substitui integralmente os handlers/fluxos anteriores, não combinar com código legado.
const P = PropertiesService.getScriptProperties();
const DOMINIO = (P.getProperty('DOMINIO') || 'example.edu.br').replace(/\./g,'\.');
// Operadores autorizados: Script Property OPERADORES_CHAT = JSON {"users/<id>":"email@dominio"}
const OPERADORES_CHAT = JSON.parse(P.getProperty('OPERADORES_CHAT') || '{}');
const RESET_LIBERADO = true;
const PREFIXO = 'LOTE_V1_';
const PRAZO_MS = 18000; // Não interrompe chamadas já em andamento nem garante resposta em 30 s.
function resposta(t) { return {hostAppDataAction:{chatDataAction:{createMessageAction:{message:{text:t}}}}}; }
function permitido(e) {
const c=e && e.chat, u=c && c.user, s=c && (c.space || (c.messagePayload && c.messagePayload.space) || (c.addedToSpacePayload && c.addedToSpacePayload.space));
return !!(u && u.type==='HUMAN' && Object.prototype.hasOwnProperty.call(OPERADORES_CHAT,u.name) && OPERADORES_CHAT[u.name]===u.email && s && s.spaceType==='DIRECT_MESSAGE' && s.singleUserBotDm===true);
}
function hash(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(b=>('0'+(b & 255).toString(16)).slice(-2)).join(''); }
function ler(p,k) { const v=p.getProperty(k); if (v===null) return null; return JSON.parse(v); }
function gravar(p,k,v) { p.setProperty(k,JSON.stringify(v)); }
function auditar(tipo, dados) { console.log(JSON.stringify({evento:tipo,dados:dados})); }
function idMensagem(m) { return typeof m==='string' && /^spaces\/[^/]+\/messages\/[^/]+$/.test(m); }
function resumo(b) {
const grupos = [
{estados:['concluido_flag_confirmada'], titulo:'✅ Reset aceito e troca obrigatória confirmada'},
{estados:['api_aceito'], titulo:'⚠ Senha trocada. Confirmação da troca obrigatória pendente — consulte o status, não repita'},
{estados:['pendente'], titulo:'⚠ Resultado incerto — verificar antes de repetir'},
{estados:['nao_iniciado'], titulo:'Aguardando — ainda não iniciado'},
{estados:['consulta_falhou'], titulo:'⚠ Não foi possível consultar a conta — verificar'},
{estados:['inelegivel'], titulo:'🔴 Conta não elegível ou privilégio não confirmado — não alterada'},
{estados:['bloqueado_legado','bloqueado_incerto'], titulo:'⚠ Bloqueada por operação anterior pendente — verificar, não repetir'}
];
const linhas=[];
const conhecidos=new Set();
grupos.forEach(g=>{
g.estados.forEach(e=>conhecidos.add(e));
const itens=b.itens.filter(x=>g.estados.includes(x.estado));
if (itens.length) linhas.push(g.titulo+'\n'+itens.map(x=>'• '+x.email).join('\n'));
});
const desconhecidos=b.itens.filter(x=>!conhecidos.has(x.estado));
if (desconhecidos.length) linhas.push('⚠ Situação não reconhecida — verificar, não repetir\n'+desconhecidos.map(x=>'• '+x.email).join('\n'));
const g=b.itens.filter(x=>x.origem==='google');
if (g.length) linhas.push('⚠ Suspensa pelo Google — suspeita de conta comprometida. Reset feito. Confirme a identidade do titular antes de entregar a senha:\n'+g.map(x=>'• '+x.email).join('\n'));
if (b.itens.some(x=>x.estado==='nao_iniciado')) linhas.push('Para processar os que ainda não foram iniciados, envie:\ncontinuar '+b.id);
return linhas.join('\n\n');
}
function validarLote(b,id,operador) {
return !!(b && b.versao===1 && b.id===id && b.operador===operador && Array.isArray(b.itens) && b.itens.length>=1 && b.itens.length<=20 && b.itens.every(x=>x && typeof x.email==='string' && typeof x.estado==='string'));
}
function onMessage(e) {
if (!permitido(e)) { auditar('acesso_negado',{}); return resposta('Acesso não autorizado.'); }
const u=e.chat.user, m=e.chat.messagePayload && e.chat.messagePayload.message;
if (!m || !idMensagem(m.name) || typeof m.text!=='string') return resposta('Evento sem identificador ou texto válido. Nenhuma alteração.');
const texto=m.text.trim().toLowerCase(), recentes=texto==='status', comando=texto.match(/^(status|continuar) ([a-f0-9]{64})$/);
let emails=null;
if (!comando && !recentes) {
emails=texto ? texto.split(/[\s,;]+/) : [];
const RX=new RegExp('^[a-z0-9._%+-]+@' + DOMINIO + '$');
const invalidos=emails.filter(x=>x.length>254 || !RX.test(x));
if (emails.length<1 || emails.length>20 || invalidos.length || new Set(emails).size!==emails.length) {
let msg;
if (invalidos.length) msg='Endereço inválido ou incompleto. Nenhuma alteração.\n'+invalidos.slice(0,5).map(x=>'• '+x.slice(0,80)).join('\n')+'\nO domínio deve ser @example.edu.br. Reenvie corrigido.';
else if (emails.length>20) msg='Máximo de 20 endereços por envio. Você enviou '+emails.length+'. Nenhuma alteração.';
else if (new Set(emails).size!==emails.length) msg='Há endereços repetidos. Remova as repetições e reenvie. Nenhuma alteração.';
else msg='Envie de 1 a 20 endereços institucionais, separados por espaço, vírgula ou linha. O envio solicita reset imediato. Não envie senhas.';
return resposta(msg);
}
}
const lock=LockService.getScriptLock();
if (!lock.tryLock(1000)) return resposta('Outra operação está em andamento. Consulte o status ou tente mais tarde.');
try {
const executor=Session.getEffectiveUser().getEmail();
if (!RESET_LIBERADO || (executor!==OPERADOR_EMAIL && executor!==u.email)) return resposta('Executor não autorizado. Nenhuma alteração.');
const p=PropertiesService.getScriptProperties(), evento=hash(m.name), ek=PREFIXO+'EVENTO_'+evento;
try { limparPropriedades(p,30); } catch (_) {}
if (recentes) {
const todos=p.getProperties(), lista=[];
Object.keys(todos).filter(k=>k.indexOf(PREFIXO+'LOTE_')===0).forEach(k=>{
const b=JSON.parse(todos[k]), id=k.slice((PREFIXO+'LOTE_').length);
if (validarLote(b,id,u.name)) lista.push(b);
});
lista.sort((a,b)=>b.criado.localeCompare(a.criado));
return resposta(lista.length ? 'Últimos lotes (máximo 10):\n'+lista.slice(0,10).map(b=>b.criado+' '+b.id).join('\n')+'\nConsulte: status ID' : 'Nenhum lote encontrado para este operador.');
}
// O vínculo do evento é gravado antes de iniciar qualquer operação.
let anterior=ler(p,ek);
if (anterior) {
if (anterior.mensagem!==m.name || anterior.operador!==u.name || anterior.textoHash!==hash(texto)) return resposta('Conflito de evento. Nenhuma alteração.');
const b=ler(p,PREFIXO+'LOTE_'+anterior.lote);
return resposta(validarLote(b,anterior.lote,u.name) ? resumo(b) : 'Evento registrado; lote indisponível. Não reenvie; procure a administração.');
}
if (p.getProperty('RESET_EVENTO_'+m.name)!==null) return resposta('Evento legado já registrado. Nenhuma alteração.');
if (comando) {
const b=ler(p,PREFIXO+'LOTE_'+comando[2]);
if (!validarLote(b,comando[2],u.name)) return resposta('Lote não encontrado ou não autorizado.');
if (comando[1]==='status') return resposta(resumo(b)+linhaContadores(p));
gravar(p,ek,{mensagem:m.name,operador:u.name,textoHash:hash(texto),lote:b.id});
processar(p,b,executor,Date.now());
return resposta(resumo(b)+linhaContadores(p));
}
const id=evento, b={versao:1,id:id,mensagem:m.name,operador:u.name,operadorEmail:u.email,executor:executor,criado:new Date().toISOString(),itens:emails.map(email=>({email:email,estado:'nao_iniciado'}))};
// Lote primeiro: crash antes do índice deixa lote recuperável pelo ID do evento.
const bk=PREFIXO+'LOTE_'+id, existente=ler(p,bk);
if (existente) {
if (!validarLote(existente,id,u.name) || existente.mensagem!==m.name || JSON.stringify(existente.itens.map(x=>x.email))!==JSON.stringify(emails)) return resposta('Conflito de lote. Nenhuma alteração.');
gravar(p,ek,{mensagem:m.name,operador:u.name,textoHash:hash(texto),lote:id});
return resposta(resumo(existente)); // reentrega jamais inicia trabalho
}
gravar(p,bk,b);
gravar(p,ek,{mensagem:m.name,operador:u.name,textoHash:hash(texto),lote:id});
auditar('lote_criado',{lote:id,operador:u.email,executor:executor,quantidade:emails.length});
processar(p,b,executor,Date.now());
return resposta(resumo(b)+linhaContadores(p));
} catch (err) { const motivo=String(err&&err.message||err).slice(0,160); auditar('falha_segura',{erro:motivo,pilha:String(err&&err.stack||'').slice(0,400)}); return resposta('Falha ou resultado incerto. Consulte o status; não reenvie o pedido nem repita contas incertas.\nMotivo técnico: '+motivo); }
finally { lock.releaseLock(); }
}
function contadores(p) {
const r=p.getProperty('CONTADORES');
if (!r) return {resetados:0,suspensos:0,signouts:0,reativados:0};
try { return JSON.parse(r); } catch (_) { return {resetados:0,suspensos:0,signouts:0,reativados:0}; }
}
function incrementar(p,campo) {
const c=contadores(p);
c[campo]=(c[campo]||0)+1;
p.setProperty('CONTADORES', JSON.stringify(c));
return c;
}
function linhaContadores(p) {
const c=contadores(p);
return '\n\nTOTAIS ACUMULADOS\n' +
'• Resetados ....: ' + (c.resetados||0) + '\n' +
'• SignOut ......: ' + (c.signouts||0) + '\n' +
'• Reativados ...: ' + (c.reativados||0);
}
function processar(p,b,executor,inicio) {
const bk=PREFIXO+'LOTE_'+b.id;
for (const item of b.itens) {
if (item.estado!=='nao_iniciado') continue;
if (Date.now()-inicio>=PRAZO_MS) break;
const legado=ler(p,'RESET_PEDIDO_ATUAL');
// Registro legado não identificável não pode ser isolado com segurança.
if (legado && (legado.estado==='pendente' || legado.estado==='api_aceito') && (!legado.email || !legado.id)) throw Error('legado incompleto');
if (legado && (legado.estado==='pendente' || legado.estado==='api_aceito') && legado.email===item.email) { item.estado='bloqueado_legado'; gravar(p,bk,b); continue; }
let alvo;
try { alvo=AdminDirectory.Users.get(item.email,{fields:'id,primaryEmail,isAdmin,suspended,suspensionReason'}); }
catch (_) { item.estado='consulta_falhou'; gravar(p,bk,b); continue; }
if (!alvo || !alvo.id || alvo.primaryEmail!==item.email || alvo.isAdmin!==false) { item.estado='inelegivel'; gravar(p,bk,b); continue; }
if (legado && (legado.estado==='pendente' || legado.estado==='api_aceito') && legado.id===alvo.id) { item.estado='bloqueado_legado'; gravar(p,bk,b); continue; }
const antigo=ler(p,'RESET_CONTA_'+alvo.id);
if (antigo && (antigo.estado==='pendente' || antigo.estado==='api_aceito')) { item.estado='bloqueado_legado'; gravar(p,bk,b); continue; }
const origem=(alvo.suspended===true) ? ((alvo.suspensionReason==='ADMIN') ? 'admin' : 'google') : 'ativa';
const ck=PREFIXO+'CONTA_'+hash(alvo.id), anterior=ler(p,ck);
if (anterior && (anterior.id!==alvo.id || anterior.estado!=='concluido')) { item.estado='bloqueado_incerto'; gravar(p,bk,b); continue; }
const senha=P.getProperty('SENHA_PADRAO_PILOTO');   // definida nas Script Properties, nunca no código
if (!senha) throw Error('senha ausente');
if (Date.now()-inicio>=PRAZO_MS) break;
let confirmado;
try { confirmado=AdminDirectory.Users.get(alvo.id,{fields:'id,primaryEmail,isAdmin'}); }
catch (_) { item.estado='consulta_falhou'; gravar(p,bk,b); continue; }
if (!confirmado || confirmado.id!==alvo.id || confirmado.primaryEmail!==item.email || confirmado.isAdmin!==false) { item.estado='inelegivel'; gravar(p,bk,b); continue; }
if (Date.now()-inicio>=PRAZO_MS) break;
// Marcador por ID imutável gravado ANTES de tentativa, nunca removido automaticamente em incerteza.
gravar(p,ck,{id:alvo.id,email:item.email,lote:b.id,estado:'pendente',operador:b.operadorEmail,executor:executor,quando:new Date().toISOString()});
item.id=alvo.id; item.origem=origem; item.estado='pendente'; gravar(p,bk,b);
auditar('reset_iniciado',{lote:b.id,idConta:alvo.id,alvo:item.email,operador:b.operadorEmail,executor:executor,origem:origem,motivo:alvo.suspensionReason||null});
try { AdminDirectory.Users.update({password:senha,changePasswordAtNextLogin:true},alvo.id); }
catch (_) { auditar('reset_incerto',{lote:b.id,idConta:alvo.id}); continue; }
incrementar(p,'resetados');
item.estado='api_aceito'; gravar(p,bk,b);
gravar(p,ck,{id:alvo.id,email:item.email,lote:b.id,estado:'api_aceito',operador:b.operadorEmail,executor:executor,quando:new Date().toISOString()});
auditar('reset_api_aceito',{lote:b.id,idConta:alvo.id});
// Revoga tokens OAuth/refresh/cookies para impedir re-sequestro por sessao antiga.
let signout_ok=false;
try {
AdminDirectory.Users.signOut(alvo.id);
signout_ok=true; incrementar(p,'signouts');
auditar('signout_ok',{lote:b.id,idConta:alvo.id});
} catch (_) { auditar('signout_falhou',{lote:b.id,idConta:alvo.id}); }
// Reativa a conta somente apos reset e revogacao de sessoes.
let reativ_ok=null;
try {
AdminDirectory.Users.update({suspended:false},alvo.id);
reativ_ok=true; incrementar(p,'reativados');
auditar('reativacao_solicitada',{lote:b.id,idConta:alvo.id});
} catch (_) { reativ_ok=false; auditar('reativacao_falhou',{lote:b.id,idConta:alvo.id}); }
let resultado;
try { resultado=AdminDirectory.Users.get(alvo.id,{fields:'id,primaryEmail,changePasswordAtNextLogin,suspended'}); } catch (_) { continue; }
if (resultado && resultado.id===alvo.id && resultado.primaryEmail===item.email && resultado.changePasswordAtNextLogin===true) {
item.signout=signout_ok;
item.estado='concluido_flag_confirmada'; gravar(p,bk,b);
gravar(p,ck,{id:alvo.id,email:item.email,lote:b.id,estado:'concluido',operador:b.operadorEmail,executor:executor,quando:new Date().toISOString(),signout:signout_ok,reativado:reativ_ok,suspensoAgora:resultado.suspended});
auditar('reset_flag_confirmada',{lote:b.id,idConta:alvo.id,signout:signout_ok,reativado:reativ_ok,suspensoAgora:resultado.suspended});
}
}
}
function onResetButton() { return resposta('Botões antigos estão desativados.'); }
function onAddedToSpace(e) { return resposta(permitido(e) ? 'Envie endereços institucionais; não envie senhas.' : 'Acesso não autorizado.'); }




function limparPropriedades(p, limite) {
const todos=p.getProperties(), agora=Date.now(), L=PREFIXO+'LOTE_', E=PREFIXO+'EVENTO_', C=PREFIXO+'CONTA_', vivos={}, abertos=['pendente','api_aceito','bloqueado_incerto','bloqueado_legado'];
let apagados=0;
const apagar=function(k){ if (limite && apagados>=limite) return false; p.deleteProperty(k); apagados++; return true; };
Object.keys(todos).forEach(function(k){
try {
if (k.indexOf(C)===0) { if (JSON.parse(todos[k]).estado==='concluido') apagar(k); }
else if (k.indexOf(L)===0) {
const b=JSON.parse(todos[k]), idade=agora-Date.parse(b.criado), aberto=b.itens.some(function(i){ return abertos.indexOf(i.estado)>=0; });
if (idade>86400000 && !aberto) { if (!apagar(k)) vivos[k.slice(L.length)]=1; } else vivos[k.slice(L.length)]=1;
}
} catch (_) {}
});
Object.keys(todos).forEach(function(k){
try { if (k.indexOf(E)===0 && !vivos[JSON.parse(todos[k]).lote]) apagar(k); } catch (_) {}
});
return apagados;
}
function LIMPAR_PROPRIEDADES() {
const p=PropertiesService.getScriptProperties();
const antes=Object.keys(p.getProperties()).length, n=limparPropriedades(p,0), depois=Object.keys(p.getProperties()).length;
Logger.log('ANTES='+antes+' APAGADAS='+n+' DEPOIS='+depois);
return 'antes '+antes+' apagadas '+n+' depois '+depois;
}
