#!/usr/bin/env node
/**
 * Manual Climara scan. Uses the SAME OSM provider as POST /api/leads/scrape —
 * no second geocoder, no parallel cache, no DB writes and no messages.
 *
 *   node scripts/climara-scan.mjs --dry-run   # imprime o relatório, não grava
 *   node scripts/climara-scan.mjs --force     # aceito por compatibilidade
 *   node scripts/climara-scan.mjs             # grava relatório e prévias
 *
 * Requires `npm run build` first: this script imports the compiled services.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { scoreLead } from "../build/services/lead-scoring.js";
import { renderLeadPreview } from "../build/services/lead-preview.js";
import { leadKey } from "../build/services/scan-policy.js";
import { OsmService, osmConfigFromEnv } from "../build/services/osm.js";
import { DATA_DIR, VAULT_DIR } from "../build/services/paths.js";

const ROOT = dirname(dirname(new URL(import.meta.url).pathname));
const CONFIG = process.env.KAREN_PIPELINE_CONFIG ?? join(ROOT, "config", "climara-pipeline.json");
const OUTPUT = process.env.KAREN_SCAN_OUTPUT ?? join(DATA_DIR, "climara-scan.json");
const PREVIEWS = process.env.KAREN_SCAN_PREVIEWS ??
  join(VAULT_DIR, "drafts", "previews");
const DRY = process.argv.includes("--dry-run");

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function main() {
  const config = await readJson(CONFIG, null);
  if (!config?.city || !config?.niche) throw new Error("Config de pipeline inválida.");

  const provider = new OsmService(osmConfigFromEnv());
  const result = await provider.findPlaces({
    query: config.query ?? config.niche,
    location: config.city,
    maxPlaces: Number(config.maxPlaces) || 25,
    // Let the shared scorer decide: a site is a negative signal, not a filter.
    website: "allPlaces",
  });

  const checkedAt = new Date().toISOString();
  const leads = result.places
    .map((place) => {
      const input = {
        title: place.title,
        phone: place.phone,
        website: place.website,
        category: place.category,
        rating: place.rating,
        reviewsCount: place.reviewsCount,
        address: place.address,
        neighborhood: place.neighborhood,
        city: place.city,
        mapsUrl: place.mapsUrl,
        openingHours: place.openingHours,
      };
      const scored = scoreLead(input);
      return {
        ...input,
        score: scored.score,
        bucket: scored.bucket,
        reasons: scored.reasons,
        source: "OpenStreetMap (Overpass)",
        checkedAt,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);

  const top = leads.slice(0, 5);
  const previewPaths = top.map((lead) => {
    const slug = leadKey(lead).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 48);
    return `${PREVIEWS}/${checkedAt.slice(0, 10)}/${slug}.html`;
  });

  const report = {
    generated_at: checkedAt,
    niche: config.niche,
    city: config.city,
    provider: provider.name,
    source: "OpenStreetMap (Overpass) — dados públicos",
    runId: result.runId,
    scanned: result.places.length,
    qualified: leads.length,
    leads,
    previewPaths,
    note: "Nenhum contato foi enviado. Nenhum lead foi gravado no banco da Karen.",
  };

  if (DRY) {
    console.log(JSON.stringify({ ...report, leads: leads.slice(0, 3), previews: previewPaths.length }, null, 2));
    return;
  }

  await writeJson(OUTPUT, report);
  await mkdir(`${PREVIEWS}/${checkedAt.slice(0, 10)}`, { recursive: true });
  for (let i = 0; i < top.length; i++) {
    await writeFile(previewPaths[i], renderLeadPreview(top[i]), "utf8");
  }
  console.log(`scan ok: ${result.places.length} varridos, ${leads.length} qualificados, ${previewPaths.length} previews.`);
}

main().catch((err) => {
  console.error(`climara-scan falhou: ${err.message}`);
  process.exit(1);
});
