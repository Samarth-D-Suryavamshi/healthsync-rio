from sqlalchemy.orm import Session

from app.api.v1.router import _persist_assessment
from app.models.assessment import DBAssessment
from app.schemas.assessment import AssessmentInput

DEMO_PATIENTS = [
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
        "EncounterType": "Routine Health Maintenance",
    },
    {
        "patient_ref": "HS-DEMO-102",
        "Age": 53,
        "Sex": "M",
        "ChestPainType": "NAP",
        "RestingBP": 136,
        "Cholesterol": 242,
        "FastingBS": 0,
        "RestingECG": "ST",
        "MaxHR": 144,
        "ExerciseAngina": "N",
        "Oldpeak": 1.2,
        "ST_Slope": "Flat",
        "EncounterType": "Specialist Follow-Up",
    },
    {
        "patient_ref": "HS-DEMO-103",
        "Age": 64,
        "Sex": "M",
        "ChestPainType": "ASY",
        "RestingBP": 162,
        "Cholesterol": 305,
        "FastingBS": 1,
        "RestingECG": "LVH",
        "MaxHR": 110,
        "ExerciseAngina": "Y",
        "Oldpeak": 2.9,
        "ST_Slope": "Down",
        "EncounterType": "Pre-Operative Clearance",
    },
]


def seed_initial_data(db: Session) -> None:
    """Seed demo assessments once when the database is empty."""
    if db.query(DBAssessment).count() > 0:
        return
    for record in DEMO_PATIENTS:
        _persist_assessment(db, AssessmentInput(**record), input_source="Seed")
