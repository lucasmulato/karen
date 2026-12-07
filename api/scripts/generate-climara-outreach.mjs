#!/usr/bin/env node
/**
 * Gera rascunhos Climara a partir de leads públicos (OSM/Apify).
 * NUNCA envia mensagens, NUNCA escreve no banco.
 *
 *   cd api && npm run build
 *   node scripts/generate-climara-outreach.mjs --dry-run --limit 3
 *   node scripts/generate-climara-outreach.mjs --input data/climara-scan.json
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { generateClimaraOutreach, websiteUrl } from "../build/services/climara-outreach.js";
import { DATA_DIR } from "../build/services/paths.js";

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  const next = i >= 0 ? process.argv[i + 1] : undefined;
  return next && !next.startsWith("--") ? next : fallback;
}

const INPUT = resolve(arg("--input", resolve(DATA_DIR, "climara-scan.json")));
const OUTPUT = resolve(
  process.env.CLIMARA_OUTREACH_OUTPUT ?? resolve(DATA_DIR, "climara-outreach.json")
);
const LIMIT = Math.min(Math.max(Number(arg("--limit", 30)) || 30, 1), 100);
const DRY = process.argv.includes("--dry-run");

function pickLeads(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.leads) ? raw.leads : [];
  return list
    .slice(0, LIMIT)
    .map((item, index) => ({
      id: item.id ?? item.placeId ?? null,
      title: String(item.title ?? "").trim(),
      phone: item.phone ?? null,
      neighborhood: item.neighborhood ?? null,
      city: item.city ?? null,
      category: item.category ?? null,
      rating: item.rating ?? null,
      reviewsCount: item.reviewsCount ?? item.reviews_count ?? null,
      website: item.website ?? null,
      source_index: index,
    }))
    .filter((lead) => lead.title);
}

async function main() {
  const raw = JSON.parse(await readFile(INPUT, "utf8"));
  const leads = pickLeads(raw);
  if (!leads.length) {
    throw new Error(`Nenhum lead em ${INPUT}. Rode antes: node scripts/climara-scan.mjs`);
  }

  const drafts = [];
  for (const lead of leads) drafts.push(await generateClimaraOutreach(lead));

  const report = {
    generated_at: new Date().toISOString(),
    source: INPUT,
    website_url: websiteUrl(),
    count: drafts.length,
    drafts,
    note: "Rascunhos prontos para copiar. Nenhuma mensagem foi enviada; aprovação humana obrigatória.",
  };
  const payload = `${JSON.stringify(report, null, 2)}\n`;

  if (DRY) {
    process.stdout.write(payload);
    return;
  }
  await mkdir(dirname(OUTPUT), { recursive: true });
  const tmp = `${OUTPUT}.tmp`;
  await writeFile(tmp, payload, "utf8");
  await rename(tmp, OUTPUT);
  console.log(`[climara-outreach] ${drafts.length} rascunho(s) -> ${OUTPUT}. Nenhum envio.`);
}

main().catch((err) => {
  console.error(`generate-climara-outreach falhou: ${err.message}`);
  process.exit(1);
});
