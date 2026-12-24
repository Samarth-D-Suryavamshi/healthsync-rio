# HealthSync SaaS MVP-1 — Complete Feature Catalog

## 1. Deep Learning & Explainability Engine
- **Calibrated ResMLP Classifier (`healthsync_resmlp.keras`)**: Residual Multi-Layer Perceptron with SiLU activations, BatchNormalization, Dropout (0.30 / 0.20), AdamW, Cosine Annealing, and post-hoc Temperature Scaling (`calibration_temp.json`).
- **Scikit-Learn Preprocessing Pipeline (`preprocessor.pkl`)**: Leak-free `StandardScaler` + `OneHotEncoder` transforming 11 canonical clinical inputs into 21 encoded features, with median cholesterol imputation (`237.0 mg/dL`) and binary `cholesterol_missing` indicator.
- **Vectorized Integrated Gradients (`tf.GradientTape`)**: Single-pass batched path-integral feature attribution (<50ms) contrasting risk-elevating (+) and protective (-) drivers.
- **Sensitivity / Noise Tolerance Band**: Evaluates `±5 mmHg` RestingBP and `±15 mg/dL` Cholesterol perturbations to display honest probability stability (`P(CVD) ± Δ%`).
- **Out-of-Distribution (OOD) Cohort Guardrail**: Flags inputs outside the 918-patient training cohort bounds (`Age <28 or >77`, `RestingBP <92 or >200`, `Cholesterol >400`, `MaxHR <60 or >202`).
- **Interactive "What-If" Counterfactual Simulator**: Real-time sliders with locked `Age` & `Sex`, plus **Find Minimum Change to Drop Tier** (`POST /api/v1/assessments/counterfactual/minimum`).
- **Recursive JSON Sanitization (`sanitize_for_json()`)**: Converts `NaN`, `Infinity`, `-Infinity`, and NumPy scalars into JSON-safe values.

## 2. Clinical Workflow, Trust & Governance
- **Single-User JWT Authentication**: `POST /api/v1/auth/login` and `GET /api/v1/auth/me` with `PyJWT` HS256 bearer tokens and `hmac.compare_digest` credential verification.
- **One-Click "Flag / Disagree" Override Audit**: Coded clinician override reasons (*Borderline labs*, *Patient history overrides*, *Known measurement error*, *Other*) + rationale persisted to `assessment_overrides` and `audit_logs`.
- **Editable Clinician Notes & Care Plan**: Structured follow-up checklist (*Order Lipid Panel*, *Schedule Stress ECG*, *Lifestyle Counseling*, *Cardiology Referral*) + free-text notes (`PATCH /api/v1/assessments/{id}/notes`), included in PDF exports.
- **Pre-Visit 3-Line Clinical Brief**: One-click **Copy Note** to clipboard.
- **In-App Notification System**: High-risk (>65%) alerts and batch completion notifications in the top-bar bell drawer (`GET /api/v1/notifications`, `POST /api/v1/notifications/{id}/read`) and toast stack.
- **Keyboard-First Power Mode**: `Ctrl/Cmd + K` to toggle Dashboard/History, `N` for New Assessment.
- **Local-Only Privacy Pill**: `0 External Calls • Local Postgres` status indicator in the top bar.

## 3. Data Ingestion, Persistence & Exports
- **Dual-Mode Intake**: Manual clinical form with Pydantic v2 range guardrails (HTTP 422) + CSV/XLSX batch upload (`POST /api/v1/batches/preview`, `POST /api/v1/batches/{id}/run`) with downloadable sample template (`sample_test_cases.csv`) and row-level validation errors.
- **PostgreSQL 16 Persistence & Auto-Seeding**: SQLAlchemy ORM with automatic demo seeding (`seed_initial_data`) on empty startup.
- **1-Page Clinical PDF Export**: Cross-platform ReportLab summary (`GET /api/v1/assessments/{id}/pdf`) with vitals, attributions, clinician notes, and regulatory disclaimers.
- **HL7 FHIR R4 Export**: `GET /api/v1/assessments/{id}/fhir` returning a `RiskAssessment` JSON resource.
- **Full CSV & Snapshot `.zip` Export**: `GET /api/v1/export/csv` and `GET /api/v1/export/snapshot` bundling assessments CSV + model card JSONs.

## 4. Material Design 3 Frontend (`Vite + React`)
- **5 Clinical Screens**: Dashboard Overview (4 KPIs + SVG Risk Tier Donut + Recent Assessments), New Assessment (Manual / Batch), Results & Explainability, Assessment History (filterable by `patient_ref` & `risk_tier`), and Model & Settings.
- **WCAG 2.1 AA Clinical Palette**: `#1A73E8` (Primary), `#F8F9FA` (Canvas), `#1E8E3E` (Low), `#B06000`/`#FEF7E0` (Moderate/OOD), `#D93025` (High), with `tabular-nums` alignment.
