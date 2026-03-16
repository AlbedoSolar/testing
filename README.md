# Tests

Cross-project test suites for the Albedo monorepo. Test **data** lives in `fixtures/`, thin **runners** live in `runners/`.

To add or modify test cases, edit the JSON files in `fixtures/` — runners pick them up automatically.

## Running Tests

### Python (calculation unit tests)
```bash
cd albedo-automations-infra/packages/shared/python-calculations
pip install -e ".[test]"
pytest ../../../tests/runners/python/ -v
```

### Deno (edge function tests)
```bash
~/.deno/bin/deno test --allow-read tests/runners/deno/from-fixtures.test.ts
```

### Vitest (Zod schema validation)
```bash
cd tests/runners/vitest
npm install
npx vitest run
```

### Supabase Smoke (live DB read check)
Requires env vars — do not commit keys.
```bash
cd tests/runners/supabase-smoke
npm install
SUPABASE_URL=<url> SUPABASE_SERVICE_ROLE_KEY=<key> node --import tsx --test smoke-test.ts
```

## Structure

```
tests/
├── fixtures/                      # Edit test data here
│   ├── legal-fee.json             # calculateLegalFee tiers (Python + Deno)
│   ├── commission-schedule.json   # buildCommissionCostsSchedule (Python + Deno)
│   ├── retail-price.json          # calculateRetailPriceComponents (Python + Deno)
│   ├── asset-transfer.json        # calculateAssetTransferValue (Python only)
│   ├── solar-tax-rate.json        # calculateSolarTaxRate (Python only)
│   ├── estimate-orchestrator.json # calculateAllEstimateValues (Python only)
│   ├── integration-flow.json      # calculatePayment/Lease/servicios (Deno only)
│   ├── manual-mode-golden.json    # Golden KPI fixture (Deno only)
│   └── zod-schemas.json           # Zod schema valid/invalid payloads (Vitest only)
└── runners/                       # Thin runners — rarely need editing
    ├── python/                    # pytest parametrized from fixtures
    ├── deno/                      # Deno.test from fixtures
    ├── vitest/                    # Vitest dynamic tests from fixtures
    └── supabase-smoke/            # Live DB smoke test
```

## Notes

- Fixture cases with `overrides` or `legalCostsPercentage` in the input are automatically skipped by the Deno runner (those features are Python-only).
- The golden KPI fixture (`manual-mode-golden.json`) has placeholder expected values — populate from a verified quote run to enable value comparison tests.
- Supabase smoke tests require a running Supabase instance and service role key.
