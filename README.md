# HealthSync SaaS MVP-1 — Clinical Decision Support

Explainable cardiovascular disease (CVD) risk assessment platform built around a calibrated **ResMLP** deep tabular neural network (`healthsync_resmlp.keras`), **FastAPI**, **PostgreSQL 16**, **Vite + React** (Google Material Design 3), and **Docker**.

> **Regulatory & Clinical Disclaimer**: HealthSync is a clinical decision-support and educational tool and is not an autonomous diagnostic platform. All `patient_ref` identifiers are non-PII tokens.

---

## Key Capabilities

- **Calibrated Deep Learning Engine**: Residual MLP (`ResMLP`) with SiLU activations, BatchNorm, Dropout, Scikit-learn `preprocessor.pkl`, and out-of-fold Temperature Scaling (`calibration_temp.json`).
- **Real-Time Native Explainability**: Single-pass vectorized `tf.GradientTape` Integrated Gradients (<50ms), sensitivity / noise tolerance band (`±5 mmHg` BP / `±15 mg/dL` cholesterol), and Out-of-Distribution (OOD) cohort guardrails.
- **Interactive "What-If" Counterfactual Simulator**: Padlocked `Age` & `Sex`, modifiable clinical sliders (`Cholesterol`, `RestingBP`, `MaxHR`, `Oldpeak`, `FastingBS`), one-click **Find Minimum Change to Drop Tier**, and persistent **Save Scenario**.
- **Clinical Workflow & Governance**: Single-user JWT authentication, one-click **Flag / Disagree** override audit log, editable clinician follow-up notes & care plan (now a dedicated Care Plan screen with print support), pre-visit 3-line **Copy Note**, inline longitudinal sparkline + missing-data-aware diff, and in-app notifications (drawer closes on click-outside / Escape).
- **Batch Ingestion & Clinical Exports**: CSV/XLSX/JSON batch upload with column alias auto-mapping, preview table, **Needs Review First** / **All Records** triage tabs, ReportLab 1-page PDF export, HL7 FHIR R4 `RiskAssessment` JSON export, and Snapshot `.zip` export.
- **Model & Security Governance**: Model metrics cards plus a Security panel (change password, export audit CSV, clear session) in Model & Settings.

---

## Repository Structure

```text
healthsync_build_delivery/
├── artifacts/                 # Trained ResMLP model, preprocessor.pkl, calibration & metrics
├── backend/
│   ├── app/
│   │   ├── api/v1/router.py   # FastAPI endpoints (auth, predict, counterfactual, batches, exports, audit)
│   │   ├── core/              # Settings (.env), SQLAlchemy database, JWT security
│   │   ├── models/            # ORM models (assessments, attributions, overrides, scenarios, audit_logs, notifications)
│   │   ├── schemas/           # Pydantic v2 validation schemas (HTTP 422 guardrails)
│   │   ├── services/          # ml_engine.py, pdf_service.py, seed.py
│   │   └── main.py            # FastAPI entrypoint & static frontend mount
│   ├── tests/
│   │   ├── sample_test_cases.csv
│   │   ├── test_api.py        # End-to-end API integration tests
│   │   └── test_ml_engine.py  # Unit & logic tests for ML, OOD, counterfactuals, sanitization
│   └── requirements.txt
├── frontend/                  # Vite + React Material Design 3 web application
├── .env.example               # Environment configuration template
├── docker-compose.yml         # PostgreSQL 16 + FastAPI/React container stack
├── Dockerfile
├── ARCHITECTURE.md            # System architecture, UML, sequence & ER diagrams
├── FEATURES.md                # Full feature inventory
└── server.ps1                 # Local PowerShell launcher
```

---

## Quick Start (Docker Compose — Recommended)

1. Navigate to the delivery folder:
   ```powershell
   cd "healthsync rio\healthsync_build_delivery"
   ```
2. (Optional) Copy `.env.example` to `.env` to customize credentials or secret keys.
3. Build and start PostgreSQL + the HealthSync web app:
   ```powershell
   docker compose up -d --build
   ```
4. Open **http://localhost:8000** in your browser and sign in:
   - **Username**: `clinician`
   - **Password**: `HealthSync#2026`

On first boot with an empty database, `seed_initial_data()` automatically populates 3 demo assessments (`HS-DEMO-101`, `HS-DEMO-102`, `HS-DEMO-103`) across Low, Moderate, and High risk tiers.

---

## How to Use the Application

1. **Dashboard Overview**: Review KPIs (`Total Assessments`, `High-Risk Flags`, `Median Calibrated Risk`, `Latest Batch Status`), the Risk Tier Distribution donut chart, and Recent Assessments.
2. **New Risk Assessment (`N`)**:
   - **Manual Entry**: Enter the 11 canonical clinical inputs + optional SaaS context (`Height_cm`, `Weight_kg` with live BMI, `SmokingStatus`, `DiabetesStatus`, `EncounterType`). Entering `Cholesterol = 0` triggers an inline imputation notice and reduces Data Completeness.
   - **Batch Upload**: Upload `backend/tests/sample_test_cases.csv` (or download the sample template), inspect the validation preview table, run batch inference, and triage rows under **Needs Review First** vs **All Records**.
3. **Results & Explainability**: Inspect calibrated risk (`±` sensitivity band), OOD badges, longitudinal trajectory sparkline, and Integrated Gradients attributions; simulate interventions with **Find Minimum Change to Drop Tier** and **Save Scenario**; record **Clinician Follow-Up Notes**, **Flag / Disagree**, **Copy Note**, **Export 1-Page PDF**, or **FHIR R4**.
4. **History & Trends (`Ctrl+K`)**: Filter by `patient_ref` or category pills (`All | High | Moderate | Low | Flagged | Batch`) and download individual PDFs or full CSV exports.
5. **Model & Settings**: View active model metrics, audit trail logs, export CSV or **Snapshot (.zip)**, or clear the local database.

---

## Running Automated Tests

Run all unit, logic, and end-to-end integration tests inside the running Docker container:

```powershell
docker exec healthsync_build_delivery-app-1 pytest backend/tests/ -v
```

To rebuild the frontend bundle locally before rebuilding Docker:

```powershell
cd "healthsync rio\healthsync_build_delivery\frontend"
npm install
npm run build
```
