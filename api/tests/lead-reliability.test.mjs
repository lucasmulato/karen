import test from "node:test";
import assert from "node:assert/strict";

import { normalizePhone, buildWaLink } from "../build/services/phone.js";
import { CommandService } from "../build/services/commands.js";
import { scoreLead } from "../build/services/lead-scoring.js";
import { assertDraftContext } from "../build/services/brands.js";
import { draftFor } from "../build/templates/outreach.js";

test("phone normalization matches the wa.me handoff rules", () => {
  assert.equal(normalizePhone("(11) 98886-9469"), "5511988869469");
  assert.equal(normalizePhone("+55 47 3371 4100"), "554733714100");
  assert.equal(normalizePhone("   "), null);
  assert.equal(normalizePhone("123"), null);
  assert.equal(normalizePhone("011 98886 9469"), null);

  const link = buildWaLink("(11) 98886-9469", "Olá!");
  assert.equal(link, "https://wa.me/5511988869469?text=Ol%C3%A1!");
  assert.equal(buildWaLink(null, "Olá!"), "https://wa.me/?text=Ol%C3%A1!");
});

test("command approval never writes a plaintext token column", async () => {
  const sql = [];
  const fakeClient = {
    query: async (text) => {
      sql.push(text);
      return { rows: [{ id: "00000000-0000-0000-0000-000000000000" }] };
    },
  };
  const commands = new CommandService(fakeClient);
  const result = await commands.request("build_api", "test");
  assert.equal(result.status, "pending");
  const insert = sql.find((text) => text.includes("INSERT INTO command_runs"));
  assert.ok(insert);
  assert.match(insert, /approval_token_hash/);
  assert.doesNotMatch(insert, /(?<!_)approval_token(?!_)/);
});

test("draft context rejects placeholders before a message is created", () => {
  assert.throws(
    () => assertDraftContext({ operatorName: "[Seu Nome]", exampleLink: "https://exemplo.example" }),
    /operatorName/
  );
  assert.throws(
    () => assertDraftContext({ operatorName: "Maria", exampleLink: "[LINK DA CLIMARA]" }),
    /exampleLink/
  );
  assert.doesNotThrow(() =>
    assertDraftContext({ operatorName: "Maria", exampleLink: "https://exemplo.example" })
  );
});

test("first touch follows the outreach rules", () => {
  const draft = draftFor(
    {
      title: "Padaria Central",
      phone: null,
      address: null,
      neighborhood: "Centro",
      city: "Jaraguá do Sul",
      category: "bakery",
      rating: null,
      reviewsCount: null,
      website: null,
      placeId: "osm:node/1",
      mapsUrl: null,
      scrapedAt: "2026-01-01T00:00:00Z",
    },
    { operatorName: "Maria", exampleLink: "https://exemplo.example/previa" }
  );
  const words = draft.firstTouch.split(/\s+/).filter(Boolean);
  assert.ok(words.length <= 60, `first touch has ${words.length} words`);
  assert.doesNotMatch(draft.firstTouch, /https?:\/\//);
  assert.doesNotMatch(draft.firstTouch, /\d/);
  assert.doesNotMatch(draft.firstTouch, /cardápio/i);
  assert.doesNotMatch(draft.firstTouch, /grátis|gratuito/i);
  assert.match(draft.followUp, /https:\/\/exemplo\.example\/previa/);
});

test("scoring recognizes common local business categories seen in OSM", () => {
  const scored = scoreLead({
    title: "Loja Madri",
    phone: "+55 47 3371 4100",
    category: "clothes",
    address: "Rua Central, 100",
  });
  assert.ok(scored.reasons.some((r) => r.includes("categoria adequada")));
  assert.ok(scored.reasons.some((r) => r.includes("avaliação não informada")));
});
