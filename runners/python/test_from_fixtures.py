"""
Thin test runner — reads all fixture JSONs from tests/fixtures/ and
generates parametrized pytest cases. Edit the JSON to add/change tests.
"""

import pytest
from conftest import load_fixture

from calculations.quote_helpers import (
    calculate_legal_fee,
    build_commission_costs_schedule,
    calculate_retail_price_components,
    calculate_asset_transfer_value,
    calculate_solar_tax_rate,
    calculate_all_estimate_values,
    LegalCostsInputs,
    CommissionCostInputs,
    RetailPriceInputs,
    AssetTransferValueInputs,
    EstimateCalculationInputs,
    EstimateCalculationConfig,
)


# ── Legal Fee ────────────────────────────────────────────────────────────

legal_fee_cases = load_fixture("legal-fee.json")["cases"]


@pytest.mark.parametrize("case", legal_fee_cases, ids=lambda c: c["label"])
def test_legal_fee(case):
    inp = case["input"]
    config_kwargs = {}
    if inp.get("legalCostsPercentage") is not None:
        config_kwargs["config"] = EstimateCalculationConfig(
            default_legal_costs_percentage=inp["legalCostsPercentage"]
        )

    if case.get("shouldError"):
        with pytest.raises(ValueError):
            calculate_legal_fee(
                LegalCostsInputs(
                    retail_price=inp["retailPrice"],
                    project_currency=inp["projectCurrency"],
                    project_cost_partner_contract_currency=inp.get("projectCostPartnerContractCurrency"),
                    overrides=inp.get("overrides"),
                    **config_kwargs,
                )
            )
    else:
        result = calculate_legal_fee(
            LegalCostsInputs(
                retail_price=inp["retailPrice"],
                project_currency=inp["projectCurrency"],
                project_cost_partner_contract_currency=inp.get("projectCostPartnerContractCurrency"),
                overrides=inp.get("overrides"),
                **config_kwargs,
            )
        )
        assert result == pytest.approx(case["expected"])


# ── Commission Schedule ──────────────────────────────────────────────────

commission_cases = load_fixture("commission-schedule.json")["cases"]


@pytest.mark.parametrize("case", commission_cases, ids=lambda c: c["label"])
def test_commission_schedule(case):
    inp = case["input"]
    schedule = build_commission_costs_schedule(
        loan_term=inp["loanTerm"],
        grace_period=inp.get("gracePeriod", 3),
        retail_price=inp.get("retailPrice", 0),
        commission_percentages=inp.get("commissionPercentages", []),
    )
    exp = case["expected"]
    assert len(schedule) == exp["length"]
    assert sum(schedule) == pytest.approx(exp["total"])
    for month_str, value in exp.get("spotChecks", {}).items():
        assert schedule[int(month_str)] == pytest.approx(value)


# ── Retail Price ─────────────────────────────────────────────────────────

retail_cases = load_fixture("retail-price.json")["cases"]


@pytest.mark.parametrize("case", retail_cases, ids=lambda c: c["label"])
def test_retail_price(case):
    inp = case["input"]
    components = calculate_retail_price_components(
        RetailPriceInputs(
            technical_project_price_output_project_currency=inp["technicalProjectPrice"],
            official_solar_partner_margin_percent=inp["margin"],
            partner_quote_margin_type=inp["marginType"],
            official_vendor_commission_percent=inp.get("commission", 0),
            forma_de_descuento=inp.get("discountType"),
            price_discount=inp.get("discountPercent"),
            descuento_adicional=inp.get("discountAmount"),
            overrides=inp.get("overrides"),
        )
    )
    exp = case["expected"]
    if "baseRetail" in exp:
        assert components.base_retail_pre_discount == pytest.approx(exp["baseRetail"], rel=1e-4)
    if "afterDiscount" in exp:
        assert components.retail_after_discount_pre_commission == pytest.approx(exp["afterDiscount"], rel=1e-4)
    if "commission" in exp:
        assert components.commission_amount == pytest.approx(exp["commission"], rel=1e-4)
    if "finalRetail" in exp:
        assert components.final_retail_price == pytest.approx(exp["finalRetail"], rel=1e-4)
    if exp.get("finalRetailEqualsAfterDiscount"):
        assert components.final_retail_price == pytest.approx(
            components.retail_after_discount_pre_commission
        )


# ── Asset Transfer ───────────────────────────────────────────────────────

asset_cases = load_fixture("asset-transfer.json")["cases"]


@pytest.mark.parametrize("case", asset_cases, ids=lambda c: c["label"])
def test_asset_transfer(case):
    inp = case["input"]
    result = calculate_asset_transfer_value(
        AssetTransferValueInputs(
            retail_price=inp["retailPrice"],
            asset_transfer_percentage=inp["percentage"],
            overrides=inp.get("overrides"),
        )
    )
    assert result == pytest.approx(case["expected"])


# ── Solar Tax Rate ───────────────────────────────────────────────────────

solar_cases = load_fixture("solar-tax-rate.json")["cases"]


@pytest.mark.parametrize("case", solar_cases, ids=lambda c: c["label"])
def test_solar_tax_rate(case):
    inp = case["input"]

    inputs_config = None
    if inp.get("inputsConfig"):
        inputs_config = EstimateCalculationConfig(
            default_solar_tax_rate=inp["inputsConfig"]["defaultSolarTaxRate"]
        )

    explicit_config = None
    if inp.get("explicitConfig"):
        explicit_config = EstimateCalculationConfig(
            default_solar_tax_rate=inp["explicitConfig"]["defaultSolarTaxRate"]
        )

    inputs = EstimateCalculationInputs(
        project_cost_partner_contract_currency=10000,
        project_currency="USD",
        partner_contract_currency="USD",
        overrides=inp.get("overrides"),
        config=inputs_config,
    )
    result = calculate_solar_tax_rate(inputs, config=explicit_config)
    assert result == pytest.approx(case["expected"])


# ── Estimate Orchestrator ────────────────────────────────────────────────

orchestrator_cases = load_fixture("estimate-orchestrator.json")["cases"]


@pytest.mark.parametrize("case", orchestrator_cases, ids=lambda c: c["label"])
def test_estimate_orchestrator(case):
    inp = case["input"]
    params = case.get("params", {})

    inputs = EstimateCalculationInputs(
        project_cost_partner_contract_currency=inp["projectCostPartnerContractCurrency"],
        project_currency=inp["projectCurrency"],
        partner_contract_currency=inp["partnerContractCurrency"],
        loan_term=inp.get("loanTerm"),
        grace_period=inp.get("gracePeriod", 3),
        overrides=inp.get("overrides"),
    )
    result = calculate_all_estimate_values(
        inputs,
        final_retail_price=params.get("finalRetailPrice"),
        official_vendor_commission_percent=params.get("officialVendorCommissionPercent"),
        asset_transfer_percentage=params.get("assetTransferPercentage"),
    )
    exp = case["expected"]
    if "solarTaxRate" in exp:
        assert result.solar_tax_rate == pytest.approx(exp["solarTaxRate"])
    if "retailPrice" in exp:
        assert result.retail_price_project_currency == pytest.approx(exp["retailPrice"])
    if "legalCosts" in exp:
        assert result.legal_costs_project_currency == pytest.approx(exp["legalCosts"])
    if "commissionCost" in exp:
        assert result.commission_cost_project_currency == pytest.approx(exp["commissionCost"])
    if "assetTransferValue" in exp:
        assert result.asset_transfer_value_project_currency == pytest.approx(exp["assetTransferValue"])
