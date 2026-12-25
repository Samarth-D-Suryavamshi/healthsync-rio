# CardioPrism SaaS MVP-1 — Architecture, UML, ER Diagrams & Schema

## 1. High-Level System Architecture

```mermaid
flowchart TB
  subgraph Client["Frontend (Vite + React M3 UI)"]
    UI["6 Clinical Screens + Notifications + Keyboard Shortcuts"]
  end
  subgraph Backend["Backend (FastAPI + Uvicorn ASGI)"]
    AUTH["JWT Auth (PyJWT)"]
    ROUTER["API v1 Router (/api/v1/*)"]
    ML["ML Engine (ResMLP + Integrated Gradients)"]
    PDF["ReportLab PDF & FHIR R4 Exporter"]
  end
  subgraph Storage["Persistence & Artifacts"]
    PG[("PostgreSQL 16 (SQLAlchemy ORM)")]
    ART["/artifacts (Keras 3 + Preprocessor + Calibration)"]
  end
  UI -->|"Bearer JWT + JSON/Multipart"| AUTH --> ROUTER
  ROUTER --> ML --> ART
  ROUTER --> PDF
  ROUTER --> PG
```

## 2. ResMLP Deep Learning Architecture

```mermaid
flowchart TD
  IN["11 Canonical Clinical Inputs"] --> PREP["preprocessor.pkl (StandardScaler + OneHotEncoder -> 21D)"]
  PREP --> D0["Dense(128, SiLU)"]
  D0 --> B1["Residual Block 1: BatchNorm -> Dense(128, SiLU) -> Dropout(0.30) -> Dense(128, SiLU) -> Dropout(0.30)"]
  D0 -->|"Skip Connection"| ADD1["Residual Add & Norm"]
  B1 --> ADD1
  ADD1 --> B2["Residual Block 2: Dense(64, SiLU) -> BatchNorm -> Dropout(0.20) -> Dense(64, SiLU) -> Dropout(0.20)"]
  ADD1 -->|"Dense(64) Projection"| ADD2["Residual Add & Norm"]
  B2 --> ADD2
  ADD2 --> OUT["Dense(1) -> Temperature Scaling (T=1.0) -> Calibrated P(CVD)"]
```

## 3. Sequence Diagram — Assessment Prediction, XAI & Override

```mermaid
sequenceDiagram
  actor Clinician
  participant UI as React M3 UI
  participant API as FastAPI (/api/v1)
  participant ML as MLEngine (tf.GradientTape)
  participant DB as PostgreSQL 16

  Clinician->>UI: Submit 11 Clinical Inputs
  UI->>API: POST /assessments/predict (Bearer JWT)
  API->>ML: predict_and_explain() + compute_ood_flags() + compute_sensitivity_band()
  ML-->>API: probability, attributions, ood_flags, band
  API->>DB: Insert DBAssessment, DBAssessmentAttribution, DBNotification (if High)
  DB-->>API: Committed ID
  API-->>UI: 201 Created (sanitize_for_json)
  Clinician->>UI: Click "Flag / Disagree"
  UI->>API: POST /assessments/{id}/override
  API->>DB: Insert DBAssessmentOverride + DBAuditLog
  API-->>UI: 200 OK
```

## 4. UML Class Diagram (Backend Domain & Services)

```mermaid
classDiagram
  class MLEngine {
    +model: KerasModel
    +preprocessor: ColumnTransformer
    +temperature: float
    +feature_names: List~str~
    +training_metrics: Dict
    +loaded: bool
    +load_artifacts()
    +_prepare_features(record)
    +_prepare_batch_features(records)
    +_predict_prob(x_tensor)
    +predict_and_explain(record, steps)
    +simulate_counterfactual(baseline, overrides)
    +find_minimum_counterfactual(baseline)
    +compute_ood_flags(record)
    +compute_sensitivity_band(record, base_prob)
    +compute_longitudinal_diff(current, previous)
    +generate_clinical_summary(prob, tier, attributions)
    +classify_risk_tier(probability)
    +compute_bmi(height_cm, weight_kg)
    +compute_data_completeness(record)
    +sanitize_for_json(obj)
  }
  class DBAssessment {
    +int id
    +str patient_ref
    +int age
    +str sex
    +str chest_pain_type
    +int resting_bp
    +int cholesterol
    +int fasting_bs
    +str resting_ecg
    +int max_hr
    +str exercise_angina
    +float oldpeak
    +str st_slope
    +int cholesterol_missing
    +float height_cm
    +float weight_kg
    +float bmi
    +str smoking_status
    +str diabetes_status
    +str encounter_type
    +float prediction_probability
    +str risk_tier
    +float data_completeness
    +str clinical_summary
    +str clinician_notes
    +str follow_up_actions
    +str follow_up_window
    +str care_plan_json
    +str input_source
    +datetime created_at
    +int batch_id
  }
  class DBAssessmentAttribution {
    +int id
    +int assessment_id
    +str feature_name
    +float attribution_value
  }
  class DBAssessmentOverride {
    +int id
    +int assessment_id
    +str reason_code
    +str note
  }
  class DBCounterfactualScenario {
    +int id
    +int assessment_id
    +text modified_features_json
    +float simulated_probability
    +str simulated_tier
    +datetime created_at
  }
  class DBNotification {
    +int id
    +str title
    +text message
    +str severity
    +bool is_read
    +int assessment_id
    +datetime created_at
  }
  class DBAuditLog {
    +int id
    +str action
    +str target_ref
    +text details
    +datetime created_at
  }
  class DBBatchJob {
    +int id
    +str filename
    +str status
    +int total_records
    +int valid_records
    +int processed_records
    +text payload_json
    +datetime created_at
  }
  MLEngine --> DBAssessment : produces
  DBAssessment "1" *-- "many" DBAssessmentAttribution
  DBAssessment "1" *-- "many" DBAssessmentOverride
  DBAssessment "1" *-- "many" DBCounterfactualScenario
  DBBatchJob "1" *-- "many" DBAssessment
```

## 5. Entity-Relationship (ER) Diagram & Database Schema

```mermaid
erDiagram
  BATCH_JOBS ||--o{ ASSESSMENTS : contains
  ASSESSMENTS ||--o{ ASSESSMENT_ATTRIBUTIONS : has
  ASSESSMENTS ||--o{ COUNTERFACTUAL_SCENARIOS : simulates
  ASSESSMENTS ||--o{ ASSESSMENT_OVERRIDES : flags

  BATCH_JOBS {
    int id PK
    string filename
    string status
    int total_records
    int valid_records
    int processed_records
    text payload_json
    datetime created_at
  }
  ASSESSMENTS {
    int id PK
    string patient_ref
    int age
    string sex
    string chest_pain_type
    int resting_bp
    int cholesterol
    int fasting_bs
    string resting_ecg
    int max_hr
    string exercise_angina
    float oldpeak
    string st_slope
    int cholesterol_missing
    float height_cm
    float weight_kg
    float bmi
    string smoking_status
    string diabetes_status
    string encounter_type
    float prediction_probability
    string risk_tier
    float data_completeness
    text clinical_summary
    text clinician_notes
    text follow_up_actions
    string input_source
    int batch_id FK
    datetime created_at
  }
  ASSESSMENT_ATTRIBUTIONS {
    int id PK
    int assessment_id FK
    string feature_name
    float attribution_value
  }
  COUNTERFACTUAL_SCENARIOS {
    int id PK
    int assessment_id FK
    text modified_features_json
    float simulated_probability
    string simulated_tier
    datetime created_at
  }
  ASSESSMENT_OVERRIDES {
    int id PK
    int assessment_id FK
    string reason_code
    text note
    datetime created_at
  }
  AUDIT_LOGS {
    int id PK
    string action
    string target_ref
    text details
    datetime created_at
  }
  NOTIFICATIONS {
    int id PK
    string title
    text message
    string severity
    boolean is_read
    int assessment_id
    datetime created_at
  }
```

## 6. REST API v1 Contract Summary
- `POST /api/v1/auth/login`, `POST /api/v1/auth/change-password`, `GET /api/v1/auth/me`
- `GET /api/v1/health`
- `POST /api/v1/assessments/predict`, `GET /api/v1/assessments`, `GET /api/v1/assessments/{id}`
- `PATCH /api/v1/assessments/{id}/notes`, `POST /api/v1/assessments/{id}/override`
- `POST /api/v1/assessments/counterfactual`, `POST /api/v1/assessments/counterfactual/minimum`, `POST /api/v1/assessments/{id}/counterfactuals`
- `GET /api/v1/assessments/{id}/pdf`, `GET /api/v1/assessments/{id}/fhir`
- `POST /api/v1/batches/preview`, `GET /api/v1/batches`, `POST /api/v1/batches/{batch_id}/run`
- `GET /api/v1/analytics/summary`, `GET /api/v1/notifications`, `POST /api/v1/notifications/{id}/read`, `GET /api/v1/audit-logs`
- `GET /api/v1/export/csv`, `GET /api/v1/export/snapshot`, `POST /api/v1/database/reset`
