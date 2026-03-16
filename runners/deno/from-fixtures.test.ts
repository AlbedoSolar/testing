import {
  assertEquals,
  assertAlmostEquals,
  assert,
} from "https://deno.land/std@0.224.0/assert/mod.ts";

import {
  calculateLegalFee,
  buildCommissionCostsSchedule,
  calculateRetailPriceComponents,
} from "../../../supabase/supabase/functions/_shared/quote-helpers.ts";

import {
  calculatePayment,
  calculateLease,
  serviciosTable,
  combineLeaseServe,
} from "../../../supabase/supabase/functions/_shared/quote-integration-flow.ts";

import {
  generateNiiTable,
  getKpis,
} from "../../../supabase/supabase/functions/_shared/quote-calculator.ts";

// deno-lint-ignore no-explicit-any
type AnyRecord = Record<string, any>;

const FIXTURES = new URL("../../fixtures/", import.meta.url).pathname;
const readFixture = (name: string) =>
  JSON.parse(Deno.readTextFileSync(`${FIXTURES}${name}`));

const DEFAULT_CONFIG: AnyRecord = {
  id: null, asset_expense_month_1: 0.5, asset_expense_month_2: 0.4,
  asset_expense_month_3: 0.1, commission_first_payout_share: 0.8,
  commission_final_payout_share: 0.2, default_tax_rate: 0.12,
  default_insurance_percentage: 0.017, default_maintenance_percentage: 0.028,
  default_premium_with_down_payment: 0.02, default_premium_without_down_payment: 0.03,
  default_time_premium_per_year: 0.01, default_max_time_premium: 0.06,
  maintenance_free_period_months: 24, maintenance_inflation_start_year: 3,
  default_grace_period: 3, default_country_id: null, default_risk_level: "Low",
  default_target_margin: 0, default_wacc: 0.1, default_risk_free_rate: 0.04,
  default_legal_costs_percentage: 0.05,
};

// ── Legal Fee ───────────────────────────────────────────────────────────

const legalFee = readFixture("legal-fee.json");
for (const tc of legalFee.cases) {
  if (tc.shouldError) continue; // Deno version doesn't throw, returns 0 for missing
  if (tc.input.overrides) continue; // overrides not supported in Deno
  if (tc.input.legalCostsPercentage != null) continue; // custom config % is Python-only
  Deno.test(`legalFee: ${tc.label}`, () => {
    const result = calculateLegalFee({
      retailPrice: tc.input.retailPrice,
      projectCurrency: tc.input.projectCurrency,
      projectCostPartnerContractCurrency: tc.input.projectCostPartnerContractCurrency ?? null,
      config: DEFAULT_CONFIG as any,
    });
    assertAlmostEquals(result, tc.expected, 0.01);
  });
}

// ── Commission Schedule ─────────────────────────────────────────────────

const commission = readFixture("commission-schedule.json");
for (const tc of commission.cases) {
  Deno.test(`commission: ${tc.label}`, () => {
    const schedule = buildCommissionCostsSchedule({
      loanTerm: tc.input.loanTerm,
      gracePeriod: tc.input.gracePeriod,
      retailPrice: tc.input.retailPrice,
      commissionPercentages: tc.input.commissionPercentages,
    });
    assertEquals(schedule.length, tc.expected.length);
    assertAlmostEquals(
      schedule.reduce((s: number, v: number) => s + v, 0),
      tc.expected.total,
      0.01,
    );
    for (const [month, value] of Object.entries(tc.expected.spotChecks ?? {})) {
      assertAlmostEquals(schedule[Number(month)], value as number, 0.01);
    }
  });
}

// ── Retail Price ────────────────────────────────────────────────────────

const retail = readFixture("retail-price.json");
for (const tc of retail.cases) {
  if (tc.input.overrides) continue; // overrides not supported in Deno
  Deno.test(`retailPrice: ${tc.label}`, () => {
    const result = calculateRetailPriceComponents({
      technicalProjectPrice: tc.input.technicalProjectPrice,
      officialSolarPartnerMarginPercent: tc.input.margin,
      partnerQuoteMarginType: tc.input.marginType,
      officialVendorCommissionPercent: tc.input.commission ?? 0,
      formaDeDescuento: tc.input.discountType ?? "",
      priceDiscount: tc.input.discountPercent ?? 0,
      descuentoAdicional: tc.input.discountAmount ?? 0,
    });
    const exp = tc.expected;
    if (exp.baseRetail != null) assertAlmostEquals(result.base_retail_pre_discount, exp.baseRetail, 0.01);
    if (exp.afterDiscount != null) assertAlmostEquals(result.retail_after_discount_pre_commission, exp.afterDiscount, 0.01);
    if (exp.commission != null) assertAlmostEquals(result.commission_amount, exp.commission, 0.01);
    if (exp.finalRetail != null) assertAlmostEquals(result.final_retail_price, exp.finalRetail, 0.01);
    if (exp.finalRetailEqualsAfterDiscount) {
      assertAlmostEquals(result.final_retail_price, result.retail_after_discount_pre_commission, 0.01);
    }
  });
}

// ── Integration Flow ────────────────────────────────────────────────────

const flow = readFixture("integration-flow.json");

for (const tc of flow.calculatePayment) {
  Deno.test(`calculatePayment: ${tc.label}`, () => {
    const inp = tc.input;
    const payments = calculatePayment(inp.startingBalance, inp.annualRate, inp.term, inp.gracePeriod, inp.opDeComp);
    assertEquals(payments.length, tc.expected.length);
    for (const idx of tc.expected.zeroIndices ?? []) {
      assertEquals(payments[idx], 0);
    }
    for (const p of payments) assert(Number.isFinite(p));
  });
}

for (const tc of flow.calculateLease) {
  Deno.test(`calculateLease: ${tc.label}`, () => {
    const inp = tc.input;
    const rows = calculateLease(inp.retailPrice, inp.annualRate, inp.term, inp.gracePeriod, inp.opDeComp, inp.downpayment);
    const exp = tc.expected;
    assertEquals(rows.length, exp.rowCount);
    if (exp.month0StartingPrincipal != null) assertAlmostEquals(rows[0].starting_principal, exp.month0StartingPrincipal, 0.01);
    if (exp.month0InterestAccrued != null) assertAlmostEquals(rows[0].interest_accrued, exp.month0InterestAccrued, 0.01);
    if (exp.month0DownPayment != null) assertAlmostEquals(rows[0].down_payment, exp.month0DownPayment, 0.01);
    if (exp.month0EndingPrincipal != null) assertAlmostEquals(rows[0].ending_principal, exp.month0EndingPrincipal, 0.01);
    if (exp.lastEndingPrincipalNearZero) assertAlmostEquals(rows[rows.length - 1].ending_principal, 0, 1);
  });
}

for (const tc of flow.serviciosTable) {
  Deno.test(`serviciosTable: ${tc.label}`, () => {
    const rows = serviciosTable(tc.input);
    const exp = tc.expected;
    assertEquals(rows.length, exp.rowCount);
    if (exp.month0LegalFee != null) assertAlmostEquals(rows[0].legal_fee, exp.month0LegalFee, 0.01);
    if (exp.month1LegalFee != null) assertAlmostEquals(rows[1].legal_fee, exp.month1LegalFee, 0.01);
    if (exp.insuranceStartsAtMonth != null) {
      for (let m = 0; m < exp.insuranceStartsAtMonth; m++) {
        assertEquals(rows[m].insurance_payment, 0);
      }
      assert(rows[exp.insuranceStartsAtMonth].insurance_payment > 0);
    }
  });
}

for (const tc of flow.combineLeaseServe) {
  Deno.test(`combineLeaseServe: ${tc.label}`, () => {
    const inp = tc.input;
    const leaseTable = calculateLease(inp.retailPrice, inp.annualRate, inp.term, inp.gracePeriod, 0, 0);
    const servTable = serviciosTable({ term: inp.term, gracePeriod: inp.gracePeriod, installationCostSinIva: inp.installationCostSinIva, legalFeeSinIva: inp.legalFeeSinIva });
    const combined = combineLeaseServe({
      installationCostSinIvaVal: inp.installationCostSinIva,
      leaseTable, servicesTable: servTable,
      commissionSchedule: inp.commissionSchedule,
      installationSchedule: inp.installationSchedule,
    });
    const exp = tc.expected;
    assertEquals(combined.length, exp.rowCount);
    if (exp.month1Commission != null) assertAlmostEquals(combined[1].commision_cost, exp.month1Commission, 0.01);
    if (exp.month3Commission != null) assertAlmostEquals(combined[3].commision_cost, exp.month3Commission, 0.01);
    if (exp.month5Commission != null) assertAlmostEquals(combined[5].commision_cost, exp.month5Commission, 0.01);
    assert("starting_principal" in combined[0]);
    assert("legal_fee" in combined[0]);
  });
}

// ── Golden KPI (structural — runs always; values checked when populated) ─

const golden = readFixture("manual-mode-golden.json");
const goldenLocationPricing = {
  insurance_percentage: golden.input.insurance_percentage ?? 0.017,
  maintenance_percentage: golden.input.maintenance_cost_per_visit_percentage ?? 0.028,
  insurance_premium: 0.018,
  maintenance_premium: golden.input.maintenance_premium ?? 0.1,
};
const goldenProviderPricing = {
  premium_with_down_payment: golden.config.default_premium_with_down_payment,
  premium_without_down_payment: golden.config.default_premium_without_down_payment,
  time_premium_per_year: golden.config.default_time_premium_per_year,
  max_time_premium: golden.config.default_max_time_premium,
};

Deno.test("golden: NII table has correct row count", () => {
  const table = generateNiiTable(golden.input, { config: golden.config, locationPricing: goldenLocationPricing, providerPricing: goldenProviderPricing });
  assertEquals(table.length, golden.input.loan_term + 1);
});

Deno.test("golden: all NII values finite", () => {
  const table = generateNiiTable(golden.input, { config: golden.config, locationPricing: goldenLocationPricing, providerPricing: goldenProviderPricing });
  for (const row of table) {
    for (const [k, v] of Object.entries(row)) {
      if (typeof v === "number") assert(Number.isFinite(v), `${k} at month ${row.month} not finite`);
    }
  }
});

Deno.test("golden: KPIs have expected structure", () => {
  const table = generateNiiTable(golden.input, { config: golden.config, locationPricing: goldenLocationPricing, providerPricing: goldenProviderPricing });
  const kpis = getKpis(table);
  const names = kpis.map((k: AnyRecord) => k.KPI);
  for (const n of ["Income", "Expense", "Profit", "Net Present Value", "IRR", "Gross Margin", "Payback Period", "Monthly Payment"]) {
    assert(names.includes(n), `missing KPI: ${n}`);
  }
  for (const kpi of kpis) {
    for (const col of ["Leasing", "Leasing w Debt", "w Servicios", "Total w IVA"]) {
      assert(col in kpi, `${kpi.KPI} missing ${col}`);
    }
  }
});

Deno.test("golden: Income is positive", () => {
  const table = generateNiiTable(golden.input, { config: golden.config, locationPricing: goldenLocationPricing, providerPricing: goldenProviderPricing });
  const income = getKpis(table).find((k: AnyRecord) => k.KPI === "Income");
  assert(income && income.Leasing > 0);
  assert(income && income["Total w IVA"] > 0);
});

// Golden value comparison — skipped until expected values are populated
const hasGolden = golden.expected?.kpis?.Income?.Leasing !== null;
if (hasGolden) {
  Deno.test("golden: KPIs match fixture values", () => {
    const table = generateNiiTable(golden.input, { config: golden.config, locationPricing: goldenLocationPricing, providerPricing: goldenProviderPricing });
    const kpis = getKpis(table);
    for (const kpi of kpis) {
      const exp = golden.expected.kpis[(kpi as AnyRecord).KPI];
      if (!exp) continue;
      for (const col of ["Leasing", "Leasing w Debt", "w Servicios", "Total w IVA"]) {
        if (exp[col] !== null) {
          assertAlmostEquals((kpi as AnyRecord)[col], exp[col], 0.01, `KPI ${(kpi as AnyRecord).KPI}/${col}`);
        }
      }
    }
  });
}
