/**
 * Supabase Smoke Tests
 *
 * Reads 1 row from key tables and asserts that expected field names exist.
 * Uses the service role key to bypass RLS.
 *
 * Run:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm test
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    "Missing env vars. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
  );
  process.exit(1);
}

const supabase: SupabaseClient = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY
);

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

async function assertTableFields(
  table: string,
  expectedFields: string[],
  schema?: string
) {
  const query = schema
    ? supabase.schema(schema).from(table).select("*").limit(1)
    : supabase.from(table).select("*").limit(1);

  const { data, error } = await query;

  assert.equal(error, null, `${table}: query error — ${error?.message}`);
  assert.ok(data && data.length > 0, `${table}: expected at least 1 row`);

  const row = data[0];
  for (const field of expectedFields) {
    assert.ok(
      field in row,
      `${table}: missing field "${field}". Got keys: ${Object.keys(row).join(", ")}`
    );
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Supabase smoke tests", () => {
  it("countries — has expected fields", async () => {
    await assertTableFields("countries", [
      "id",
      "name",
      "code",
    ]);
  });

  it("departments — has expected fields", async () => {
    await assertTableFields("departments", [
      "id",
      "name",
      "country_id",
    ]);
  });

  it("providers — has expected fields", async () => {
    await assertTableFields("providers", [
      "id",
      "name",
    ]);
  });

  it("commission_types — has expected fields", async () => {
    await assertTableFields("commission_types", [
      "id",
      "name",
    ]);
  });

  it("clients — has expected fields", async () => {
    await assertTableFields("clients", [
      "id",
      "legal_name",
      "email",
    ]);
  });

  it("estimates — has expected fields", async () => {
    await assertTableFields("estimates", [
      "id",
      "estimate_reference",
      "project_currency",
    ]);
  });

  it("equipments — has expected fields", async () => {
    await assertTableFields("equipments", [
      "id",
      "name",
    ]);
  });

  it("app.mv_projects_v1 — has expected fields", async () => {
    await assertTableFields(
      "mv_projects_v1",
      ["project_id", "project_name"],
      "app"
    );
  });
});
