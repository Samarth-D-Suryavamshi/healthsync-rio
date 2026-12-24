from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str


class AssessmentInput(BaseModel):
    patient_ref: str = Field(..., min_length=1, max_length=64, description="Anonymized Patient Reference ID")
    Age: int = Field(..., ge=1, le=120)
    Sex: Literal["M", "F"]
    ChestPainType: Literal["TA", "ATA", "NAP", "ASY"]
    RestingBP: int = Field(..., ge=50, le=250)
    Cholesterol: int = Field(..., ge=0, le=600)
    FastingBS: int = Field(..., ge=0, le=1)
    RestingECG: Literal["Normal", "ST", "LVH"]
    MaxHR: int = Field(..., ge=60, le=220)
    ExerciseAngina: Literal["Y", "N"]
    Oldpeak: float = Field(..., ge=-2.0, le=10.0)
    ST_Slope: Literal["Up", "Flat", "Down"]

    # Optional SaaS MVP-1 Enrichment Inputs
    Height_cm: Optional[float] = Field(None, ge=50.0, le=250.0)
    Weight_kg: Optional[float] = Field(None, ge=15.0, le=350.0)
    SmokingStatus: Optional[Literal["Never", "Former", "Current"]] = None
    DiabetesStatus: Optional[Literal["None", "Type_1", "Type_2"]] = None
    EncounterType: Optional[
        Literal["Routine Health Maintenance", "Pre-Operative Clearance", "Specialist Follow-Up"]
    ] = None

    @field_validator("patient_ref")
    @classmethod
    def clean_patient_ref(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("patient_ref cannot be blank")
        return cleaned


class CounterfactualRequest(BaseModel):
    baseline: AssessmentInput
    overrides: Dict[str, Any] = Field(default_factory=dict)


class AssessmentNotesUpdate(BaseModel):
    clinician_notes: str = Field(default="", max_length=2000)
    follow_up_actions: List[str] = Field(default_factory=list)


class OverrideRequest(BaseModel):
    reason_code: Literal[
        "Borderline labs",
        "Patient history overrides",
        "Known measurement error",
        "Other",
    ]
    note: str = Field(default="", max_length=1000)


class AttributionItem(BaseModel):
    feature_name: str
    attribution_value: float


class AssessmentResponse(BaseModel):
    id: int
    patient_ref: str
    prediction_probability: float
    risk_tier: str
    data_completeness: float
    clinical_summary: str
    longitudinal_delta: Optional[float] = None
    previous_date: Optional[str] = None
    bmi: Optional[float] = None
    model_version: str
    attributions: List[AttributionItem]
    created_at: str


class NotificationOut(BaseModel):
    id: int
    title: str
    message: str
    severity: str
    is_read: bool
    assessment_id: Optional[int] = None
    created_at: str
