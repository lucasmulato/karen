/**
 * Deterministic PT-BR outreach templates for the Climara pipeline.
 *
 * Rules (AGENTS.md): public business facts only, first touch with no link,
 * no invented numbers/percentages/promises, short copy and an easy way to say
 * no. Nothing here sends a message — drafts go to the human approval queue.
 */
import type { ScrapedPlace } from "../services/apify.js";

export interface OutreachDraft {
  model: "vizinho" | "observador" | "agilidade";
  signal: string;
  firstTouch: string;
  followUp: string;
}

export interface DraftContext {
  operatorName: string;
  exampleLink: string;
}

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

function compactPlace(place: ScrapedPlace): string {
  return [place.neighborhood, place.city].filter(Boolean).join(", ");
}

function pickModel(place: ScrapedPlace): OutreachDraft["model"] {
  const category = (place.category ?? "").toLowerCase();
  if (/marmita|self[- ]?service|lanch|burger|pizza|pastel|acompanh/.test(category)) {
    return "agilidade";
  }
  if ((place.rating ?? 0) >= 4 || (place.reviewsCount ?? 0) >= 20) {
    return "observador";
  }
  return "vizinho";
}

function signalFor(place: ScrapedPlace): string {
  if (place.rating != null || (place.reviewsCount ?? 0) > 0) {
    return "as avaliações públicas de vocês";
  }
  const label = CATEGORY_LABEL[(place.category ?? "").toLowerCase()];
  if (label) return `a categoria ${label}`;
  return "o perfil de vocês no mapa";
}

export function draftFor(place: ScrapedPlace, ctx: DraftContext): OutreachDraft {
  const model = pickModel(place);
  const name = place.title;
  const local = compactPlace(place);
  const who = ctx.operatorName;
  const signal = signalFor(place);
  let firstTouch: string;

  if (model === "observador") {
    firstTouch = [
      `Oi, equipe do ${name}! Tudo bom?`,
      "",
      `Sou ${who}. Notei ${signal} e queria deixar uma ideia: uma página própria, com os dados públicos de vocês e o contato direto no WhatsApp.`,
      "",
      "Posso preparar uma prévia para vocês darem uma olhada. Se não quiserem, é só dizer.",
    ].join("\n");
  } else if (model === "agilidade") {
    firstTouch = [
      `Olá! Me chamo ${who}, da região${local ? ` (${local})` : ""}. Vi o ${name} por aqui.`,
      "",
      "Pensei numa página própria, leve no celular, para o cliente encontrar vocês e falar direto no WhatsApp sem procurar link.",
      "",
      "Posso montar uma prévia com o nome e o endereço de vocês. Sem compromisso — se não fizer sentido, me avisem.",
    ].join("\n");
  } else {
    firstTouch = [
      `Oi, equipe do ${name}! Tudo bom?`,
      "",
      `Sou ${who}, da região${local ? ` (${local})` : ""}. Estava vendo ${signal} e queria sugerir uma página simples, própria de vocês, para o cliente encontrar o contato e falar no WhatsApp.`,
      "",
      "Se não fizer sentido, me avisa que eu não insisto.",
    ].join("\n");
  }

  const followUp = [
    `Oi, ${name}! Só passando para deixar a prévia que comentei: ${ctx.exampleLink}`,
    "",
    "Se fizer sentido, me avisem e eu explico como funciona. Se não, tudo bem — obrigado pela atenção.",
  ].join("\n");

  return { model, signal, firstTouch, followUp };
}
