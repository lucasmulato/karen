# Onboarding sem atrito — CRM gerenciado com IA

**Regra de ouro:** o cliente nunca configura nada. Twenty, KAREN, campos e integrações são entregues prontos. Ele vê apenas: contatos, texto pronto, botão de copiar.

## 1. Aha! em 5 minutos

1. **Seu dia:** três contatos de exemplo já populados (clínica, solar, contabilidade).
2. **Ver contato:** mensagem recebida aparece com o botão grande **Criar resposta**.
3. **Copiar:** três textos são gerados na hora; o cliente escolhe, copia e testa no WhatsApp. Nada é enviado pelo sistema.

## 2. Interface enxuta

Manifesto aplicável em `api/config/twenty-client-view.json`: objetos e campos técnicos ocultos, `Opportunities` renomeado para **Propostas em andamento**, `People` para **Contatos**, `leadScore` exibido como **Prioridade** (Alta/Média/Baixa) sem o número cru.

## 3. Microcopy no sistema

- **Banner:** 👋 Tudo pronto por aqui. Você já tem três contatos de exemplo para testar. Abra um deles e clique em "Criar resposta". Nada é enviado sem o seu OK.
- **Tooltip:** Nós escrevemos um texto para você revisar. Pode editar, copiar e enviar quando quiser — a gente não manda nada por você.
- **Confirmação:** ✅ Texto copiado com segurança. Nenhuma mensagem foi enviada. Pode colar no WhatsApp na hora que fizer sentido.

## 4. Pós-venda

Cadência em `api/config/cs-cadence.json` (dias 1, 3, 7, 14, 21, 30). Enviada por pessoa, nunca pelo sistema. WhatsApp sempre como rascunho aprovado. Números `[X]`, `[N]`, `[M]`, `[Y]` vêm de métricas reais; se faltarem, o texto cai para uma pergunta. Gerar com `node scripts/cs-cadence.mjs --dry-run`.

## 5. Frases de venda anti-churn

1. **Nós cuidamos da parte chata — servidor, atualização e segurança. Você só cuida de responder e fechar negócio.**
2. **Nenhuma mensagem sai sem o seu OK: a IA escreve, você decide. E os dados continuam no seu espaço, sem servidor nosso guardando conversa.**
3. **Se um dia parecer complicado, a gente volta para o simples com você. Sem culpa, sem termo longo, sem precaução escondida.**

## Não fazer

Não pedir cartão antes do primeiro texto copiado. Não mostrar API, workflow ou `leadScore: 87`. Não dizer "automação", "pipeline" ou "deploy" ao cliente. Não enviar WhatsApp automaticamente. Não inventar depoimento ou métrica.
