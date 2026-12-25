from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.core.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class DBBatchJob(Base):
    __tablename__ = "batch_jobs"

    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String(255), nullable=False)
    status = Column(String(50), default="previewed")
    total_records = Column(Integer, default=0)
    valid_records = Column(Integer, default=0)
    processed_records = Column(Integer, default=0)
    payload_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    assessments = relationship("DBAssessment", back_populates="batch_job")


class DBAssessment(Base):
    __tablename__ = "assessments"

    id = Column(Integer, primary_key=True, index=True)
    patient_ref = Column(String(64), index=True, nullable=False)
    age = Column(Integer, nullable=False)
    sex = Column(String(8), nullable=False)
    chest_pain_type = Column(String(16), nullable=False)
    resting_bp = Column(Integer, nullable=False)
    cholesterol = Column(Integer, nullable=False)
    fasting_bs = Column(Integer, nullable=False)
    resting_ecg = Column(String(16), nullable=False)
    max_hr = Column(Integer, nullable=False)
    exercise_angina = Column(String(8), nullable=False)
    oldpeak = Column(Float, nullable=False)
    st_slope = Column(String(16), nullable=False)
    cholesterol_missing = Column(Integer, default=0)

    # SaaS MVP-1 Enrichment fields
    height_cm = Column(Float, nullable=True)
    weight_kg = Column(Float, nullable=True)
    bmi = Column(Float, nullable=True)
    smoking_status = Column(String(32), nullable=True)
    diabetes_status = Column(String(32), nullable=True)
    encounter_type = Column(String(64), nullable=True)

    # Model outputs
    prediction_probability = Column(Float, nullable=False)
    risk_tier = Column(String(32), nullable=False)
    data_completeness = Column(Float, nullable=False, default=100.0)
    clinical_summary = Column(Text, nullable=True)
    clinician_notes = Column(Text, nullable=True)
    follow_up_actions = Column(Text, nullable=True)
    follow_up_window = Column(String(64), nullable=True)
    care_plan_json = Column(Text, nullable=True)
    input_source = Column(String(32), default="Manual")
    created_at = Column(DateTime(timezone=True), default=utcnow)
    batch_id = Column(Integer, ForeignKey("batch_jobs.id"), nullable=True)

    batch_job = relationship("DBBatchJob", back_populates="assessments")
    attributions = relationship(
        "DBAssessmentAttribution", back_populates="assessment", cascade="all, delete-orphan"
    )
    counterfactuals = relationship(
        "DBCounterfactualScenario", back_populates="assessment", cascade="all, delete-orphan"
    )


class DBAssessmentAttribution(Base):
    __tablename__ = "assessment_attributions"

    id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), nullable=False)
    feature_name = Column(String(128), nullable=False)
    attribution_value = Column(Float, nullable=False)

    assessment = relationship("DBAssessment", back_populates="attributions")


class DBCounterfactualScenario(Base):
    __tablename__ = "counterfactual_scenarios"

    id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), nullable=False)
    modified_features_json = Column(Text, nullable=False)
    simulated_probability = Column(Float, nullable=False)
    simulated_tier = Column(String(32), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    assessment = relationship("DBAssessment", back_populates="counterfactuals")


class DBNotification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(128), nullable=False)
    message = Column(Text, nullable=False)
    severity = Column(String(32), default="info")  # info, warning, high_risk, success
    is_read = Column(Boolean, default=False)
    assessment_id = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class DBAssessmentOverride(Base):
    __tablename__ = "assessment_overrides"

    id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), nullable=False)
    reason_code = Column(String(64), nullable=False)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class DBAuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    action = Column(String(64), nullable=False)
    target_ref = Column(String(64), nullable=True)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
