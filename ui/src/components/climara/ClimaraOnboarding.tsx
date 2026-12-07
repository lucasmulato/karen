import React, { useState } from 'react';
import { ArrowRight, Check, Copy, ShieldCheck } from 'lucide-react';
import {
  COPY_CONFIRMATION,
  COPY_FALLBACK,
  RESPONSE_TOOLTIP,
  WELCOME_BANNER,
} from '../../lib/climaraCopy';
import { DEMO_LEADS, type DemoLead } from '../../lib/climaraDemoLeads';
import { buildLocalDrafts, type ClimaraTone, type LocalDraft } from '../../lib/climaraDrafts';
import { waLink } from '../../lib/phone';
import { toast } from '../../toast';

type Stage = 'day' | 'lead' | 'drafts';

const STEP: Record<Stage, number> = { day: 1, lead: 2, drafts: 3 };

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(COPY_CONFIRMATION);
  } catch {
    toast(COPY_FALLBACK);
  }
}

/** Three actions to value: open a lead, create a reply, copy it. No config screens. */
const ClimaraOnboarding: React.FC = () => {
  const [stage, setStage] = useState<Stage>('day');
  const [selected, setSelected] = useState<DemoLead | null>(null);
  const [manualName, setManualName] = useState('');
  const [tone, setTone] = useState<ClimaraTone>('direto');
  const [drafts, setDrafts] = useState<LocalDraft[]>([]);
  const [discarded, setDiscarded] = useState<string[]>([]);
  const [ownPhone, setOwnPhone] = useState('');

  function generate(name: string, message: string, nextTone: ClimaraTone = tone): void {
    setTone(nextTone);
    setDrafts(buildLocalDrafts({ businessName: name, pastedMessage: message, tone: nextTone }));
    setDiscarded([]);
    setStage('drafts');
  }

  function openLead(lead: DemoLead): void {
    setSelected(lead);
    setStage('lead');
  }

  const first = drafts.find((draft) => draft.id === 'first');
  const testLink = waLink(ownPhone, first?.text ?? '');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-hud-line px-4 py-2">
        <span className="hud-label">Passo {STEP[stage]} de 3</span>
        <span className="text-[11px] text-hud-muted">menos de 5 minutos · sem cartão</span>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 hud-scroll">
        <p role="status" className="rounded-lg border border-hud-line bg-hud-raised p-3 text-[12px] leading-relaxed text-hud-text">
          {WELCOME_BANNER}
        </p>
        <p className="flex items-center gap-1.5 text-[11px] text-hud-success">
          <ShieldCheck size={13} /> Seus dados ficam aqui. Nada é salvo em servidor.
        </p>

        {stage === 'day' && (
          <section className="space-y-2">
            <h2 className="text-base font-medium text-hud-text">Seu dia</h2>
            <p className="text-xs text-hud-muted">Escolha um contato de exemplo para ver como funciona.</p>
            {DEMO_LEADS.map((lead) => (
              <article key={lead.id} className="hud-card space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-hud-text">{lead.name}</p>
                  <span className="hud-badge">{lead.tag}</span>
                </div>
                <p className="line-clamp-2 text-[12px] text-slate-300">{lead.message}</p>
                <button type="button" onClick={() => openLead(lead)} className="hud-btn-primary">
                  Ver contato <ArrowRight size={12} />
                </button>
              </article>
            ))}
            <div className="hud-card space-y-2">
              <p className="hud-label">Ou comece com sua empresa</p>
              <input
                className="hud-input"
                value={manualName}
                onChange={(event) => setManualName(event.target.value)}
                placeholder="Nome da empresa (opcional)"
                aria-label="Nome da empresa"
              />
              <button
                type="button"
                onClick={() => generate(manualName.trim() || 'sua empresa', '')}
                className="hud-btn"
              >
                Usar meus dados
              </button>
            </div>
          </section>
        )}

        {stage === 'lead' && selected && (
          <section className="hud-card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-medium text-hud-text">{selected.name}</h2>
              <span className="hud-badge">{selected.tag}</span>
            </div>
            <p className="hud-label">Mensagem recebida</p>
            <pre className="whitespace-pre-wrap rounded bg-hud-bg p-3 text-[12px] leading-relaxed text-slate-200">
              {selected.message}
            </pre>
            <button
              type="button"
              title={RESPONSE_TOOLTIP}
              onClick={() => generate(selected.business, selected.message)}
              className="hud-btn-primary h-11 w-full justify-center text-sm"
            >
              Criar resposta <ArrowRight size={14} />
            </button>
            <p className="text-[11px] leading-relaxed text-hud-muted">{RESPONSE_TOOLTIP}</p>
            <button type="button" onClick={() => setStage('day')} className="hud-btn">
              Voltar
            </button>
          </section>
        )}

        {stage === 'drafts' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-medium text-hud-text">Temos três opções para você.</h2>
              <div className="flex gap-1.5" role="group" aria-label="Tom dos textos">
                {(['direto', 'acolhedor'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      const name = selected?.business ?? (manualName.trim() || 'sua empresa');
                      generate(name, selected?.message ?? '', option);
                    }}
                    className={`hud-btn ${tone === option ? 'border-hud-cyan text-hud-cyan' : ''}`}
                  >
                    {option === 'direto' ? 'Mais direto' : 'Mais acolhedor'}
                  </button>
                ))}
              </div>
            </div>

            {drafts.map((draft) =>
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
                    <button type="button" onClick={() => void copyText(draft.text)} className="hud-btn-primary">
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
            )}

            <section className="hud-card space-y-2">
              <p className="hud-label">Testar no meu WhatsApp (opcional)</p>
              <input
                className="hud-input"
                value={ownPhone}
                onChange={(event) => setOwnPhone(event.target.value)}
                placeholder="Seu número com DDD"
                aria-label="Seu número para teste"
              />
              {testLink && (
                <a className="hud-btn" href={testLink} target="_blank" rel="noopener noreferrer">
                  <Check size={12} /> Abrir WhatsApp com o texto
                </a>
              )}
              <p className="text-[11px] text-hud-muted">
                Isso abre o WhatsApp com o texto escrito. Quem aperta enviar é você.
              </p>
            </section>

            <button type="button" onClick={() => setStage(selected ? 'lead' : 'day')} className="hud-btn">
              Voltar
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default ClimaraOnboarding;
