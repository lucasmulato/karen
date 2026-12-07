import test from "node:test";
import assert from "node:assert/strict";

import {
  classifyClimaraReply,
  draftClimaraReply,
  fallbackReply,
  isValidReplyDraft,
} from "../build/services/climara-conversations.js";

test("interesse explícito vira INTERESTED", () => {
  const result = classifyClimaraReply("Oi, tenho interesse! Pode mandar mais informações.");
  assert.equal(result.classification, "INTERESTED");
  assert.ok(result.score > 0);
});

test("recusa explícita nunca vira interesse", () => {
  const result = classifyClimaraReply(
    "Obrigado, mas não tenho interesse. Desisti, não preciso mais."
  );
  assert.equal(result.classification, "NOT_INTERESTED");
  assert.ok(result.score < 0);
});

test("pergunta sobre planos vira NEEDS_INFO", () => {
  const result = classifyClimaraReply("Qual a diferença entre o Essencial e o Profissional?");
  assert.equal(result.classification, "NEEDS_INFO");
});

test("fallbacks são on-brand e sem números ou links", () => {
  const interested = fallbackReply({ classification: "INTERESTED", score: 0.8, reason: "" }, "");
  assert.match(interested, /dez minutos/);
  assert.match(interested, /horário funciona melhor/);
  const info = fallbackReply({ classification: "NEEDS_INFO", score: 0.2, reason: "" }, " energia ");
  assert.match(info, /Essencial/);
  assert.match(info, /Profissional/);
  assert.match(info, /conta de luz real/);
  const dismissed = fallbackReply({ classification: "NOT_INTERESTED", score: -0.8, reason: "" }, "");
  assert.match(dismissed, /não vou insistir/);
  for (const text of [interested, info, dismissed]) {
    assert.doesNotMatch(text, /\d/);
    assert.doesNotMatch(text, /https?:|www\./);
  }
});

test("modelo não reverte recusa nem faixa de interesse", async () => {
  const previous = process.env.LLM_BASE_URL;
  process.env.LLM_BASE_URL = "http://127.0.0.1:1/v1";
  try {
    const result = await draftClimaraReply({
      text: "Não tenho interesse, obrigado.",
      phone: "(47) 99999-1234",
    });
    assert.equal(result.classification, "NOT_INTERESTED");
    assert.equal(result.used_model, false);
    assert.match(result.wa_me_link, /^https:\/\/wa\.me\/5547999991234\?text=/);
  } finally {
    if (previous === undefined) delete process.env.LLM_BASE_URL;
    else process.env.LLM_BASE_URL = previous;
  }
});

test("modelo válido pode resolver NEEDS_INFO neutro para INTERESTED", async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [
        {
          message: {
            content: JSON.stringify({
              classification: "INTERESTED",
              reason: "cliente pediu para conversar",
              draft:
                "Oi! Aqui é Maria Luiza, da Climara. Fico feliz em ajudar. Posso te propor uma chamada rápida de dez minutos? Qual horário funciona melhor para você?",
            }),
          },
        },
      ],
    }),
  });
  const result = await draftClimaraReply(
    { text: "Acho que pode me chamar depois." },
    { fetchImpl: fakeFetch }
  );
  assert.equal(result.classification, "INTERESTED");
  assert.equal(result.used_model, true);
  assert.doesNotMatch(result.draft, /\d|https?:/);
});

test("rascunho do modelo com número é rejeitado", () => {
  assert.equal(
    isValidReplyDraft({
      classification: "NEEDS_INFO",
      draft: "Oi! O plano custa 397 reais e inclui duas páginas. Quer saber mais?",
    }),
    false
  );
});
