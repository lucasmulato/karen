import React, { useState } from 'react';
import { Copy, Mail, ShieldCheck } from 'lucide-react';
import { toast } from '../../toast';

const NOTICE = 'Este briefing não é salvo em servidores, é apenas um rascunho local para envio por e-mail.';
const EMAIL =
  (import.meta.env.VITE_BRIEFING_EMAIL as string | undefined)?.trim() || 'climaratech@gmail.com';

interface Briefing {
  text: string;
  mailto: string;
}

/** Builds the briefing in the browser and opens e-mail. No API call, no save. */
const SecureBriefingGenerator: React.FC = () => {
  const [name, setName] = useState('');
  const [what, setWhat] = useState('');
  const [need, setNeed] = useState('');
  const [notes, setNotes] = useState('');
  const [briefing, setBriefing] = useState<Briefing | null>(null);

  function generate(): void {
    const lines = [
      'Briefing Climara',
      `Nome: ${name.trim() || 'Não informado'}`,
      `O que faz: ${what.trim() || 'Não informado'}`,
      `O que precisa resolver: ${need.trim() || 'Não informado'}`,
      '',
    ];
    if (notes.trim()) lines.push(notes.trim(), '');
    lines.push(NOTICE);
    const text = `${lines.join('\n')}\n`;
    const subject = encodeURIComponent('Briefing Climara');
    setBriefing({
      text,
      mailto: `mailto:${EMAIL}?subject=${subject}&body=${encodeURIComponent(text)}`,
    });
    toast('✅ Briefing pronto. Nada foi salvo aqui.');
  }

  async function copy(): Promise<void> {
    if (!briefing) return;
    try {
      await navigator.clipboard.writeText(briefing.text);
      toast('✅ Briefing copiado. Nada foi salvo em servidor.');
    } catch {
      toast('Não deu para copiar sozinho. Selecione o texto e copie manualmente.');
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-hud-line px-4 py-2">
        <ShieldCheck size={13} className="text-hud-success" />
        <span className="hud-label">Briefing seguro · montado aqui, nada vai para servidor</span>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 hud-scroll">
        <div className="hud-card grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="hud-label">Nome da empresa</span>
            <input className="hud-input" value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="space-y-1">
            <span className="hud-label">O que você faz</span>
            <input className="hud-input" value={what} onChange={(event) => setWhat(event.target.value)} />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="hud-label">O que o texto precisa resolver</span>
            <input className="hud-input" value={need} onChange={(event) => setNeed(event.target.value)} />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="hud-label">Detalhes (opcional)</span>
            <textarea
              className="hud-input min-h-24 resize-y"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
          <p className="sm:col-span-2 text-[11px] leading-relaxed text-hud-success">{NOTICE}</p>
          <button type="button" onClick={generate} className="hud-btn-primary h-10 justify-center sm:col-span-2">
            Montar briefing
          </button>
        </div>

        {briefing && (
          <section className="hud-card space-y-2">
            <p className="hud-label">Seu briefing, pronto para copiar</p>
            <pre className="max-h-52 whitespace-pre-wrap overflow-auto rounded bg-hud-bg p-3 text-[12px] leading-relaxed text-slate-200">
              {briefing.text}
            </pre>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => void copy()} className="hud-btn-primary">
                <Copy size={11} /> Copiar briefing
              </button>
              <a className="hud-btn" href={briefing.mailto}>
                <Mail size={11} /> Abrir e-mail
              </a>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export default SecureBriefingGenerator;
