/**
 * Climara conversation reply classification + draft (draft-and-copy only).
 *
 * Deterministic signals decide the intent; the local Qwen model may only
 * enrich the copy or resolve a neutral reply. An explicit refusal is final.
 * Nothing here sends a message, writes to the database or reads private data.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { brandConfig } from "./brands.js";
import { buildWaLink } from "./phone.js";

export const CLIMARA_INTENTS = ["INTERESTED", "NEEDS_INFO", "NOT_INTERESTED"] as const;
export type ClimaraIntent = (typeof CLIMARA_INTENTS)[number];

export interface ClassifiedReply {
  classification: ClimaraIntent;
  score: number;
  reason: string;
}

export interface ClimaraReplyInput {
  text: string;
  phone?: string | null;
  leadId?: string | null;
}

export interface ClimaraReplyResult extends ClassifiedReply {
  draft: string;
  wa_me_link: string;
  used_model: boolean;
}

const MAX_REPLY = 4000;
const LINK_RE = /(https?:\/\/|www\.|\.com\b|\.br\b|\.app\b|\.me\b)/i;

const NOT_INTERESTED_SIGNALS: RegExp[] = [
  /\b(n[ãa]o tenho interesse|n[ãa]o quero|n[ãa]o preciso|n[ãa]o [ée] o que procurava)\b/i,
  /\b(desisti|cancele?i|n[ãa]o faz mais sentido|n[ãa]o [ée] prioridade)\b/i,
  /\b(spam|n[ãa]o [ée] isso|errou|n[úu]mero errado|pare de me chamar|n[ãa]o me contate)\b/i,
];

const INTERESTED_SIGNALS: RegExp[] = [
  /\b(tenho interesse|estou interessad[oa]|gostei|quero contratar|quero saber mais|vamos conversar|pode mandar|pode enviar|me manda|me envia|agendar|agenda|marcar|come[çc]ar|fechar|fechemos|combinado|beleza|blz|ok)\b/i,
];

const NEEDS_INFO_SIGNALS: RegExp[] = [
  /\b(como funciona|qual a diferen[çc]a|o que inclui|quanto custa|qual o pre[çc]o|or[çc]amento|valores?|o que [ée]|pra que serve|faz site|site|energia|conta de luz|briefing|detalhes|informa[çc][oõ]es)\b/i,
];

const ReplySchema = z
  .object({
    classification: z.enum(CLIMARA_INTENTS),
    reason: z.string().trim().max(240).optional(),
    draft: z.string().trim().min(20).max(1200),
  })
  .strict();

type LlmReply = z.infer<typeof ReplySchema>;

/** Pure and testable. Explicit refusal always wins over buying signals. */
export function classifyClimaraReply(text: string): ClassifiedReply {
  const clean = String(text ?? "").slice(0, MAX_REPLY);
  const refusals = NOT_INTERESTED_SIGNALS.filter((re) => re.test(clean)).length;
  const interests = INTERESTED_SIGNALS.filter((re) => re.test(clean)).length;
  const infos = NEEDS_INFO_SIGNALS.filter((re) => re.test(clean)).length;

  let classification: ClimaraIntent = "NEEDS_INFO";
  let score = 0;
  if (refusals > 0) {
    classification = "NOT_INTERESTED";
    score = -0.8;
  } else if (interests > 0) {
    classification = "INTERESTED";
    score = 0.8;
  } else if (infos > 0 || /\?/.test(clean)) {
    score = 0.2;
  }

  const parts: string[] = [];
  if (refusals) parts.push("sinal(is) de recusa");
  if (interests) parts.push("sinal(is) de interesse");
  if (infos) parts.push("pedido de informação");
  if (!parts.length) parts.push("sem sinal explícito");
  return { classification, score, reason: parts.join("; ") };
}

/** Valid drafts: PT-BR, no links, no numbers, no invented facts. */
export function isValidReplyDraft(value: unknown): value is LlmReply {
  const parsed = ReplySchema.safeParse(value);
  if (!parsed.success) return false;
  if (LINK_RE.test(parsed.data.draft)) return false;
  if (/\d/.test(parsed.data.draft)) return false;
  const sentences = (parsed.data.draft.match(/[^.!?]+[.!?]+(?:\s|$)/g) ?? []).length;
  if (sentences < 2 || sentences > 8) return false;
  return true;
}

/** Deterministic, on-brand fallback for each intent. */
export function fallbackReply(classified: ClassifiedReply, text: string): string {
  const who = brandConfig("climara").operatorName;
  const aboutEnergy = /energia|conta de luz|luz|solar/i.test(String(text ?? ""));

  if (classified.classification === "INTERESTED") {
    return [
      "Oi!",
      `Aqui é ${who}, da Climara.`,
      "Que bom que fez sentido.",
      "Posso te propor uma chamada rápida de dez minutos para entender o que você precisa e responder com clareza.",
      "Qual horário funciona melhor para você?",
    ].join(" ");
  }

  if (classified.classification === "NOT_INTERESTED") {
    return [
      "Entendi, sem problema.",
      "Obrigado pela honestidade — não vou insistir.",
      "Se mudar de ideia, é só me chamar por aqui.",
      "Tudo bom!",
    ].join(" ");
  }

  const lines = [
    "Claro, vou explicar sem enrolação.",
    "No Essencial, a gente coloca o negócio no ar com uma página objetiva, dados e contato, incluindo botão de WhatsApp.",
    "No Profissional entram mais seções, design personalizado, apresentação dos serviços e formulário.",
  ];
  if (aboutEnergy) {
    lines.push(
      "Na frente de energia, partimos da conta de luz real e explicamos cada caminho antes de qualquer decisão."
    );
  }
  lines.push("Quer que eu monte uma prévia com os dados públicos de vocês para comparar?");
  return lines.join(" ");
}

function llmConfig() {
  return {
    baseUrl: process.env.LLM_BASE_URL ?? "http://127.0.0.1:8080/v1",
    apiKey: process.env.LLM_API_KEY || "local",
    model: process.env.LLM_MODEL ?? "karen",
  };
}

/** Bounded so a slow local model never blocks the operator's draft queue. */
function llmTimeout(): number {
  const value = Number(process.env.CLIMARA_LLM_TIMEOUT_MS ?? 20_000);
  return Number.isFinite(value)
    ? Math.min(Math.max(Math.trunc(value), 1_000), 120_000)
    : 20_000;
}

function persona(): string {
  try {
    return readFileSync(new URL("../../prompts/eva.md", import.meta.url), "utf8").trim();
  } catch {
    return "EVA: voz Climara em PT-BR, transparente, direta e humana. Nunca inventar dados.";
  }
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const raw = String(text ?? "")
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed: unknown = JSON.parse(raw.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Classifies and drafts a reply. The model can only resolve a neutral reply to
 * INTERESTED; it can never override an explicit refusal or downgrade interest.
 */
export async function draftClimaraReply(
  input: ClimaraReplyInput,
  opts: { fetchImpl?: typeof fetch } = {}
): Promise<ClimaraReplyResult> {
  const text = String(input.text ?? "").trim().slice(0, MAX_REPLY);
  const classified = classifyClimaraReply(text);
  const fallback = fallbackReply(classified, text);
  const cfg = llmConfig();
  const doFetch = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), llmTimeout());

  let final = classified;
  let draft = fallback;
  let usedModel = false;

  try {
    const response = await doFetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        max_tokens: 400,
        messages: [
          {
            role: "system",
            content: [
              persona(),
              "Tarefa: classificar a resposta de um cliente em PT-BR e redigir a resposta da Climara.",
              "INTERESTED: propor chamada rápida ou perguntar melhor horário.",
              "NEEDS_INFO: explicar com clareza usando Essencial, Profissional, Premium e a análise real da conta de luz.",
              "NOT_INTERESTED: encerrar com educação, deixando a porta aberta.",
              "Nunca invente preço, percentual, prazo ou horário. Nunca use links. Nunca envie mensagens.",
            ].join("\n"),
          },
          {
            role: "user",
            content: [
              'JSON obrigatório: {"classification":"INTERESTED|NEEDS_INFO|NOT_INTERESTED","reason":"curto","draft":"..."}',
              `Classificação determinística: ${classified.classification}. Não a mude para NOT_INTERESTED e nunca reverta uma recusa explícita.`,
              `RESPOSTA DO CLIENTE: ${text}`,
            ].join("\n"),
          },
        ],
      }),
    });
    if (response.ok) {
      const body: any = await response.json();
      const parsed = parseJsonObject(body?.choices?.[0]?.message?.content ?? "");
      const modelIntent = parsed?.classification;
      const acceptedIntent: ClimaraIntent | null =
        classified.classification === "NEEDS_INFO" && modelIntent === "INTERESTED"
          ? "INTERESTED"
          : modelIntent === classified.classification
            ? classified.classification
            : null;

      if (acceptedIntent && isValidReplyDraft({ ...parsed, classification: acceptedIntent })) {
        final = {
          classification: acceptedIntent,
          score: acceptedIntent === classified.classification ? classified.score : 0.5,
          reason: acceptedIntent === classified.classification
            ? classified.reason
            : `Modelo: ${String(parsed?.reason ?? "sinal de interesse").slice(0, 200)}`,
        };
        draft = String(parsed?.draft ?? "").trim();
        usedModel = true;
      }
    }
  } catch {
    // LLM local indisponível: fallback determinístico.
  } finally {
    clearTimeout(timer);
  }

  return {
    ...final,
    draft,
    wa_me_link: buildWaLink(input.phone ?? null, draft),
    used_model: usedModel,
  };
}
