# HealthSync SaaS MVP-1 — Clinical Decision Support

Explainable cardiovascular disease (CVD) risk assessment platform built around a calibrated **ResMLP** deep tabular neural network, **FastAPI**, **PostgreSQL**, **Vite + React** (Google Material Design 3), and **Docker**.

> **Regulatory & Clinical Disclaimer**: HealthSync is a clinical decision-support and educational tool and is not an autonomous diagnostic platform. All `patient_ref` identifiers are non-PII tokens.

---

## Architecture

- **Backend (`backend/app/`)**: Modular FastAPI + Pydantic v2 + SQLAlchemy ORM + PostgreSQL (`psycopg2-binary`), JWT single-user authentication, `tf.GradientTape` Integrated Gradients (<50ms), counterfactual "What-If" simulation, ReportLab 1-page PDF export, and HL7 FHIR R4 `RiskAssessment` JSON export.
- **Frontend (`frontend/`)**: Vite + React with Google Material Design 3 tokens (`#1A73E8`, `#F8F9FA`, `#1E8E3E`, `#F9AB00`, `#D93025`), Dashboard KPIs + Risk Tier Donut, Dual-mode Manual / CSV-XLSX Batch Assessment, Results + Integrated Gradients + Counterfactual Sliders + Editable Clinician Notes, Assessment History, and In-App Notifications.
- **ML Artifacts (`artifacts/`)**: `healthsync_resmlp.keras`, `preprocessor.pkl`, `calibration_temp.json`, `feature_names.json`, `training_metrics.json`.

---

## Quick Start (Docker Compose — Recommended)

```powershell
cd "healthsync rio\healthsync_build_delivery"
docker compose up --build
```

Open **http://localhost:8000** and sign in with the default single-user credentials (configurable via `.env`, see `.env.example`):
- **Username**: `clinician`
- **Password**: `HealthSync#2026`

---

## Local Development Setup

### 1. Backend (`venv`)
```powershell
cd "healthsync rio\healthsync_build_delivery"
python -m venv venv
.\venv\Scripts\pip install -r backend\requirements.txt
$env:PYTHONPATH = "$PWD\backend"
$env:DATABASE_URL = "postgresql+psycopg2://healthsync:healthsync@localhost:5432/healthsync"
.\venv\Scripts\uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Vite + React)
```powershell
cd "healthsync rio\healthsync_build_delivery\frontend"
npm install
npm run dev
```

---

## Running Automated Tests

```powershell
cd "healthsync rio\healthsync_build_delivery"
.\venv\Scripts\pytest backend\tests\test_api.py -v
```
