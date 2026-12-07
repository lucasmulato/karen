/**
 * Climara outreach drafts — draft-and-copy only.
 *
 * Public business facts in, PT-BR copy out. The local LLM may draft; Zod and
 * deterministic rules decide. This module NEVER sends a message, writes to the
 * database or stores the operator's number.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { brandConfig } from "./brands.js";
import { buildWaLink, normalizePhone } from "./phone.js";

export const DEFAULT_CLIMARA_WEBSITE_URL = "https://climara-five.vercel.app/";
export const DEFAULT_COUNTRY_CODE = "55";

export interface ClimaraLeadInput {
  id?: string | null;
  title: string;
  phone?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  category?: string | null;
  rating?: number | null;
  reviewsCount?: number | null;
  website?: string | null;
}

export type DraftModel = "vizinho" | "observador" | "agilidade";

export interface ClimaraOutreachDraft {
  lead_id: string | null;
  title: string;
  model: DraftModel | "llm";
  first_touch_message: string;
  follow_up_message: string;
  wa_me_link_first: string;
  wa_me_link_followup: string;
  phone: string | null;
  used_model: boolean;
}

const LlmDraftSchema = z
  .object({
    first_touch_message: z.string().trim().min(30).max(800),
    follow_up_message: z.string().trim().min(30).max(800),
  })
  .strict();

type LlmDraft = z.infer<typeof LlmDraftSchema>;

const LINK_RE = /(https?:\/\/|www\.|\.com\b|\.br\b|\.app\b|\.me\b)/i;
const CATEGORY_LABEL: Record<string, string> = {
  clothes: "roupas",
  health_food: "alimentação saudável",
  restaurant: "restaurante",
  restaurante: "restaurante",
  cafe: "café",
  bakery: "padaria",
  bar: "bar",
  pub: "bar",
  pharmacy: "farmácia",
  farmacia: "farmácia",
  gym: "academia",
  supermarket: "supermercado",
  market: "mercado",
  salon: "salão",
  hotel: "hotel",
  pousada: "pousada",
  shop: "loja",
  store: "loja",
  loja: "loja",
};

/** Site público: nunca entre na primeira mensagem. */
export function websiteUrl(): string {
  const value = process.env.CLIMARA_WEBSITE_URL?.trim() || DEFAULT_CLIMARA_WEBSITE_URL;
  if (!/^https:\/\/\S+$/i.test(value)) return DEFAULT_CLIMARA_WEBSITE_URL;
  return `${value.replace(/\/$/, "")}/`;
}

function countryCode(): string {
  const raw = String(
    process.env.DEFAULT_WHATSAPP_COUNTRY_CODE ?? DEFAULT_COUNTRY_CODE
  ).replace(/\D/g, "");
  return /^\d{1,3}$/.test(raw) ? raw : DEFAULT_COUNTRY_CODE;
}

function withCountry(phone: unknown): string | null {
  const direct = normalizePhone(phone);
  if (direct) return direct;
  const digits = String(phone ?? "").replace(/\D/g, "");
  // null -> link de escolha, nunca inventar número.
  if (!/^\d{10,11}$/.test(digits)) return null;
  return `${countryCode()}${digits}`;
}

function local(lead: ClimaraLeadInput): string {
  return [lead.neighborhood, lead.city]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .join(", ");
}

function signal(lead: ClimaraLeadInput): string {
  if (lead.rating != null || (lead.reviewsCount ?? 0) > 0) {
    return "as avaliações públicas de vocês";
  }
  const label = CATEGORY_LABEL[String(lead.category ?? "").toLowerCase()];
  return label ? `a categoria ${label}` : "o perfil de vocês no mapa";
}

function pickModel(lead: ClimaraLeadInput): DraftModel {
  const category = String(lead.category ?? "").toLowerCase();
  if (/marmita|self[- ]?service|lanch|burger|pizza|pastel|acompanh/.test(category)) {
    return "agilidade";
  }
  if ((lead.rating ?? 0) >= 4 || (lead.reviewsCount ?? 0) >= 20) return "observador";
  return "vizinho";
}

function sentenceCount(text: string): number {
  return (text.match(/[^.!?]+[.!?]+(?:\s|$)/g) ?? []).length;
}

/**
 * Guardrail: first touch sem link/número, 3-4 frases e pergunta final;
 * follow-up com o site e saída fácil. Zod valida o formato antes destas regras.
 */
export function isValidDraft(value: unknown, site = websiteUrl()): value is LlmDraft {
  const parsed = LlmDraftSchema.safeParse(value);
  if (!parsed.success) return false;
  const { first_touch_message: first, follow_up_message: follow } = parsed.data;
  if (LINK_RE.test(first)) return false;
  if (!/\?/.test(first)) return false;
  const sentences = sentenceCount(first);
  if (sentences < 3 || sentences > 4) return false;
  if (/\d/.test(first)) return false;
  if (!follow.includes(site)) return false;
  if (/\d/.test(follow.split(site).join(""))) return false;
  return true;
}

/** Fallback determinístico: fatos públicos apenas, sem preço/prazo/promessa. */
function fallbackDraft(
  lead: ClimaraLeadInput,
  site: string
): { model: DraftModel; first_touch_message: string; follow_up_message: string } {
  const model = pickModel(lead);
  const name = String(lead.title ?? "").trim() || "o negócio de vocês";
  const who = brandConfig("climara").operatorName;
  const where = local(lead);
  const origin = `da região${where ? ` (${where})` : ""}`;

  let first: string;
  if (model === "observador") {
    first = [
      `Oi, ${name}!`,
      `Aqui é ${who}, ${origin}.`,
      `Notei ${signal(lead)} e pensei numa página própria, leve no celular, com o contato direto.`,
      "Quer que eu prepare uma prévia ou prefere que eu não insista?",
    ].join(" ");
  } else if (model === "agilidade") {
    first = [
      `Olá, ${name}! Aqui é ${who}, ${origin}.`,
      "Pensei numa página leve, para o cliente encontrar vocês e falar no WhatsApp sem procurar link.",
      "Faz sentido eu preparar uma prévia com o nome e o endereço de vocês, ou prefere que eu não insista?",
    ].join(" ");
  } else {
    first = [
      `Oi, ${name}!`,
      `Aqui é ${who}, ${origin}.`,
      `Estava vendo ${signal(lead)} e queria deixar uma ideia: uma página simples, própria de vocês, com o contato fácil.`,
      "Vale uma olhada, ou prefere que eu não insista?",
    ].join(" ");
  }

  const follow = [
    `Oi, ${name}! Só passando para deixar o endereço que comentei: ${site}`,
    "Se fizer sentido, me avisem e eu explico como funciona.",
    "Se não, tudo bem — obrigado pela atenção.",
  ].join(" ");

  return { model, first_touch_message: first, follow_up_message: follow };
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

/** Gera um par de rascunhos + links wa.me. Nenhum efeito colateral externo. */
export async function generateClimaraOutreach(
  lead: ClimaraLeadInput,
  opts: { fetchImpl?: typeof fetch } = {}
): Promise<ClimaraOutreachDraft> {
  const site = websiteUrl();
  const fallback = fallbackDraft(lead, site);
  const cfg = llmConfig();
  const doFetch = opts.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), llmTimeout());

  let first = fallback.first_touch_message;
  let follow = fallback.follow_up_message;
  let model: DraftModel | "llm" = fallback.model;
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
              "Tarefa: redigir rascunhos de WhatsApp da Climara em português brasileiro.",
              "Use APENAS os dados públicos do lead. Nunca invente nome, bairro, avaliação, preço, prazo ou resultado.",
              "NUNCA inclua links na primeira mensagem de abordagem para evitar filtros de spam do WhatsApp.",
              "Devolva somente JSON; não envie mensagem alguma.",
            ].join("\n"),
          },
          {
            role: "user",
            content: [
              'JSON obrigatório: {"first_touch_message":"...","follow_up_message":"..."}',
              "first_touch_message: 3-4 frases, até 60 palavras, uma pergunta de baixa fricção no fim, sem URL, sem números, sem percentuais, com saída fácil.",
              `follow_up_message: enviada 24-48h depois, deve conter exatamente ${site} e uma saída fácil.`,
              `LEAD PÚBLICO: ${JSON.stringify(lead)}`,
            ].join("\n"),
          },
        ],
      }),
    });
    if (response.ok) {
      const body: any = await response.json();
      const parsed = parseJsonObject(body?.choices?.[0]?.message?.content ?? "");
      const candidate = {
        first_touch_message: parsed?.first_touch_message,
        follow_up_message: parsed?.follow_up_message,
      };
      if (isValidDraft(candidate, site)) {
        first = candidate.first_touch_message as string;
        follow = candidate.follow_up_message as string;
        model = "llm";
        usedModel = true;
      }
    }
  } catch {
    // LLM local indisponível: fallback determinístico, sem quebrar o pipeline.
  } finally {
    clearTimeout(timer);
  }

  const phone = withCountry(lead.phone);
  return {
    lead_id: lead.id ?? null,
    title: String(lead.title ?? "").trim(),
    model,
    first_touch_message: first,
    follow_up_message: follow,
    wa_me_link_first: buildWaLink(phone, first),
    wa_me_link_followup: buildWaLink(phone, follow),
    phone,
    used_model: usedModel,
  };
}
