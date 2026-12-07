/**
 * Privacy-first briefing generator for Climara.
 *
 * Builds the exact same promise shown on the public site: the briefing is a
 * local draft, nothing is stored on a server. This module performs no network
 * call, no database write and no message delivery.
 */
import { z } from "zod";

export const PRIVACY_NOTICE =
  "Este briefing não é salvo em servidores, é apenas um rascunho local para envio por e-mail.";
export const DEFAULT_BRIEFING_EMAIL = "climaratech@gmail.com";

export const BRIEFING_INTENTS = ["site", "energia", "ambos"] as const;
export type BriefingIntent = (typeof BRIEFING_INTENTS)[number];

export interface LeadBriefingData {
  name: string;
  contact?: string | null;
  intent?: BriefingIntent;
}

export interface PrivacyBriefing {
  subject: string;
  text: string;
  mailto_link: string;
  privacy_notice: string;
}

const LeadSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    contact: z.string().trim().max(200).optional().nullable(),
    intent: z.enum(BRIEFING_INTENTS).default("site"),
  })
  .strict();

const InputSchema = z
  .object({
    leadData: LeadSchema,
    userNotes: z.string().trim().max(4000).default(""),
  })
  .strict();

const INTENT_LABEL: Record<BriefingIntent, string> = {
  site: "Quero um site",
  energia: "Energia limpa e eficiência",
  ambos: "Quero conversar sobre os dois",
};

/** Public e-mail from the site; env may override it. Never a secret. */
export function briefingEmail(): string {
  const value = process.env.CLIMARA_BRIEFING_EMAIL?.trim() || DEFAULT_BRIEFING_EMAIL;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : DEFAULT_BRIEFING_EMAIL;
}

/** Formats a local-only briefing and a pre-filled mailto: handoff. */
export function generatePrivacyBriefing(
  leadData: unknown,
  userNotes: unknown = ""
): PrivacyBriefing {
  const parsed = InputSchema.parse({
    leadData,
    userNotes: userNotes ?? "",
  });
  const { name, contact, intent } = parsed.leadData;
  const notes = parsed.userNotes;

  const lines = [
    "Briefing Climara",
    `Nome: ${name}`,
    `Retorno: ${contact?.trim() || "Não informado"}`,
    `Interesse: ${INTENT_LABEL[intent]}`,
    "",
  ];
  if (notes) lines.push(notes, "");
  lines.push(PRIVACY_NOTICE);

  const text = `${lines.join("\n")}\n`;
  const subject = `Briefing Climara — ${name}`;
  const mailto_link =
    `mailto:${briefingEmail()}?subject=${encodeURIComponent(subject)}` +
    `&body=${encodeURIComponent(text)}`;

  return { subject, text, mailto_link, privacy_notice: PRIVACY_NOTICE };
}
