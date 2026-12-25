import io
from typing import List
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models.assessment import DBAssessment, DBAssessmentAttribution


def generate_assessment_pdf(assessment: DBAssessment, attributions: List[DBAssessmentAttribution]) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, topMargin=36, bottomMargin=36, leftMargin=40, rightMargin=40)
    styles = getSampleStyleSheet()
    elements = []

    elements.append(Paragraph("<b>HealthSync Clinical Decision Support — Cardiovascular Risk Summary</b>", styles["Title"]))
    elements.append(Spacer(1, 6))
    elements.append(
        Paragraph(
            f"<b>Patient Ref:</b> {assessment.patient_ref} &nbsp;&nbsp;|&nbsp;&nbsp; "
            f"<b>Assessment ID:</b> #{assessment.id} &nbsp;&nbsp;|&nbsp;&nbsp; "
            f"<b>Timestamp (UTC):</b> {assessment.created_at.strftime('%Y-%m-%d %H:%M')}",
            styles["Normal"],
        )
    )
    elements.append(Spacer(1, 10))

    pct = round(assessment.prediction_probability * 100.0, 1)
    summary_data = [
        ["Calibrated CVD Risk", f"{pct}% ({assessment.risk_tier} Risk)"],
        ["Data Completeness", f"{assessment.data_completeness:.1f}%"],
        ["Model Version", "HealthSync Deep Learning Risk Engine v2.0-tabular-resmlp"],
        ["Clinical Summary", assessment.clinical_summary or "N/A"],
    ]
    summary_table = Table(summary_data, colWidths=[150, 370])
    summary_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F8F9FA")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#202124")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#DADCE0")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(summary_table)
    elements.append(Spacer(1, 12))

    elements.append(Paragraph("<b>Recorded Clinical Inputs</b>", styles["Heading3"]))
    vitals_data = [
        ["Age", f"{assessment.age} yrs", "Sex", assessment.sex],
        ["Resting BP", f"{assessment.resting_bp} mmHg", "Cholesterol", f"{assessment.cholesterol} mg/dL"],
        ["Fasting BS > 120", "Yes" if assessment.fasting_bs == 1 else "No", "Max HR", f"{assessment.max_hr} bpm"],
        ["Chest Pain Type", assessment.chest_pain_type, "Resting ECG", assessment.resting_ecg],
        ["Exercise Angina", assessment.exercise_angina, "Oldpeak / ST Slope", f"{assessment.oldpeak} / {assessment.st_slope}"],
    ]
    vitals_table = Table(vitals_data, colWidths=[120, 140, 120, 140])
    vitals_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F8F9FA")),
                ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#F8F9FA")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#DADCE0")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(vitals_table)
    elements.append(Spacer(1, 12))

    elements.append(Paragraph("<b>Top Integrated Gradients Feature Attributions</b>", styles["Heading3"]))
    top_attrs = sorted(attributions, key=lambda a: abs(a.attribution_value), reverse=True)[:8]
    attr_rows = [["Feature", "Attribution", "Direction"]]
    for attr in top_attrs:
        direction = "Risk-Elevating (+)" if attr.attribution_value > 0 else "Protective (-)"
        attr_rows.append([attr.feature_name, f"{attr.attribution_value:+.4f}", direction])

    attr_table = Table(attr_rows, colWidths=[220, 150, 150])
    attr_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1A73E8")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#DADCE0")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(attr_table)
    elements.append(Spacer(1, 12))

    if assessment.follow_up_actions or assessment.follow_up_window or assessment.care_plan_json:
        import json as _json
        elements.append(Paragraph("<b>Personalised Care Plan</b>", styles["Heading3"]))
        actions = _json.loads(assessment.follow_up_actions or "[]")
        cp = _json.loads(assessment.care_plan_json or "{}")
        if assessment.follow_up_window:
            elements.append(Paragraph(f"<b>Follow-Up Window:</b> {assessment.follow_up_window}", styles["Normal"]))
        if actions:
            elements.append(Paragraph(f"<b>Action Checklist:</b> {', '.join(actions)}", styles["Normal"]))
        targets = []
        if cp.get("target_bp"):
            targets.append(f"Target BP: {cp['target_bp']}")
        if cp.get("target_chol"):
            targets.append(f"Target Cholesterol: {cp['target_chol']}")
        if cp.get("activity_goal"):
            targets.append(f"Activity: {cp['activity_goal']}")
        if targets:
            elements.append(Paragraph(f"<b>Clinical Goals:</b> {' | '.join(targets)}", styles["Normal"]))
        if cp.get("guidance"):
            elements.append(Paragraph(f"<b>Lifestyle &amp; Medication Guidance:</b> {', '.join(cp['guidance'])}", styles["Normal"]))
        elements.append(Spacer(1, 8))

    if assessment.clinician_notes:
        elements.append(Paragraph("<b>Clinician Follow-Up Notes</b>", styles["Heading3"]))
        elements.append(Paragraph(assessment.clinician_notes, styles["Normal"]))
        elements.append(Spacer(1, 10))

    elements.append(
        Paragraph(
            "<i>Regulatory & Clinical Disclaimer: HealthSync is a clinical decision-support and educational tool "
            "and is not an autonomous diagnostic platform. Final clinical decisions must be made by a qualified "
            "healthcare professional.</i>",
            styles["Normal"],
        )
    )

    doc.build(elements)
    buffer.seek(0)
    return buffer.read()
