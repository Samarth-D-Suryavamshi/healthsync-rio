import math
import sys
from pathlib import Path

import numpy as np

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.services.ml_engine import (  # noqa: E402
    MLEngine,
    classify_risk_tier,
    compute_bmi,
    compute_data_completeness,
    ml_engine,
    sanitize_for_json,
)


LOW_RISK_RECORD = {
    "patient_ref": "UNIT-LOW",
    "Age": 36,
    "Sex": "F",
    "ChestPainType": "ATA",
    "RestingBP": 114,
    "Cholesterol": 188,
    "FastingBS": 0,
    "RestingECG": "Normal",
    "MaxHR": 174,
    "ExerciseAngina": "N",
    "Oldpeak": 0.0,
    "ST_Slope": "Up",
}

MOD_HIGH_RECORD = {
    "patient_ref": "UNIT-HIGH",
    "Age": 58,
    "Sex": "M",
    "ChestPainType": "ASY",
    "RestingBP": 152,
    "Cholesterol": 285,
    "FastingBS": 1,
    "RestingECG": "ST",
    "MaxHR": 124,
    "ExerciseAngina": "Y",
    "Oldpeak": 2.4,
    "ST_Slope": "Flat",
}


def test_sanitize_for_json_handles_non_finite_and_numpy():
    raw = {
        "a": float("nan"),
        "b": float("inf"),
        "c": float("-inf"),
        "d": [np.float32(0.5), np.int64(7), np.nan],
    }
    cleaned = sanitize_for_json(raw)
    assert cleaned["a"] is None
    assert cleaned["b"] is None
    assert cleaned["c"] is None
    assert math.isclose(cleaned["d"][0], 0.5, rel_tol=1e-5)
    assert cleaned["d"][1] == 7
    assert cleaned["d"][2] is None


def test_classify_risk_tier_boundaries():
    assert classify_risk_tier(0.0) == "Low"
    assert classify_risk_tier(0.1999) == "Low"
    assert classify_risk_tier(0.20) == "Moderate"
    assert classify_risk_tier(0.65) == "Moderate"
    assert classify_risk_tier(0.6501) == "High"


def test_bmi_and_completeness_edge_cases():
    assert compute_bmi(180.0, 81.0) == 25.0
    assert compute_bmi(None, 81.0) is None
    assert compute_bmi(0.0, 81.0) is None

    full = {
        **LOW_RISK_RECORD,
        "Height_cm": 170,
        "Weight_kg": 65,
        "SmokingStatus": "Never",
        "DiabetesStatus": "None",
        "EncounterType": "Routine Health Maintenance",
    }
    assert compute_data_completeness(full) == 100.0

    missing_chol = {**LOW_RISK_RECORD, "Cholesterol": 0, "RestingBP": 230}
    # -15 (missing chol) -5 (extreme BP) -10 (5 missing optional fields) = 70.0
    assert compute_data_completeness(missing_chol) == 70.0


def test_ood_flags_detection():
    assert MLEngine.compute_ood_flags(LOW_RISK_RECORD) == []
    extreme = {**LOW_RISK_RECORD, "Age": 19, "RestingBP": 215, "Cholesterol": 450, "MaxHR": 215, "Oldpeak": 5.5}
    flags = MLEngine.compute_ood_flags(extreme)
    assert len(flags) == 5


def test_longitudinal_diff_separates_missing_chol_artifact():
    prev = {**LOW_RISK_RECORD, "RestingBP": 140, "Cholesterol": 240}
    curr_missing = {**LOW_RISK_RECORD, "RestingBP": 125, "Cholesterol": 0}
    diff = MLEngine.compute_longitudinal_diff(curr_missing, prev)
    assert any("RestingBP -15 mmHg" in item for item in diff["physiological"])
    assert len(diff["missing_artifacts"]) == 1


def test_ml_inference_sensitivity_and_counterfactual_logic():
    ml_engine.load_artifacts()
    prob_low, attrs_low = ml_engine.predict_and_explain(LOW_RISK_RECORD)
    assert 0.0 <= prob_low <= 1.0
    assert len(attrs_low) == len(ml_engine.feature_names)

    cf_low = ml_engine.find_minimum_counterfactual(LOW_RISK_RECORD)
    assert cf_low["already_lowest_tier"] is True
    assert cf_low["overrides"]["Cholesterol"] == LOW_RISK_RECORD["Cholesterol"]

    prob_high, _ = ml_engine.predict_and_explain(MOD_HIGH_RECORD)
    band = ml_engine.compute_sensitivity_band(MOD_HIGH_RECORD, prob_high)
    assert band >= 0.0

    cf_high = ml_engine.find_minimum_counterfactual(MOD_HIGH_RECORD)
    assert cf_high["already_lowest_tier"] is False
    # Directional invariants: cholesterol and BP should never exceed baseline; MaxHR should never drop below baseline
    assert cf_high["overrides"]["Cholesterol"] <= MOD_HIGH_RECORD["Cholesterol"]
    assert cf_high["overrides"]["RestingBP"] <= MOD_HIGH_RECORD["RestingBP"]
    assert cf_high["overrides"]["MaxHR"] >= MOD_HIGH_RECORD["MaxHR"]
    assert cf_high["simulated_probability"] <= prob_high
