import test from "node:test";
import assert from "node:assert/strict";

import {
  generateClimaraOutreach,
  isValidDraft,
  websiteUrl,
} from "../build/services/climara-outreach.js";

const LEAD = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Padaria do Bairro",
  phone: "(47) 99999-1234",
  neighborhood: "Centro",
  city: "Jaraguá do Sul",
  category: "bakery",
  rating: 4.6,
  reviewsCount: 30,
  website: null,
};

test("site público é o padrão e termina com barra", () => {
  assert.equal(websiteUrl(), "https://climara-five.vercel.app/");
});

test("fallback gera primeiro contato sem link e follow-up com link", async () => {
  const previous = process.env.LLM_BASE_URL;
  process.env.LLM_BASE_URL = "http://127.0.0.1:1/v1"; // porta fechada: falha rápida
  try {
    const draft = await generateClimaraOutreach(LEAD);
    assert.equal(draft.used_model, false);
    assert.match(draft.first_touch_message, /Padaria do Bairro/);
    assert.doesNotMatch(draft.first_touch_message, /https?:|www\.|\.com|\.br/i);
    assert.match(draft.first_touch_message, /\?/);
    assert.equal(isValidDraft({
      first_touch_message: draft.first_touch_message,
      follow_up_message: draft.follow_up_message,
    }), true);
    assert.ok(draft.follow_up_message.includes("https://climara-five.vercel.app/"));
    assert.ok(draft.first_touch_message.split(/[.!?]+/).filter(Boolean).length <= 4);
  } finally {
    if (previous === undefined) delete process.env.LLM_BASE_URL;
    else process.env.LLM_BASE_URL = previous;
  }
});

test("links wa.me são codificados e usam o país configurado", async () => {
  const previous = process.env.LLM_BASE_URL;
  process.env.LLM_BASE_URL = "http://127.0.0.1:1/v1";
  try {
    const draft = await generateClimaraOutreach(LEAD);
    assert.equal(draft.phone, "5547999991234");
    assert.match(draft.wa_me_link_first, /^https:\/\/wa\.me\/5547999991234\?text=/);
    assert.match(draft.wa_me_link_followup, /^https:\/\/wa\.me\/5547999991234\?text=/);
    const encoded = new URL(draft.wa_me_link_first).searchParams.get("text");
    assert.equal(encoded, draft.first_touch_message);
  } finally {
    if (previous === undefined) delete process.env.LLM_BASE_URL;
    else process.env.LLM_BASE_URL = previous;
  }
});

test("lead sem telefone gera link de escolha, nunca inventa número", async () => {
  const previous = process.env.LLM_BASE_URL;
  process.env.LLM_BASE_URL = "http://127.0.0.1:1/v1";
  try {
    const draft = await generateClimaraOutreach({ ...LEAD, phone: null });
    assert.equal(draft.phone, null);
    assert.match(draft.wa_me_link_first, /^https:\/\/wa\.me\/\?text=/);
  } finally {
    if (previous === undefined) delete process.env.LLM_BASE_URL;
    else process.env.LLM_BASE_URL = previous;
  }
});

test("modelo com link na primeira mensagem é rejeitado pelo guardrail", () => {
  const valid = {
    first_touch_message:
      "Oi, equipe da Padaria! Aqui é Maria Luiza, da região. Estava vendo as avaliações de vocês e queria sugerir uma página simples. Vale uma olhada, ou prefere que eu não insista?",
    follow_up_message:
      "Oi, Padaria! Deixei o endereço: https://climara-five.vercel.app/. Se fizer sentido, me avisem. Se não, tudo bem.",
  };
  assert.equal(isValidDraft(valid), true);
  assert.equal(isValidDraft({ ...valid, first_touch_message: `${valid.first_touch_message} Veja https://climara-five.vercel.app/` }), false);
  assert.equal(isValidDraft({ ...valid, follow_up_message: "Oi! Sem link." }), false);
  assert.equal(isValidDraft({ ...valid, first_touch_message: "Oi. Tudo bem?" }), false);
});

test("modelo válido substitui o fallback e marca used_model", async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [
        {
          message: {
            content: JSON.stringify({
              first_touch_message:
                "Oi, equipe da Padaria! Aqui é Maria Luiza, da região. Notei as avaliações públicas de vocês e pensei numa página leve com o contato direto. Quer que eu prepare uma prévia ou prefere que eu não insista?",
              follow_up_message:
                "Oi, Padaria! Deixei o endereço que comentei: https://climara-five.vercel.app/. Se fizer sentido, me avisem. Se não, tudo bem.",
            }),
          },
        },
      ],
    }),
  });
  const draft = await generateClimaraOutreach(LEAD, { fetchImpl: fakeFetch });
  assert.equal(draft.used_model, true);
  assert.equal(draft.model, "llm");
});
