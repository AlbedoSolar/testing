/**
 * Thin test runner — reads zod-schemas.json and validates payloads
 * against the schemas extracted in the frontend.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(resolve(__dirname, "../../fixtures/zod-schemas.json"), "utf-8"),
);

// Import schemas from frontend source
import { clientSchema } from "../../../albedo-automations-infra/frontend/quotes-app/src/schemas/clientSchema.ts";
import {
  projectWizardSchema,
  projectEditSchema,
} from "../../../albedo-automations-infra/frontend/quotes-app/src/schemas/projectSchema.ts";
import {
  estimateWizardSchema,
  estimateEditSchema,
} from "../../../albedo-automations-infra/frontend/quotes-app/src/schemas/estimateSchema.ts";

type SchemaMap = Record<string, { safeParse: (d: unknown) => { success: boolean } }>;

const schemas: SchemaMap = {
  client: clientSchema,
  projectWizard: projectWizardSchema,
  projectEdit: projectEditSchema,
  estimateWizard: estimateWizardSchema,
  estimateEdit: estimateEditSchema,
};

for (const [schemaName, schema] of Object.entries(schemas)) {
  const section = fixture[schemaName];
  if (!section) continue;

  describe(schemaName, () => {
    for (const tc of section.valid ?? []) {
      it(`valid: ${tc.label}`, () => {
        const result = schema.safeParse(tc.data);
        expect(result.success).toBe(true);
      });
    }

    for (const tc of section.invalid ?? []) {
      it(`invalid: ${tc.label}`, () => {
        const result = schema.safeParse(tc.data);
        expect(result.success).toBe(false);
      });
    }
  });
}
