import json
from pathlib import Path
from typing import Any, Dict, List, Tuple

import joblib
import numpy as np
import pandas as pd
import tensorflow as tf

from app.core.config import settings


def sanitize_for_json(obj: Any) -> Any:
    """Recursively convert NaN/Infinity/numpy scalars to JSON-safe Python types."""
    if isinstance(obj, dict):
        return {k: sanitize_for_json(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [sanitize_for_json(v) for v in obj]
    if isinstance(obj, float):
        if np.isnan(obj) or np.isinf(obj):
            return None
        return obj
    if isinstance(obj, np.generic):
        return sanitize_for_json(obj.item())
    return obj


def classify_risk_tier(probability: float) -> str:
    if probability < 0.20:
        return "Low"
    if probability <= 0.65:
        return "Moderate"
    return "High"


def compute_bmi(height_cm: float | None, weight_kg: float | None) -> float | None:
    if height_cm and weight_kg and height_cm > 0:
        return round(weight_kg / ((height_cm / 100.0) ** 2), 1)
    return None


def compute_data_completeness(record: Dict[str, Any]) -> float:
    score = 100.0
    if int(record.get("Cholesterol", 0)) == 0:
        score -= 15.0
    bp = int(record.get("RestingBP", 120))
    if bp < 70 or bp > 220:
        score -= 5.0
    optional_keys = ["Height_cm", "Weight_kg", "SmokingStatus", "DiabetesStatus", "EncounterType"]
    missing_opt = sum(1 for k in optional_keys if not record.get(k))
    score -= missing_opt * 2.0
    return max(0.0, round(score, 1))


class MLEngine:
    def __init__(self) -> None:
        self.model = None
        self.preprocessor = None
        self.temperature: float = 1.0
        self.feature_names: List[str] = []
        self.training_metrics: Dict[str, Any] = {}
        self.loaded: bool = False

    def load_artifacts(self) -> None:
        artifacts_dir = Path(settings.ARTIFACTS_DIR)
        model_path = artifacts_dir / "healthsync_resmlp.keras"
        preprocessor_path = artifacts_dir / "preprocessor.pkl"
        temp_path = artifacts_dir / "calibration_temp.json"
        features_path = artifacts_dir / "feature_names.json"
        metrics_path = artifacts_dir / "training_metrics.json"

        for p in [model_path, preprocessor_path, temp_path, features_path]:
            if not p.exists():
                raise FileNotFoundError(f"Required ML artifact missing: {p}")

        self.model = tf.keras.models.load_model(str(model_path))
        self.preprocessor = joblib.load(str(preprocessor_path))
        with open(temp_path, "r", encoding="utf-8") as f:
            self.temperature = float(json.load(f).get("temperature", 1.0))
        with open(features_path, "r", encoding="utf-8") as f:
            self.feature_names = json.load(f)
        if metrics_path.exists():
            with open(metrics_path, "r", encoding="utf-8") as f:
                self.training_metrics = json.load(f)
        # Cold-start smoke verification to fail fast on corrupted artifacts
        dummy = np.zeros((1, len(self.feature_names)), dtype=np.float32)
        _ = self.model(tf.convert_to_tensor(dummy, dtype=tf.float32), training=False)
        self.loaded = True

    def _prepare_batch_features(self, records: List[Dict[str, Any]]) -> np.ndarray:
        rows = []
        for record in records:
            chol = int(record["Cholesterol"])
            rows.append(
                {
                    "Age": int(record["Age"]),
                    "RestingBP": int(record["RestingBP"]),
                    "Cholesterol": 237.0 if chol == 0 else float(chol),
                    "FastingBS": int(record["FastingBS"]),
                    "MaxHR": int(record["MaxHR"]),
                    "Oldpeak": float(record["Oldpeak"]),
                    "cholesterol_missing": 1 if chol == 0 else 0,
                    "Sex": record["Sex"],
                    "ChestPainType": record["ChestPainType"],
                    "RestingECG": record["RestingECG"],
                    "ExerciseAngina": record["ExerciseAngina"],
                    "ST_Slope": record["ST_Slope"],
                }
            )
        transformed = self.preprocessor.transform(pd.DataFrame(rows))
        if hasattr(transformed, "toarray"):
            transformed = transformed.toarray()
        return np.asarray(transformed, dtype=np.float32)

    def _prepare_features(self, record: Dict[str, Any]) -> np.ndarray:
        return self._prepare_batch_features([record])

    def _predict_prob(self, x_tensor: tf.Tensor) -> tf.Tensor:
        # ResMLP outputs raw logits; apply temperature scaling directly before sigmoid
        logits = self.model(x_tensor, training=False)
        return tf.math.sigmoid(logits / self.temperature)

    def predict_and_explain(self, record: Dict[str, Any], steps: int = 10) -> Tuple[float, List[Dict[str, Any]]]:
        if not self.loaded:
            self.load_artifacts()

        x_np = self._prepare_features(record)
        x_tensor = tf.convert_to_tensor(x_np, dtype=tf.float32)
        baseline = tf.zeros_like(x_tensor)

        prob = float(self._predict_prob(x_tensor).numpy()[0][0])

        # Vectorized Integrated Gradients via tf.GradientTape (single batched pass)
        alphas = tf.reshape(tf.linspace(0.0, 1.0, steps + 1), (-1, 1))
        interpolated = baseline + alphas * (x_tensor - baseline)
        with tf.GradientTape() as tape:
            tape.watch(interpolated)
            preds = self._predict_prob(interpolated)
        grads = tape.gradient(preds, interpolated)
        avg_grads = tf.reduce_mean(grads, axis=0, keepdims=True) if grads is not None else tf.zeros_like(x_tensor)
        ig_attributions = ((x_tensor - baseline) * avg_grads).numpy()[0]

        attributions = []
        for idx, name in enumerate(self.feature_names):
            val = float(ig_attributions[idx]) if idx < len(ig_attributions) else 0.0
            attributions.append({"feature_name": name, "attribution_value": round(val, 6)})

        attributions.sort(key=lambda item: abs(item["attribution_value"]), reverse=True)
        return prob, attributions

    def simulate_counterfactual(self, baseline_record: Dict[str, Any], overrides: Dict[str, Any]) -> Dict[str, Any]:
        merged = {**baseline_record, **overrides}
        prob, attributions = self.predict_and_explain(merged, steps=6)
        tier = classify_risk_tier(prob)
        return {
            "simulated_probability": round(prob, 4),
            "simulated_tier": tier,
            "attributions": attributions[:8],
        }

    @staticmethod
    def compute_ood_flags(record: Dict[str, Any]) -> List[str]:
        flags = []
        age = int(record.get("Age", 50))
        bp = int(record.get("RestingBP", 120))
        chol = int(record.get("Cholesterol", 200))
        hr = int(record.get("MaxHR", 150))
        oldpeak = float(record.get("Oldpeak", 0.0))
        if age < 28 or age > 77:
            flags.append(f"Age {age} outside training cohort (28–77)")
        if bp < 92 or bp > 200:
            flags.append(f"RestingBP {bp} outside training cohort (92–200 mmHg)")
        if chol > 400:
            flags.append(f"Cholesterol {chol} > 400 mg/dL")
        if hr < 60 or hr > 202:
            flags.append(f"MaxHR {hr} outside training cohort (60–202 bpm)")
        if oldpeak < -1.0 or oldpeak > 4.5:
            flags.append(f"Oldpeak {oldpeak} outside training cohort (-1.0–4.5)")
        return flags

    def compute_sensitivity_band(self, record: Dict[str, Any], base_prob: float) -> float:
        perturbed_list = []
        for bp_d, chol_d in [(-5, -15), (5, 15)]:
            perturbed = dict(record)
            perturbed["RestingBP"] = max(50, min(250, int(record["RestingBP"]) + bp_d))
            if int(record["Cholesterol"]) > 0:
                perturbed["Cholesterol"] = max(50, min(600, int(record["Cholesterol"]) + chol_d))
            perturbed_list.append(perturbed)
        x_np = self._prepare_batch_features(perturbed_list)
        probs = self._predict_prob(tf.convert_to_tensor(x_np, dtype=tf.float32)).numpy().flatten()
        deltas = [abs(float(p) - base_prob) for p in probs]
        return round(max(deltas) if deltas else 0.0, 4)

    def find_minimum_counterfactual(self, baseline_record: Dict[str, Any]) -> Dict[str, Any]:
        if not self.loaded:
            self.load_artifacts()

        raw_chol = int(baseline_record["Cholesterol"])
        base_chol = raw_chol if raw_chol > 0 else 237
        base_bp = int(baseline_record["RestingBP"])
        base_hr = int(baseline_record["MaxHR"])
        base_oldpeak = float(baseline_record["Oldpeak"])
        base_fbs = int(baseline_record["FastingBS"])

        base_x = self._prepare_features(baseline_record)
        base_prob = float(self._predict_prob(tf.convert_to_tensor(base_x, dtype=tf.float32)).numpy()[0][0])
        base_tier = classify_risk_tier(base_prob)

        if base_tier == "Low":
            return {
                "already_lowest_tier": True,
                "overrides": {
                    "Cholesterol": raw_chol,
                    "RestingBP": base_bp,
                    "MaxHR": base_hr,
                    "Oldpeak": base_oldpeak,
                    "FastingBS": base_fbs,
                },
                "simulated_probability": round(base_prob, 4),
                "simulated_tier": base_tier,
            }

        chol_opts = [base_chol] + [v for v in (220, 200, 180, 160) if v < base_chol]
        bp_opts = [base_bp] + [v for v in (130, 120, 110) if v < base_bp]
        hr_opts = [base_hr] + [v for v in (150, 165, 180) if v > base_hr]
        op_opts = [base_oldpeak] + (
            sorted({round(max(0.0, base_oldpeak - 1.0), 1), 0.0}, reverse=True) if base_oldpeak > 0 else []
        )
        fbs_opts = [base_fbs] + ([0] if base_fbs == 1 else [])

        candidates = []
        for chol in chol_opts:
            for bp in bp_opts:
                for hr in hr_opts:
                    for op in op_opts:
                        for fbs in fbs_opts:
                            dist = (
                                abs(chol - base_chol) / 50.0
                                + abs(bp - base_bp) / 20.0
                                + abs(hr - base_hr) / 20.0
                                + abs(op - base_oldpeak) / 1.0
                                + abs(fbs - base_fbs) * 0.75
                            )
                            if dist > 0:
                                ov = {
                                    "Cholesterol": chol,
                                    "RestingBP": bp,
                                    "MaxHR": hr,
                                    "Oldpeak": op,
                                    "FastingBS": fbs,
                                }
                                candidates.append((dist, {**baseline_record, **ov}, ov))
        candidates.sort(key=lambda item: item[0])

        if not candidates:
            return {
                "already_lowest_tier": False,
                "overrides": {
                    "Cholesterol": raw_chol,
                    "RestingBP": base_bp,
                    "MaxHR": base_hr,
                    "Oldpeak": base_oldpeak,
                    "FastingBS": base_fbs,
                },
                "simulated_probability": round(base_prob, 4),
                "simulated_tier": base_tier,
            }

        # Single batched TensorFlow forward pass across all sorted candidates
        cand_records = [c[1] for c in candidates]
        x_batch = self._prepare_batch_features(cand_records)
        probs = self._predict_prob(tf.convert_to_tensor(x_batch, dtype=tf.float32)).numpy().flatten()

        best = None
        for (_, _, ov), prob_raw in zip(candidates, probs):
            p = float(prob_raw)
            tier = classify_risk_tier(p)
            result = {
                "already_lowest_tier": False,
                "overrides": ov,
                "simulated_probability": round(p, 4),
                "simulated_tier": tier,
            }
            if best is None or p < best["simulated_probability"]:
                best = result
            if (base_tier == "High" and tier in {"Moderate", "Low"}) or (base_tier == "Moderate" and tier == "Low"):
                _, attrs = self.predict_and_explain({**baseline_record, **ov}, steps=6)
                result["attributions"] = attrs[:8]
                return result
        if best:
            _, attrs = self.predict_and_explain({**baseline_record, **best["overrides"]}, steps=6)
            best["attributions"] = attrs[:8]
        return best

    @staticmethod
    def compute_longitudinal_diff(current: Dict[str, Any], previous: Dict[str, Any]) -> Dict[str, Any]:
        """Separate true physiological deltas from missing-data (Cholesterol=0) artifacts."""
        physiological = []
        artifacts = []

        bp_diff = int(current["RestingBP"]) - int(previous["RestingBP"])
        if bp_diff != 0:
            physiological.append(f"RestingBP {'+' if bp_diff > 0 else ''}{bp_diff} mmHg")

        hr_diff = int(current["MaxHR"]) - int(previous["MaxHR"])
        if hr_diff != 0:
            physiological.append(f"MaxHR {'+' if hr_diff > 0 else ''}{hr_diff} bpm")

        op_diff = round(float(current["Oldpeak"]) - float(previous["Oldpeak"]), 2)
        if op_diff != 0:
            physiological.append(f"Oldpeak {'+' if op_diff > 0 else ''}{op_diff}")

        cur_chol = int(current["Cholesterol"])
        prev_chol = int(previous["Cholesterol"])
        if cur_chol == 0 and prev_chol > 0:
            artifacts.append(f"Cholesterol entered as 0 (imputed) vs {prev_chol} mg/dL previously")
        elif cur_chol > 0 and prev_chol == 0:
            artifacts.append(f"Cholesterol recorded ({cur_chol} mg/dL) vs imputed (0) previously")
        elif cur_chol != prev_chol:
            c_diff = cur_chol - prev_chol
            physiological.append(f"Cholesterol {'+' if c_diff > 0 else ''}{c_diff} mg/dL")

        return {"physiological": physiological, "missing_artifacts": artifacts}

    @staticmethod
    def generate_clinical_summary(prob: float, tier: str, attributions: List[Dict[str, Any]]) -> str:
        pct = round(prob * 100.0, 1)
        top_pos = [a for a in attributions if a["attribution_value"] > 0][:2]
        top_neg = [a for a in attributions if a["attribution_value"] < 0][:1]

        drivers = ", ".join(a["feature_name"].replace("_", " ") for a in top_pos) if top_pos else "baseline vitals"
        protective = (
            f" Partially offset by {top_neg[0]['feature_name'].replace('_', ' ')}."
            if top_neg
            else ""
        )
        return (
            f"Calibrated CVD risk is {pct}% ({tier} Risk). "
            f"Primary upward risk drivers: {drivers}.{protective}"
        )


ml_engine = MLEngine()
