# HealthSync SaaS MVP-1 — Complete Feature Catalog

## 1. Deep Learning & Explainability Engine
- **Calibrated ResMLP Classifier**: Residual Multi-Layer Perceptron (`healthsync_resmlp.keras`) with SiLU activations, BatchNorm, Dropout, and post-hoc Temperature Scaling (`calibration_temp.json`).
- **Vectorized Integrated Gradients**: Single-pass `tf.GradientTape` path-integral attribution (<50ms).
- **Sensitivity / Noise Tolerance Band**: Evaluates `±5 mmHg` BP and `±15 mg/dL` cholesterol perturbations to display honest probability stability (`P(CVD) ± Δ%`).
- **Out-of-Distribution (OOD) Guardrail**: Flags inputs outside the 918-patient training cohort bounds (`Age`, `RestingBP`, `Cholesterol`, `MaxHR`).
- **Interactive "What-If" Counterfactual Simulator**: Real-time sliders with locked `Age` & `Sex`, plus **Find Minimum Change to Drop Tier**.

## 2. Clinical Workflow & Trust
- **One-Click "Flag / Disagree" Override Audit**: Coded clinician override reasons (*Borderline labs*, *Patient history overrides*, *Known measurement error*, *Other*) persisted to `assessment_overrides` and `audit_logs`.
- **Editable Clinician Notes & Care Plan**: Structured follow-up checklist + free-text notes (`PATCH /api/v1/assessments/{id}/notes`), included in PDF exports.
- **Pre-Visit 3-Line Clinical Brief**: One-click **Copy Note** to clipboard.
- **In-App Notifications**: High-risk (>65%) alerts and batch completion notifications in the top-bar bell drawer and toast stack.
- **Keyboard-First Power Mode**: `Ctrl/Cmd + K` to toggle Dashboard/History, `N` for New Assessment.

## 3. Data Ingestion, Persistence & Exports
- **Dual-Mode Intake**: Manual clinical form with range guardrails + CSV/XLSX batch upload with sample template (`sample_test_cases.csv`) and row-level validation.
- **PostgreSQL Persistence & Auto-Seeding**: SQLAlchemy ORM with automatic demo seeding on empty startup.
- **1-Page Clinical PDF Export**: Cross-platform ReportLab summary with vitals, attributions, clinician notes, and regulatory disclaimers.
- **HL7 FHIR R4 Export**: `GET /api/v1/assessments/{id}/fhir` returning a `RiskAssessment` JSON resource.
- **Snapshot & Model Card `.zip` Export**: `GET /api/v1/export/snapshot` bundling assessments CSV + model artifacts.
