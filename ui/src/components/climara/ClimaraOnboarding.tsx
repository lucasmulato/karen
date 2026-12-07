import React, { useState } from 'react';
import { ArrowRight, Check, Copy, ShieldCheck } from 'lucide-react';
import { buildLocalDrafts, type ClimaraTone, type LocalDraft } from '../../lib/climaraDrafts';
import { waLink } from '../../lib/phone';
import { toast } from '../../toast';

const COPY_OK = '✅ Texto copiado com segurança. Nenhum dado foi enviado para servidores externos.';

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(COPY_OK);
  } catch {
    toast('Não deu para copiar sozinho. Selecione o texto e copie manualmente.');
  }
}

/** Three-step, local-first onboarding. Value appears before any signup. */
const ClimaraOnboarding: React.FC = () => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [businessName, setBusinessName] = useState('');
  const [pastedMessage, setPastedMessage] = useState('');
  const [tone, setTone] = useState<ClimaraTone>('direto');
  const [drafts, setDrafts] = useState<LocalDraft[]>([]);
  const [discarded, setDiscarded] = useState<string[]>([]);
  const [ownPhone, setOwnPhone] = useState('');

  function generate(nextTone: ClimaraTone = tone): void {
    setTone(nextTone);
    setDrafts(buildLocalDrafts({ businessName, pastedMessage, tone: nextTone }));
    setDiscarded([]);
    setStep(2);
  }

  const first = drafts.find((draft) => draft.id === 'first');
  const testLink = waLink(ownPhone, first?.text ?? '');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-hud-line px-4 py-2">
        <span className="hud-label">Passo {step} de 3</span>
        <span className="text-[11px] text-hud-muted">menos de 5 minutos · sem cartão</span>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 hud-scroll">
        <p className="flex items-center gap-1.5 text-[11px] text-hud-success">
          <ShieldCheck size={13} /> O que você escrever fica só nesta tela.
        </p>

        {step === 1 && (
          <section className="hud-card space-y-3">
            <h2 className="text-base font-medium text-hud-text">Quem é você?</h2>
            <p className="text-xs text-hud-muted">O nome da empresa é suficiente. O CNPJ é opcional.</p>
            <label className="block space-y-1">
              <span className="hud-label">Nome da empresa</span>
              <input
                className="hud-input"
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
                placeholder="Ex.: Solar do Sul"
                aria-label="Nome da empresa"
              />
            </label>
            <label className="block space-y-1">
              <span className="hud-label">Cole uma mensagem que recebeu (opcional)</span>
              <textarea
                className="hud-input min-h-20 resize-y"
                value={pastedMessage}
                onChange={(event) => setPastedMessage(event.target.value)}
                placeholder="Ex.: Oi, quanto custa para instalar?"
                aria-label="Mensagem recebida"
              />
            </label>
            <button
              type="button"
              onClick={() => generate()}
              className="hud-btn-primary h-11 w-full justify-center text-sm"
            >
              Ver meus 3 textos <ArrowRight size={14} />
            </button>
          </section>
        )}

        {step === 2 && (
          <>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-medium text-hud-text">Prontos para você rever.</h2>
              <div className="flex gap-1.5" role="group" aria-label="Tom dos textos">
                {(['direto', 'acolhedor'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => generate(option)}
                    className={`hud-btn ${tone === option ? 'border-hud-cyan text-hud-cyan' : ''}`}
                  >
                    {option === 'direto' ? 'Mais direto' : 'Mais acolhedor'}
                  </button>
                ))}
              </div>
            </div>

            {drafts.map((draft) => (
              discarded.includes(draft.id) ? (
                <div key={draft.id} className="hud-card flex items-center justify-between">
                  <span className="text-xs text-hud-muted">Texto descartado.</span>
                  <button
                    type="button"
                    className="hud-btn"
                    onClick={() => setDiscarded((current) => current.filter((id) => id !== draft.id))}
                  >
                    Desfazer
                  </button>
                </div>
              ) : (
                <article key={draft.id} className="hud-card space-y-2">
                  <p className="hud-label">{draft.title}</p>
                  <pre className="whitespace-pre-wrap rounded bg-hud-bg p-2 text-[12px] leading-relaxed text-slate-200">
                    {draft.text}
                  </pre>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => copyText(draft.text)} className="hud-btn-primary">
                      <Copy size={12} /> Copiar
                    </button>
                    <button
                      type="button"
                      className="hud-btn"
                      onClick={() => setDiscarded((current) => [...current, draft.id])}
                    >
                      Descartar
                    </button>
                  </div>
                </article>
              )
            ))}

            <button type="button" onClick={() => setStep(3)} className="hud-btn h-11 w-full justify-center text-sm">
              Copiar e testar no meu WhatsApp <ArrowRight size={14} />
            </button>
          </>
        )}

        {step === 3 && (
          <section className="hud-card space-y-3">
            <h2 className="text-base font-medium text-hud-text">Copie e teste com calma.</h2>
            <p className="text-xs text-hud-muted">
              Escolha um texto acima, copie e cole onde quiser. Você decide o que enviar e quando.
            </p>
            <pre className="max-h-40 whitespace-pre-wrap overflow-auto rounded bg-hud-bg p-3 text-[12px] leading-relaxed text-slate-200">
              {first?.text ?? ''}
            </pre>
            <button
              type="button"
              onClick={() => copyText(first?.text ?? '')}
              className="hud-btn-primary h-11 w-full justify-center text-sm"
            >
              <Copy size={14} /> Copiar este texto
            </button>
            <div className="space-y-1 border-t border-hud-line pt-3">
              <span className="hud-label">Testar comigo mesmo (opcional)</span>
              <input
                className="hud-input"
                value={ownPhone}
                onChange={(event) => setOwnPhone(event.target.value)}
                placeholder="Seu número com DDD"
                aria-label="Seu número para teste"
              />
              {testLink && (
                <a className="hud-btn mt-1" href={testLink} target="_blank" rel="noopener noreferrer">
                  <Check size={12} /> Abrir WhatsApp com o texto
                </a>
              )}
              <p className="text-[11px] text-hud-muted">
                Isso abre o WhatsApp com o texto já escrito. Ninguém envia nada por você.
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export default ClimaraOnboarding;
