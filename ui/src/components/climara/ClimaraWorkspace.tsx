import React, { useState } from 'react';
import { FileText, PenLine, ShieldCheck } from 'lucide-react';
import ClimaraOnboarding from './ClimaraOnboarding';
import DraftQueuePanel from './DraftQueuePanel';
import SecureBriefingGenerator from './SecureBriefingGenerator';

type View = 'start' | 'drafts' | 'briefing';

const VIEWS: { id: View; label: string; icon: typeof PenLine }[] = [
  { id: 'start', label: 'Começar em 3 passos', icon: PenLine },
  { id: 'drafts', label: 'Meus textos', icon: FileText },
  { id: 'briefing', label: 'Briefing seguro', icon: ShieldCheck },
];

/** Calm container: value first, decision always with the operator. */
const ClimaraWorkspace: React.FC = () => {
  const [view, setView] = useState<View>('start');

  return (
    <div className="flex h-full w-full flex-col bg-hud-bg">
      <div className="hud-tabbar gap-2">
        <span className="hud-label">Climara</span>
        <nav className="ml-auto flex gap-1" aria-label="Áreas da Climara">
          {VIEWS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                aria-current={view === item.id ? 'page' : undefined}
                className={`hud-tab ${view === item.id ? 'hud-tab-active' : ''}`}
              >
                <Icon size={12} /> {item.label}
              </button>
            );
          })}
        </nav>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {view === 'start' && <ClimaraOnboarding />}
        {view === 'drafts' && <DraftQueuePanel />}
        {view === 'briefing' && <SecureBriefingGenerator />}
      </div>
    </div>
  );
};

export default ClimaraWorkspace;
