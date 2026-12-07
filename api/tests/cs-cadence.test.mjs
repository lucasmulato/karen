import test from "node:test";
import assert from "node:assert/strict";

import { loadCadence, renderTouchpoint } from "../build/services/cs-cadence.js";

const cadence = loadCadence();

test("cadência cobre os seis pontos de contato", () => {
  assert.deepEqual(cadence.touchpoints.map((point) => point.day), [1, 3, 7, 14, 21, 30]);
});

test("dia 7 usa número real quando existe", () => {
  const day7 = cadence.touchpoints.find((point) => point.day === 7);
  const rendered = renderTouchpoint(day7, { contacts: 12 });
  assert.match(rendered.text, /12 contatos/);
  assert.equal(rendered.usedRealMetrics, true);
  assert.equal(rendered.delivery, "human_only");
});

test("sem métrica, dia 7 cai para pergunta e não inventa número", () => {
  const day7 = cadence.touchpoints.find((point) => point.day === 7);
  const rendered = renderTouchpoint(day7, {});
  assert.doesNotMatch(rendered.text, /\d/);
  assert.match(rendered.text, /Como está indo/);
  assert.equal(rendered.usedRealMetrics, false);
});

test("dia 30 não inventa horas economizadas", () => {
  const day30 = cadence.touchpoints.find((point) => point.day === 30);
  const rendered = renderTouchpoint(day30, {});
  assert.doesNotMatch(rendered.text, /horas de digitação/);
  assert.match(rendered.text, /Vamos agendar 10 minutos/);
});

test("template sem métrica não é considerado falso positivo", () => {
  const day1 = cadence.touchpoints.find((point) => point.day === 1);
  assert.equal(renderTouchpoint(day1).usedRealMetrics, true);
});

test("token sem fallback falha fechado", () => {
  assert.throws(
    () => renderTouchpoint({ day: 9, channel: "email", template: "Você tem [X] contatos.", fallback: null }),
    /sem fallback/
  );
});
