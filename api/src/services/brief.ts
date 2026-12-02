/**
 * EVA's Chief-of-Staff brief: deterministic state plus explicit trade-offs.
 *
 * The model never supplies the facts — it can only narrate this object. Every
 * number comes from local files, the queue or the diagnosis collector.
 */
import { readFile } from "node:fs/promises";
import type { Client } from "pg";
import type { VaultFsService } from "./vaultfs.js";
import type { DiagnosisService } from "./diagnosis.js";
import { QueueService } from "./queue.js";
import { OutreachService } from "./outreach.js";
import { formatDiagnosis } from "./diagnosis.js";
import { DATA_DIR as DATA } from "./paths.js";

export interface BriefReport {
  generated_at: string;
  date: string;
  headline: string;
  needs_you: {
    title: string;
    detail: string;
    policy: string;
    severity: string;
    route?: string;
  }[];
  handled: number;
  opportunities: { title: string; score: number; needs: string[] }[];
  garden: { orphans: number; with_candidates: number; draft_lines: number };
  deadlines: { note: string; date: string; days_left: number }[];
  stale_decisions: { path: string; days: number }[];
  outreach_ready: number;
  hygiene_proposals: number;
  applied: { proposals: number; backlinks: number };
  changes: {
    generated_at: string;
    nodes_added: number;
    nodes_removed: number;
    nodes_changed: number;
    edges_added: number;
    edges_removed: number;
    first_run: boolean;
  } | null;
  auth: { total_failures: number; suspicious_ips: number; top_ip: string | null } | null;
  watch: {
    opportunity_age_days: number | null;
    stale_opportunities: boolean;
    leads_without_draft: number;
    sync: string;
  };
  health: string;
  decisions: { path: string; text: string }[];
  /** Climara's weekly plan, read from the vault (never from the website repo). */
  climara_week: string[];
  next_steps: string[];
}

async function readJson(path: string): Promise<any | null> {
  try { return JSON.parse(await readFile(path, "utf8")); } catch { return null; }
}

/** Deadlines from note frontmatter, only the next 30 days. */
async function collectDeadlines(
  notes: VaultFsService,
  client?: import("pg").Client
) {
  const out: { note: string; date: string; days_left: number }[] = [];
  // Frontmatter is the primary source.
  for (const path of await notes.list().catch(() => [])) {
    if (!path.endsWith(".md")) continue;
    const text = await notes.read(path).catch(() => "");
    const front = text.match(/^---\n([\s\S]*?)\n---/);
    const date = front?.[1].match(/^deadline:\s*(\d{4}-\d{2}-\d{2})/m)?.[1];
    if (!date) continue;
    const days = Math.ceil((Date.parse(date) - Date.now()) / 86_400_000);
    if (days >= -1 && days <= 30) out.push({ note: path, date, days_left: days });
  }
  // Graph properties as a fallback (notes synced with deadline metadata).
  if (client) {
    try {
      const res = await client.query(
        `SELECT name, properties->>'deadline' AS date FROM nodes
          WHERE properties->>'deadline' IS NOT NULL ORDER BY updated_at DESC LIMIT 20`
      );
      for (const row of res.rows) {
        const date = String(row.date ?? "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        const days = Math.ceil((Date.parse(date) - Date.now()) / 86_400_000);
        if (days >= -1 && days <= 30) out.push({ note: row.name, date, days_left: days });
      }
    } catch { /* optional */ }
  }
  const seen = new Set<string>();
  return out
    .filter((d) => (seen.has(`${d.note}:${d.date}`) ? false : (seen.add(`${d.note}:${d.date}`), true)))
    .sort((a, b) => a.days_left - b.days_left)
    .slice(0, 8);
}

/** Decisions older than a week without an explicit resolution marker. */
function collectStaleDecisions(decisions: { path: string; text: string }[]) {
  const out: { path: string; days: number }[] = [];
  for (const decision of decisions) {
    const date = decision.path.match(/(\d{4}-\d{2}-\d{2})/)?.[1];
    if (!date) continue;
    const days = Math.floor((Date.now() - Date.parse(date)) / 86_400_000);
    if (days < 7) continue;
    if (/resolvido|conclu[ií]do|\bdone\b/i.test(decision.text)) continue;
    out.push({ path: decision.path, days });
  }
  return out.slice(0, 5);
}

/** Source of truth for EVA's weekly Climara plan (no digits in outreach prompts). */
export async function climaraWeek(notes: VaultFsService): Promise<string[]> {
  const text = await notes
    .read("20 Areas/Climara — Semana.md")
    .catch(() => "");
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^-\s+Dia\b/i.test(line))
    .map((line) => line.replace(/^-\s*/, ""))
    .slice(0, 10);
}

export class BriefService {
  constructor(
    private readonly client: Client,
    private readonly notes: VaultFsService,
    private readonly diagnosis?: DiagnosisService | null
  ) {}

  async build(): Promise<BriefReport> {
    const [queue, credits, triage, garden, decisions, diag, deadlines, leadRows, syncReport, outreach, hygiene, diff, authReport, proposalAudit, backlinkAudit, climaraWeekList] = await Promise.all([
      new QueueService(this.client).items().catch(() => []),
      readJson(`${DATA}/credit-recommendations.json`),
      readJson(process.env.KAREN_TRIAGE_JSON ?? `${DATA}/eva-triage.json`),
      readJson(process.env.KAREN_GARDEN_JSON ?? `${DATA}/vault-maintenance.json`),
      this.notes.decisions(5).catch(() => []),
      this.diagnosis ? this.diagnosis.report().catch(() => null) : Promise.resolve(null),
      collectDeadlines(this.notes, this.client).catch(() => []),
      this.client
        .query("SELECT COUNT(*)::int AS n FROM leads WHERE draft->>'firstTouch' IS NULL OR draft->>'firstTouch' = ''")
        .then((r) => r.rows[0]?.n ?? 0)
        .catch(() => 0),
      readJson(`${DATA}/knowledge-sync.json`),
      new OutreachService(this.client).items().then((items) => items.filter((i) => i.status === "ready").length).catch(() => 0),
      readJson(`${DATA}/knowledge-hygiene.json`),
      readJson(`${DATA}/state-diff.json`),
      readJson(`${DATA}/auth-correlation.json`),
      readJson(`${DATA}/proposals-applied.json`),
      readJson(`${DATA}/backlinks-applied.json`),
      climaraWeek(this.notes).catch(() => []),
    ]);

    const needsYou = queue
      .filter((item) => item.policy !== "auto")
      .slice(0, 8)
      .map((item) => ({
        title: item.title,
        detail: item.detail,
        policy: item.policy,
        severity: item.severity,
        route: item.route,
      }));
    const handled = Number(triage?.summary?.auto ?? 0);
    const opportunities = (credits?.priorities ?? [])
      .slice(0, 3)
      .map((p: any) => ({
        title: String(p.title ?? ""),
        score: Number(p.score ?? 0),
        needs: Array.isArray(p.needs) ? p.needs.map(String) : [],
      }));
    const steps: string[] = [];
    if (needsYou.length) {
      steps.push(`${needsYou.length} decisão(ões) aguardam você em /app/?pane=commands`);
    }
    if (opportunities.length) {
      steps.push(`Confirmar em canal oficial: ${opportunities[0].title}`);
    }
    if ((garden?.with_candidates ?? 0) > 0) {
      steps.push(`Revisar ${garden.with_candidates} sugestões de backlink em api/data/vault-maintenance.json`);
    }
    if (deadlines.length) {
      steps.push(`${deadlines.length} prazo(s) nos próximos 30 dias: ${deadlines[0].note} em ${deadlines[0].days_left}d`);
    }
    const staleDecisions = collectStaleDecisions(decisions);
    if (staleDecisions.length) {
      steps.push(`${staleDecisions.length} decisão(ões) com 7+ dias sem desfecho registrado`);
    }
    if (!steps.length) steps.push("Sem ações urgentes — silêncio produtivo.");

    const opportunityAge = credits?.date
      ? Math.floor((Date.now() - Date.parse(credits.date)) / 86_400_000)
      : null;
    const staleOpportunities = opportunityAge !== null && opportunityAge > 7;
    if (staleOpportunities) steps.push(`Relatório de oportunidades com ${opportunityAge}d — revalidar em fonte oficial`);
    const leadsWithoutDraft = Number(leadRows ?? 0);
    if (leadsWithoutDraft > 0) steps.push(`${leadsWithoutDraft} lead(s) sem firstTouch — pré-redigir`);
    if (outreach > 0) steps.push(`${outreach} mensagem(ns) pronta(s) para envio manual no painel Mensagens`);
    const hygieneCount = Object.values(hygiene?.proposals ?? {}).reduce(
      (sum: number, list: unknown) => sum + (Array.isArray(list) ? list.length : 0),
      0
    );
    const applied = {
      proposals: Number(proposalAudit?.count ?? 0),
      backlinks: Number(backlinkAudit?.count ?? 0),
    };
    const pendingHygiene = Math.max(0, hygieneCount - applied.proposals);
    if (pendingHygiene > 0) {
      steps.push(`${pendingHygiene} proposta(s) de higiene — revisar e aplicar com apply-proposals.mjs --approve`);
    }
    const changes = diff
      ? {
          generated_at: String(diff.generated_at ?? ""),
          nodes_added: (diff.nodes_added ?? []).length,
          nodes_removed: (diff.nodes_removed ?? []).length,
          nodes_changed: (diff.nodes_changed ?? []).length,
          edges_added: Number(diff.edges_added ?? 0),
          edges_removed: Number(diff.edges_removed ?? 0),
          first_run: Boolean(diff.first_run),
        }
      : null;
    if (changes && !changes.first_run) {
      const total = changes.nodes_added + changes.nodes_removed + changes.nodes_changed + changes.edges_added + changes.edges_removed;
      if (total > 0) steps.push(`${total} alteração(ões) no grafo desde o último snapshot`);
    }
    const auth = authReport
      ? {
          total_failures: Number(authReport.total_failures ?? 0),
          suspicious_ips: (authReport.suspicious_ips ?? []).length,
          top_ip: authReport.suspicious_ips?.[0]?.ip ?? null,
        }
      : null;
    if (auth && auth.suspicious_ips > 0) {
      steps.push(`${auth.suspicious_ips} IP(s) com 10+ falhas SSH em 24h — revisar auth-correlation.json`);
    }

    const watch = {
      opportunity_age_days: opportunityAge,
      stale_opportunities: staleOpportunities,
      leads_without_draft: leadsWithoutDraft,
      sync: syncReport
        ? `${syncReport.embedded ?? 0} embeddings · ${syncReport.entities?.cves?.length ?? 0} CVE(s) · ${syncReport.entities?.tools?.length ?? 0} tool(s)`
        : "sem registro de sync",
    };

    const now = new Date();
    return {
      generated_at: now.toISOString(),
      date: now.toISOString().slice(0, 10),
      headline: `${needsYou.length} decisão(ões) pendente(s) · ${handled} tratadas pela EVA · ${opportunities.length} oportunidade(s)`,
      needs_you: needsYou,
      handled,
      opportunities,
      garden: {
        orphans: Number(garden?.orphans_total ?? 0),
        with_candidates: Number(garden?.with_candidates ?? 0),
        draft_lines: Array.isArray(garden?.memory_draft) ? garden.memory_draft.length : 0,
      },
      deadlines,
      stale_decisions: staleDecisions,
      outreach_ready: outreach,
      hygiene_proposals: pendingHygiene,
      applied,
      changes,
      auth,
      watch,
      health: diag ? formatDiagnosis(diag) : "Diagnóstico indisponível.",
      decisions,
      climara_week: climaraWeekList,
      next_steps: steps,
    };
  }
}

export function formatBrief(brief: BriefReport): string {
  const lines = [
    `EVA — BRIEF DE ${brief.date}`,
    brief.headline,
    "",
    "🎯 DECISÕES QUE PRECISAM DE VOCÊ",
    ...(brief.needs_you.length
      ? brief.needs_you.map(
          (item) => `- [${item.policy}/${item.severity}] ${item.title} — ${item.detail}${item.route ? ` (${item.route})` : ""}`
        )
      : ["- Nenhuma."]),
    "",
    "📌 OPORTUNIDADES",
    ...(brief.opportunities.length
      ? brief.opportunities.map(
          (o) => `- ${o.title} (score ${o.score}; necessidades: ${o.needs.join(", ") || "n/a"})`
        )
      : ["- Nenhuma."]),
    "",
    "🌱 JARDIM",
    `- ${brief.garden.orphans} órfãs · ${brief.garden.with_candidates} com sugestões · ${brief.garden.draft_lines} rascunho(s) de MEMORY.md (nada aplicado).`,
    "",
    "📅 PRAZOS E DECISÕES",
    ...(brief.deadlines.length
      ? brief.deadlines.map((d) => `- ${d.date} (${d.days_left}d): ${d.note}`)
      : ["- Nenhum prazo nos próximos 30 dias."]),
    ...(brief.stale_decisions.length
      ? brief.stale_decisions.map((d) => `- ${d.days}d sem desfecho: ${d.path}`)
      : []),
    "",
    "🔄 DESDE ONTEM",
    brief.changes && !brief.changes.first_run
      ? `- +${brief.changes.nodes_added} -${brief.changes.nodes_removed} ~${brief.changes.nodes_changed} nós · +${brief.changes.edges_added} -${brief.changes.edges_removed} arestas`
      : "- Primeiro snapshot — sem comparação ainda.",
    "🛡️ AUTH",
    brief.auth
      ? `- ${brief.auth.total_failures} falhas SSH · ${brief.auth.suspicious_ips} IP(s) suspeito(s)${brief.auth.top_ip ? ` · top: ${brief.auth.top_ip}` : ""}`
      : "- Sem dados de auth.",
    "",
    "👀 VIGILÂNCIA",
    `- Oportunidades: ${brief.watch.opportunity_age_days ?? "?"}d ${brief.watch.stale_opportunities ? "(REVALIDAR)" : ""}`,
    `- Leads sem firstTouch: ${brief.watch.leads_without_draft}`,
    `- Sync: ${brief.watch.sync}`,
    `- Mensagens prontas (envio manual): ${brief.outreach_ready}`,
    `- Propostas de higiene pendentes: ${brief.hygiene_proposals} (aplicadas: ${brief.applied.proposals})`,
    `- Backlinks aplicados com auditoria: ${brief.applied.backlinks}`,
    "",
    "🗓️ CLIMARA — PLANO DA SEMANA (na EVA, não no site)",
    ...((brief.climara_week ?? []).length
      ? (brief.climara_week ?? []).map((line) => `- ${line}`)
      : ["- Plano não encontrado no vault."]),
    "",
    "⚖️ PRÓXIMO PASSO",
    ...brief.next_steps.map((step, i) => `${i + 1}. ${step}`),
    "",
    "🩺 SAÚDE (dados determinísticos)",
    brief.health,
  ];
  return lines.join("\n");
}
