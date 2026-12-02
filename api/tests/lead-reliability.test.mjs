import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { normalizePhone, buildWaLink } from "../build/services/phone.js";
import { CommandService } from "../build/services/commands.js";
import { scoreLead } from "../build/services/lead-scoring.js";
import { assertDraftContext } from "../build/services/brands.js";
import { draftFor } from "../build/templates/outreach.js";
import { optedOutIds } from "../build/services/consent.js";
import { leadDefaults } from "../build/services/pipeline-config.js";
import { LeadService } from "../build/services/leads.js";
import { OsmService, osmConfigFromEnv } from "../build/services/osm.js";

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

test("scrape uses one lookup and one batched insert", async () => {
  const previous = process.env.KAREN_EXAMPLE_LINK;
  process.env.KAREN_EXAMPLE_LINK = "https://exemplo.invalid/previa";
  const sql = [];
  const fakeClient = {
    query: async (text) => {
      sql.push(text);
      if (text.startsWith("SELECT")) return { rows: [], rowCount: 0 };
      return {
        rows: [
          {
            id: "00000000-0000-0000-0000-000000000001",
            brand: "karen",
            place_id: "osm:node/1",
            title: "Padaria Central",
            phone: null,
            address: null,
            neighborhood: null,
            city: null,
            category: "bakery",
            rating: null,
            reviews_count: null,
            website: null,
            maps_url: null,
            draft: { model: "vizinho", signal: "x", firstTouch: "oi", followUp: "tchau" },
            suppressed: false,
            status: "pending",
            last_interaction_at: null,
            created_at: "2026-01-01T00:00:00Z",
          },
        ],
        rowCount: 1,
      };
    },
  };
  const place = (id) => ({
    title: `Negócio ${id}`,
    phone: null,
    address: null,
    neighborhood: null,
    city: null,
    category: "bakery",
    rating: null,
    reviewsCount: null,
    website: null,
    placeId: `osm:node/${id}`,
    mapsUrl: null,
    scrapedAt: "2026-01-01T00:00:00Z",
  });
  const provider = {
    name: "fake",
    estimateCost: () => 0,
    findPlaces: async () => ({
      places: [place(1), place(2)],
      estimatedCostUsd: 0,
      datasetId: null,
      runId: "fake",
    }),
  };

  try {
    const service = new LeadService(fakeClient, provider);
    const result = await service.scrape({ query: "padaria", location: "SC" }, "karen");
    assert.equal(result.added, 1);
    assert.equal(sql.filter((text) => text.startsWith("SELECT")).length, 1);
    assert.equal(sql.filter((text) => text.includes("INSERT INTO leads")).length, 1);
    assert.match(sql.find((text) => text.includes("jsonb_to_recordset")), /ON CONFLICT/);
  } finally {
    if (previous === undefined) delete process.env.KAREN_EXAMPLE_LINK;
    else process.env.KAREN_EXAMPLE_LINK = previous;
  }
});

test("pipeline defaults reflect the agreed niche and city", () => {
  const defaults = leadDefaults();
  assert.equal(defaults.location, "Jaraguá do Sul, SC");
  assert.equal(defaults.maxPlaces, 25);
  assert.ok(defaults.query.length > 0);
});

test("opted-out ids come from the latest event per lead", async () => {
  const dir = await mkdtemp(join(tmpdir(), "karen-consent-"));
  const file = join(dir, "ledger.jsonl");
  const entry = (leadId, status, at) =>
    JSON.stringify({ leadId, status, source: "OSM", channel: "whatsapp", basis: "dados públicos", actor: "lucas", at });
  await writeFile(
    file,
    [entry("a", "opt_out", "2026-01-01T00:00:00Z"), entry("b", "approved", "2026-01-02T00:00:00Z"), entry("b", "suppressed", "2026-01-03T00:00:00Z")].join("\n") + "\n",
    "utf8"
  );
  const ids = await optedOutIds(file);
  assert.deepEqual([...ids].sort(), ["a", "b"]);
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

test("OSM discovery exposes opening hours to the shared scorer", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes("nominatim")) {
      return {
        ok: true,
        json: async () => [{ lat: "-26.3", lon: "-48.9", display_name: "Jaraguá do Sul, SC" }],
      };
    }
    if (target.includes("overpass")) {
      return {
        ok: true,
        json: async () => ({
          elements: [
            {
              type: "node",
              id: 123,
              lat: -26.3,
              lon: -48.9,
              tags: {
                name: "Padaria Central",
                phone: "+55 47 3333-4444",
                amenity: "bakery",
                opening_hours: "07:00-19:00",
              },
            },
          ],
        }),
      };
    }
    throw new Error(`unexpected fetch: ${target}`);
  };

  try {
    const provider = new OsmService(osmConfigFromEnv());
    const result = await provider.findPlaces({
      query: "padaria",
      location: "Jaraguá do Sul, SC",
      maxPlaces: 5,
      website: "allPlaces",
    });
    assert.equal(result.places.length, 1);
    assert.equal(result.places[0].openingHours, "07:00-19:00");
    const scored = scoreLead(result.places[0]);
    assert.ok(scored.reasons.some((r) => r.includes("horário de funcionamento")));
  } finally {
    globalThis.fetch = originalFetch;
  }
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
