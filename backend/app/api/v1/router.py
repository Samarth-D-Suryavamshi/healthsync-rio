import csv
import io
import json
from pathlib import Path
import statistics
from typing import List, Optional
import zipfile
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
import pandas as pd
from pydantic import ValidationError
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import create_access_token, get_current_user, verify_credentials
from app.models.assessment import (
    DBAssessment,
    DBAssessmentAttribution,
    DBAssessmentOverride,
    DBAuditLog,
    DBBatchJob,
    DBCounterfactualScenario,
    DBNotification,
)
from app.schemas.assessment import (
    AssessmentInput,
    AssessmentNotesUpdate,
    CounterfactualRequest,
    CounterfactualSaveRequest,
    ChangePasswordRequest,
    LoginRequest,
    OverrideRequest,
    TokenResponse,
)
from app.services.ml_engine import (
    classify_risk_tier,
    compute_bmi,
    compute_data_completeness,
    ml_engine,
    sanitize_for_json,
)
from app.services.pdf_service import generate_assessment_pdf

router = APIRouter()


@router.post("/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest):
    if not verify_credentials(payload.username, payload.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid clinician credentials",
        )
    token = create_access_token(payload.username)
    return TokenResponse(access_token=token, username=payload.username)


@router.post("/auth/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: str = Depends(get_current_user),
):
    if not verify_credentials(current_user, payload.current_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect",
        )
    settings.AUTH_PASSWORD = payload.new_password
    return {"status": "password_updated"}


@router.get("/auth/me")
def auth_me(current_user: str = Depends(get_current_user)):
    return {"username": current_user, "role": "single_user_clinician"}


@router.get("/health")
def health_check():
    return sanitize_for_json(
        {
            "status": "healthy" if ml_engine.loaded else "degraded",
            "model_loaded": ml_engine.loaded,
            "model_version": settings.APP_VERSION,
            "temperature": ml_engine.temperature,
            "features_count": len(ml_engine.feature_names),
            "training_metrics": ml_engine.training_metrics,
        }
    )


COLUMN_ALIASES = {
    "patient_ref": "patient_ref",
    "patientref": "patient_ref",
    "age": "Age",
    "sex": "Sex",
    "chestpaintype": "ChestPainType",
    "chest_pain_type": "ChestPainType",
    "restingbp": "RestingBP",
    "resting_bp": "RestingBP",
    "cholesterol": "Cholesterol",
    "fastingbs": "FastingBS",
    "fasting_bs": "FastingBS",
    "restingecg": "RestingECG",
    "resting_ecg": "RestingECG",
    "maxhr": "MaxHR",
    "max_hr": "MaxHR",
    "exerciseangina": "ExerciseAngina",
    "exercise_angina": "ExerciseAngina",
    "oldpeak": "Oldpeak",
    "st_slope": "ST_Slope",
    "stslope": "ST_Slope",
}


def _record_from_db(r: DBAssessment) -> dict:
    return {
        "patient_ref": r.patient_ref,
        "Age": r.age,
        "Sex": r.sex,
        "ChestPainType": r.chest_pain_type,
        "RestingBP": r.resting_bp,
        "Cholesterol": r.cholesterol,
        "FastingBS": r.fasting_bs,
        "RestingECG": r.resting_ecg,
        "MaxHR": r.max_hr,
        "ExerciseAngina": r.exercise_angina,
        "Oldpeak": r.oldpeak,
        "ST_Slope": r.st_slope,
    }


def _persist_assessment(
    db: Session,
    payload: AssessmentInput,
    input_source: str = "Manual",
    batch_id: Optional[int] = None,
    commit: bool = True,
) -> dict:
    record_dict = payload.model_dump()
    prob, attributions = ml_engine.predict_and_explain(record_dict)
    tier = classify_risk_tier(prob)
    completeness = compute_data_completeness(record_dict)
    summary = ml_engine.generate_clinical_summary(prob, tier, attributions)
    bmi = compute_bmi(payload.Height_cm, payload.Weight_kg)
    ood_flags = ml_engine.compute_ood_flags(record_dict)
    band = ml_engine.compute_sensitivity_band(record_dict, prob)

    prev = (
        db.query(DBAssessment)
        .filter(DBAssessment.patient_ref == payload.patient_ref)
        .order_by(desc(DBAssessment.created_at))
        .first()
    )
    delta = round((prob - prev.prediction_probability) * 100.0, 2) if prev else None
    prev_date = prev.created_at.strftime("%Y-%m-%d") if prev else None
    longitudinal_diff = (
        ml_engine.compute_longitudinal_diff(record_dict, _record_from_db(prev)) if prev else None
    )

    db_assessment = DBAssessment(
        patient_ref=payload.patient_ref,
        age=payload.Age,
        sex=payload.Sex,
        chest_pain_type=payload.ChestPainType,
        resting_bp=payload.RestingBP,
        cholesterol=payload.Cholesterol,
        fasting_bs=payload.FastingBS,
        resting_ecg=payload.RestingECG,
        max_hr=payload.MaxHR,
        exercise_angina=payload.ExerciseAngina,
        oldpeak=payload.Oldpeak,
        st_slope=payload.ST_Slope,
        cholesterol_missing=1 if payload.Cholesterol == 0 else 0,
        height_cm=payload.Height_cm,
        weight_kg=payload.Weight_kg,
        bmi=bmi,
        smoking_status=payload.SmokingStatus,
        diabetes_status=payload.DiabetesStatus,
        encounter_type=payload.EncounterType,
        prediction_probability=prob,
        risk_tier=tier,
        data_completeness=completeness,
        clinical_summary=summary,
        input_source=input_source,
        batch_id=batch_id,
    )
    db.add(db_assessment)
    db.flush()

    for attr in attributions:
        db.add(
            DBAssessmentAttribution(
                assessment_id=db_assessment.id,
                feature_name=attr["feature_name"],
                attribution_value=attr["attribution_value"],
            )
        )

    if tier == "High":
        db.add(
            DBNotification(
                title=f"High-Risk Alert: {payload.patient_ref}",
                message=f"Calibrated CVD risk {prob * 100:.1f}% exceeds 65% threshold.",
                severity="high_risk",
                assessment_id=db_assessment.id,
            )
        )

    if commit:
        db.commit()
        db.refresh(db_assessment)
    else:
        db.flush()

    return sanitize_for_json(
        {
            "id": db_assessment.id,
            "patient_ref": db_assessment.patient_ref,
            "prediction_probability": round(prob, 4),
            "sensitivity_band": band,
            "ood_flags": ood_flags,
            "risk_tier": tier,
            "data_completeness": completeness,
            "clinical_summary": summary,
            "longitudinal_delta": delta,
            "previous_date": prev_date,
            "longitudinal_diff": longitudinal_diff,
            "bmi": bmi,
            "cholesterol": payload.Cholesterol,
            "age": payload.Age,
            "sex": payload.Sex,
            "resting_bp": payload.RestingBP,
            "max_hr": payload.MaxHR,
            "oldpeak": payload.Oldpeak,
            "st_slope": payload.ST_Slope,
            "chest_pain_type": payload.ChestPainType,
            "needs_review": bool(tier == "High" or ood_flags or payload.Cholesterol == 0),
            "model_version": settings.APP_VERSION,
            "attributions": attributions,
            "created_at": db_assessment.created_at.isoformat() if db_assessment.created_at else "",
        }
    )


@router.post("/assessments/predict", status_code=status.HTTP_201_CREATED)
def predict_assessment(
    payload: AssessmentInput,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    return _persist_assessment(db, payload, input_source="Manual")


@router.post("/assessments/counterfactual")
def counterfactual_simulation(
    payload: CounterfactualRequest,
    _: str = Depends(get_current_user),
):
    result = ml_engine.simulate_counterfactual(payload.baseline.model_dump(), payload.overrides)
    return sanitize_for_json(result)


@router.post("/assessments/counterfactual/minimum")
def minimum_counterfactual(
    payload: AssessmentInput,
    _: str = Depends(get_current_user),
):
    return sanitize_for_json(ml_engine.find_minimum_counterfactual(payload.model_dump()))


@router.post("/assessments/{assessment_id}/counterfactuals", status_code=status.HTTP_201_CREATED)
def save_counterfactual_scenario(
    assessment_id: int,
    payload: CounterfactualSaveRequest,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    r = db.query(DBAssessment).filter(DBAssessment.id == assessment_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Assessment not found")
    sc = DBCounterfactualScenario(
        assessment_id=r.id,
        modified_features_json=json.dumps(payload.modified_features),
        simulated_probability=payload.simulated_probability,
        simulated_tier=payload.simulated_tier,
    )
    db.add(sc)
    db.add(
        DBAuditLog(
            action="SCENARIO_SAVED",
            target_ref=r.patient_ref,
            details=f"Simulated {payload.simulated_probability * 100:.1f}% ({payload.simulated_tier})",
        )
    )
    db.commit()
    db.refresh(sc)
    return {"id": sc.id, "simulated_probability": sc.simulated_probability, "simulated_tier": sc.simulated_tier}


@router.post("/assessments/{assessment_id}/override")
def flag_disagree_override(
    assessment_id: int,
    payload: OverrideRequest,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    r = db.query(DBAssessment).filter(DBAssessment.id == assessment_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Assessment not found")
    ov = DBAssessmentOverride(
        assessment_id=r.id,
        reason_code=payload.reason_code,
        note=payload.note,
    )
    db.add(ov)
    db.add(DBAuditLog(action="OVERRIDE_FLAGGED", target_ref=r.patient_ref, details=f"{payload.reason_code}: {payload.note}"))
    db.commit()
    return {"status": "recorded", "reason_code": payload.reason_code}


@router.get("/audit-logs")
def list_audit_logs(
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    rows = db.query(DBAuditLog).order_by(desc(DBAuditLog.created_at)).limit(50).all()
    return [
        {
            "id": x.id,
            "action": x.action,
            "target_ref": x.target_ref,
            "details": x.details,
            "created_at": x.created_at.isoformat(),
        }
        for x in rows
    ]


@router.get("/export/snapshot")
def export_snapshot_zip(
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        artifacts_dir = Path(settings.ARTIFACTS_DIR)
        for fname in ["training_metrics.json", "calibration_temp.json", "feature_names.json"]:
            p = artifacts_dir / fname
            if p.exists():
                zf.write(p, arcname=f"model_card/{fname}")

        rows = db.query(DBAssessment).order_by(desc(DBAssessment.created_at)).all()
        csv_buf = io.StringIO()
        writer = csv.writer(csv_buf)
        writer.writerow(["id", "patient_ref", "age", "sex", "resting_bp", "cholesterol", "max_hr", "oldpeak", "risk_probability", "risk_tier", "created_at"])
        for r in rows:
            writer.writerow([r.id, r.patient_ref, r.age, r.sex, r.resting_bp, r.cholesterol, r.max_hr, r.oldpeak, round(r.prediction_probability, 4), r.risk_tier, r.created_at.isoformat()])
        zf.writestr("assessments_export.csv", csv_buf.getvalue())

        audit_rows = db.query(DBAuditLog).order_by(desc(DBAuditLog.created_at)).all()
        audit_buf = io.StringIO()
        aw = csv.writer(audit_buf)
        aw.writerow(["id", "action", "target_ref", "details", "created_at"])
        for a in audit_rows:
            aw.writerow([a.id, a.action, a.target_ref, a.details, a.created_at.isoformat()])
        zf.writestr("audit_logs.csv", audit_buf.getvalue())

        ov_rows = db.query(DBAssessmentOverride).order_by(desc(DBAssessmentOverride.created_at)).all()
        ov_buf = io.StringIO()
        ow = csv.writer(ov_buf)
        ow.writerow(["id", "assessment_id", "reason_code", "note", "created_at"])
        for o in ov_rows:
            ow.writerow([o.id, o.assessment_id, o.reason_code, o.note, o.created_at.isoformat()])
        zf.writestr("overrides.csv", ov_buf.getvalue())

    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": "attachment; filename=healthsync_snapshot_bundle.zip"},
    )


@router.post("/database/reset")
def reset_database(
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    db.query(DBAssessmentOverride).delete()
    db.query(DBCounterfactualScenario).delete()
    db.query(DBAssessmentAttribution).delete()
    db.query(DBAssessment).delete()
    db.query(DBBatchJob).delete()
    db.query(DBNotification).delete()
    db.add(DBAuditLog(action="DATABASE_CLEARED", target_ref="SYSTEM", details="Local assessment records cleared"))
    db.commit()
    return {"status": "cleared"}


@router.get("/assessments")
def list_assessments(
    patient_ref: Optional[str] = None,
    risk_tier: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    query = db.query(DBAssessment).order_by(desc(DBAssessment.created_at))
    if patient_ref:
        query = query.filter(DBAssessment.patient_ref.ilike(f"%{patient_ref}%"))
    if risk_tier:
        query = query.filter(DBAssessment.risk_tier == risk_tier)
    rows = query.limit(limit).all()
    flagged_ids = {o.assessment_id for o in db.query(DBAssessmentOverride.assessment_id).all()}
    return sanitize_for_json(
        [
            {
                "id": r.id,
                "patient_ref": r.patient_ref,
                "age": r.age,
                "sex": r.sex,
                "prediction_probability": round(r.prediction_probability, 4),
                "risk_tier": r.risk_tier,
                "data_completeness": r.data_completeness,
                "input_source": r.input_source,
                "is_flagged": r.id in flagged_ids,
                "cholesterol_missing": r.cholesterol_missing,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    )


@router.get("/assessments/{assessment_id}")
def get_assessment(
    assessment_id: int,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    r = db.query(DBAssessment).filter(DBAssessment.id == assessment_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Assessment not found")
    history = (
        db.query(DBAssessment)
        .filter(DBAssessment.patient_ref == r.patient_ref)
        .order_by(DBAssessment.created_at)
        .all()
    )
    record_dict = _record_from_db(r)
    prev = next((h for h in reversed(history) if h.id != r.id and h.created_at <= r.created_at), None)
    longitudinal_delta = round((r.prediction_probability - prev.prediction_probability) * 100.0, 2) if prev else None
    longitudinal_diff = ml_engine.compute_longitudinal_diff(record_dict, _record_from_db(prev)) if prev else None
    overrides = (
        db.query(DBAssessmentOverride)
        .filter(DBAssessmentOverride.assessment_id == r.id)
        .order_by(desc(DBAssessmentOverride.created_at))
        .all()
    )
    return sanitize_for_json(
        {
            "id": r.id,
            "patient_ref": r.patient_ref,
            "age": r.age,
            "sex": r.sex,
            "chest_pain_type": r.chest_pain_type,
            "resting_bp": r.resting_bp,
            "cholesterol": r.cholesterol,
            "fasting_bs": r.fasting_bs,
            "resting_ecg": r.resting_ecg,
            "max_hr": r.max_hr,
            "exercise_angina": r.exercise_angina,
            "oldpeak": r.oldpeak,
            "st_slope": r.st_slope,
            "bmi": r.bmi,
            "smoking_status": r.smoking_status,
            "diabetes_status": r.diabetes_status,
            "encounter_type": r.encounter_type,
            "prediction_probability": round(r.prediction_probability, 4),
            "sensitivity_band": ml_engine.compute_sensitivity_band(record_dict, r.prediction_probability),
            "ood_flags": ml_engine.compute_ood_flags(record_dict),
            "risk_tier": r.risk_tier,
            "data_completeness": r.data_completeness,
            "clinical_summary": r.clinical_summary,
            "clinician_notes": r.clinician_notes or "",
            "follow_up_actions": json.loads(r.follow_up_actions or "[]"),
            "follow_up_window": r.follow_up_window or "2 weeks",
            "care_plan": json.loads(r.care_plan_json or "{}"),
            "longitudinal_delta": longitudinal_delta,
            "previous_date": prev.created_at.strftime("%Y-%m-%d") if prev else None,
            "longitudinal_diff": longitudinal_diff,
            "overrides": [
                {"id": o.id, "reason_code": o.reason_code, "note": o.note, "created_at": o.created_at.isoformat()}
                for o in overrides
            ],
            "model_version": settings.APP_VERSION,
            "created_at": r.created_at.isoformat(),
            "attributions": [
                {"feature_name": a.feature_name, "attribution_value": a.attribution_value}
                for a in sorted(r.attributions, key=lambda x: abs(x.attribution_value), reverse=True)
            ],
            "longitudinal_history": [
                {
                    "id": h.id,
                    "created_at": h.created_at.isoformat(),
                    "prediction_probability": round(h.prediction_probability, 4),
                    "risk_tier": h.risk_tier,
                }
                for h in history
            ],
        }
    )


@router.get("/assessments/{assessment_id}/pdf")
def export_assessment_pdf(
    assessment_id: int,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    r = db.query(DBAssessment).filter(DBAssessment.id == assessment_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Assessment not found")
    pdf_bytes = generate_assessment_pdf(r, r.attributions)
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=healthsync_{r.patient_ref}_{r.id}.pdf"},
    )


@router.patch("/assessments/{assessment_id}/notes")
def update_assessment_notes(
    assessment_id: int,
    payload: AssessmentNotesUpdate,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    r = db.query(DBAssessment).filter(DBAssessment.id == assessment_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Assessment not found")
    r.clinician_notes = payload.clinician_notes
    r.follow_up_actions = json.dumps(payload.follow_up_actions)
    r.follow_up_window = payload.follow_up_window
    r.care_plan_json = json.dumps(payload.care_plan)
    db.add(
        DBAuditLog(
            action="CARE_PLAN_UPDATED",
            target_ref=r.patient_ref,
            details=f"Window: {payload.follow_up_window or '2 weeks'} | {len(payload.follow_up_actions)} actions",
        )
    )
    db.commit()
    return {
        "id": r.id,
        "clinician_notes": r.clinician_notes,
        "follow_up_actions": payload.follow_up_actions,
        "follow_up_window": r.follow_up_window or "2 weeks",
        "care_plan": payload.care_plan,
    }


@router.get("/assessments/{assessment_id}/fhir")
def export_assessment_fhir(
    assessment_id: int,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    r = db.query(DBAssessment).filter(DBAssessment.id == assessment_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Assessment not found")
    fhir_resource = {
        "resourceType": "RiskAssessment",
        "id": f"healthsync-{r.id}",
        "status": "final",
        "code": {
            "coding": [
                {
                    "system": "http://snomed.info/sct",
                    "code": "441829007",
                    "display": "Cardiovascular disease risk assessment",
                }
            ]
        },
        "subject": {"identifier": {"system": "urn:healthsync:patient_ref", "value": r.patient_ref}},
        "occurrenceDateTime": r.created_at.isoformat(),
        "prediction": [
            {
                "outcome": {"text": "Cardiovascular Disease (CVD)"},
                "probabilityDecimal": round(r.prediction_probability, 4),
                "qualitativeRisk": {"text": f"{r.risk_tier} Risk"},
            }
        ],
        "note": [{"text": r.clinician_notes or r.clinical_summary or ""}],
    }
    return sanitize_for_json(fhir_resource)


@router.post("/batches/preview")
async def preview_batch(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    content = await file.read()
    filename = file.filename or "upload.csv"
    try:
        if filename.lower().endswith(".xlsx"):
            df = pd.read_excel(io.BytesIO(content))
        elif filename.lower().endswith(".json"):
            df = pd.read_json(io.BytesIO(content))
        else:
            df = pd.read_csv(io.BytesIO(content))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to parse file: {exc}")

    if df.empty:
        raise HTTPException(status_code=400, detail="Uploaded file contains no rows")

    # Auto-map common column casing/snake_case variants
    rename_map = {}
    for col in df.columns:
        key = str(col).strip().lower().replace(" ", "")
        if key in COLUMN_ALIASES:
            rename_map[col] = COLUMN_ALIASES[key]
    df = df.rename(columns=rename_map)

    valid_rows: List[dict] = []
    errors: List[dict] = []
    for idx, row in df.iterrows():
        raw = {k: (None if pd.isna(v) else v) for k, v in row.to_dict().items()}
        if "patient_ref" not in raw or not raw["patient_ref"]:
            raw["patient_ref"] = f"BATCH-{idx + 1:03d}"
        try:
            validated = AssessmentInput(**raw)
            valid_rows.append(validated.model_dump())
        except ValidationError as ve:
            errors.append({"row": int(idx) + 1, "error": ve.errors()[0]["msg"]})

    batch = DBBatchJob(
        filename=filename,
        status="previewed",
        total_records=len(df),
        valid_records=len(valid_rows),
        processed_records=0,
        payload_json=json.dumps(valid_rows),
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)

    return sanitize_for_json(
        {
            "batch_id": batch.id,
            "filename": filename,
            "total_records": len(df),
            "valid_records": len(valid_rows),
            "invalid_records": len(errors),
            "errors": errors[:20],
            "preview": valid_rows[:5],
        }
    )


@router.post("/batches/{batch_id}/run")
def run_batch(
    batch_id: int,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    batch = db.query(DBBatchJob).filter(DBBatchJob.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch job not found")
    rows = json.loads(batch.payload_json or "[]")
    results = []
    for row in rows:
        res = _persist_assessment(db, AssessmentInput(**row), input_source="Batch", batch_id=batch.id, commit=False)
        results.append(res)

    batch.status = "completed"
    batch.processed_records = len(results)
    db.add(
        DBNotification(
            title=f"Batch Completed: {batch.filename}",
            message=f"Processed {len(results)} patient records successfully.",
            severity="success",
        )
    )
    db.add(
        DBAuditLog(
            action="BATCH_COMPLETED",
            target_ref=batch.filename,
            details=f"Processed {len(results)} records",
        )
    )
    db.commit()

    return sanitize_for_json(
        {"batch_id": batch.id, "status": batch.status, "processed_records": len(results), "results": results}
    )


@router.get("/batches")
def list_batches(
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    rows = db.query(DBBatchJob).order_by(desc(DBBatchJob.created_at)).limit(20).all()
    return sanitize_for_json(
        [
            {
                "id": b.id,
                "filename": b.filename,
                "status": b.status,
                "total_records": b.total_records,
                "valid_records": b.valid_records,
                "processed_records": b.processed_records,
                "created_at": b.created_at.isoformat(),
            }
            for b in rows
        ]
    )


@router.get("/analytics/summary")
def analytics_summary(
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    rows = db.query(DBAssessment).all()
    total = len(rows)
    probs = [r.prediction_probability for r in rows]
    high = sum(1 for r in rows if r.risk_tier == "High")
    moderate = sum(1 for r in rows if r.risk_tier == "Moderate")
    low = sum(1 for r in rows if r.risk_tier == "Low")
    avg_prob = round(sum(probs) / total, 4) if total else 0.0
    median_prob = round(statistics.median(probs), 4) if probs else 0.0
    last_batch = db.query(DBBatchJob).order_by(desc(DBBatchJob.created_at)).first()
    return sanitize_for_json(
        {
            "total_assessments": total,
            "high_risk_count": high,
            "moderate_risk_count": moderate,
            "low_risk_count": low,
            "average_risk_probability": avg_prob,
            "median_risk_probability": median_prob,
            "last_batch_status": last_batch.status if last_batch else "None",
        }
    )


@router.get("/notifications")
def list_notifications(
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    rows = db.query(DBNotification).order_by(desc(DBNotification.created_at)).limit(30).all()
    return sanitize_for_json(
        [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "severity": n.severity,
                "is_read": n.is_read,
                "assessment_id": n.assessment_id,
                "created_at": n.created_at.isoformat(),
            }
            for n in rows
        ]
    )


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    n = db.query(DBNotification).filter(DBNotification.id == notification_id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
    n.is_read = True
    db.commit()
    return {"status": "ok"}


@router.get("/export/csv")
def export_csv(
    db: Session = Depends(get_db),
    _: str = Depends(get_current_user),
):
    rows = db.query(DBAssessment).order_by(desc(DBAssessment.created_at)).all()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        ["id", "patient_ref", "age", "sex", "resting_bp", "cholesterol", "max_hr", "oldpeak", "risk_probability", "risk_tier", "created_at"]
    )
    for r in rows:
        writer.writerow(
            [r.id, r.patient_ref, r.age, r.sex, r.resting_bp, r.cholesterol, r.max_hr, r.oldpeak, round(r.prediction_probability, 4), r.risk_tier, r.created_at.isoformat()]
        )
    output.seek(0)
    return StreamingResponse(
        io.BytesIO(output.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=healthsync_assessments_export.csv"},
    )
