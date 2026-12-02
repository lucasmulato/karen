/**
 * Lead orchestration: scrape -> draft -> persist with dedupe/suppression.
 * This is the single service used by both the REST endpoints and the agent's
 * find_leads tool, so chat and button always produce the same result.
 */
import type { Client } from "pg";
import type { LeadQuery, ScrapedPlace } from "./apify.js";
import type { LeadProvider } from "./providers.js";
import { draftFor, type OutreachDraft } from "../templates/outreach.js";
import { isBrand, requireBrandDraftConfig, type Brand } from "./brands.js";
import { appendConsent, optedOutIds } from "./consent.js";
import { normalizePhone } from "./phone.js";

export interface LeadRow {
  id: string;
  brand: string;
  place_id: string;
  title: string;
  phone: string | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  category: string | null;
  rating: number | null;
  reviews_count: number | null;
  website: string | null;
  maps_url: string | null;
  draft: OutreachDraft;
  suppressed: boolean;
  status: string;
  last_interaction_at: string | null;
  created_at: string;
}

export interface LeadRunResult {
  leads: LeadRow[];
  found: number;
  added: number;
  deduped: number;
  suppressed: number;
  estimatedCostUsd: number;
  datasetId: string | null;
  runId: string | null;
}

const COLUMNS = `id, brand, place_id, title, phone, address, neighborhood, city,
  category, rating, reviews_count, website, maps_url, draft, suppressed, status,
  last_interaction_at, created_at`;

function mapRow(row: any): LeadRow {
  return {
    id: row.id,
    brand: String(row.brand ?? "karen"),
    place_id: row.place_id,
    title: row.title,
    phone: row.phone,
    address: row.address,
    neighborhood: row.neighborhood,
    city: row.city,
    category: row.category,
    rating: row.rating,
    reviews_count: row.reviews_count,
    website: row.website,
    maps_url: row.maps_url,
    draft: typeof row.draft === "string" ? JSON.parse(row.draft) : row.draft,
    suppressed: Boolean(row.suppressed),
    status: String(row.status ?? "pending"),
    last_interaction_at: row.last_interaction_at
      ? new Date(row.last_interaction_at).toISOString()
      : null,
    created_at: row.created_at,
  };
}

export class LeadService {
  constructor(
    private readonly client: Client,
    private readonly provider: LeadProvider | null
  ) {}

  get configured(): boolean {
    return this.provider !== null;
  }

  get providerName(): string | null {
    return this.provider?.name ?? null;
  }

  estimate(maxPlaces: number): number {
    return this.provider?.estimateCost(maxPlaces) ?? 0;
  }

  async scrape(query: LeadQuery, brand: Brand = "karen"): Promise<LeadRunResult> {
    if (!this.provider) {
      throw new Error(
        "Leads are disabled: set LEAD_PROVIDER=osm (or apify with APIFY_TOKEN)."
      );
    }
    const brandId: Brand = isBrand(brand) ? brand : "karen";
    const draftConfig = requireBrandDraftConfig(brandId);
    const optedOut = await optedOutIds();
    const result = await this.provider.findPlaces(query);
    const leads: LeadRow[] = [];
    let added = 0;
    let deduped = 0;
    let suppressed = 0;

    // Two roundtrips total, instead of one SELECT + one INSERT per place.
    // No explicit transaction: the API uses a shared pg Client, and a single
    // INSERT ... ON CONFLICT is already atomic.
    const placeIds = result.places.map((place) => place.placeId);
    const existing = placeIds.length
      ? await this.client.query(
          `SELECT ${COLUMNS} FROM leads WHERE place_id = ANY($1::text[])`,
          [placeIds]
        )
      : { rows: [] as any[] };
    const byPlaceId = new Map<string, LeadRow>(
      existing.rows.map((row) => {
        const lead = mapRow(row);
        return [lead.place_id, lead] as const;
      })
    );

    const toInsert: Record<string, unknown>[] = [];
    for (const place of result.places) {
      const row = byPlaceId.get(place.placeId);
      if (row) {
        if (row.suppressed || optedOut.has(row.id)) {
          suppressed++;
          continue;
        }
        deduped++;
        leads.push(row);
        continue;
      }
      toInsert.push({
        brand: brandId,
        place_id: place.placeId,
        title: place.title,
        phone: place.phone,
        address: place.address,
        neighborhood: place.neighborhood,
        city: place.city,
        category: place.category,
        rating: place.rating,
        reviews_count: place.reviewsCount,
        website: place.website,
        maps_url: place.mapsUrl,
        draft: draftFor(place, draftConfig),
      });
    }

    if (toInsert.length) {
      const inserted = await this.client.query(
        `INSERT INTO leads
          (brand, place_id, title, phone, address, neighborhood, city, category,
           rating, reviews_count, website, maps_url, draft)
         SELECT x.brand, x.place_id, x.title, x.phone, x.address, x.neighborhood,
                x.city, x.category, x.rating, x.reviews_count, x.website, x.maps_url, x.draft
         FROM jsonb_to_recordset($1::jsonb) AS x(
           brand text, place_id text, title text, phone text, address text,
           neighborhood text, city text, category text, rating numeric,
           reviews_count integer, website text, maps_url text, draft jsonb
         )
         ON CONFLICT (place_id) DO NOTHING
         RETURNING ${COLUMNS}`,
        [JSON.stringify(toInsert)]
      );
      for (const row of inserted.rows) {
        leads.push(mapRow(row));
        added++;
      }
    }

    return {
      leads,
      found: result.places.length,
      added,
      deduped,
      suppressed,
      estimatedCostUsd: result.estimatedCostUsd,
      datasetId: result.datasetId,
      runId: result.runId,
    };
  }

  async list(limit = 100, brands?: string[]): Promise<LeadRow[]> {
    const capped = Math.min(Math.trunc(limit) || 100, 500);
    const res = brands && brands.length
      ? await this.client.query(
          `SELECT ${COLUMNS} FROM leads WHERE brand = ANY($2::text[])
            ORDER BY created_at DESC LIMIT $1`,
          [capped, brands]
        )
      : await this.client.query(
          `SELECT ${COLUMNS} FROM leads ORDER BY created_at DESC LIMIT $1`,
          [capped]
        );
    return res.rows.map(mapRow);
  }

  async suppress(id: string): Promise<LeadRow | null> {
    const res = await this.client.query(
      `UPDATE leads SET suppressed = TRUE WHERE id = $1::uuid RETURNING ${COLUMNS}`,
      [id]
    );
    if (!res.rowCount) return null;
    await appendConsent({
      leadId: id,
      status: "opt_out",
      source: "KAREN API / supressão manual",
      channel: "whatsapp",
      basis: "dados públicos do negócio",
      actor: "operator",
      note: "Pedido de não contato registrado pela interface.",
    });
    return mapRow(res.rows[0]);
  }

  /** Marks a lead as engaged after a human-approved WhatsApp export match. */
  async markEngaged(id: string, lastInteractionAt: string): Promise<LeadRow | null> {
    const when = new Date(lastInteractionAt);
    if (Number.isNaN(when.getTime())) throw new Error("lastInteractionAt inválido.");
    const res = await this.client.query(
      `UPDATE leads
          SET status = 'engaged', last_interaction_at = $2
        WHERE id = $1::uuid AND suppressed = FALSE
        RETURNING ${COLUMNS}`,
      [id, when.toISOString()]
    );
    return res.rowCount ? mapRow(res.rows[0]) : null;
  }

  /** Manually verified phone number (OSM coverage is sparse in Brazil). */
  async setPhone(id: string, phone: string | null): Promise<LeadRow | null> {
    const clean = phone?.trim() || null;
    const normalized = clean ? normalizePhone(clean) : null;
    if (clean && !normalized) {
      throw new Error("Telefone inválido. Use DDD + número com 10 ou 11 dígitos.");
    }
    const res = await this.client.query(
      `UPDATE leads SET phone = $2 WHERE id = $1::uuid RETURNING ${COLUMNS}`,
      [id, normalized]
    );
    return res.rowCount ? mapRow(res.rows[0]) : null;
  }
}

export type { ScrapedPlace };
