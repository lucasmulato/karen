/**
 * Pipeline defaults shared by the CLI scan and the UI. The UI no longer
 * invents a niche/city: it reads what was agreed with Lucas in the config.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG_DIR } from "./paths.js";

export interface LeadDefaults {
  query: string;
  location: string;
  maxPlaces: number;
}

export function leadDefaults(): LeadDefaults {
  try {
    const config = JSON.parse(
      readFileSync(join(CONFIG_DIR, "climara-pipeline.json"), "utf8")
    );
    if (!config?.city || !config?.niche) throw new Error("Config de pipeline inválida.");
    const maxPlaces = Number(config.maxPlaces);
    return {
      query: String(config.query ?? config.niche),
      location: String(config.city),
      maxPlaces: Number.isFinite(maxPlaces)
        ? Math.min(Math.max(Math.trunc(maxPlaces), 1), 200)
        : 25,
    };
  } catch {
    // Same values as config/climara-pipeline.json, decided with Lucas on 24/11.
    return { query: "pequenos negócios locais", location: "Jaraguá do Sul, SC", maxPlaces: 25 };
  }
}
