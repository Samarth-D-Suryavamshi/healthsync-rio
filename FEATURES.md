# CardioPrism SaaS MVP-1 — Complete Feature Catalog

## 1. Deep Learning & Explainability Engine
- **Calibrated ResMLP Classifier (`CardioPrism_resmlp.keras`)**: Residual Multi-Layer Perceptron with SiLU activations, BatchNormalization, Dropout (0.30 / 0.20), AdamW, Cosine Annealing, and post-hoc Temperature Scaling (`calibration_temp.json`).
- **Cold-Start Artifact Verification**: Startup routine validates presence and executes a dummy forward pass on all required ML artifacts before accepting requests.
- **Scikit-Learn Preprocessing Pipeline (`preprocessor.pkl`)**: Leak-free `StandardScaler` + `OneHotEncoder` transforming 11 canonical clinical inputs into 21 encoded features, with median cholesterol imputation (`237.0 mg/dL`) and binary `cholesterol_missing` indicator.
- **Vectorized Integrated Gradients (`tf.GradientTape`)**: Single-pass batched path-integral feature attribution (<50ms) contrasting risk-elevating (+) and protective (-) drivers, rendered as a diverging attribution bar chart on the Results screen (top drivers also exposed via the Results Options menu beside the risk percentage).
- **Sensitivity / Noise Tolerance Band**: Batched evaluation of `±5 mmHg` RestingBP and `±15 mg/dL` Cholesterol perturbations displaying probability stability (`P(CVD) ± Δ%`).
- **Out-of-Distribution (OOD) Cohort Guardrail**: Flags inputs outside the 918-patient training cohort bounds (`Age <28 or >77`, `RestingBP <92 or >200`, `Cholesterol >400`, `MaxHR <60 or >202`, `Oldpeak <-1.0 or >4.5`).
- **Interactive "What-If" Counterfactual Simulator**: Real-time sliders with padlocked `Age` & `Sex`, modifiable `Cholesterol`, `RestingBP`, `MaxHR`, `Oldpeak`, and `FastingBS`, live `Before -> After` delta, single-pass batched **Find Minimum Change to Drop Tier**, and persistent **Save Scenario** (`counterfactual_scenarios`).
- **Missing-Data-Aware Longitudinal Diff & Sparkline**: Separates true physiological deltas (`RestingBP`, `MaxHR`, `Oldpeak`, measured `Cholesterol`) from missing-data (`Cholesterol = 0`) artifacts, paired with an inline SVG risk trajectory sparkline across visits.
- **Recursive JSON Sanitization (`sanitize_for_json()`)**: Converts `NaN`, `Infinity`, `-Infinity`, and NumPy scalars into JSON-safe values.

## 2. Clinical Workflow, Trust & Governance
- **Single-User JWT Authentication**: `POST /api/v1/auth/login` and `GET /api/v1/auth/me` with `PyJWT` HS256 bearer tokens and `hmac.compare_digest` credential verification. Password change via `POST /api/v1/auth/change-password`.
- **One-Click "Flag / Disagree" Override Audit**: Coded clinician override reasons (*Borderline labs*, *Patient history overrides*, *Known measurement error*, *Other*) + rationale persisted to `assessment_overrides` and `audit_logs`.
- **Dedicated Clinician Follow-Up Notes & Care Plan**: Structured follow-up checklist (*Order Lipid Panel*, *Schedule Stress ECG*, *Lifestyle Counseling*, *Cardiology Referral*) + free-text notes (`PATCH /api/v1/assessments/{id}/notes`), reachable from Results & via a dedicated Care Plan screen with print support.
- **Pre-Visit 3-Line Clinical Brief**: One-click **Copy Note** to clipboard (now under the Results Options menu beside the risk percentage).
- **In-App Notification System**: High-risk (>65%) alerts and batch completion notifications in the top-bar bell drawer (`GET /api/v1/notifications`, `POST /api/v1/notifications/{id}/read`) and toast stack. Drawer closes on click-outside and Escape.
- **Keyboard-First Power Mode**: `Ctrl/Cmd + K` to toggle Dashboard/History, `N` for New Assessment, WCAG 2.1 AA `:focus-visible` outlines.
- **Model & Security Governance**: Model metrics cards (CV accuracy, dataset size, encoded features, temperature) plus Security panel (change password, export audit CSV, clear session) in Model & Settings.

## 3. Data Ingestion, Persistence & Exports
- **Dual-Mode Intake**: Manual 2-column form with Pydantic v2 range guardrails (HTTP 422), optional SaaS context (`Height_cm`, `Weight_kg` auto-BMI, `SmokingStatus`, `DiabetesStatus`, `EncounterType`), inline `Cholesterol = 0` warning, live Data Completeness %, and `Reset Form`; plus CSV/XLSX/JSON batch upload (`POST /api/v1/batches/preview`, `POST /api/v1/batches/{id}/run`) with column alias auto-mapping, downloadable template, preview table, and **Needs Review First** vs **All Records** triage tabs with flagged-CSV export.
- **PostgreSQL 16 Persistence & Auto-Seeding**: SQLAlchemy ORM with automatic demo seeding (`seed_initial_data`) on empty startup, including 22 assessments over the past 6 months across 5 individual patients (plus 1 single-visit patient) to populate longitudinal line/sparkline charts out of the box, and a confirmation-gated **Clear Local Database** control (`POST /api/v1/database/reset`).
- **1-Page Clinical PDF Export**: Cross-platform ReportLab summary (`GET /api/v1/assessments/{id}/pdf`) with vitals, attributions, clinician notes, and regulatory disclaimers.
- **HL7 FHIR R4 Export**: `GET /api/v1/assessments/{id}/fhir` returning a `RiskAssessment` JSON resource.
- **Full CSV & Snapshot `.zip` Export**: `GET /api/v1/export/csv` and `GET /api/v1/export/snapshot` bundling `assessments_export.csv`, `audit_logs.csv`, `overrides.csv`, and model card JSONs.

## 4. Material Design 3 Frontend (`Vite + React`)
- **6 Clinical Screens**: Dashboard Overview (4 KPIs + Population Insights + Risk Tier Donut + Recent Assessments), New Assessment (Manual / Batch), Results & Explainability (Integrated Gradients bar chart, counterfactual simulator, Results Options menu beside the risk %), Patient Assessment History (filter pills + per-row PDF + Care Plan action), Dedicated Care Plan (follow-up checklist, notes, print), and Model & Settings (metrics, Security panel, exports, database reset).
- **WCAG 2.1 AA Clinical Palette**: `#1A73E8` (Primary), `#F8F9FA` (Canvas), `#1E8E3E` (Low), `#B06000`/`#FEF7E0` (Moderate/OOD), `#D93025` (High), with `tabular-nums` alignment, polished hover/transition states, and a print stylesheet for the Care Plan.
