/**
 * Local-only draft generator for the Climara onboarding demo.
 * No network, no storage, no invented facts: text uses only what the operator
 * typed. The three drafts appear immediately so value comes before signup.
 */

export type ClimaraTone = 'direto' | 'acolhedor';

export interface LocalDraftInput {
  businessName: string;
  pastedMessage?: string;
  tone: ClimaraTone;
}

export interface LocalDraft {
  id: 'first' | 'followup' | 'reply';
  title: string;
  text: string;
}

const SITE_URL =
  (import.meta.env.VITE_SITE_URL as string | undefined)?.trim() ||
  'https://climara-five.vercel.app/';

export function buildLocalDrafts(input: LocalDraftInput): LocalDraft[] {
  const name = input.businessName.trim() || 'sua empresa';
  const warm = input.tone === 'acolhedor';
  const hasMessage = Boolean(input.pastedMessage?.trim());

  const first = warm
    ? `Oi! Tudo bem? Aqui é ${name}. Vi que você nos escreveu e fiquei feliz em responder. Posso te ajudar com calma — me diz o que seria mais útil agora? Se não for o que você procura, tudo bem, me avise.`
    : `Oi! Aqui é ${name}. Recebi sua mensagem e queria responder com calma. Quer que eu te ajude com o que você precisa? Se não fizer sentido, me avise que eu não insisto.`;

  const followup = warm
    ? `Oi! Tudo bem? Passando só para deixar nosso endereço: ${SITE_URL}. Se quiser, me escreve e eu explico com calma. Se não quiser, tudo bem — obrigado pela atenção.`
    : `Oi! Só passando para deixar nosso endereço: ${SITE_URL}. Se fizer sentido, me avise. Se não, tudo bem — obrigado pela atenção.`;

  const reply = hasMessage
    ? warm
      ? 'Oi! Obrigado pela mensagem. Li com calma e vou te responder direito. Me diz uma coisa: quer que eu seja bem direto ou prefere mais detalhe?'
      : 'Oi! Recebi o que você escreveu. Já entendi a sua dúvida e vou responder com atenção. Para eu acertar o tom: prefere uma resposta curta ou com mais detalhe?'
    : warm
      ? 'Oi! Uma dúvida comum por aqui é como funciona o primeiro contato. Em resumo: a gente conversa, entende o que você precisa e só então combina o que fazer. Quer que eu te explique com mais detalhe?'
      : 'Oi! Dúvida comum: como funciona o primeiro contato. A gente conversa, entende o que você precisa e só então combina o que fazer. Quer mais detalhe?';

  return [
    { id: 'first', title: 'Primeiro contato · sem link', text: first },
    { id: 'followup', title: 'Lembrete único · com endereço', text: followup },
    { id: 'reply', title: hasMessage ? 'Resposta ao que você colou' : 'Pergunta frequente', text: reply },
  ];
}
