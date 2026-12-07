import React, { useCallback, useEffect, useState } from 'react';
import { Ban, Check, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { toast } from '../../toast';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';

type Status = 'ready' | 'copied' | 'sent' | 'dismissed';

interface DraftItem {
  id: string;
  title: string;
  phone: string | null;
  wa_link: string;
  first_touch: string;
  follow_up: string;
  model: string;
  status: Status;
}

interface Queue {
  items: DraftItem[];
  counts: Record<Status, number>;
}

const COPY_OK = '✅ Texto copiado com segurança. Nenhum dado foi enviado para servidores externos.';

/** Pending drafts: the human reads, edits and decides. Nothing is auto-sent. */
const DraftQueuePanel: React.FC = () => {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/outreach/queue`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setQueue(await res.json());
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function setStatus(item: DraftItem, status: Status): Promise<void> {
    setBusy(item.id);
    try {
      const res = await fetch(`${API_BASE}/outreach/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, status }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function copy(item: DraftItem): Promise<void> {
    try {
      await navigator.clipboard.writeText(item.first_touch);
      toast(COPY_OK);
    } catch {
      toast('Não deu para copiar sozinho. Selecione o texto e copie manualmente.');
    }
    await setStatus(item, 'copied');
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-hud-line px-4 py-2">
        <span className="hud-label">
          {queue ? `${queue.counts.ready} aguardando sua decisão` : 'Carregando...'}
        </span>
        <button onClick={() => void load()} className="text-hud-muted hover:text-hud-cyan" title="Atualizar">
          <RefreshCw size={12} />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 hud-scroll">
        {error && (
          <p role="alert" className="rounded-lg border border-hud-danger/40 bg-hud-danger/10 p-2 text-xs text-hud-danger">
            {error}
          </p>
        )}
        <p className="flex items-center gap-1.5 text-[11px] text-hud-success">
          <Check size={12} /> Você revisa antes de enviar. Nenhum texto sai daqui sozinho.
        </p>
        {(queue?.items ?? []).map((item) => (
          <article key={item.id} className="hud-card space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-medium text-hud-text">{item.title}</p>
              <span className="hud-badge">{item.status === 'ready' ? 'pronto' : item.status}</span>
            </div>
            <pre className="max-h-36 whitespace-pre-wrap overflow-auto rounded bg-hud-bg p-2 text-[11px] leading-relaxed text-slate-200">
              {item.first_touch}
            </pre>
            {item.follow_up && (
              <details className="text-[11px] text-hud-muted">
                <summary className="cursor-pointer">Ver lembrete único (após 48h)</summary>
                <pre className="mt-1 whitespace-pre-wrap rounded bg-hud-bg p-2 text-slate-300">{item.follow_up}</pre>
              </details>
            )}
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => void copy(item)} disabled={busy === item.id} className="hud-btn-primary">
                <Copy size={11} /> Copiar texto
              </button>
              <a
                href={item.wa_link}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void setStatus(item, 'copied')}
                className="hud-btn"
              >
                <ExternalLink size={11} /> Abrir WhatsApp
              </a>
              {item.status !== 'sent' && (
                <button type="button" onClick={() => void setStatus(item, 'sent')} disabled={busy === item.id} className="hud-btn">
                  <Check size={11} /> Marcar enviado
                </button>
              )}
              {item.status !== 'dismissed' && (
                <button type="button" onClick={() => void setStatus(item, 'dismissed')} disabled={busy === item.id} className="hud-btn">
                  <Ban size={11} /> Descartar
                </button>
              )}
            </div>
          </article>
        ))}
        {(queue?.items.length ?? 0) === 0 && (
          <p className="rounded-lg border border-hud-line bg-hud-panel p-4 text-xs text-hud-muted">
            Nada pendente por aqui. Gere um texto no passo 1 para começar.
          </p>
        )}
      </div>
    </div>
  );
};

export default DraftQueuePanel;
