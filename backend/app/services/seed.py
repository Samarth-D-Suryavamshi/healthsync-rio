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

# SEED_VISITS_6MONTH: 22 assessments over the past ~6 months across 5 individual
# patients (plus 1 single-visit patient), designed to populate longitudinal
# line/sparkline charts out of the box. All values stay inside training-cohort
# bounds so OOD badges stay quiet; HS-SEED-103 includes a Cholesterol=0 visit to
# exercise the missing-data (imputation) diff path.
SEED_VISITS_6MONTH = [
    # HS-SEED-101 (M, 54): improving trajectory High -> Moderate -> Low over 5 visits
    (-170, {
        "patient_ref": "HS-SEED-101", "Age": 54, "Sex": "M", "ChestPainType": "ASY",
        "RestingBP": 150, "Cholesterol": 260, "FastingBS": 1, "RestingECG": "ST",
        "MaxHR": 120, "ExerciseAngina": "Y", "Oldpeak": 2.5, "ST_Slope": "Flat",
        "Height_cm": 176, "Weight_kg": 89, "SmokingStatus": "Former",
        "DiabetesStatus": "Type_2", "EncounterType": "Specialist Follow-Up",
    }),
    (-110, {
        "patient_ref": "HS-SEED-101", "Age": 54, "Sex": "M", "ChestPainType": "ASY",
        "RestingBP": 140, "Cholesterol": 230, "FastingBS": 1, "RestingECG": "ST",
        "MaxHR": 130, "ExerciseAngina": "Y", "Oldpeak": 1.5, "ST_Slope": "Flat",
        "Height_cm": 176, "Weight_kg": 86, "SmokingStatus": "Former",
        "DiabetesStatus": "Type_2", "EncounterType": "Specialist Follow-Up",
    }),
    (-50, {
        "patient_ref": "HS-SEED-101", "Age": 54, "Sex": "M", "ChestPainType": "ATA",
        "RestingBP": 130, "Cholesterol": 210, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 140, "ExerciseAngina": "N", "Oldpeak": 0.8, "ST_Slope": "Up",
        "Height_cm": 176, "Weight_kg": 82, "SmokingStatus": "Former",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    (-10, {
        "patient_ref": "HS-SEED-101", "Age": 54, "Sex": "M", "ChestPainType": "ATA",
        "RestingBP": 125, "Cholesterol": 200, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 150, "ExerciseAngina": "N", "Oldpeak": 0.4, "ST_Slope": "Up",
        "Height_cm": 176, "Weight_kg": 80, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    (0, {
        "patient_ref": "HS-SEED-101", "Age": 54, "Sex": "M", "ChestPainType": "ATA",
        "RestingBP": 122, "Cholesterol": 190, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 155, "ExerciseAngina": "N", "Oldpeak": 0.2, "ST_Slope": "Up",
        "Height_cm": 176, "Weight_kg": 78, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    # HS-SEED-102 (F, 62): Moderate -> High stable over 4 visits
    (-160, {
        "patient_ref": "HS-SEED-102", "Age": 62, "Sex": "F", "ChestPainType": "NAP",
        "RestingBP": 140, "Cholesterol": 220, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 130, "ExerciseAngina": "N", "Oldpeak": 1.0, "ST_Slope": "Up",
        "Height_cm": 162, "Weight_kg": 70, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    (-90, {
        "patient_ref": "HS-SEED-102", "Age": 62, "Sex": "F", "ChestPainType": "NAP",
        "RestingBP": 148, "Cholesterol": 250, "FastingBS": 0, "RestingECG": "ST",
        "MaxHR": 120, "ExerciseAngina": "Y", "Oldpeak": 1.8, "ST_Slope": "Flat",
        "Height_cm": 162, "Weight_kg": 72, "SmokingStatus": "Former",
        "DiabetesStatus": "Type_2", "EncounterType": "Specialist Follow-Up",
    }),
    (-30, {
        "patient_ref": "HS-SEED-102", "Age": 62, "Sex": "F", "ChestPainType": "ASY",
        "RestingBP": 152, "Cholesterol": 265, "FastingBS": 1, "RestingECG": "LVH",
        "MaxHR": 115, "ExerciseAngina": "Y", "Oldpeak": 2.2, "ST_Slope": "Flat",
        "Height_cm": 162, "Weight_kg": 74, "SmokingStatus": "Current",
        "DiabetesStatus": "Type_2", "EncounterType": "Pre-Operative Clearance",
    }),
    (0, {
        "patient_ref": "HS-SEED-102", "Age": 62, "Sex": "F", "ChestPainType": "ASY",
        "RestingBP": 150, "Cholesterol": 258, "FastingBS": 1, "RestingECG": "LVH",
        "MaxHR": 118, "ExerciseAngina": "Y", "Oldpeak": 2.0, "ST_Slope": "Flat",
        "Height_cm": 162, "Weight_kg": 73, "SmokingStatus": "Current",
        "DiabetesStatus": "Type_2", "EncounterType": "Specialist Follow-Up",
    }),
    # HS-SEED-103 (M, 48): includes a Cholesterol=0 imputation artifact visit
    (-150, {
        "patient_ref": "HS-SEED-103", "Age": 48, "Sex": "M", "ChestPainType": "ATA",
        "RestingBP": 130, "Cholesterol": 0, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 145, "ExerciseAngina": "N", "Oldpeak": 0.5, "ST_Slope": "Up",
        "Height_cm": 175, "Weight_kg": 80, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    (-80, {
        "patient_ref": "HS-SEED-103", "Age": 48, "Sex": "M", "ChestPainType": "ATA",
        "RestingBP": 132, "Cholesterol": 240, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 148, "ExerciseAngina": "N", "Oldpeak": 0.4, "ST_Slope": "Up",
        "Height_cm": 175, "Weight_kg": 79, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    (-20, {
        "patient_ref": "HS-SEED-103", "Age": 48, "Sex": "M", "ChestPainType": "ATA",
        "RestingBP": 128, "Cholesterol": 230, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 150, "ExerciseAngina": "N", "Oldpeak": 0.3, "ST_Slope": "Up",
        "Height_cm": 175, "Weight_kg": 78, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    (0, {
        "patient_ref": "HS-SEED-103", "Age": 48, "Sex": "M", "ChestPainType": "ATA",
        "RestingBP": 126, "Cholesterol": 220, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 152, "ExerciseAngina": "N", "Oldpeak": 0.2, "ST_Slope": "Up",
        "Height_cm": 175, "Weight_kg": 77, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    # HS-SEED-104 (F, 59): Low stable over 4 visits
    (-140, {
        "patient_ref": "HS-SEED-104", "Age": 59, "Sex": "F", "ChestPainType": "ATA",
        "RestingBP": 120, "Cholesterol": 190, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 155, "ExerciseAngina": "N", "Oldpeak": 0.2, "ST_Slope": "Up",
        "Height_cm": 165, "Weight_kg": 62, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    (-70, {
        "patient_ref": "HS-SEED-104", "Age": 59, "Sex": "F", "ChestPainType": "ATA",
        "RestingBP": 118, "Cholesterol": 185, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 158, "ExerciseAngina": "N", "Oldpeak": 0.1, "ST_Slope": "Up",
        "Height_cm": 165, "Weight_kg": 61, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    (-15, {
        "patient_ref": "HS-SEED-104", "Age": 59, "Sex": "F", "ChestPainType": "ATA",
        "RestingBP": 120, "Cholesterol": 188, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 156, "ExerciseAngina": "N", "Oldpeak": 0.2, "ST_Slope": "Up",
        "Height_cm": 165, "Weight_kg": 62, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    (0, {
        "patient_ref": "HS-SEED-104", "Age": 59, "Sex": "F", "ChestPainType": "ATA",
        "RestingBP": 119, "Cholesterol": 186, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 157, "ExerciseAngina": "N", "Oldpeak": 0.1, "ST_Slope": "Up",
        "Height_cm": 165, "Weight_kg": 61, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
    # HS-SEED-105 (M, 67): High stable with follow-up actions over 4 visits
    (-130, {
        "patient_ref": "HS-SEED-105", "Age": 67, "Sex": "M", "ChestPainType": "ASY",
        "RestingBP": 165, "Cholesterol": 290, "FastingBS": 1, "RestingECG": "LVH",
        "MaxHR": 105, "ExerciseAngina": "Y", "Oldpeak": 3.0, "ST_Slope": "Down",
        "Height_cm": 172, "Weight_kg": 90, "SmokingStatus": "Current",
        "DiabetesStatus": "Type_2", "EncounterType": "Pre-Operative Clearance",
    }),
    (-60, {
        "patient_ref": "HS-SEED-105", "Age": 67, "Sex": "M", "ChestPainType": "ASY",
        "RestingBP": 168, "Cholesterol": 295, "FastingBS": 1, "RestingECG": "LVH",
        "MaxHR": 102, "ExerciseAngina": "Y", "Oldpeak": 2.8, "ST_Slope": "Down",
        "Height_cm": 172, "Weight_kg": 91, "SmokingStatus": "Current",
        "DiabetesStatus": "Type_2", "EncounterType": "Specialist Follow-Up",
    }),
    (-10, {
        "patient_ref": "HS-SEED-105", "Age": 67, "Sex": "M", "ChestPainType": "ASY",
        "RestingBP": 166, "Cholesterol": 292, "FastingBS": 1, "RestingECG": "LVH",
        "MaxHR": 104, "ExerciseAngina": "Y", "Oldpeak": 2.9, "ST_Slope": "Down",
        "Height_cm": 172, "Weight_kg": 90, "SmokingStatus": "Current",
        "DiabetesStatus": "Type_2", "EncounterType": "Specialist Follow-Up",
    }),
    (0, {
        "patient_ref": "HS-SEED-105", "Age": 67, "Sex": "M", "ChestPainType": "ASY",
        "RestingBP": 167, "Cholesterol": 294, "FastingBS": 1, "RestingECG": "LVH",
        "MaxHR": 103, "ExerciseAngina": "Y", "Oldpeak": 2.8, "ST_Slope": "Down",
        "Height_cm": 172, "Weight_kg": 91, "SmokingStatus": "Current",
        "DiabetesStatus": "Type_2", "EncounterType": "Specialist Follow-Up",
    }),
    # HS-SEED-106 (F, 45): single additional visit to reach 22 total
    (0, {
        "patient_ref": "HS-SEED-106", "Age": 45, "Sex": "F", "ChestPainType": "ATA",
        "RestingBP": 122, "Cholesterol": 200, "FastingBS": 0, "RestingECG": "Normal",
        "MaxHR": 150, "ExerciseAngina": "N", "Oldpeak": 0.4, "ST_Slope": "Up",
        "Height_cm": 160, "Weight_kg": 58, "SmokingStatus": "Never",
        "DiabetesStatus": "None", "EncounterType": "Routine Health Maintenance",
    }),
]


def _build_6month_timeseries() -> list:
    """Generate 26-visit (>6 months) longitudinal trajectories for HS-SEED-101 and HS-SEED-103."""
    visits = []
    # HS-SEED-101 (M, 54): 26 weekly/bi-weekly visits over 185 days (High -> Moderate -> Low)
    for i in range(26):
        day = -185 + round((i / 25.0) * 185)
        t = i / 25.0
        bp = int(round(164 - 38 * t + (2 if i % 3 == 0 else -1)))
        chol = int(round(290 - 95 * t))
        hr = int(round(118 + 46 * t))
        oldpeak = round(max(0.0, 2.4 - 2.2 * t), 1)
        slope = "Down" if t < 0.25 else ("Flat" if t < 0.65 else "Up")
        ex_angina = "Y" if t < 0.45 else "N"
        fbs = 1 if t < 0.35 else 0
        visits.append(
            (
                day,
                {
                    "patient_ref": "HS-SEED-101",
                    "Age": 54,
                    "Sex": "M",
                    "ChestPainType": "NAP",
                    "RestingBP": bp,
                    "Cholesterol": chol,
                    "FastingBS": fbs,
                    "RestingECG": "ST" if t < 0.6 else "Normal",
                    "MaxHR": hr,
                    "ExerciseAngina": ex_angina,
                    "Oldpeak": oldpeak,
                    "ST_Slope": slope,
                    "Height_cm": 175,
                    "Weight_kg": round(90 - 7 * t, 1),
                    "SmokingStatus": "Former",
                    "DiabetesStatus": "Type_2",
                    "EncounterType": "Specialist Follow-Up" if t < 0.7 else "Routine Health Maintenance",
                },
            )
        )

    # HS-SEED-103 (M, 48): 26 visits over 185 days with Cholesterol=0 imputation artifacts early on
    for i in range(26):
        day = -185 + round((i / 25.0) * 185)
        t = i / 25.0
        chol = 0 if i in (2, 7, 13) else int(round(252 - 34 * t))
        bp = int(round(148 - 18 * t + (3 if i % 4 == 0 else 0)))
        hr = int(round(134 + 22 * t))
        oldpeak = round(max(0.1, 1.8 - 1.2 * t), 1)
        visits.append(
            (
                day,
                {
                    "patient_ref": "HS-SEED-103",
                    "Age": 48,
                    "Sex": "M",
                    "ChestPainType": "ATA" if t > 0.5 else "ASY",
                    "RestingBP": bp,
                    "Cholesterol": chol,
                    "FastingBS": 0,
                    "RestingECG": "Normal",
                    "MaxHR": hr,
                    "ExerciseAngina": "N" if t > 0.4 else "Y",
                    "Oldpeak": oldpeak,
                    "ST_Slope": "Flat" if t < 0.5 else "Up",
                    "Height_cm": 178,
                    "Weight_kg": round(84 - 4 * t, 1),
                    "SmokingStatus": "Never",
                    "DiabetesStatus": "None",
                    "EncounterType": "Routine Health Maintenance",
                },
            )
        )
    return visits


def seed_initial_data(db: Session) -> None:
    """Seed multi-visit 6-month longitudinal assessments when the database is empty."""
    if db.query(DBAssessment).count() > 0:
        return
    now = datetime.now(timezone.utc)
    # Replace earlier short HS-SEED-101/103 entries with 26-visit 6-month timeseries
    base_extra = [
        item for item in SEED_VISITS_6MONTH
        if item[1]["patient_ref"] not in {"HS-SEED-101", "HS-SEED-103"}
    ]
    all_visits = list(DEMO_VISITS) + _build_6month_timeseries() + base_extra
    for day_offset, record in all_visits:
        res = _persist_assessment(db, AssessmentInput(**record), input_source="Seed", commit=False)
        row = db.query(DBAssessment).filter(DBAssessment.id == res["id"]).first()
        if row and day_offset != 0:
            row.created_at = now + timedelta(days=day_offset)
    db.commit()
