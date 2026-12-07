#!/usr/bin/env node
/**
 * Imprime rascunhos de acompanhamento (dia 1/3/7/14/21/30) para uma pessoa
 * enviar. NUNCA envia mensagens. Números só aparecem se houver métrica real.
 *
 *   cd api && npm run build
 *   node scripts/cs-cadence.mjs --dry-run
 *   KAREN_CS_METRICS=data/cs-metrics.json node scripts/cs-cadence.mjs
 */
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { loadCadence, loadMetrics, renderTouchpoint } from "../build/services/cs-cadence.js";
import { DATA_DIR } from "../build/services/paths.js";

const DRY = process.argv.includes("--dry-run");
const OUTPUT = resolve(process.env.KAREN_CS_OUTPUT ?? resolve(DATA_DIR, "cs-cadence-drafts.json"));

async function main() {
  const cadence = loadCadence(process.env.KAREN_CS_CADENCE);
  const metrics = loadMetrics(process.env.KAREN_CS_METRICS);
  const messages = cadence.touchpoints.map((touchpoint) => renderTouchpoint(touchpoint, metrics));

  const report = {
    generated_at: new Date().toISOString(),
    note: "Rascunhos para Lucas/CS enviar como pessoa. Nenhum envio automático. Números vêm de métricas reais.",
    messages: messages.map((item) => ({
      dia: item.day,
      canal: item.channel === "whatsapp_draft" ? "WhatsApp (rascunho humano)" : "E-mail",
      entrega: item.delivery,
      usou_metrica_real: item.usedRealMetrics,
      texto: item.text,
    })),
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
  console.log(`[cs-cadence] ${messages.length} mensagem(ns) -> ${OUTPUT}. Nenhum envio automático.`);
}

main().catch((error) => {
  console.error(`cs-cadence falhou: ${error.message}`);
  process.exit(1);
});
