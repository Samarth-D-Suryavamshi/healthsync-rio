# CardioPrism SaaS MVP-1 — Clinical Decision Support

Explainable cardiovascular disease (CVD) risk assessment platform built around a calibrated **ResMLP** deep tabular neural network (`CardioPrism_resmlp.keras`), **FastAPI**, **PostgreSQL 16**, **Vite + React** (Google Material Design 3), and **Docker**.

> **Regulatory & Clinical Disclaimer**: CardioPrismis a clinical decision-support and educational tool and is not an autonomous diagnostic platform. All `patient_ref` identifiers are non-PII tokens.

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
CardioPrism_build_delivery/
├── artifacts/                 # Trained ResMLP model, preprocessor.pkl, calibration & metrics
│   ├── CardioPrism_resmlp.keras
│   ├── preprocessor.pkl
│   ├── calibration_temp.json
│   ├── feature_names.json
│   └── training_metrics.json
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py            # FastAPI entrypoint & lifespan (seed, artifact load, static mount)
│   │   ├── api/
│   │   │   ├── __init__.py
│   │   │   └── v1/
│   │   │       ├── __init__.py
│   │   │       └── router.py  # All /api/v1 endpoints (auth, predict, counterfactual, batches, exports, audit)
│   │   ├── core/
│   │   │   ├── __init__.py
│   │   │   ├── config.py      # Pydantic Settings (.env), AUTH, CORS, DATABASE_URL
│   │   │   ├── database.py    # SQLAlchemy engine, SessionLocal, Base
│   │   │   └── security.py    # PyJWT HS256, verify_credentials, get_current_user
│   │   ├── models/
│   │   │   ├── __init__.py
│   │   │   └── assessment.py  # SQLAlchemy ORM models (assessments, attributions, overrides, scenarios, audit_logs, notifications, batch_jobs)
│   │   ├── schemas/
│   │   │   ├── __init__.py
│   │   │   └── assessment.py  # Pydantic v2 validation schemas (HTTP 422 guardrails)
│   │   └── services/
│   │       ├── __init__.py
│   │       ├── ml_engine.py   # ResMLP inference, Integrated Gradients, OOD, sensitivity band, counterfactuals, sanitize_for_json
│   │       ├── pdf_service.py # ReportLab 1-page clinical PDF export
│   │       └── seed.py        # seed_initial_data() — 3 demo + 22-visit longitudinal seed on empty DB
│   ├── tests/
│   │   ├── test_api.py        # End-to-end API integration tests
│   │   ├── test_ml_engine.py  # Unit & logic tests for ML, OOD, counterfactuals, sanitization
│   │   ├── sample_test_cases.csv
│   │   └── test.csv
│── requirements.txt
├── frontend/                  # Vite + React Material Design 3 web application
│   ├── index.html
│   ├── vite.config.js
│   ├── package.json
│   ├── package-lock.json
│   └── src/
│       ├── main.jsx
│       ├── App.jsx            # All 6 screens (Dashboard, Assessment, Results, History, Care Plan, Settings)
│       ├── api/client.js      # Fetch wrapper for /api/v1 endpoints
│       └── styles/theme.css   # MD3 clinical palette, interactions, print stylesheet
├── .env.example               # Environment configuration template
├── .gitignore
├── LICENSE
├── docker-compose.yml         # PostgreSQL 16 + FastAPI/React container stack
├── Dockerfile
├── server.ps1                 # Local PowerShell launcher
├── README.md                  # This file
├── FEATURES.md                # Full feature inventory
├── ARCHITECTURE.md            # System architecture, UML, sequence & ER diagrams
├── CHAT_IMPLEMENTATION_DOC.md # Chat implementation history & decision record
├── TEST_RESULTS.md            # Frontend build & runtime error test results
├── SPEC_BUNDLE.md             # Dataset manifest, PRD, SDD, user journey & specs
├── training_results_summary.txt
```

---

## Quick Start (Docker Compose — Recommended)

1. Navigate to the delivery folder:
   ```powershell
   cd "CardioPrism rio\CardioPrism_build_delivery"
   ```
2. (Optional) Copy `.env.example` to `.env` to customize credentials or secret keys.
3. Build and start PostgreSQL + the CardioPrismweb app:
   ```powershell
   docker compose up -d --build
   ```
4. Open **http://localhost:8000** in your browser and sign in:
   - **Username**: `clinician`
   - **Password**: `HealthSync#2026`

On first boot with an empty database, `seed_initial_data()` automatically populates 3 demo assessments (`HS-DEMO-101`, `HS-DEMO-102`, `HS-DEMO-103`) plus a 22-visit, 6-month longitudinal seed across 6 patients (`HS-SEED-101`…`HS-SEED-106`) — 25 assessments total — spanning Low, Moderate, and High risk tiers with longitudinal sparklines out of the box.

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
docker exec CardioPrism_build_delivery-app-1 pytest backend/tests/ -v
```

To rebuild the frontend bundle locally before rebuilding Docker:

```powershell
cd "CardioPrism rio\CardioPrism_build_delivery\frontend"
npm install
npm run build
```
