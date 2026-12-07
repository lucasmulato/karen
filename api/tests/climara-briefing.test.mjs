import test from "node:test";
import assert from "node:assert/strict";

import {
  generatePrivacyBriefing,
  PRIVACY_NOTICE,
  briefingEmail,
} from "../build/services/climara-briefing.js";

test("briefing contém a promessa de privacidade literal", () => {
  const result = generatePrivacyBriefing(
    { name: "Padaria do Bairro", contact: "contato@exemplo.com", intent: "site" },
    "Quero uma página com WhatsApp e horários."
  );
  assert.equal(result.privacy_notice, PRIVACY_NOTICE);
  assert.match(
    result.text,
    /Este briefing não é salvo em servidores, é apenas um rascunho local para envio por e-mail\./
  );
  assert.match(result.text, /Nome: Padaria do Bairro/);
  assert.match(result.text, /Interesse: Quero um site/);
  assert.match(result.text, /Quero uma página com WhatsApp e horários\./);
});

test("mailto é pré-preenchido e não grava nada", () => {
  const result = generatePrivacyBriefing({ name: "Loja", intent: "energia" }, "Analisar conta.");
  assert.match(result.mailto_link, new RegExp(`^mailto:${briefingEmail()}\\?subject=`));
  const url = new URL(result.mailto_link);
  assert.equal(url.searchParams.get("body"), result.text);
  assert.match(result.text, /Interesse: Energia limpa e eficiência/);
  assert.match(result.text, /Retorno: Não informado/);
});

test("intent inválido é rejeitado por Zod", () => {
  assert.throws(
    () => generatePrivacyBriefing({ name: "Loja", intent: "outro" }, ""),
    /Invalid|invalid|inválid|enum/i
  );
  assert.throws(() => generatePrivacyBriefing({}, ""), /Nome|name|Required|obrigat/i);
});

test("e-mail inválido no env cai para o público", () => {
  const previous = process.env.CLIMARA_BRIEFING_EMAIL;
  process.env.CLIMARA_BRIEFING_EMAIL = "não é e-mail";
  try {
    assert.equal(briefingEmail(), "climaratech@gmail.com");
  } finally {
    if (previous === undefined) delete process.env.CLIMARA_BRIEFING_EMAIL;
    else process.env.CLIMARA_BRIEFING_EMAIL = previous;
  }
});
