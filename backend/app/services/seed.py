from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.api.v1.router import _persist_assessment
from app.models.assessment import DBAssessment
from app.schemas.assessment import AssessmentInput

DEMO_VISITS = [
    (
        -14,
        {
            "patient_ref": "HS-DEMO-101",
            "Age": 36,
            "Sex": "F",
            "ChestPainType": "ATA",
            "RestingBP": 114,
            "Cholesterol": 188,
            "FastingBS": 0,
            "RestingECG": "Normal",
            "MaxHR": 174,
            "ExerciseAngina": "N",
            "Oldpeak": 0.0,
            "ST_Slope": "Up",
            "Height_cm": 166,
            "Weight_kg": 61,
            "SmokingStatus": "Never",
            "DiabetesStatus": "None",
            "EncounterType": "Routine Health Maintenance",
        },
    ),
    # Multi-visit longitudinal trajectory for HS-DEMO-102 (High -> Moderate -> Low/Moderate improvement)
    (
        -28,
        {
            "patient_ref": "HS-DEMO-102",
            "Age": 53,
            "Sex": "M",
            "ChestPainType": "NAP",
            "RestingBP": 154,
            "Cholesterol": 286,
            "FastingBS": 1,
            "RestingECG": "ST",
            "MaxHR": 124,
            "ExerciseAngina": "Y",
            "Oldpeak": 2.1,
            "ST_Slope": "Flat",
            "Height_cm": 176,
            "Weight_kg": 89,
            "SmokingStatus": "Former",
            "DiabetesStatus": "Type_2",
            "EncounterType": "Specialist Follow-Up",
        },
    ),
    (
        -14,
        {
            "patient_ref": "HS-DEMO-102",
            "Age": 53,
            "Sex": "M",
            "ChestPainType": "NAP",
            "RestingBP": 140,
            "Cholesterol": 248,
            "FastingBS": 0,
            "RestingECG": "ST",
            "MaxHR": 140,
            "ExerciseAngina": "N",
            "Oldpeak": 1.4,
            "ST_Slope": "Flat",
            "Height_cm": 176,
            "Weight_kg": 86,
            "SmokingStatus": "Former",
            "DiabetesStatus": "Type_2",
            "EncounterType": "Specialist Follow-Up",
        },
    ),
    (
        0,
        {
            "patient_ref": "HS-DEMO-102",
            "Age": 53,
            "Sex": "M",
            "ChestPainType": "NAP",
            "RestingBP": 124,
            "Cholesterol": 205,
            "FastingBS": 0,
            "RestingECG": "Normal",
            "MaxHR": 158,
            "ExerciseAngina": "N",
            "Oldpeak": 0.4,
            "ST_Slope": "Up",
            "Height_cm": 176,
            "Weight_kg": 82,
            "SmokingStatus": "Former",
            "DiabetesStatus": "Type_2",
            "EncounterType": "Routine Health Maintenance",
        },
    ),
    # 2-visit trajectory for HS-DEMO-103 demonstrating missing-cholesterol artifact -> measured follow-up
    (
        -10,
        {
            "patient_ref": "HS-DEMO-103",
            "Age": 64,
            "Sex": "M",
            "ChestPainType": "ASY",
            "RestingBP": 168,
            "Cholesterol": 0,
            "FastingBS": 1,
            "RestingECG": "LVH",
            "MaxHR": 106,
            "ExerciseAngina": "Y",
            "Oldpeak": 3.0,
            "ST_Slope": "Down",
            "Height_cm": 172,
            "Weight_kg": 90,
            "SmokingStatus": "Current",
            "DiabetesStatus": "Type_2",
            "EncounterType": "Pre-Operative Clearance",
        },
    ),
    (
        0,
        {
            "patient_ref": "HS-DEMO-103",
            "Age": 64,
            "Sex": "M",
            "ChestPainType": "ASY",
            "RestingBP": 158,
            "Cholesterol": 295,
            "FastingBS": 1,
            "RestingECG": "LVH",
            "MaxHR": 114,
            "ExerciseAngina": "Y",
            "Oldpeak": 2.6,
            "ST_Slope": "Down",
            "Height_cm": 172,
            "Weight_kg": 88,
            "SmokingStatus": "Current",
            "DiabetesStatus": "Type_2",
            "EncounterType": "Specialist Follow-Up",
        },
    ),
]


def seed_initial_data(db: Session) -> None:
    """Seed multi-visit demo assessments automatically when the database is empty."""
    if db.query(DBAssessment).count() > 0:
        return
    now = datetime.now(timezone.utc)
    for day_offset, record in DEMO_VISITS:
        res = _persist_assessment(db, AssessmentInput(**record), input_source="Seed")
        row = db.query(DBAssessment).filter(DBAssessment.id == res["id"]).first()
        if row and day_offset != 0:
            row.created_at = now + timedelta(days=day_offset)
            db.commit()
