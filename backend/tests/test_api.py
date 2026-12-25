import io
import os
import sys
import zipfile
from pathlib import Path

# Use an isolated SQLite test DB for fast, hermetic pytest runs
TEST_DB_PATH = Path("./test_healthsync.db")
if TEST_DB_PATH.exists():
    TEST_DB_PATH.unlink()
os.environ["DATABASE_URL"] = "sqlite:///./test_healthsync.db"

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402


def _auth_headers(client: TestClient) -> dict:
    res = client.post("/api/v1/auth/login", json={"username": "clinician", "password": "HealthSync#2026"})
    assert res.status_code == 200
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_and_auth_lifecycle():
    with TestClient(app) as client:
        h = client.get("/api/v1/health")
        assert h.status_code == 200
        assert h.json()["model_loaded"] is True

        # Unauthenticated rejection
        assert client.get("/api/v1/assessments").status_code == 401

        # Invalid credentials rejection
        bad_login = client.post("/api/v1/auth/login", json={"username": "clinician", "password": "wrong"})
        assert bad_login.status_code == 401

        headers = _auth_headers(client)
        me = client.get("/api/v1/auth/me", headers=headers)
        assert me.status_code == 200
        assert me.json()["username"] == "clinician"


def test_validation_guardrails_422():
    with TestClient(app) as client:
        headers = _auth_headers(client)
        bad_payload = {
            "patient_ref": "   ",
            "Age": 200,
            "Sex": "X",
            "ChestPainType": "ASY",
            "RestingBP": 120,
            "Cholesterol": 200,
            "FastingBS": 0,
            "RestingECG": "Normal",
            "MaxHR": 150,
            "ExerciseAngina": "N",
            "Oldpeak": 1.0,
            "ST_Slope": "Up",
        }
        res = client.post("/api/v1/assessments/predict", json=bad_payload, headers=headers)
        assert res.status_code == 422


def test_full_end_to_end_clinical_workflow():
    with TestClient(app) as client:
        headers = _auth_headers(client)
        payload = {
            "patient_ref": "HS-E2E-001",
            "Age": 58,
            "Sex": "M",
            "ChestPainType": "ASY",
            "RestingBP": 150,
            "Cholesterol": 280,
            "FastingBS": 1,
            "RestingECG": "ST",
            "MaxHR": 130,
            "ExerciseAngina": "Y",
            "Oldpeak": 2.2,
            "ST_Slope": "Flat",
            "Height_cm": 175,
            "Weight_kg": 85,
            "SmokingStatus": "Former",
            "DiabetesStatus": "Type_2",
            "EncounterType": "Specialist Follow-Up",
        }
        pred1 = client.post("/api/v1/assessments/predict", json=payload, headers=headers)
        assert pred1.status_code == 201
        d1 = pred1.json()
        assert 0.0 <= d1["prediction_probability"] <= 1.0
        assert d1["sensitivity_band"] >= 0.0
        assert d1["risk_tier"] in {"Low", "Moderate", "High"}
        assert len(d1["attributions"]) > 0
        aid = d1["id"]

        # Second longitudinal visit with missing cholesterol (0)
        visit2 = {**payload, "RestingBP": 136, "Cholesterol": 0}
        pred2 = client.post("/api/v1/assessments/predict", json=visit2, headers=headers)
        assert pred2.status_code == 201
        d2 = pred2.json()
        assert d2["longitudinal_delta"] is not None
        assert len(d2["longitudinal_diff"]["missing_artifacts"]) == 1

        # Detail endpoint includes OOD, sensitivity, history
        detail = client.get(f"/api/v1/assessments/{d2['id']}", headers=headers)
        assert detail.status_code == 200
        assert len(detail.json()["longitudinal_history"]) >= 2

        # Counterfactual simulation + minimum + save scenario
        cf = client.post(
            "/api/v1/assessments/counterfactual",
            json={"baseline": payload, "overrides": {"Cholesterol": 180, "RestingBP": 115}},
            headers=headers,
        )
        assert cf.status_code == 200
        cf_data = cf.json()
        assert "simulated_probability" in cf_data

        cf_min = client.post("/api/v1/assessments/counterfactual/minimum", json=payload, headers=headers)
        assert cf_min.status_code == 200
        assert "overrides" in cf_min.json()

        saved_sc = client.post(
            f"/api/v1/assessments/{aid}/counterfactuals",
            json={
                "modified_features": {"Cholesterol": 180},
                "simulated_probability": cf_data["simulated_probability"],
                "simulated_tier": cf_data["simulated_tier"],
            },
            headers=headers,
        )
        assert saved_sc.status_code == 201

        # Editable clinician notes & personalised care plan
        notes = client.patch(
            f"/api/v1/assessments/{aid}/notes",
            json={
                "clinician_notes": "Follow up in 4 weeks",
                "follow_up_actions": ["Order Lipid Panel", "Home BP Log"],
                "follow_up_window": "1 month",
                "care_plan": {"target_bp": "<130/80 mmHg", "guidance": ["DASH / Mediterranean Diet"]},
            },
            headers=headers,
        )
        assert notes.status_code == 200
        assert notes.json()["clinician_notes"] == "Follow up in 4 weeks"
        assert notes.json()["follow_up_window"] == "1 month"
        assert notes.json()["care_plan"]["target_bp"] == "<130/80 mmHg"

        # Flag / Disagree override audit
        ov = client.post(
            f"/api/v1/assessments/{aid}/override",
            json={"reason_code": "Borderline labs", "note": "Recent lab repeat scheduled"},
            headers=headers,
        )
        assert ov.status_code == 200
        assert ov.json()["status"] == "recorded"

        # PDF and FHIR R4 export
        pdf = client.get(f"/api/v1/assessments/{aid}/pdf", headers=headers)
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert pdf.content.startswith(b"%PDF")

        fhir = client.get(f"/api/v1/assessments/{aid}/fhir", headers=headers)
        assert fhir.status_code == 200
        assert fhir.json()["resourceType"] == "RiskAssessment"

        # Batch upload: empty CSV guard (400), alias mapping, invalid row report, and run
        empty_res = client.post(
            "/api/v1/batches/preview",
            files={"file": ("empty.csv", b"patient_ref,Age\n", "text/csv")},
            headers=headers,
        )
        assert empty_res.status_code == 400

        csv_content = (
            "patient_ref,age,sex,chest_pain_type,resting_bp,cholesterol,fasting_bs,resting_ecg,max_hr,exercise_angina,oldpeak,st_slope\n"
            "HS-B1,45,F,ATA,120,210,0,Normal,165,N,0.0,Up\n"
            "HS-BAD-ROW,999,F,ATA,120,210,0,Normal,165,N,0.0,Up\n"
        )
        prev = client.post(
            "/api/v1/batches/preview",
            files={"file": ("sample.csv", csv_content.encode("utf-8"), "text/csv")},
            headers=headers,
        )
        assert prev.status_code == 200
        prev_json = prev.json()
        assert prev_json["valid_records"] == 1
        assert prev_json["invalid_records"] == 1

        run = client.post(f"/api/v1/batches/{prev_json['batch_id']}/run", headers=headers)
        assert run.status_code == 200
        assert run.json()["processed_records"] == 1

        batches_list = client.get("/api/v1/batches", headers=headers)
        assert batches_list.status_code == 200
        assert len(batches_list.json()) >= 1

        # Analytics summary, notifications, audit logs, CSV & snapshot zip
        summary = client.get("/api/v1/analytics/summary", headers=headers).json()
        assert "median_risk_probability" in summary
        assert summary["total_assessments"] >= 3

        notifs = client.get("/api/v1/notifications", headers=headers).json()
        assert len(notifs) >= 1
        assert client.post(f"/api/v1/notifications/{notifs[0]['id']}/read", headers=headers).status_code == 200

        logs = client.get("/api/v1/audit-logs", headers=headers).json()
        assert len(logs) >= 1

        csv_export = client.get("/api/v1/export/csv", headers=headers)
        assert csv_export.status_code == 200
        assert "patient_ref" in csv_export.text

        snap = client.get("/api/v1/export/snapshot", headers=headers)
        assert snap.status_code == 200
        with zipfile.ZipFile(io.BytesIO(snap.content)) as zf:
            names = set(zf.namelist())
            assert {"assessments_export.csv", "audit_logs.csv", "overrides.csv"}.issubset(names)

        # Database reset
        reset = client.post("/api/v1/database/reset", headers=headers)
        assert reset.status_code == 200
        assert client.get("/api/v1/assessments", headers=headers).json() == []
