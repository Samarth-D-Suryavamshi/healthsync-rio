from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=6)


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
    follow_up_window: Optional[str] = Field(default=None, max_length=64)
    care_plan: Dict[str, Any] = Field(default_factory=dict)


class OverrideRequest(BaseModel):
    reason_code: Literal[
        "Borderline labs",
        "Patient history overrides",
        "Known measurement error",
        "Other",
    ]
    note: str = Field(default="", max_length=1000)


class CounterfactualSaveRequest(BaseModel):
    modified_features: Dict[str, Any]
    simulated_probability: float = Field(..., ge=0.0, le=1.0)
    simulated_tier: Literal["Low", "Moderate", "High"]
