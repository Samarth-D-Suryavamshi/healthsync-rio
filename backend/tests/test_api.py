import os
import sys
from pathlib import Path

# Use an isolated SQLite test DB for fast, hermetic pytest runs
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


def test_health_and_auth_guard():
    with TestClient(app) as client:
        h = client.get("/api/v1/health")
        assert h.status_code == 200
        assert h.json()["model_loaded"] is True

        unauth = client.get("/api/v1/assessments")
        assert unauth.status_code == 401


def test_validation_guardrails_422():
    with TestClient(app) as client:
        headers = _auth_headers(client)
        bad_payload = {
            "patient_ref": "HS-BAD",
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


def test_end_to_end_predict_counterfactual_pdf_and_batch():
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
        }
        pred = client.post("/api/v1/assessments/predict", json=payload, headers=headers)
        assert pred.status_code == 201
        data = pred.json()
        assert 0.0 <= data["prediction_probability"] <= 1.0
        assert data["risk_tier"] in {"Low", "Moderate", "High"}
        assert len(data["attributions"]) > 0
        assessment_id = data["id"]

        # Counterfactual
        cf = client.post(
            "/api/v1/assessments/counterfactual",
            json={"baseline": payload, "overrides": {"Cholesterol": 180, "RestingBP": 115}},
            headers=headers,
        )
        assert cf.status_code == 200
        assert "simulated_probability" in cf.json()

        # PDF export
        pdf = client.get(f"/api/v1/assessments/{assessment_id}/pdf", headers=headers)
        assert pdf.status_code == 200
        assert pdf.headers["content-type"] == "application/pdf"
        assert pdf.content.startswith(b"%PDF")

        # Batch preview & run
        csv_content = (
            "patient_ref,Age,Sex,ChestPainType,RestingBP,Cholesterol,FastingBS,RestingECG,MaxHR,ExerciseAngina,Oldpeak,ST_Slope\n"
            "HS-B1,45,F,ATA,120,210,0,Normal,165,N,0.0,Up\n"
        )
        prev = client.post(
            "/api/v1/batches/preview",
            files={"file": ("sample.csv", csv_content.encode("utf-8"), "text/csv")},
            headers=headers,
        )
        assert prev.status_code == 200
        batch_id = prev.json()["batch_id"]

        run = client.post(f"/api/v1/batches/{batch_id}/run", headers=headers)
        assert run.status_code == 200
        assert run.json()["processed_records"] == 1
