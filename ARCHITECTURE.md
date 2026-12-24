# HealthSync SaaS MVP-1 — Architecture, UML, ER Diagram & Schema

## 1. System Architecture

```mermaid
flowchart LR
  UI["Vite + React (M3 UI)"] -->|"JWT Bearer /api/v1/*"| API["FastAPI + Uvicorn"]
  API -->|"tf.GradientTape + Keras 3"| ML["ResMLP + Preprocessor"]
  API -->|"SQLAlchemy ORM"| DB[("PostgreSQL 16")]
  API -->|"ReportLab"| PDF["1-Page Clinical PDF"]
```

## 2. Sequence Diagram (Prediction & XAI)

```mermaid
sequenceDiagram
  participant C as Clinician (React UI)
  participant A as FastAPI Router
  participant M as ML Engine (ResMLP)
  participant D as PostgreSQL
  C->>A: POST /api/v1/assessments/predict
  A->>M: predict_and_explain() + OOD + sensitivity_band
  M-->>A: prob, attributions, ood_flags, band
  A->>D: Save DBAssessment + Attributions + Notification
  A-->>C: 201 Created (sanitized JSON)
```

## 3. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
  BATCH_JOBS ||--o{ ASSESSMENTS : contains
  ASSESSMENTS ||--o{ ASSESSMENT_ATTRIBUTIONS : has
  ASSESSMENTS ||--o{ COUNTERFACTUAL_SCENARIOS : simulates
  ASSESSMENTS ||--o{ ASSESSMENT_OVERRIDES : flags
  ASSESSMENTS {
    int id PK
    string patient_ref
    int age
    string sex
    int resting_bp
    int cholesterol
    float prediction_probability
    string risk_tier
    text clinician_notes
    text follow_up_actions
  }
  ASSESSMENT_OVERRIDES {
    int id PK
    int assessment_id FK
    string reason_code
    text note
  }
  AUDIT_LOGS {
    int id PK
    string action
    string target_ref
    text details
  }
  NOTIFICATIONS {
    int id PK
    string title
    string severity
    boolean is_read
  }
```
