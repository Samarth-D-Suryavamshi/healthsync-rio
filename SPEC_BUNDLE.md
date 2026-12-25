

===== FILE: CardioPrismDataset Manifest & Staging Guide.txt =====

﻿Dataset Acquisition & Manifest — CardioPrismSaaS MVP-1
Direct automated download of the Kaggle and UCI CSV files into Google Drive is blocked here without external Kaggle credentials or raw binary mirrors, so use this manifest to stage the training files inside CardioPrism rio before running the 5-fold CV script:


1. UCI Heart Disease Dataset (CC BY 4.0) — Source: https://archive.ics.uci.edu/dataset/45/heart+disease (4 institutional partitions: Cleveland, Hungarian, Switzerland, VA Long Beach).
“from ucimlrepo import fetch_ucirepo 
  
# fetch dataset 
heart_disease = fetch_ucirepo(id=45) 
  
# data (as pandas dataframes) 
X = heart_disease.data.features 
y = heart_disease.data.targets 
  
# metadata 
print(heart_disease.metadata) 
  
# variable information 
print(heart_disease.variables) 


“
2. Kaggle Heart Failure Prediction Dataset (918 rows, 11 canonical features) — Source: https://www.kaggle.com/datasets/fedesoriano/heart-failure-prediction (heart.csv).
“# Install dependencies as needed:
# pip install kagglehub[pandas-datasets]
import kagglehub
from kagglehub import KaggleDatasetAdapter


# Set the path to the file you'd like to load
file_path = ""


# Load the latest version
df = kagglehub.load_dataset(
  KaggleDatasetAdapter.PANDAS,
  "fedesoriano/heart-failure-prediction",
  file_path,
  # Provide any additional arguments like 
  # sql_query or pandas_kwargs. See the 
  # documenation for more information:
  # https://github.com/Kaggle/kagglehub/blob/main/README.md#kaggledatasetadapterpandas
)


print("First 5 records:", df.head())
“
3. Training & Development Readiness Checklist
   * Place heart.csv and UCI source files under CardioPrism rio/data/raw/.
   * Run leak-free Stratified 5-Fold CV to generate CardioPrism_resmlp.keras, preprocessor.pkl, feature_names.json, calibration_temp.json, and training_metrics.json.
   * Keep patient_ref anonymized and omit all models/ecg/ and sample_data/100.* files.

===== FILE: CardioPrismSaaS MVP-1 — Deep Learning PRD & User Journey.txt =====

﻿CardioPrismSaaS MVP-1 — Deep Learning PRD, Google UI Design & User Journey
Product Requirements Document & Technical Architecture Blueprint for Explainable Clinical Decision Support
2. Architectural Transition: Removed vs. Retained vs. Replaced
The following matrix itemizes the structural transformations executed across the CardioPrismcodebase between Phase-1 and SaaS MVP-1:


Subsystem / Capability
	

	SaaS MVP-1 Target State
	Strategic Rationale
	Clinical Prediction Model
	

	Replaced: Production Deep Tabular Neural Network (Residual MLP, BatchNorm, Dropout, AdamW, Cosine Annealing, Temperature Calibration)
	Unified architecture, improved representational capacity, and robust post-hoc probability calibration.
	ECG Signal Processing Pipeline
	

	Removed completely: Zero signal-processing dependencies or dynamic waveform caches
	Eliminates deployment bloat, heavy C-extensions, file payload limits, and high compute overhead.
	ECG Model Explainability
	

	Removed completely
	Deprecated in tandem with the ECG ingestion pipeline.
	Clinical Tabular Explainability
	

	Replaced with Native DL XAI: Gradient-based Integrated Gradients via tf.GradientTape (<50ms) and interactive counterfactual "What-If" simulations, replacing slow perturbation-based SHAP/LIME.
	Eliminates slow perturbation sampling and surrogate models, cutting explainability latency from >4.5s to <50ms deterministically.
	Data Persistence
	

	Upgraded: Relational persistence via PostgreSQL 16 + SQLAlchemy ORM for assessments, batch histories, and longitudinal trends
	Provides production-grade persistent storage, longitudinal tracking, and portable database export via Docker Compose.
	Authentication & Authorization
	

	Streamlined: Frictionless single-user workspace with JWT HS256 bearer authentication (username `clinician` / password `HealthSync#2026`, optional password change) (zero multi-tenant RBAC or role matrices)
	Eliminates authentication friction and multi-user access complexity, tailoring MVP-1 specifically for individual clinical practitioners.
	Frontend User Interface
	

	Upgraded: Google Material Design 3 (M3) Clinical Theme system
	Provides a unified, high-contrast, professional workspace optimized for clinical review environments.
	3. Deep Learning Architecture Specification
The tabular decision engine relies on a custom, fully connected residual architecture optimized for dense, heterogeneous numerical and categorical clinical features.


+-------------------------------------------------------------+
|    Raw Patient Attributes (11 Canonical Clinical Inputs)    |
+-------------------------------------------------------------+
                              |
                              v
+-------------------------------------------------------------+
|   Preprocessing Pipeline (preprocessor.pkl: OneHot + Scale)  |
|            Output: 21-Dimensional Dense Feature Vector       |
+-------------------------------------------------------------+
                              |
                              v
+-------------------------------------------------------------+
|    Dense Input Projection: 128 Units, SiLU Activation       |
+-------------------------------------------------------------+
                              |
        +---------------------+---------------------+
        |                                           |
        v                                           |
+---------------------------------+                 |
| Residual Dense Block 1          |                 |
| - BatchNormalization            |                 |
| - Dense(128, SiLU)              |                 |
| - Dropout(0.30)                 |                 |
| - Dense(128, SiLU)              |                 |
| - Dropout(0.30)                 |                 |
+---------------------------------+                 |
        |                                           |
        v                                           |
+---------------------------------+                 |
| Residual Add & Normalization    |<----------------+ (Skip Connection)
+---------------------------------+
        |
        +---------------------+---------------------+
        |                                           |
        v                                           |
+---------------------------------+                 |
| Residual Dense Block 2 (Bottleneck)               |
| - Projection Dense(64, SiLU)    |                 |
| - BatchNormalization            |                 |
| - Dropout(0.20)                 |                 |
| - Dense(64, SiLU)               |                 |
| - Dropout(0.20)                 |                 |
+---------------------------------+                 |
        |                                           v
        |                           Dense Projection (64 Units)
        v                                           |
+---------------------------------+                 |
| Residual Add & Normalization    |<----------------+ (Skip Connection)
+---------------------------------+
                              |
                              v
+-------------------------------------------------------------+
|           Dense Classification Layer: 1 Unit                |
+-------------------------------------------------------------+
                              |
                              v
+-------------------------------------------------------------+
|     Temperature Scaling Layer           |
|            Output: Calibrated Risk Probability P(CVD)       |
+-------------------------------------------------------------+
Architectural Parameters & Hyperparameters
* Input Dimension: 21 preprocessed input dimensions produced via standard one-hot encoding of categorical variables (ChestPainType, RestingECG, ST_Slope, Sex) and z-score normalization of continuous variables (Age, RestingBP, Cholesterol, MaxHR, Oldpeak), plus the binary `cholesterol_missing` indicator.
* Activation Functions: Sigmoid Linear Unit ($\text{SiLU} / \text{Swish}$) across all intermediate projections to preserve non-linear gradient propagation without dying-neuron risks.
* Regularization: Layer-specific Dropout ($0.30$ in primary block; $0.20$ in bottleneck block) paired with dynamic Batch Normalization applied post-activation. Weight decay fixed at $1\text{e-}4$ via the AdamW optimizer.
* Output Layer & Calibration: Dense layer with a single unit followed by post-hoc Temperature Scaling to map logit outputs cleanly to true empirical probabilities:


$$P(\text{CVD}=1 \mid z) = \frac{1}{1 + \exp(-z / T)}$$


Where $T$ is the learned temperature parameter optimized on the validation holdout split via negative log-likelihood minimization.
Training & Validation Protocol
* Cross-Validation: Stratified 5-Fold Cross-Validation ensuring balanced cohort distributions across each training partition.
* Objective Loss Function: Binary Cross-Entropy with Label Smoothing ($\epsilon = 0.05$) to mitigate overconfident marginal probabilities:


$$\mathcal{L}(y, \hat{y}) = - \left( (1 - \epsilon)y + \frac{\epsilon}{2} \right) \log(\hat{y}) - \left( (1 - \epsilon)(1 - y) + \frac{\epsilon}{2} \right) \log(1 - \hat{y})$$


* Learning Rate Schedule: Initial learning rate of $1\text{e-}3$, modulated using Cosine Annealing with a minimum rate of $1\text{e-}6$. Early stopping triggered after 15 consecutive epochs without validation loss improvement.
* Target Evaluation Metrics: Area Under the ROC Curve (AUC-ROC $\ge 0.90$), Area Under the Precision-Recall Curve (PR-AUC $\ge 0.88$), Brier Score ($\le 0.10$ demonstrating calibrated probability fidelity), Diagnostic Sensitivity ($\ge 0.85$), and Specificity ($\ge 0.82$).
Inference Safety & Native Gradient Explainability
* Startup Verification: Container cold-start routines verify presence of all required ML artifacts (CardioPrism_resmlp.keras, preprocessor.pkl, calibration_temp.json, feature_names.json) and execute a dummy forward pass before accepting requests. A missing artifact triggers startup termination rather than runtime exceptions.
* Recursive Output Sanitization: All prediction returns pass through a sanitization handler (sanitize_for_json()) converting non-compliant IEEE floating points (NaN, Infinity, -Infinity) to explicit null values.
* Real-Time Native Explainability Pipeline: Primary inference and Integrated Gradients attribution execute synchronously within $\le 50\text{ ms}$ via native TensorFlow graph operations, providing instant feature attributions alongside counterfactual "What-If" sliders without external worker queues.
4. Professional UI Design System — Google Theme & Color Palette
CardioPrismMVP-1 adopts the Google Material Design 3 (M3) clinical design specification, prioritizing visual clarity, high readability, and clean visual hierarchy.


Element / Semantic Role
	Hex Code
	Secondary / Surface Tint
	Functional Application in Interface
	Primary Brand (Google Blue)
	#1A73E8
	#E8F0FE (Hover: #1557B0)
	Primary action buttons, active navigation markers, interactive focus rings, links
	App Canvas / Surface Base
	#F8F9FA
	#FFFFFF (Card Panels/Modals)
	Neutral, low-fatigue workspace background framing foreground cards
	Surface Borders & Dividers
	#DADCE0
	#E8EAED (Light Hairline)
	Structural outlines for cards, data grids, and input field containers
	Text Primary
	#202124
	—
	High-contrast clinical titles, critical parameters, quantitative readouts
	Text Secondary
	#5F6368
	—
	Meta labels, unit annotations, input placeholders, descriptive captions
	Low Risk (Semantic Green)
	#1E8E3E
	#E6F4EA
	Low Risk tier badge ($<20%$), protective Integrated Gradients attribution vectors
	Moderate Risk (Semantic Amber)
	#F9AB00
	#FEF7E0
	Moderate Risk tier badge ($20% - 65%$), out-of-range clinical warning banners
	High Risk (Semantic Red)
	#D93025
	#FCE8E6
	High Risk tier badge ($>65%$), risk-elevating Integrated Gradients vectors, error states
	Typography & Component Layout Rules
* Font Families: Primary typography is set in Google Sans, with Inter and Roboto serving as system fallbacks. Tabular lining figures (font-variant-numeric: tabular-nums) are enforced across all probability outputs, physiological counts, and metric tables to maintain clean vertical alignment.
* Scale Ramp: Follows a structured scale from Base (10pt) up to Page Titles (22pt), avoiding arbitrary styling or decorative font treatments.
* Elevation & Borders: Replaces heavy drop shadows with structural hairlines (1px solid #DADCE0) paired with subtle ambient elevation (box-shadow: 0 1px 2px 0 rgba(60,64,67,0.30), 0 1px 3px 1px rgba(60,64,67,0.15)). Card corners are rounded to an 8px radius.
* Navigation Shell: Fixed 248px collapsible left-hand navigation sidebar containing:
   * Dashboard Overview
   * New Risk Assessment
   * Patient Assessment History
   * Care Plan
   * Model & Settings
5. Complete User Inputs & Outputs Specification
5.1 Retained & Locked Clinical Inputs (Zero Raw ECG Waveforms)
These eleven canonical attributes map directly to the preprocessor pipeline:


Attribute Identifier
	Data Type & Format
	Permissible Clinical Range
	Clinical Context & Engineering Details
	Age
	Integer
	$1\text{ to }120\text{ yrs}$
	Patient chronological age; standard demographic risk variable.
	Sex
	Enum String
	M, F
	Biological sex assigned at birth; encoded categorically.
	ChestPainType
	Categorical Enum
	ATA, NAP, ASY, TA
	Atypical Angina (ATA), Non-Anginal Pain (NAP), Asymptomatic (ASY), Typical Angina (TA).
	RestingBP
	Integer
	$50\text{ to }250\text{ mmHg}$
	Resting systolic blood pressure recorded at intake.
	Cholesterol
	Integer
	$0\text{ to }600\text{ mg/dL}$
	Serum cholesterol. Values of 0 denote missing data and trigger imputation warnings.
	FastingBS
	Binary Integer
	0, 1
	Fasting blood glucose readout ($1\text{ if } > 120\text{ mg/dL}$; $0\text{ otherwise}$).
	RestingECG
	Categorical Enum
	Normal, ST, LVH
	Tabular diagnosis: normal, ST-T wave abnormality, or left ventricular hypertrophy. (No signal upload).
	MaxHR
	Integer
	$60\text{ to }220\text{ bpm}$
	Maximum heart rate achieved during formal exercise stress testing.
	ExerciseAngina
	Binary Enum
	Y, N
	Physical manifestation of exercise-induced angina.
	Oldpeak
	Float
	$-2.0\text{ to }10.0$
	Numeric depression in the ST segment induced by exercise relative to resting baseline.
	ST_Slope
	Categorical Enum
	Up, Flat, Down
	Geometric slope of the peak exercise ST segment. Strong predictive marker.
	5.2 Approved & Locked SaaS MVP-1 Enrichment Inputs
* Patient Reference ID (patient_ref): Non-PII anonymized string token (e.g., HS-84920) enabling multi-assessment linking without storing Protected Health Information (PHI).
* Body Mass Index Inputs (Height_cm, Weight_kg): Automatic inline calculation of Body Mass Index ($\text{BMI} = \text{kg} / \text{m}^2$).
* Lifestyle & Comorbidity Toggles:
   * SmokingStatus: Enum (Never, Former, Current).
   * DiabetesStatus: Enum (None, Type_1, Type_2).
* Clinical Intake Classification: Encounter tagging (Routine Health Maintenance, Pre-Operative Clearance, Specialist Follow-Up).
5.3 Approved & Locked Core Model Outputs
* Calibrated Risk Probability: Numeric probability ($0.0% - 100.0%$) generated by the Deep Tabular Neural Network with temperature scaling.
* Categorical Risk Tier Badge: Google-styled semantic pill badge displaying one of three clinical designations:
   * Low CVD Risk: $P(\text{CVD}) < 20.0%$ (Green: #1E8E3E)
   * Moderate CVD Risk: $20.0% \le P(\text{CVD}) \le 65.0%$ (Amber: #F9AB00)
   * Elevated / High CVD Risk: $P(\text{CVD}) > 65.0%$ (Red: #D93025)
* Model Versioning Signature: Explicit model metadata string (CardioPrismDeep Learning Risk Engine v2.0-tabular-resmlp).
* Native Integrated Gradients Attribution Chart: Visual horizontal diverging bar chart computed via path-integral gradients in <50ms, contrasting positive risk-elevating factors against negative protective factors.
* Interactive Counterfactual "What-If" Simulation: Interactive sliders highlighting the minimum viable adjustments across modifiable factors (e.g. Cholesterol, RestingBP, MaxHR) required to reduce clinical risk tier.
5.4 Approved & Locked SaaS MVP-1 Clinical Support Outputs
* Data Completeness & Confidence Score: Real-time data quality score ($0% - 100%$) indicating input completeness and highlighting borderline entries (e.g., zero cholesterol or resting BP extremes).
* Synthesized Plain-English Explanation: Clinical summary translating top algorithmic drivers into actionable observations (e.g., "Elevated ST depression combined with flat ST slope contributes 42% of the upward risk calculation").
* Longitudinal Patient Risk Delta: Automatic delta calculation against previous assessments for the same patient reference ID (e.g., "-3.4% risk change since previous intake on 2024-08-14").
* Standardized 1-Page PDF Export: Downloadable clinical summary sheet containing patient baseline values, model risk outputs, Integrated Gradients attribution charts, timestamp tokens, and regulatory decision-support disclaimers.
6. Detailed End-to-End User Journey (SaaS MVP-1)


+-----------------------------------------------------------------------------------+
| Stage 1: Instant Discovery & Single-User Workspace Launch                         |
| Clean App Shell -> Non-Diagnostic Advisory Banner -> Zero-Friction Local Workspace |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| Stage 2: Dashboard Overview & Health Telemetry                                    |
| Review 4 KPIs -> Risk Tier Donut Distribution -> Trigger "New Risk Assessment"    |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| Stage 3: Dual-Mode Assessment (Manual 2-Column Form OR CSV/Excel Batch Upload)    |
| Real-Time Range Validations -> Column-Mapping Preview -> Row Validation Report    |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| Stage 4: Sub-50ms Deep Learning Inference & Native Gradient Attribution           |
| ResMLP Inference -> Calibrated Probability Gauge -> Integrated Gradients Chart    |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| Stage 5: Explainability & Interactive "What-If" Counterfactual Simulation         |
| Synthesized Plain-English Summary -> Modifiable Risk Factor Sliders -> Recalculate|
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| Stage 6: PostgreSQL 16 Persistence, Longitudinal Tracking & Standardized PDF Export      |
| Session Stored to PostgreSQL 16 -> Historical Delta Updated -> 1-Page Clinical PDF Export|
+-----------------------------------------------------------------------------------+
Stage 1: Discovery & Instant Single-User Access
* Clinicians sign in with single-user clinician credentials (JWT HS256 bearer token) to access the Google-styled workspace, guided by an institutional non-diagnostic banner ("Clinical Decision-Support & Educational Tool — Not an Autonomous Diagnostic Platform").
* Local single-user access is governed by JWT HS256 bearer authentication (username `clinician`, password `HealthSync#2026`), opening directly into the clinical workstation.
Stage 2: Dashboard Overview & Metric Aggregation
* The primary landing view displays key performance indicators: Total Assessments Completed, High-Risk Flags Raised, Median Calibrated Score, and 30-Day Activity Trends.
* Clinicians can review recent evaluations or click the primary CTA (New Risk Assessment) to launch the intake form.
Stage 3: Dual-Mode Assessment (Manual Input or File Upload)
* Manual Entry Mode: Guided two-column layout covering canonical and enrichment vitals with real-time range guardrails and auto-calculated BMI.
* File Upload Mode (Batch or Single): Drag-and-drop CSV, Excel (.xlsx), or JSON file uploader featuring automatic column mapping, a downloadable CSV template, row-by-row clinical range verification, and one-click bulk inference.
Stage 4: Sub-50ms Deep Learning Inference & Attribution
* The client dispatches validated patient records to the FastAPI backend (/api/v1/assessment/predict or batch endpoint).
* The Deep Tabular ResMLP executes inference and Integrated Gradients path calculations concurrently in under 50 ms, immediately returning calibrated probabilities and exact attribution coefficients.
Stage 5: Native Explainability & Interactive "What-If" Simulation
* Clinicians review the Integrated Gradients attribution chart alongside a synthesized natural language summary highlighting top predictive drivers.
* An interactive counterfactual slider module allows real-time manipulation of modifiable clinical variables (e.g., lowering systolic BP or cholesterol) to instantly simulate risk tier reductions.
Stage 6: Persistence, Longitudinal Review & Export
* The assessment result is written directly to the PostgreSQL 16 database via SQLAlchemy ORM alongside the anonymized patient token.
* If prior records exist for that patient, an inline sparkline shows historical trajectory and risk score deltas.
* Clinicians can click Export Clinical Report to generate a single-page PDF containing all intake inputs, calibrated risk scores, feature attribution graphs, and audit timestamps.
7. MVP-1 Feature Matrix & Prioritization
Implementation priorities follow standard MoSCoW definitions to ensure core delivery stability:


Feature / System Module
	Priority
	MVP-1 Scope Status
	Implementation Details & Acceptance Gates
	Deep Learning Tabular Engine
	P0 (Must-Have)
	Included
	Residual MLP in TensorFlow/Keras 3 with calibrated sigmoid output.
	Complete ECG Removal
	P0 (Must-Have)
	Included
	Complete removal of WFDB, 1D-CNN, Butterworth filters, and Canvas UI dependencies.
	Google Material Design 3 UI
	P0 (Must-Have)
	Included
	Standardized clinical theme, Inter typography, 8px grid alignment, semantic color badges.
	Native Integrated Gradients XAI
	P0 (Must-Have)
	Included
	Instant gradient-based path-integral feature attributions (<50ms) and counterfactual "What-If" sliders natively in Keras.
	Single-User Local Workspace
	P0 (Must-Have)
	Included
	JWT HS256 single-user workspace (username `clinician` / password `HealthSync#2026`); complex RBAC removed for MVP-1.
	PostgreSQL 16 & SQLAlchemy Persistence
	P0 (Must-Have)
	Included
	PostgreSQL 16 via SQLAlchemy ORM for single-user assessment records, batch logs, and longitudinal trend lines.
	Exportable Clinical PDF Report
	P0 (Must-Have)
	Included
	Standardized 1-page PDF export via headless rendering with institutional disclaimers.
	Longitudinal Patient Delta View
	P0 (Must-Have)
	Included
	Historical trend comparisons keyed by anonymized patient reference tokens.
	API Rate Limiting & Health Checks
	P2 (Could-Have)
	Deferred
	Token-bucket rate limiting ($60\text{ req/min}$) and health probes (/health) covering model state.
	Dual-Mode File Batch Ingestion
	P0 (Must-Have)
	Included
	CSV / XLSX drag-and-drop batch parser with auto-column mapping preview, sample template, and validation report.
	8. Complete Technology Stack Specification
The CardioPrismSaaS MVP-1 platform operates on a lean, high-performance, single-user stack designed for zero-friction local or personal cloud deployment:


Architectural Layer
	Technologies & Libraries
	Technical Implementation & Responsibilities
	Frontend Client
	Vite + React 18, lucide-react, Google Material Design 3 (M3)
	Single-page application styled with the MD3 clinical design token system. Renders dynamic risk gauges, Integrated Gradients attribution bars, longitudinal sparklines, and a print stylesheet for the Care Plan. Built with Vite and served by FastAPI static mount (dev server on port 5173).
	Backend API Server
	Python 3.11+, FastAPI, Uvicorn ASGI, Pydantic v2
	High-throughput asynchronous web framework enforcing strict input validation schemas, HTTP 422 guardrails, multipart file upload parsing, and JSON float sanitization.
	Deep Learning Engine
	TensorFlow 2.x / Keras 3, Scikit-learn
	Residual Tabular MLP with SiLU, BatchNorm, and Dropout. Scikit-learn pipelines serialize preprocessors (preprocessor.pkl) with post-hoc Temperature Scaling on logit outputs.
	Native DL Explainability
	Integrated Gradients, Input × Gradient, Counterfactual What-If
	Gradient-based path-integral attribution executed via native tf.GradientTape in <50ms. Powers interactive real-time "What-If" modifiable factor optimization.
	Data Ingestion & PDF
	Pandas, OpenPyXL, ReportLab / WeasyPrint
	Parses CSV and Excel (.xlsx) batch uploads with column auto-mapping. Generates publication-grade, 1-page clinical summary PDF sheets with audit timestamps.
	Persistence & Storage
	PostgreSQL 16, SQLAlchemy ORM, psycopg2-binary
	Relational database (deployed via Docker Compose) storing assessments, attributions, overrides, batch jobs, notifications, audit logs, and counterfactual scenarios.
	DevOps & Quality
	Pytest, HTTPX, PowerShell (server.ps1), Docker
	Comprehensive test coverage across schemas, inference stability, and file uploads. Includes quick-launch PowerShell launcher and lightweight containerization.
	9. Screen-by-Screen UI Architecture & Clinical Workflows
CardioPrismMVP-1 features a streamlined, single-user interface grounded in Google Material Design 3:
* Persistent App Shell: Fixed 248px collapsible sidebar with Google Blue (#1A73E8) active navigation highlights across 6 views: Dashboard, New Risk Assessment, Assessment History, Care Plan, Model & Settings, plus Results & Explainability. Top app bar displays the workspace title, a global "+ New Assessment" button, and a notification bell.
* Screen 1 — Dashboard Overview: Features 4 prominent KPI metric cards (Total Assessments, High-Risk Flags, Median Calibrated Risk, Latest Batch Status), a Risk Tier Distribution donut chart (rendered in Google Green, Amber, and Red), Population Insights panel, and a recent assessments table with quick row drill-down.
* Screen 2 — New Risk Assessment (Dual-Mode Input): Headed by a Material 3 segmented toggle [ Manual Entry | Upload CSV / XLSX / JSON ]:
   * Manual Entry View: Grouped two-column cards separating Demographics & Vitals, Cardiac Exercise Metrics, and Optional SaaS Context (Patient Ref ID, auto-BMI, Smoking, Diabetes, Encounter Type) with real-time range guardrails, live Data Completeness %, and a sticky "Run Risk Assessment" CTA.
   * Upload File View: Drag-and-drop CSV / Excel (.xlsx) / JSON dropzone with a downloadable sample CSV template, automated column-mapping review, pre-inference validation table highlighting out-of-range rows, and a "Run Batch Analysis" CTA.
* Screen 3 — Assessment Results & Explainability View: Hero summary card presenting the Calibrated Probability Gauge ($0\% - 100\%$), semantic Risk Tier badge, Data Completeness score, Longitudinal Delta pill, and Results Options menu (Export 1-Page PDF, Copy Note, Flag / Disagree, FHIR R4). Directly below, renders the Native Integrated Gradients attribution bar chart (red risk drivers vs green protective factors), a plain-English clinical summary card, and interactive "What-If" counterfactual sliders simulating modifiable metric reductions.
* Screen 4 — Assessment History & Longitudinal Trends: Searchable and filterable table sorting records by Patient Ref ID, Risk Tier, Date, and Input Source (Manual vs Batch Upload). Filter pills (All | High | Moderate | Low | Flagged | Batch) with per-row PDF and Care Plan action.
* Screen 5 — Dedicated Care Plan: Two-step flow (select patient, then view plan) with follow-up checklist (Order Lipid Panel, Schedule Stress ECG, Lifestyle Counseling, Cardiology Referral), free-text clinician notes, care-plan targets & guidance, What-If counterfactual simulator, longitudinal history sparkline, and print support.
* Screen 6 — Model & Settings: Details the active Keras 3 model version, validation metrics (AUC-ROC, Brier Score, Sensitivity, Specificity), Security panel (change password, export audit CSV, clear session), CSV and Snapshot (.zip) exports, and database reset.
10. Training Strategy & Dataset Sources
The tabular deep learning core relies on rigorous open clinical benchmark data, leak-free preprocessing, and formal probability calibration:
* Dataset Sources: Primary training uses the combined UCI Heart Disease Dataset (curated Cleveland, Hungarian, Switzerland, VA Long Beach, and Statlog partitions) merged with the Kaggle Heart Failure Prediction Dataset (918+ records cleanly covering all 11 canonical inputs). External out-of-distribution benchmark verification evaluates aligned subsets of the BRFSS and Framingham Heart Study.
* Data Cleaning & Leak-Free Pipelines: Median imputation is applied to anomalous zero-cholesterol values, augmented by a binary missingness indicator column. StandardScaler and OneHotEncoder are fitted strictly inside cross-validation splits, expanding 11 raw inputs into 21 dense features without test leakage.
* Optimization & Post-Hoc Calibration: Trained via Stratified 5-Fold Cross-Validation using AdamW (lr=1e-3, weight_decay=1e-4) and Cosine Annealing. Logits pass through out-of-fold Temperature Scaling to guarantee reliable empirical risk probabilities.
* Exported Model Artifacts: Produces versioned deployment files including CardioPrism_resmlp.keras, preprocessor.pkl, feature_names.json, calibration_temp.json, and training_metrics.json.
11. Native Deep Learning Explainability (Integrated Gradients & What-If)
To replace slow external perturbation routines (SHAP KernelExplainer and LIME), CardioPrismMVP-1 adopts native gradient-based explainability running directly inside TensorFlow/Keras:
* Integrated Gradients (Primary Attribution): Evaluates path integrals of gradients along a straight path from a clinically neutral baseline $x'$ to the patient input $x$, satisfying completeness and implementation invariance axioms in <50 ms:


$$\text{Attribution}_i(x) = (x_i - x'_i) \times \int_{0}^{1} \frac{\partial F(x' + \alpha (x - x'))}{\partial x_i} \, d\alpha$$


* Interactive Counterfactual "What-If" Analysis: Gradient-assisted optimization identifies minimal realistic parameter adjustments required to transition a patient from High or Moderate Risk to Low Risk, surfaced directly to clinicians through interactive real-time sliders.


Explainability Method
	Inference Latency
	Mathematical Basis
	Suitability for Single-User MVP-1
	Integrated Gradients (Selected Primary)
	< 50 ms
	Axiomatic Path-Integral Gradients
	Deterministic, ~50x faster than SHAP KernelExplainer, zero random variance, native tf.GradientTape execution.
	Input × Gradient
	< 5 ms
	Single Backward Pass ($x \cdot \nabla_x F$)
	Ultra-fast secondary sanity check; slightly susceptible to gradient saturation compared to Integrated Gradients.
	Counterfactual "What-If" (Selected Primary)
	< 30 ms
	Constrained Feature Loss Minimization
	Highly actionable for clinicians; dynamically determines the lowest-effort lifestyle or clinical changes to reduce risk tier.
	SHAP / LIME (Deprecated)
	2,000 – 5,000 ms
	Perturbation Surrogate Sampling
	Decommissioned due to high compute latency, non-deterministic outputs, and reliance on heavy external surrogate libraries.
	8. Success Criteria & Release Gates
Deployment to production environments requires sign-off across four technical release gates:
1. Functional Integrity & Code Cleanliness
* ECG Decoupling: Zero references to wfdb, scipy.signal.butter, ECGSessionCache, or 1D convolution operations in the application bundle.
* Model Accuracy & Calibration: The Deep Residual Tabular Model must clear Stratified 5-Fold Cross Validation with an average AUC-ROC $\ge 0.90$ and a Brier Calibration Score $\le 0.10$.
2. Validation Guardrails & Runtime Safety
* Payload Validation: Strict Pydantic input validation enforcing expected ranges across all eleven attributes; any non-compliant input returns an HTTP 422 Unprocessable Entity error.
* NaN/Infinity Sanitization: 100% of API endpoints must route responses through sanitize_for_json(), ensuring no invalid float serialization reaches the client.
3. Latency & UX Performance Benchmarks
* Inference Latency: Primary prediction endpoint (/predict) latency must remain below $150\text{ ms}$ at the 95th percentile under concurrent load.
* Accessibility & Responsiveness: UI layouts must validate against WCAG 2.1 AA contrast requirements with fluid viewport rendering across desktop and clinical tablets ($768\text{px}$ to $1920\text{px}$).
4. Automated Testing Coverage
* Test Suite Verification: Comprehensive Pytest test suite covering Pydantic schemas, ResMLP inference, Integrated Gradients attributions, CSV/XLSX file parsing, and PDF report generation.
* Code Coverage: Maintain a minimum of $85%$ branch coverage across all backend data transformation and inference orchestration modules.

===== FILE: CardioPrismSaaS MVP-1 — End-to-End Guide.txt =====

﻿CardioPrismSaaS MVP-1 — End-to-End Product, Scope, Data, UI/UX & Release Guide
1. Scope Locks & Workspace Consolidation
* Single-user, local-first workspace (zero multi-tenant RBAC/organizations).
* Complete ECG removal: no WFDB, no 1D-CNN, no Butterworth filter, no Canvas waveform viewer.
* Reference PRD consolidated inside the CardioPrism rio Drive folder.
2. Dataset & Training Strategy
* Primary sources: UCI Heart Disease Dataset (Cleveland, Hungarian, Switzerland, VA Long Beach, Statlog) and Kaggle Heart Failure Prediction Dataset (918 records covering the 11 canonical features).
* Leak-free Stratified 5-Fold CV with preprocessor.pkl, CardioPrism_resmlp.keras, calibration_temp.json, feature_names.json, and training_metrics.json.
3. Explainability, Guardrails & Hygiene
* Native Integrated Gradients via tf.GradientTape (<50ms) and constrained "What-If" counterfactual sliders.
* Strict Pydantic v2 validation (HTTP 422 on out-of-range inputs), sanitize_for_json(), anonymized patient_ref tokens, and non-diagnostic disclaimers on UI and 1-page PDF exports.

===== FILE: CardioPrismSaaS MVP-1 — SDD.txt =====

﻿CardioPrismSaaS MVP-1 — Software Design Document (SDD)
1. Architecture & UML Overview
* Frontend: Vite + React 18 (Material Design 3), 6 screens (Dashboard, New Assessment, Results & Explainability, History & Trends, Care Plan, Model & Settings), tabular numbers.
* Backend: FastAPI + Uvicorn + Pydantic v2 + sanitize_for_json().
* ML Engine: Keras 3 Residual Tabular MLP + Temperature Scaling + Integrated Gradients.
* Storage: PostgreSQL 16 via SQLAlchemy ORM (batch_jobs, assessments, assessment_attributions, counterfactual_scenarios, notifications, audit_logs, assessment_overrides).
2. API & Artifact Contracts
* Endpoints: /api/v1/health, /api/v1/auth/login, /api/v1/auth/change-password, /api/v1/auth/me, /api/v1/assessments/predict, /api/v1/assessments, /api/v1/assessments/{id}, /api/v1/assessments/{id}/notes, /api/v1/assessments/{id}/override, /api/v1/assessments/counterfactual, /api/v1/assessments/counterfactual/minimum, /api/v1/assessments/{id}/counterfactuals, /api/v1/assessments/{id}/pdf, /api/v1/assessments/{id}/fhir, /api/v1/batches/preview, /api/v1/batches, /api/v1/batches/{batch_id}/run, /api/v1/analytics/summary, /api/v1/notifications, /api/v1/notifications/{id}/read, /api/v1/audit-logs, /api/v1/export/csv, /api/v1/export/snapshot, /api/v1/database/reset.
* Required artifacts: CardioPrism_resmlp.keras, preprocessor.pkl, feature_names.json, calibration_temp.json, training_metrics.json.