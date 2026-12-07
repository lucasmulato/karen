/**
 * Customer-success cadence. Every message is a draft for a human to send.
 * Metrics are optional and must come from real local counters: a missing
 * number always falls back to a question instead of being invented.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";

const TouchpointSchema = z
  .object({
    day: z.number().int().min(1).max(30),
    channel: z.enum(["email", "whatsapp_draft"]),
    template: z.string().min(10).max(1000),
    fallback: z.string().min(10).max(1000).nullable().optional(),
  })
  .strict();

export const CadenceSchema = z
  .object({
    note: z.string().optional(),
    touchpoints: z.array(TouchpointSchema).min(1),
  })
  .strict();

export const MetricsSchema = z
  .object({
    contacts: z.number().int().nonnegative().optional(),
    drafts: z.number().int().nonnegative().optional(),
    copies: z.number().int().nonnegative().optional(),
    hoursSaved: z.number().nonnegative().optional(),
  })
  .strict();

export type CadenceTouchpoint = z.infer<typeof TouchpointSchema>;
export type CadenceMetrics = z.infer<typeof MetricsSchema>;
export type Cadence = z.infer<typeof CadenceSchema>;

export interface RenderedTouchpoint {
  day: number;
  channel: CadenceTouchpoint["channel"];
  text: string;
  usedRealMetrics: boolean;
  delivery: "human_only";
}

const TOKEN_KEYS: Record<string, keyof CadenceMetrics> = {
  "[X]": "contacts",
  "[N]": "drafts",
  "[M]": "copies",
  "[Y]": "hoursSaved",
};

export function loadCadence(path?: string): Cadence {
  const target = new URL(path ?? "../../config/cs-cadence.json", import.meta.url);
  return CadenceSchema.parse(JSON.parse(readFileSync(target, "utf8")) as unknown);
}

export function loadMetrics(path?: string): CadenceMetrics {
  if (!path) return {};
  try {
    return MetricsSchema.parse(JSON.parse(readFileSync(path, "utf8")) as unknown);
  } catch {
    return {};
  }
}

/** Replaces metric tokens only when a real number exists. */
export function renderTouchpoint(
  touchpoint: CadenceTouchpoint,
  metrics: CadenceMetrics = {}
): RenderedTouchpoint {
  let text = touchpoint.template;
  let missing = false;

  for (const [token, key] of Object.entries(TOKEN_KEYS)) {
    if (!text.includes(token)) continue;
    const value = metrics[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      text = text.replaceAll(token, String(Math.round(value * 10) / 10));
    } else {
      missing = true;
    }
  }

  if (missing) {
    if (!touchpoint.fallback) {
      throw new Error(`Dia ${touchpoint.day}: métrica ausente e sem fallback.`);
    }
    text = touchpoint.fallback;
  }

  return {
    day: touchpoint.day,
    channel: touchpoint.channel,
    text: text.replaceAll("[nome]", "você"),
    usedRealMetrics: !missing,
    delivery: "human_only",
  };
}
