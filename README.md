<div align="center">

# 🔑 Reset Chat

**Bot de Google Chat (Apps Script) para resetar senhas e reativar contas do Google Workspace com segurança e auditoria.**

![Apps Script](https://img.shields.io/badge/Google%20Apps%20Script-V8-4285F4?logo=google&logoColor=white)
![Workspace](https://img.shields.io/badge/Admin%20SDK-Directory%20API-34A853?logo=googleworkspace&logoColor=white)

</div>

Automatiza o atendimento mais frequente do suporte de Workspace em uma rede de ensino: professores e servidores que perdem o acesso.
O técnico autorizado envia o(s) e-mail(s) em uma conversa privada com o bot e o fluxo roda sozinho.

## ⚙️ Como funciona

1. O operador envia de 1 a 20 e-mails institucionais (conversa direta com o bot).
2. O bot valida cada conta (existe, **não é administradora**, domínio correto) e grava um marcador **antes** de agir.
3. **Reset de senha** com troca obrigatória no próximo login.
4. **Sign-out** de todas as sessões (revoga tokens e cookies) para impedir novo sequestro por sessão antiga.
5. **Reativação** se a conta estava suspensa pelo administrador; contas suspensas pelo Google (risco de comprometimento) recebem alerta para confirmar a identidade do titular antes de entregar a senha.
6. Resposta com contadores e comandos `status` / `continuar` para acompanhar lotes.

## 🔒 Segurança

- Só operadores listados nas Script Properties, em conversa direta (DM) com o bot.
- Contas administrativas são recusadas; marcador por ID imutável evita repetir ação em caso de incerteza.
- Nenhuma senha no código: a senha padrão vem de `SENHA_PADRAO_PILOTO` nas Script Properties.
- Auditoria estruturada (Cloud Logging) de cada etapa; auto-limpeza de lotes e eventos antigos para respeitar a cota de 500 KB das propriedades.
- Recomendação operacional: o técnico **não** acessa a conta nem configura 2FA pelo usuário; entrega a senha e o titular faz o primeiro login.

## 🚀 Configuração

1. Crie um projeto Apps Script, copie `src/Code.gs` e `src/appsscript.json` e ative o serviço avançado **Admin SDK (AdminDirectory)**.
2. Em *Propriedades do script*, defina:
   - `DOMINIO` — ex.: `example.edu.br`
   - `OPERADORES_CHAT` — JSON `{"users/<id>":"tecnico@example.edu.br"}`
   - `SENHA_PADRAO_PILOTO` — senha temporária de reset
3. Publique como complemento do Google Chat (modo add-on) e adicione o bot aos operadores.
4. Agende `LIMPAR_PROPRIEDADES` em gatilho diário.

## 👥 Equipe

**Gerson Santos** — Analista de Infraestrutura e TI, COINF/SEMED São Luís – MA  
[github.com/gersonsn27-prog](https://github.com/gersonsn27-prog)
