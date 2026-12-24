import os
import json
import joblib
import numpy as np
import pandas as pd
import tensorflow as tf
from fastapi import FastAPI, HTTPException, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, validator
from typing import List, Optional, Dict, Any
from sqlalchemy import create_engine, Column, Integer, String, Float, ForeignKey, DateTime, Text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session, relationship
import datetime
import io

# --- DATABASE CONFIGURATION ---
DATABASE_URL = "sqlite:////content/healthsync_build/healthsync.db"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# --- SQLALCHEMY MODELS ---
class DBBatchJob(Base):
    __tablename__ = "batch_jobs"
    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String, nullable=False)
    status = Column(String, default="pending")
    total_records = Column(Integer, default=0)
    processed_records = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class DBAssessment(Base):
    __tablename__ = "assessments"
    id = Column(Integer, primary_key=True, index=True)
    patient_ref = Column(String, index=True, nullable=False)
    age = Column(Integer, nullable=False)
    sex = Column(String, nullable=False)
    chest_pain_type = Column(String, nullable=False)
    resting_bp = Column(Integer, nullable=False)
    cholesterol = Column(Integer, nullable=False)
    fasting_bs = Column(Integer, nullable=False)
    resting_ecg = Column(String, nullable=False)
    max_hr = Column(Integer, nullable=False)
    exercise_angina = Column(String, nullable=False)
    oldpeak = Column(Float, nullable=False)
    st_slope = Column(String, nullable=False)
    cholesterol_missing = Column(Integer, default=0)
    prediction_probability = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    batch_id = Column(Integer, ForeignKey("batch_jobs.id"), nullable=True)

    attributions = relationship("DBAssessmentAttribution", back_populates="assessment", cascade="all, delete-orphan")

class DBAssessmentAttribution(Base):
    __tablename__ = "assessment_attributions"
    id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), nullable=False)
    feature_name = Column(String, nullable=False)
    attribution_value = Column(Float, nullable=False)

    assessment = relationship("DBAssessment", back_populates="attributions")

Base.metadata.create_all(bind=engine)

# --- LOAD MACHINE LEARNING ARTIFACTS ---
ARTIFACTS_DIR = "/content/healthsync_build/artifacts"
model_path = os.path.join(ARTIFACTS_DIR, "healthsync_resmlp.keras")
preprocessor_path = os.path.join(ARTIFACTS_DIR, "preprocessor.pkl")
temp_path = os.path.join(ARTIFACTS_DIR, "calibration_temp.json")
features_path = os.path.join(ARTIFACTS_DIR, "feature_names.json")

model = tf.keras.models.load_model(model_path)
preprocessor = joblib.load(preprocessor_path)
with open(temp_path, "r") as f:
    temperature = json.load(f)["temperature"]
with open(features_path, "r") as f:
    feature_names = json.load(f)

# --- HELPER UTILITIES ---
def sanitize_for_json(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: sanitize_for_json(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [sanitize_for_json(v) for v in obj]
    elif isinstance(obj, float):
        if np.isnan(obj) or np.isinf(obj):
            return 0.0
        return obj
    elif isinstance(obj, np.generic):
        return sanitize_for_json(obj.item())
    return obj

# --- PYDANTIC VALIDATION SCHEMAS ---
class AssessmentInput(BaseModel):
    patient_ref: str = Field(..., description="Anonymized Patient Reference ID")
    Age: int = Field(..., ge=0, le=120)
    Sex: str = Field(..., description="M or F")
    ChestPainType: str = Field(..., description="TA, ATA, NAP, ASY")
    RestingBP: int = Field(..., ge=0, le=300)
    Cholesterol: int = Field(..., ge=0, le=1000)
    FastingBS: int = Field(..., ge=0, le=1)
    RestingECG: str = Field(..., description="Normal, ST, LVH")
    MaxHR: int = Field(..., ge=50, le=250)
    ExerciseAngina: str = Field(..., description="Y or N")
    Oldpeak: float = Field(..., ge=-5.0, le=10.0)
    ST_Slope: str = Field(..., description="Up, Flat, Down")

    @validator("Sex")
    def validate_sex(cls, v):
        if v not in ["M", "F"]:
            raise ValueError("Sex must be M or F")
        return v

    @validator("ChestPainType")
    def validate_cp(cls, v):
        if v not in ["TA", "ATA", "NAP", "ASY"]:
            raise ValueError("ChestPainType must be TA, ATA, NAP, or ASY")
        return v

    @validator("RestingECG")
    def validate_ecg(cls, v):
        if v not in ["Normal", "ST", "LVH"]:
            raise ValueError("RestingECG must be Normal, ST, or LVH")
        return v

    @validator("ExerciseAngina")
    def validate_angina(cls, v):
        if v not in ["Y", "N"]:
            raise ValueError("ExerciseAngina must be Y or N")
        return v

    @validator("ST_Slope")
    def validate_slope(cls, v):
        if v not in ["Up", "Flat", "Down"]:
            raise ValueError("ST_Slope must be Up, Flat, or Down")
        return v

# --- FASTAPI APP SETUP ---
app = FastAPI(title="HealthSync SaaS MVP-1", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# --- API ENDPOINTS ---
@app.get("/api/v1/health")
def health_check():
    return {"status": "healthy", "timestamp": datetime.datetime.utcnow().isoformat()}

def calculate_risk_and_attributions(input_dict: dict):
    is_missing = 1 if input_dict["Cholesterol"] == 0 else 0
    eval_dict = input_dict.copy()
    if is_missing:
        eval_dict["Cholesterol"] = 237.0
    eval_dict["cholesterol_missing"] = is_missing

    df_in = pd.DataFrame([eval_dict])
    cols_for_prep = ["Age", "Sex", "ChestPainType", "RestingBP", "Cholesterol", "FastingBS", "RestingECG", "MaxHR", "ExerciseAngina", "Oldpeak", "ST_Slope", "cholesterol_missing"]
    df_in_aligned = df_in[cols_for_prep]

    x_processed = preprocessor.transform(df_in_aligned)
    x_t = tf.convert_to_tensor(x_processed, dtype=tf.float32)

    logits = model(x_t, training=False)
    probability = float(tf.sigmoid(logits / temperature).numpy()[0][0])

    baseline = tf.zeros_like(x_t)
    steps = 10
    interpolated_inputs = [baseline + (float(i) / steps) * (x_t - baseline) for i in range(steps + 1)]

    grads_list = []
    for val in interpolated_inputs:
        with tf.GradientTape() as tape:
            tape.watch(val)
            raw_logits = model(val, training=False)
            prob_val = tf.sigmoid(raw_logits / temperature)
        grads = tape.gradient(prob_val, val)
        grads_list.append(grads)

    mean_grads = tf.reduce_mean(tf.concat(grads_list, axis=0), axis=0)
    attributions = ((x_t - baseline) * mean_grads).numpy()[0]
    attributions_map = {feature_names[i]: float(attributions[i]) for i in range(len(feature_names))}

    return probability, attributions_map, is_missing

@app.post("/api/v1/assessments/predict", status_code=status.HTTP_201_CREATED)
def predict_assessment(data: AssessmentInput, db: Session = Depends(get_db)):
    inp_dict = data.dict()
    adapted = {
        "Age": inp_dict["Age"],
        "Sex": inp_dict["Sex"],
        "ChestPainType": inp_dict["ChestPainType"],
        "RestingBP": inp_dict["RestingBP"],
        "Cholesterol": inp_dict["Cholesterol"],
        "FastingBS": inp_dict["FastingBS"],
        "RestingECG": inp_dict["RestingECG"],
        "MaxHR": inp_dict["MaxHR"],
        "ExerciseAngina": inp_dict["ExerciseAngina"],
        "Oldpeak": inp_dict["Oldpeak"],
        "ST_Slope": inp_dict["ST_Slope"]
    }

    prob, attributions, is_missing = calculate_risk_and_attributions(adapted)

    db_assessment = DBAssessment(
        patient_ref=data.patient_ref,
        age=data.Age,
        sex=data.Sex,
        chest_pain_type=data.ChestPainType,
        resting_bp=data.RestingBP,
        cholesterol=data.Cholesterol,
        fasting_bs=data.FastingBS,
        resting_ecg=data.RestingECG,
        max_hr=data.MaxHR,
        exercise_angina=data.ExerciseAngina,
        oldpeak=data.Oldpeak,
        st_slope=data.ST_Slope,
        cholesterol_missing=is_missing,
        prediction_probability=prob
    )
    db.add(db_assessment)
    db.commit()
    db.refresh(db_assessment)

    for feat, val in attributions.items():
        db_attr = DBAssessmentAttribution(
            assessment_id=db_assessment.id,
            feature_name=feat,
            attribution_value=val
        )
        db.add(db_attr)
    db.commit()

    warnings = []
    if is_missing:
        warnings.append("Cholesterol was missing (0) and imputed with internal clinical dataset median.")

    return sanitize_for_json({
        "assessment_id": db_assessment.id,
        "patient_ref": db_assessment.patient_ref,
        "probability": prob,
        "warnings": warnings,
        "attributions": attributions
    })

@app.get("/api/v1/assessments")
def list_assessments(db: Session = Depends(get_db)):
    assessments = db.query(DBAssessment).all()
    res = []
    for a in assessments:
        res.append({
            "id": a.id,
            "patient_ref": a.patient_ref,
            "age": a.age,
            "sex": a.sex,
            "prediction_probability": a.prediction_probability,
            "created_at": a.created_at.isoformat()
        })
    return sanitize_for_json(res)

@app.get("/api/v1/assessments/{id}")
def get_assessment(id: int, db: Session = Depends(get_db)):
    a = db.query(DBAssessment).filter(DBAssessment.id == id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Assessment not found")
    attrs = {attr.feature_name: attr.attribution_value for attr in a.attributions}
    return sanitize_for_json({
        "id": a.id,
        "patient_ref": a.patient_ref,
        "age": a.age,
        "sex": a.sex,
        "chest_pain_type": a.chest_pain_type,
        "resting_bp": a.resting_bp,
        "cholesterol": a.cholesterol,
        "fasting_bs": a.fasting_bs,
        "resting_ecg": a.resting_ecg,
        "max_hr": a.max_hr,
        "exercise_angina": a.exercise_angina,
        "oldpeak": a.oldpeak,
        "st_slope": a.st_slope,
        "prediction_probability": a.prediction_probability,
        "attributions": attrs,
        "created_at": a.created_at.isoformat()
    })

@app.get("/api/v1/analytics/summary")
def analytics_summary(db: Session = Depends(get_db)):
    assessments = db.query(DBAssessment).all()
    total = len(assessments)
    if total == 0:
        return {"total_assessments": 0, "avg_risk": 0.0, "high_risk_count": 0}

    avg_risk = sum(a.prediction_probability for a in assessments) / total
    high_risk = sum(1 for a in assessments if a.prediction_probability > 0.5)

    return sanitize_for_json({
        "total_assessments": total,
        "avg_risk": avg_risk,
        "high_risk_count": high_risk
    })

@app.get("/api/v1/assessments/{id}/pdf")
def export_pdf(id: int, db: Session = Depends(get_db)):
    a = db.query(DBAssessment).filter(DBAssessment.id == id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Assessment not found")

    prob_pct = "{:.2f}%".format(a.prediction_probability * 100)
    date_str = datetime.datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')
    imp_status = '(Imputed)' if a.cholesterol_missing else ''

    # Built with string concatenation to fully side-step triple-quote nesting parsing bugs
    lines = [
        "==================================================",
        "HEALTHSYNC SAAS CLINICAL REPORT (NON-DIAGNOSTIC ADVISORY)",
        "==================================================",
        "Patient Reference ID: " + str(a.patient_ref),
        "Date generated: " + str(date_str),
        "Assessment ID: " + str(a.id),
        "",
        "CLINICAL INPUT SCHEMA VALUES:",
        "- Age: " + str(a.age),
        "- Sex: " + str(a.sex),
        "- Chest Pain Type: " + str(a.chest_pain_type),
        "- Resting Blood Pressure: " + str(a.resting_bp) + " mmHg",
        "- Cholesterol: " + str(a.cholesterol) + " mg/dL " + str(imp_status),
        "- Fasting Blood Sugar: " + str(a.fasting_bs),
        "- Resting ECG: " + str(a.resting_ecg),
        "- Max Heart Rate: " + str(a.max_hr),
        "- Exercise Induced Angina: " + str(a.exercise_angina),
        "- ST Depression (Oldpeak): " + str(a.oldpeak),
        "- ST Slope: " + str(a.st_slope),
        "",
        "RISK INSIGHT METRICS:",
        "- Predicted probability of Cardiovascular Disease: " + str(prob_pct),
        "- Model Status: Temperature Scaled Calibrated ResMLP",
        "",
        "ADVISORY DISCLAIMER:",
        "This is an automated decision aid output powered by statistical machine learning.",
        "It does NOT constitute official medical diagnosis or professional healthcare advice.",
        "All predictive metrics must be clinically verified.",
        "=================================================="
    ]
    report = "\n".join(lines) + "\n"

    return StreamingResponse(io.BytesIO(report.encode('utf-8')), media_type="text/plain", headers={
        "Content-Disposition": "attachment;filename=HealthSync_Report_" + str(a.patient_ref) + ".txt"
    })
