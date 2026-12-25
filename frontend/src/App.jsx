import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Download,
  Eye,
  FileSpreadsheet,
  Info,
  LayoutDashboard,
  Lock,
  LogOut,
  Moon,
  Plus,
  PlusCircle,
  Printer,
  RotateCcw,
  Save,
  Settings,
  ShieldAlert,
  Sun,
  Trash2,
} from 'lucide-react';
import { api, getToken, setToken } from './api/client';

const INITIAL_FORM = {
  patient_ref: 'HS-10421',
  Age: 54,
  Sex: 'M',
  ChestPainType: 'ASY',
  RestingBP: 138,
  Cholesterol: 246,
  FastingBS: 0,
  RestingECG: 'Normal',
  MaxHR: 142,
  ExerciseAngina: 'Y',
  Oldpeak: 1.4,
  ST_Slope: 'Flat',
  Height_cm: 174,
  Weight_kg: 82,
  SmokingStatus: 'Former',
  DiabetesStatus: 'None',
  EncounterType: 'Routine Health Maintenance',
};

function HealthSyncLogo({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-label="CardioPrism Logo">
      <defs>
        <linearGradient id="hsLogoGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1A73E8" />
          <stop offset="100%" stopColor="#4C6EF5" />
        </linearGradient>
      </defs>
      <path
        d="M18 3L6 8.2V17.4C6 25.1 11.1 32.1 18 34C24.9 32.1 30 25.1 30 17.4V8.2L18 3Z"
        fill="url(#hsLogoGrad)"
      />
      <path
        d="M10.5 18.5H14L16.2 13.5L19.4 23.2L21.8 18.5H25.5"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RiskGauge({ probability, tier }) {
  const pct = Math.max(0, Math.min(100, (probability ?? 0) * 100));
  const color = tier === 'Low' ? '#1E8E3E' : tier === 'Moderate' ? '#F9AB00' : '#D93025';
  const r = 34;
  const halfC = Math.PI * r;
  const dash = (pct / 100) * halfC;
  return (
    <svg width="88" height="54" viewBox="0 0 88 54" aria-label={`Risk gauge ${pct.toFixed(1)}%`}>
      <path d="M 10 46 A 34 34 0 0 1 78 46" fill="none" stroke="var(--md-border-light)" strokeWidth="8" strokeLinecap="round" />
      <path
        d="M 10 46 A 34 34 0 0 1 78 46"
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={`${dash} ${halfC}`}
      />
      <text x="44" y="43" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--md-text-primary)">
        {pct.toFixed(0)}%
      </text>
    </svg>
  );
}

function RiskBadge({ tier }) {
  const cls = tier === 'Low' ? 'badge-low' : tier === 'Moderate' ? 'badge-moderate' : 'badge-high';
  const Icon = tier === 'Low' ? CheckCircle2 : tier === 'Moderate' ? AlertTriangle : ShieldAlert;
  return (
    <span className={`badge ${cls}`}>
      <Icon size={13} /> {tier} Risk
    </span>
  );
}

function LongitudinalSparkline({ history }) {
  if (!history || history.length < 2) return null;
  const pts = history.slice(-30);
  const w = 440;
  const h = 128;
  const padL = 34;
  const padR = 16;
  const padT = 16;
  const padB = 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const yFor = (prob) => padT + (1 - Math.max(0, Math.min(1, prob))) * plotH;

  const points = pts.map((p, i) => ({
    ...p,
    x: padL + (i / Math.max(1, pts.length - 1)) * plotW,
    y: yFor(p.prediction_probability),
    pct: (p.prediction_probability * 100).toFixed(1),
    label: p.created_at ? p.created_at.slice(5, 10) : `#${i + 1}`,
    fullDate: p.created_at ? p.created_at.slice(0, 10) : `Visit ${i + 1}`,
  }));

  const poly = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${points[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} ${poly} ${points[points.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)}`;
  const y65 = yFor(0.65);
  const y20 = yFor(0.2);
  const dense = pts.length > 10;
  const tickIndices = dense
    ? new Set([0, Math.floor((pts.length - 1) / 2), pts.length - 1])
    : new Set(points.map((_, i) => i));

  return (
    <div style={{ marginTop: 12, padding: 14, borderRadius: 12, background: 'var(--md-surface-alt)', border: '1px solid var(--md-border-light)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--md-text-primary)' }}>
          Longitudinal Risk Trajectory ({pts.length} visits)
        </span>
        <span style={{ fontSize: 11, color: 'var(--md-text-secondary)' }}>
          Bands: Low &lt;20% · Mod 20–65% · High &gt;65%
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        <rect x={padL} y={padT} width={plotW} height={y65 - padT} fill="rgba(217, 48, 37, 0.06)" />
        <rect x={padL} y={y65} width={plotW} height={y20 - y65} fill="rgba(249, 171, 0, 0.07)" />
        <rect x={padL} y={y20} width={plotW} height={padT + plotH - y20} fill="rgba(30, 142, 62, 0.06)" />

        <line x1={padL} y1={y65} x2={padL + plotW} y2={y65} stroke="rgba(217, 48, 37, 0.35)" strokeDasharray="3 3" />
        <line x1={padL} y1={y20} x2={padL + plotW} y2={y20} stroke="rgba(30, 142, 62, 0.35)" strokeDasharray="3 3" />
        <text x={4} y={y65 + 3} fontSize="9" fill="#D93025">65%</text>
        <text x={4} y={y20 + 3} fontSize="9" fill="#1E8E3E">20%</text>

        <polygon points={area} fill="rgba(26, 115, 232, 0.14)" />
        <polyline fill="none" stroke="var(--md-primary)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={poly} />

        {points.map((p, i) => {
          const fill = p.prediction_probability > 0.65 ? '#D93025' : p.prediction_probability >= 0.2 ? '#B06000' : '#1E8E3E';
          const showText = tickIndices.has(i);
          return (
            <g key={p.id || i}>
              <circle cx={p.x} cy={p.y} r={dense ? 3.2 : 4.2} fill="var(--md-surface)" stroke={fill} strokeWidth="2">
                <title>{`${p.fullDate}: ${p.pct}% (${p.risk_tier || ''} Risk)`}</title>
              </circle>
              {showText && (
                <>
                  <text x={p.x} y={Math.max(10, p.y - 7)} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="var(--md-text-primary)">
                    {p.pct}%
                  </text>
                  <text x={p.x} y={h - 5} textAnchor="middle" fontSize="9" fill="var(--md-text-secondary)">
                    {p.label}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function toBaseline(detail) {
  return {
    patient_ref: detail.patient_ref,
    Age: detail.age,
    Sex: detail.sex,
    ChestPainType: detail.chest_pain_type,
    RestingBP: detail.resting_bp,
    Cholesterol: detail.cholesterol,
    FastingBS: detail.fasting_bs,
    RestingECG: detail.resting_ecg,
    MaxHR: detail.max_hr,
    ExerciseAngina: detail.exercise_angina,
    Oldpeak: detail.oldpeak,
    ST_Slope: detail.st_slope,
  };
}

export default function App() {
  const [authed, setAuthed] = useState(Boolean(getToken()));
  const [loginUser, setLoginUser] = useState('clinician');
  const [loginPass, setLoginPass] = useState('');
  const [loginErr, setLoginErr] = useState('');

  const [screen, setScreen] = useState('dashboard');
  const [health, setHealth] = useState(null);
  const [summary, setSummary] = useState(null);
  const [assessments, setAssessments] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const notifDrawerRef = useRef(null);
  const optionsRef = useRef(null);
  const [toasts, setToasts] = useState([]);

  // Assessment & Results state
  const [inputMode, setInputMode] = useState('manual');
  const [form, setForm] = useState(INITIAL_FORM);
  const [activeResult, setActiveResult] = useState(null);
  const [activeBaseline, setActiveBaseline] = useState(null);
  const [cfResult, setCfResult] = useState(null);
  const [cfOverrides, setCfOverrides] = useState({
    Cholesterol: 246,
    RestingBP: 138,
    MaxHR: 142,
    Oldpeak: 1.4,
    FastingBS: 0,
  });

  // Batch & Triage state
  const [batchPreview, setBatchPreview] = useState(null);
  const [batchResults, setBatchResults] = useState(null);
  const [triageTab, setTriageTab] = useState('review');

  // History & Settings state
  const [filterRef, setFilterRef] = useState('');
  const [historyFilter, setHistoryFilter] = useState('All');
  const [notesText, setNotesText] = useState('');
  const [followUpActions, setFollowUpActions] = useState([]);
  const [showOverride, setShowOverride] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [overrideReason, setOverrideReason] = useState('Borderline labs');
  const [overrideNote, setOverrideNote] = useState('');
  const [showResetModal, setShowResetModal] = useState(false);
  const [notesSavedAt, setNotesSavedAt] = useState(null);
  const [cpw, setCpw] = useState('');
  const [npw, setNpw] = useState('');

  // Care Plan two-step state
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [selectedAssessment, setSelectedAssessment] = useState(null);
  const [carePlanCfOverrides, setCarePlanCfOverrides] = useState({ Cholesterol: 246, RestingBP: 138, MaxHR: 142, Oldpeak: 1.4, FastingBS: 0 });
  const [carePlanCfResult, setCarePlanCfResult] = useState(null);
  const [carePlanLoading, setCarePlanLoading] = useState(false);

  // Personalised Care Plan, Theme, PDF Preview & Batch History state
  const [theme, setTheme] = useState(() => localStorage.getItem('healthsync_theme') || 'light');
  const [followUpWindow, setFollowUpWindow] = useState('2 weeks');
  const [customActionInput, setCustomActionInput] = useState('');
  const [carePlanTargets, setCarePlanTargets] = useState({
    target_bp: '<130/80 mmHg',
    target_chol: '<200 mg/dL',
    activity_goal: '150 min/wk moderate cardio',
    guidance: ['DASH / Mediterranean Diet'],
  });
  const [batches, setBatches] = useState([]);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState(null);

  const pushToast = (msg) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  };

  const downloadAuditCsv = () => {
    const header = 'id,action,target_ref,details,created_at\n';
    const body = auditLogs.map((l) => `${l.id},${l.action},${l.target_ref || ''},"${(l.details || '').replace(/"/g, '""')}",${l.created_at}`).join('\n');
    const blob = new Blob([header + body], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'healthsync_audit_logs.csv';
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Audit log exported');
  };

  const loadWorkspace = async () => {
    try {
      const [h, s, list, notifs, logs, batchList] = await Promise.all([
        api.health(),
        api.summary(),
        api.listAssessments(),
        api.notifications(),
        api.getAuditLogs(),
        api.listBatches(),
      ]);
      setHealth(h);
      setSummary(s);
      setAssessments(list);
      setNotifications(notifs);
      setAuditLogs(logs);
      setBatches(batchList);
    } catch (e) {
      if (e.message === 'SESSION_EXPIRED') setAuthed(false);
    }
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('healthsync_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (authed) loadWorkspace();
  }, [authed]);

  useEffect(() => {
    const onKey = (e) => {
      if (!authed) return;
      const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setScreen((prev) => (prev === 'dashboard' ? 'history' : 'dashboard'));
      } else if (!inInput && e.key.toLowerCase() === 'n') {
        setScreen('assess');
      } else if (!inInput && screen === 'careplan' && selectedAssessment && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        window.print();
      } else if (!inInput && screen === 'careplan' && selectedAssessment && e.key.toLowerCase() === 's') {
        e.preventDefault();
        api.updateNotes(selectedAssessment.id, notesText, followUpActions, followUpWindow, carePlanTargets).then(() => {
          setNotesSavedAt(new Date().toLocaleString());
          pushToast('Care plan saved');
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authed, screen, selectedAssessment, notesText, followUpActions, followUpWindow, carePlanTargets]);

  useEffect(() => {
    if (!showNotifDrawer && !showOptions) return;
    const handleClickOutside = (e) => {
      if (notifDrawerRef.current && !notifDrawerRef.current.contains(e.target)) {
        setShowNotifDrawer(false);
      }
      if (optionsRef.current && !optionsRef.current.contains(e.target)) {
        setShowOptions(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setShowNotifDrawer(false);
        setShowOptions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showNotifDrawer, showOptions]);

  const liveBmi = useMemo(() => {
    if (form.Height_cm > 0 && form.Weight_kg > 0) {
      return (form.Weight_kg / (form.Height_cm / 100) ** 2).toFixed(1);
    }
    return null;
  }, [form.Height_cm, form.Weight_kg]);

  const liveCompleteness = useMemo(() => {
    let score = 100;
    if (Number(form.Cholesterol) === 0) score -= 15;
    if (form.RestingBP < 70 || form.RestingBP > 220) score -= 5;
    ['Height_cm', 'Weight_kg', 'SmokingStatus', 'DiabetesStatus', 'EncounterType'].forEach((k) => {
      if (!form[k]) score -= 2;
    });
    return Math.max(0, score);
  }, [form]);

  const latestAssessmentByPatient = useMemo(() => {
    const latest = new Map();
    for (const a of assessments) {
      const current = latest.get(a.patient_ref);
      if (!current || (a.id ?? 0) > (current.id ?? 0)) latest.set(a.patient_ref, a);
    }
    return Array.from(latest.entries())
      .map(([patient_ref, assessment]) => ({ patient_ref, assessment }))
      .sort((a, b) => String(b.assessment.created_at || '').localeCompare(String(a.assessment.created_at || '')));
  }, [assessments]);

  const carePlanBaseline = useMemo(() => {
    if (!selectedAssessment) return null;
    return {
      ...toBaseline(selectedAssessment),
      Cholesterol: selectedAssessment.cholesterol > 0 ? selectedAssessment.cholesterol : 237,
    };
  }, [selectedAssessment]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginErr('');
    try {
      await api.login(loginUser, loginPass);
      setAuthed(true);
      pushToast('Signed in to CardioPrism Clinical Workstation');
    } catch (err) {
      setLoginErr(err.message);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setAuthed(false);
  };

  const handlePredict = async (e) => {
    e.preventDefault();
    try {
      const res = await api.predict(form);
      setActiveResult(res);
      setActiveBaseline(form);
      setCfOverrides({
        Cholesterol: form.Cholesterol,
        RestingBP: form.RestingBP,
        MaxHR: form.MaxHR,
        Oldpeak: form.Oldpeak,
        FastingBS: form.FastingBS,
      });
      setCfResult(null);
      setNotesText('');
      setFollowUpActions([]);
      setScreen('results');
      pushToast(`Assessment #${res.id} completed (${res.risk_tier} Risk)`);
      loadWorkspace();
    } catch (err) {
      pushToast(`Validation Error: ${err.message}`);
    }
  };

  const handleCounterfactual = async (nextOverrides) => {
    setCfOverrides(nextOverrides);
    if (!activeBaseline) return;
    try {
      const res = await api.counterfactual(activeBaseline, nextOverrides);
      setCfResult(res);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleBatchUpload = async (file) => {
    try {
      const prev = await api.previewBatch(file);
      setBatchPreview(prev);
      setBatchResults(null);
      pushToast(`Validated ${prev.valid_records}/${prev.total_records} rows`);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleRunBatch = async () => {
    if (!batchPreview) return;
    try {
      const res = await api.runBatch(batchPreview.batch_id);
      setBatchResults(res.results || []);
      setTriageTab('review');
      setBatchPreview(null);
      pushToast(`Batch completed: ${res.processed_records} assessments saved`);
      loadWorkspace();
    } catch (err) {
      pushToast(err.message);
    }
  };

  const openAssessmentDetail = async (id) => {
    try {
      const detail = await api.getAssessment(id);
      setActiveResult(detail);
      setActiveBaseline({
        patient_ref: detail.patient_ref,
        Age: detail.age,
        Sex: detail.sex,
        ChestPainType: detail.chest_pain_type,
        RestingBP: detail.resting_bp,
        Cholesterol: detail.cholesterol,
        FastingBS: detail.fasting_bs,
        RestingECG: detail.resting_ecg,
        MaxHR: detail.max_hr,
        ExerciseAngina: detail.exercise_angina,
        Oldpeak: detail.oldpeak,
        ST_Slope: detail.st_slope,
      });
      setCfOverrides({
        Cholesterol: detail.cholesterol,
        RestingBP: detail.resting_bp,
        MaxHR: detail.max_hr,
        Oldpeak: detail.oldpeak,
        FastingBS: detail.fasting_bs,
      });
      setCfResult(null);
      setNotesText(detail.clinician_notes || '');
      setFollowUpActions(detail.follow_up_actions || []);
      setScreen('results');
    } catch (err) {
      pushToast(err.message);
    }
  };

  const loadDetailIntoResults = (detail) => {
    setActiveResult(detail);
    setActiveBaseline(toBaseline(detail));
    setCfOverrides({
      Cholesterol: detail.cholesterol > 0 ? detail.cholesterol : 237,
      RestingBP: detail.resting_bp,
      MaxHR: detail.max_hr,
      Oldpeak: detail.oldpeak,
      FastingBS: detail.fasting_bs,
    });
    setCfResult(null);
    setNotesText(detail.clinician_notes || '');
    setFollowUpActions(detail.follow_up_actions || []);
    setFollowUpWindow(detail.follow_up_window || '2 weeks');
    setCarePlanTargets({
      target_bp: detail.care_plan?.target_bp || '<130/80 mmHg',
      target_chol: detail.care_plan?.target_chol || '<200 mg/dL',
      activity_goal: detail.care_plan?.activity_goal || '150 min/wk moderate cardio',
      guidance: detail.care_plan?.guidance || ['DASH / Mediterranean Diet'],
    });
  };

  const openCarePlanAssessment = async (id, patientRef) => {
    setCarePlanLoading(true);
    try {
      const detail = await api.getAssessment(id);
      setSelectedPatient(detail.patient_ref || patientRef);
      setSelectedAssessment(detail);
      loadDetailIntoResults(detail);
      setCarePlanCfOverrides({
        Cholesterol: detail.cholesterol > 0 ? detail.cholesterol : 237,
        RestingBP: detail.resting_bp,
        MaxHR: detail.max_hr,
        Oldpeak: detail.oldpeak,
        FastingBS: detail.fasting_bs,
      });
      setCarePlanCfResult(null);
    } catch (err) {
      pushToast(err.message);
      setSelectedAssessment(null);
      setSelectedPatient(null);
    } finally {
      setCarePlanLoading(false);
    }
  };

  const handleCarePlanCounterfactual = async (nextOverrides) => {
    setCarePlanCfOverrides(nextOverrides);
    if (!carePlanBaseline) return;
    try {
      const res = await api.counterfactual(carePlanBaseline, nextOverrides);
      setCarePlanCfResult(res);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const resetCarePlanSelection = () => {
    setSelectedPatient(null);
    setSelectedAssessment(null);
    setCarePlanCfResult(null);
  };

  if (!authed) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'var(--md-canvas)' }}>
        <form className="card" style={{ width: '100%', maxWidth: 380 }} onSubmit={handleLogin}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <HealthSyncLogo size={32} />
            <div>
              <div style={{ fontSize: 18, fontWeight: 600 }}>CardioPrism</div>
              <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>Clinical Decision Support</div>
            </div>
          </div>
          <p style={{ fontSize: 12, color: 'var(--md-text-secondary)', marginBottom: 16 }}>
            Sign in with your single-user clinician credentials to access the workstation.
          </p>
          <div className="form-group" style={{ marginBottom: 12 }}>
            <label>Username</label>
            <input value={loginUser} onChange={(e) => setLoginUser(e.target.value)} required />
          </div>
          <div className="form-group" style={{ marginBottom: 16 }}>
            <label>Password</label>
            <input type="password" value={loginPass} onChange={(e) => setLoginPass(e.target.value)} required />
          </div>
          {loginErr && <div style={{ color: 'var(--md-high)', fontSize: 12, marginBottom: 12 }}>{loginErr}</div>}
          <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} type="submit">
            Sign In
          </button>
        </form>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const filteredAssessments = assessments.filter((a) => {
    const matchRef = !filterRef || a.patient_ref.toLowerCase().includes(filterRef.toLowerCase());
    if (!matchRef) return false;
    if (historyFilter === 'All') return true;
    if (historyFilter === 'Flagged') return a.is_flagged || a.cholesterol_missing === 1;
    if (historyFilter === 'Batch') return a.input_source === 'Batch';
    return a.risk_tier === historyFilter;
  });

  const flaggedBatchRows = (batchResults || []).filter((r) => r.needs_review);
  const displayedBatchRows = triageTab === 'review' ? flaggedBatchRows : batchResults || [];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <HealthSyncLogo size={28} />
          <div>
            <div className="brand-title">CardioPrism</div>
            <div className="brand-sub">Calibrated Cardiovascular Risk Intelligence</div>
          </div>
        </div>
        <button className={`nav-item ${screen === 'dashboard' ? 'active' : ''}`} onClick={() => setScreen('dashboard')}>
          <LayoutDashboard size={18} /> Dashboard
        </button>
        <button className={`nav-item ${screen === 'assess' ? 'active' : ''}`} onClick={() => setScreen('assess')}>
          <PlusCircle size={18} /> New Assessment
        </button>
        <button className={`nav-item ${screen === 'history' ? 'active' : ''}`} onClick={() => setScreen('history')}>
          <ClipboardList size={18} /> History &amp; Trends
        </button>
        <button className={`nav-item ${screen === 'careplan' ? 'active' : ''}`} onClick={() => setScreen('careplan')}>
          <ClipboardCheck size={18} /> Care Plan
        </button>
        <button className={`nav-item ${screen === 'settings' ? 'active' : ''}`} onClick={() => setScreen('settings')}>
          <Settings size={18} /> Model &amp; Settings
        </button>
        <div style={{ marginTop: 'auto', padding: '12px 8px' }}>
          <div style={{ fontSize: 11, color: 'var(--md-text-secondary)', padding: '0 14px 8px' }}>
            Ctrl+K Switch · N New · P Print · S Save
          </div>
          <button className="nav-item" onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}>
            {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            {theme === 'light' ? 'Dark Theme' : 'Light Theme'}
          </button>
          <button className="nav-item" onClick={handleLogout}>
            <LogOut size={18} /> Sign Out
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div style={{ fontSize: 16, fontWeight: 500 }}>
            {screen === 'dashboard' && 'Dashboard Overview'}
            {screen === 'assess' && 'New Cardiovascular Risk Assessment'}
            {screen === 'results' && 'Assessment Results & Explainability'}
            {screen === 'history' && 'Patient Assessment History'}
            {screen === 'settings' && 'Model Information & Governance'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, position: 'relative' }}>
            <button
              className="btn btn-outlined"
              onClick={() => setShowNotifDrawer(!showNotifDrawer)}
              aria-label="Notifications"
            >
              <Bell size={16} />
              <span className="tabular-nums">{unreadCount}</span>
            </button>
            <button className="btn btn-primary" onClick={() => setScreen('assess')}>
              <PlusCircle size={16} /> New Assessment
            </button>

            {showNotifDrawer && (
              <div
                className="card"
                ref={notifDrawerRef}
                style={{
                  position: 'absolute',
                  top: 48,
                  right: 0,
                  width: 340,
                  maxHeight: 380,
                  overflowY: 'auto',
                  zIndex: 50,
                  boxShadow: 'var(--md-shadow)',
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 10 }}>Clinical Notifications</div>
                {notifications.length === 0 && (
                  <div style={{ fontSize: 13, color: 'var(--md-text-secondary)' }}>No notifications.</div>
                )}
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    style={{
                      padding: '8px 0',
                      borderBottom: '1px solid var(--md-border-light)',
                      opacity: n.is_read ? 0.65 : 1,
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 500 }}>{n.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--md-text-secondary)', margin: '2px 0 6px' }}>
                      {n.message}
                    </div>
                    {!n.is_read && (
                      <button
                        className="btn btn-outlined"
                        style={{ padding: '3px 8px', fontSize: 11 }}
                        onClick={async () => {
                          await api.markRead(n.id);
                          loadWorkspace();
                        }}
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </header>

        <div className="advisory-banner">
          <span>
            Clinical decision-support &amp; educational tool — not an autonomous diagnostic platform. All patient_ref
            tokens are non-PII.
          </span>
        </div>

        <main className="content">
          {screen === 'dashboard' && (
            <>
              <div className="grid-4" style={{ marginBottom: 20 }}>
                <div className="card">
                  <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>Total Assessments</div>
                  <div className="tabular-nums" style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>
                    {summary?.total_assessments ?? 0}
                  </div>
                </div>
                <div className="card">
                  <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>High-Risk Flags (&gt;65%)</div>
                  <div className="tabular-nums" style={{ fontSize: 28, fontWeight: 700, color: 'var(--md-high)', marginTop: 6 }}>
                    {summary?.high_risk_count ?? 0}
                  </div>
                </div>
                <div className="card">
                  <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>Median Calibrated Risk</div>
                  <div className="tabular-nums" style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>
                    {((summary?.median_risk_probability ?? 0) * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="card">
                  <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>Latest Batch Status</div>
                  <div style={{ fontSize: 20, fontWeight: 600, marginTop: 10 }}>
                    {summary?.last_batch_status ?? 'None'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 20, marginBottom: 20, alignItems: 'stretch', minWidth: 0 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20, flex: 1, minWidth: 0 }}>
                  <div className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                      <h3 style={{ margin: 0, fontSize: 15 }}>Risk Tier Distribution</h3>
                      <button
                        className="btn btn-outlined"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        onClick={() => {
                          setInputMode('batch');
                          setScreen('assess');
                        }}
                      >
                        <FileSpreadsheet size={14} /> Upload Batch CSV/XLSX
                      </button>
                    </div>
                    {(() => {
                      const low = summary?.low_risk_count ?? 0;
                      const mod = summary?.moderate_risk_count ?? 0;
                      const high = summary?.high_risk_count ?? 0;
                      const total = Math.max(1, low + mod + high);
                      const c = 2 * Math.PI * 42;
                      const lowLen = (low / total) * c;
                      const modLen = (mod / total) * c;
                      const highLen = (high / total) * c;
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
                          <svg width="110" height="110" viewBox="0 0 110 110">
                            <circle cx="55" cy="55" r="42" fill="none" stroke="#F1F3F4" strokeWidth="14" />
                            <circle cx="55" cy="55" r="42" fill="none" stroke="var(--md-low)" strokeWidth="14" strokeDasharray={`${lowLen} ${c}`} transform="rotate(-90 55 55)" />
                            <circle cx="55" cy="55" r="42" fill="none" stroke="var(--md-moderate)" strokeWidth="14" strokeDasharray={`${modLen} ${c}`} strokeDashoffset={-lowLen} transform="rotate(-90 55 55)" />
                            <circle cx="55" cy="55" r="42" fill="none" stroke="var(--md-high)" strokeWidth="14" strokeDasharray={`${highLen} ${c}`} strokeDashoffset={-(lowLen + modLen)} transform="rotate(-90 55 55)" />
                          </svg>
                          <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <div><span className="badge badge-low">Low (&lt;20%)</span> <b className="tabular-nums">{low}</b></div>
                            <div><span className="badge badge-moderate">Moderate (20–65%)</span> <b className="tabular-nums">{mod}</b></div>
                            <div><span className="badge badge-high">High (&gt;65%)</span> <b className="tabular-nums">{high}</b></div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                  <div className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <h3 style={{ margin: 0, fontSize: 15 }}>Population Insights</h3>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, padding: 12, background: '#F1F3F4', borderRadius: 8, border: '1px solid var(--md-border-light)' }}>
                        <div style={{ fontSize: 11, color: 'var(--md-text-secondary)', marginBottom: 4 }}>Average Risk (all assessments)</div>
                        <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 700 }}>{((summary?.average_risk_probability ?? 0) * 100).toFixed(1)}%</div>
                      </div>
                      <div style={{ flex: 1, padding: 12, background: '#F1F3F4', borderRadius: 8, border: '1px solid var(--md-border-light)' }}>
                        <div style={{ fontSize: 11, color: 'var(--md-text-secondary)', marginBottom: 4 }}>High-Risk Share</div>
                        <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 700, color: 'var(--md-high)' }}>{((summary?.high_risk_count ?? 0) / Math.max(1, (summary?.total_assessments ?? 1)) * 100).toFixed(1)}%</div>
                      </div>
                      <div style={{ flex: 1, padding: 12, background: '#F1F3F4', borderRadius: 8, border: '1px solid var(--md-border-light)' }}>
                        <div style={{ fontSize: 11, color: 'var(--md-text-secondary)', marginBottom: 4 }}>Median Risk</div>
                        <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 700 }}>{((summary?.median_risk_probability ?? 0) * 100).toFixed(1)}%</div>
                      </div>
                    </div>
                    <div style={{ marginTop: 12, fontSize: 12, color: 'var(--md-text-secondary)' }}>
                      {(summary?.high_risk_count ?? 0) > 0 ? (
                        <>
                          <span style={{ color: 'var(--md-high)', fontWeight: 600 }}>
                            {summary.high_risk_count}
                          </span>{' '}
                          assessment(s) in the High (&gt;65%) tier require clinician review.
                        </>
                      ) : (
                        'All assessed patients are currently below the High-risk threshold.'
                      )}
                    </div>
                  </div>
                </div>
                <div className="card" style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: 15 }}>Recent Assessments</h3>
                    <button className="btn btn-outlined" onClick={() => setScreen('history')}>
                      View All
                    </button>
                  </div>
                  <div style={{ flex: 1, overflow: 'auto' }}>
                    <table style={{ minWidth: 560 }}>
                      <thead>
                        <tr>
                          <th>Patient Ref</th>
                          <th>Age / Sex</th>
                          <th>P(CVD)</th>
                          <th>Risk Tier</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {assessments.slice(0, 6).map((a) => (
                          <tr key={a.id}>
                            <td className="tabular-nums">{a.patient_ref}</td>
                            <td className="tabular-nums">{a.age} yrs / {a.sex}</td>
                            <td className="tabular-nums">{(a.prediction_probability * 100).toFixed(1)}%</td>
                            <td><RiskBadge tier={a.risk_tier} /></td>
                            <td>
                              <button className="btn btn-outlined" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => openAssessmentDetail(a.id)}>
                                Inspect
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

              </div>
            </>
          )}

          {screen === 'assess' && (
            <div className="card">
              <div className="pill-tabs" style={{ marginBottom: 20 }}>
                <button className={`pill-tab ${inputMode === 'manual' ? 'active' : ''}`} onClick={() => setInputMode('manual')}>
                  Manual Entry
                </button>
                <button className={`pill-tab ${inputMode === 'batch' ? 'active' : ''}`} onClick={() => setInputMode('batch')}>
                  Upload CSV / XLSX / JSON
                </button>
              </div>

              {inputMode === 'manual' ? (
                <form onSubmit={handlePredict}>
                  <div className="grid-2">
                    <div>
                      <h4 style={{ marginTop: 0, marginBottom: 12, fontSize: 14 }}>Demographics &amp; Clinical Vitals</h4>
                      <div className="grid-2" style={{ gap: 12 }}>
                        <div className="form-group">
                          <label>Patient Ref (Non-PII)</label>
                          <input value={form.patient_ref} onChange={(e) => setForm({ ...form, patient_ref: e.target.value })} required />
                        </div>
                        <div className="form-group">
                          <label>Age (1–120 yrs)</label>
                          <input type="number" min="1" max="120" value={form.Age} onChange={(e) => setForm({ ...form, Age: Number(e.target.value) })} required />
                        </div>
                        <div className="form-group">
                          <label>Sex</label>
                          <select value={form.Sex} onChange={(e) => setForm({ ...form, Sex: e.target.value })}>
                            <option value="M">M</option>
                            <option value="F">F</option>
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Resting BP (50–250 mmHg)</label>
                          <input type="number" min="50" max="250" value={form.RestingBP} onChange={(e) => setForm({ ...form, RestingBP: Number(e.target.value) })} required />
                        </div>
                        <div className="form-group">
                          <label>Cholesterol (0–600 mg/dL)</label>
                          <input type="number" min="0" max="600" value={form.Cholesterol} onChange={(e) => setForm({ ...form, Cholesterol: Number(e.target.value) })} required />
                          {Number(form.Cholesterol) === 0 && (
                            <span style={{ fontSize: 11, color: '#B06000', background: 'var(--md-moderate-tint)', padding: '3px 6px', borderRadius: 4 }}>
                              0 indicates missing lab value — imputation flag will be logged.
                            </span>
                          )}
                        </div>
                        <div className="form-group">
                          <label>Fasting BS (&gt;120 mg/dL)</label>
                          <select value={form.FastingBS} onChange={(e) => setForm({ ...form, FastingBS: Number(e.target.value) })}>
                            <option value={0}>0 (No)</option>
                            <option value={1}>1 (Yes)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div>
                      <h4 style={{ marginTop: 0, marginBottom: 12, fontSize: 14 }}>Cardiac Exercise Metrics &amp; Context</h4>
                      <div className="grid-2" style={{ gap: 12 }}>
                        <div className="form-group">
                          <label>Chest Pain Type</label>
                          <select value={form.ChestPainType} onChange={(e) => setForm({ ...form, ChestPainType: e.target.value })}>
                            <option value="ASY">ASY (Asymptomatic)</option>
                            <option value="ATA">ATA (Atypical Angina)</option>
                            <option value="NAP">NAP (Non-Anginal)</option>
                            <option value="TA">TA (Typical Angina)</option>
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Resting ECG</label>
                          <select value={form.RestingECG} onChange={(e) => setForm({ ...form, RestingECG: e.target.value })}>
                            <option value="Normal">Normal</option>
                            <option value="ST">ST</option>
                            <option value="LVH">LVH</option>
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Max HR (60–220 bpm)</label>
                          <input type="number" min="60" max="220" value={form.MaxHR} onChange={(e) => setForm({ ...form, MaxHR: Number(e.target.value) })} required />
                        </div>
                        <div className="form-group">
                          <label>Exercise Angina</label>
                          <select value={form.ExerciseAngina} onChange={(e) => setForm({ ...form, ExerciseAngina: e.target.value })}>
                            <option value="N">N</option>
                            <option value="Y">Y</option>
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Oldpeak (-2.0 to 10.0)</label>
                          <input type="number" step="0.1" min="-2" max="10" value={form.Oldpeak} onChange={(e) => setForm({ ...form, Oldpeak: Number(e.target.value) })} required />
                        </div>
                        <div className="form-group">
                          <label>ST Slope</label>
                          <select value={form.ST_Slope} onChange={(e) => setForm({ ...form, ST_Slope: e.target.value })}>
                            <option value="Up">Up</option>
                            <option value="Flat">Flat</option>
                            <option value="Down">Down</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--md-border-light)' }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
                      Optional SaaS Context {liveBmi && <span className="badge badge-low" style={{ marginLeft: 8 }}>BMI: {liveBmi} kg/m²</span>}
                    </div>
                    <div className="grid-4" style={{ gap: 12 }}>
                      <div className="form-group">
                        <label>Height (cm)</label>
                        <input type="number" min="50" max="250" value={form.Height_cm} onChange={(e) => setForm({ ...form, Height_cm: Number(e.target.value) })} />
                      </div>
                      <div className="form-group">
                        <label>Weight (kg)</label>
                        <input type="number" min="15" max="350" value={form.Weight_kg} onChange={(e) => setForm({ ...form, Weight_kg: Number(e.target.value) })} />
                      </div>
                      <div className="form-group">
                        <label>Smoking Status</label>
                        <select value={form.SmokingStatus} onChange={(e) => setForm({ ...form, SmokingStatus: e.target.value })}>
                          <option value="Never">Never</option>
                          <option value="Former">Former</option>
                          <option value="Current">Current</option>
                        </select>
                      </div>
                      <div className="form-group">
                        <label>Diabetes Status</label>
                        <select value={form.DiabetesStatus} onChange={(e) => setForm({ ...form, DiabetesStatus: e.target.value })}>
                          <option value="None">None</option>
                          <option value="Type_1">Type 1</option>
                          <option value="Type_2">Type 2</option>
                        </select>
                      </div>
                      <div className="form-group">
                        <label>Encounter Type</label>
                        <select value={form.EncounterType} onChange={(e) => setForm({ ...form, EncounterType: e.target.value })}>
                          <option value="Routine Health Maintenance">Routine Health Maintenance</option>
                          <option value="Pre-Operative Clearance">Pre-Operative Clearance</option>
                          <option value="Specialist Follow-Up">Specialist Follow-Up</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="sticky-bar">
                    <div style={{ fontSize: 13, color: 'var(--md-text-secondary)' }}>
                      Live Data Completeness: <b className="tabular-nums" style={{ color: 'var(--md-text-primary)' }}>{liveCompleteness}%</b>
                    </div>
                    <div style={{ display: 'flex', gap: 10 }}>
                      <button type="button" className="btn btn-outlined" onClick={() => setForm(INITIAL_FORM)}>
                        <RotateCcw size={15} /> Reset Form
                      </button>
                      <button className="btn btn-primary" type="submit">
                        Run Risk Assessment →
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <div>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16 }}>
                    <input type="file" accept=".csv,.xlsx,.json" onChange={(e) => e.target.files?.[0] && handleBatchUpload(e.target.files[0])} />
                    <button
                      type="button"
                      className="btn btn-outlined"
                      onClick={() => {
                        const csv = 'patient_ref,Age,Sex,ChestPainType,RestingBP,Cholesterol,FastingBS,RestingECG,MaxHR,ExerciseAngina,Oldpeak,ST_Slope\nHS-SAMPLE-01,54,M,ASY,138,246,0,Normal,142,Y,1.4,Flat\n';
                        const blob = new Blob([csv], { type: 'text/csv' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'healthsync_batch_template.csv';
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                    >
                      <Download size={15} /> Sample CSV Template
                    </button>
                  </div>

                  {batchPreview && (
                    <div style={{ marginTop: 16 }}>
                      <div style={{ fontSize: 14, marginBottom: 10 }}>
                        File: <b>{batchPreview.filename}</b> — Valid: <b>{batchPreview.valid_records}</b> / {batchPreview.total_records}
                      </div>
                      {batchPreview.errors?.length > 0 && (
                        <div style={{ marginBottom: 12, padding: 10, background: 'var(--md-high-tint)', borderRadius: 8, fontSize: 12, color: 'var(--md-high)' }}>
                          {batchPreview.errors.map((err, i) => (
                            <div key={i}>Row {err.row}: {err.error}</div>
                          ))}
                        </div>
                      )}
                      {batchPreview.preview?.length > 0 && (
                        <table style={{ marginBottom: 14 }}>
                          <thead>
                            <tr>
                              <th>Patient Ref</th>
                              <th>Age / Sex</th>
                              <th>BP</th>
                              <th>Cholesterol</th>
                              <th>MaxHR</th>
                              <th>ST Slope</th>
                            </tr>
                          </thead>
                          <tbody>
                            {batchPreview.preview.map((row, idx) => (
                              <tr key={idx}>
                                <td>{row.patient_ref}</td>
                                <td className="tabular-nums">{row.Age} / {row.Sex}</td>
                                <td className="tabular-nums">{row.RestingBP}</td>
                                <td className="tabular-nums">{row.Cholesterol}</td>
                                <td className="tabular-nums">{row.MaxHR}</td>
                                <td>{row.ST_Slope}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      <button className="btn btn-primary" onClick={handleRunBatch}>
                        Run Batch Analysis
                      </button>
                    </div>
                  )}

                  {batchResults && (
                    <div style={{ marginTop: 20 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <div className="pill-tabs">
                          <button className={`pill-tab ${triageTab === 'review' ? 'active' : ''}`} onClick={() => setTriageTab('review')}>
                            Needs Review First ({flaggedBatchRows.length})
                          </button>
                          <button className={`pill-tab ${triageTab === 'all' ? 'active' : ''}`} onClick={() => setTriageTab('all')}>
                            All Records ({batchResults.length})
                          </button>
                        </div>
                        {flaggedBatchRows.length > 0 && (
                          <button
                            className="btn btn-outlined"
                            onClick={() => {
                              const header = 'patient_ref,risk_probability,risk_tier,data_completeness\n';
                              const body = flaggedBatchRows.map((r) => `${r.patient_ref},${r.prediction_probability},${r.risk_tier},${r.data_completeness}`).join('\n');
                              const blob = new Blob([header + body], { type: 'text/csv' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = 'healthsync_flagged_triage.csv';
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                          >
                            <Download size={14} /> Export Flagged CSV
                          </button>
                        )}
                      </div>
                      <table>
                        <thead>
                          <tr>
                            <th>Patient Ref</th>
                            <th>P(CVD)</th>
                            <th>Risk Tier</th>
                            <th>Flags</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayedBatchRows.map((r) => (
                            <tr key={r.id}>
                              <td className="tabular-nums">{r.patient_ref}</td>
                              <td className="tabular-nums">{(r.prediction_probability * 100).toFixed(1)}%</td>
                              <td><RiskBadge tier={r.risk_tier} /></td>
                              <td>
                                {r.cholesterol === 0 && <span className="badge badge-moderate" style={{ marginRight: 4 }}>Chol Imputed</span>}
                                {r.ood_flags?.length > 0 && <span className="badge badge-moderate">OOD</span>}
                              </td>
                              <td>
                                <button className="btn btn-outlined" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => openAssessmentDetail(r.id)}>
                                  Inspect
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {screen === 'results' && activeResult && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card" style={{ padding: '12px 18px', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--md-text-secondary)', marginRight: 4 }}>Inputs:</span>
                {activeBaseline && (
                  <>
                    <span className="badge" style={{ background: '#F1F3F4', color: 'var(--md-text-primary)' }}>{activeBaseline.Age}y / {activeBaseline.Sex}</span>
                    <span className="badge" style={{ background: '#F1F3F4', color: 'var(--md-text-primary)' }}>BP {activeBaseline.RestingBP} mmHg</span>
                    <span className="badge" style={{ background: '#F1F3F4', color: 'var(--md-text-primary)' }}>Chol {activeBaseline.Cholesterol} mg/dL</span>
                    <span className="badge" style={{ background: '#F1F3F4', color: 'var(--md-text-primary)' }}>HR {activeBaseline.MaxHR} bpm</span>
                    <span className="badge" style={{ background: '#F1F3F4', color: 'var(--md-text-primary)' }}>Oldpeak {activeBaseline.Oldpeak}</span>
                    <span className="badge" style={{ background: '#F1F3F4', color: 'var(--md-text-primary)' }}>{activeBaseline.ChestPainType} · {activeBaseline.ST_Slope}</span>
                  </>
                )}
              </div>
              <div className="grid-2">
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>
                      Patient Ref: <b className="tabular-nums">{activeResult.patient_ref}</b>
                      {activeResult.bmi && <span> · BMI {activeResult.bmi} kg/m²</span>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16, margin: '6px 0' }}>
                      <div className="tabular-nums" style={{ fontSize: 36, fontWeight: 700 }}>
                        {(activeResult.prediction_probability * 100).toFixed(1)}%
                        {activeResult.sensitivity_band != null && (
                          <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--md-text-secondary)', marginLeft: 8 }}>
                            ± {(activeResult.sensitivity_band * 100).toFixed(1)}%
                          </span>
                        )}
                      </div>
                      <RiskGauge probability={activeResult.prediction_probability} tier={activeResult.risk_tier} />
                    </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <RiskBadge tier={activeResult.risk_tier} />
                        {activeResult.cholesterol === 0 && (
                          <span className="badge badge-moderate" title="Cholesterol Imputed (median 237 mg/dL used because value was missing/0)">
                            Cholesterol Imputed
                          </span>
                        )}
                        {activeResult.ood_flags?.length > 0 && (
                          <span className="badge badge-moderate" title={activeResult.ood_flags.join('; ')}>
                            <AlertTriangle size={12} /> Outside Training Distribution
                          </span>
                        )}
                        {activeResult.longitudinal_delta != null && (
                          <span className="badge" style={{ background: '#F1F3F4', color: 'var(--md-text-primary)' }}>
                            {activeResult.longitudinal_delta > 0 ? '↑' : '↓'} {Math.abs(activeResult.longitudinal_delta)}% vs. {activeResult.previous_date}
                          </span>
                        )}
                        <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 6 }}>
                          <button
                            className="btn btn-outlined"
                            style={{ padding: '4px 10px', fontSize: 12 }}
                            onClick={() => setShowOptions((prev) => !prev)}
                          >
                            Options
                          </button>
                          {showOptions && (
                            <div
                              ref={optionsRef}
                              style={{
                                position: 'absolute',
                                top: 30,
                                right: 0,
                                background: '#FFFFFF',
                                border: '1px solid var(--md-border)',
                                borderRadius: 8,
                                boxShadow: 'var(--md-shadow)',
                                zIndex: 60,
                                minWidth: 200,
                                padding: '6px 0',
                                animation: 'fadeSlideIn 0.18s cubic-bezier(0.2, 0, 0, 1)',
                              }}
                            >
                              <button
                                className="btn btn-primary"
                                style={{
                                  width: '100%',
                                  padding: '8px 12px',
                                  textAlign: 'left',
                                  fontSize: 12,
                                  border: 'none',
                                  background: 'transparent',
                                  color: 'var(--md-primary)',
                                  borderBottom: '1px solid var(--md-border-light)',
                                }}
                                onClick={async () => {
                                  setShowOptions(false);
                                  try {
                                    const url = await api.fetchPdfBlobUrl(activeResult.id);
                                    setPdfPreviewUrl(url);
                                  } catch (err) {
                                    pushToast(err.message);
                                  }
                                }}
                              >
                                <Eye size={14} style={{ marginRight: 6 }} /> Preview 1-Page PDF
                              </button>
                              <button
                                className="btn btn-primary"
                                style={{
                                  width: '100%',
                                  padding: '8px 12px',
                                  textAlign: 'left',
                                  fontSize: 12,
                                  border: 'none',
                                  background: 'transparent',
                                  color: 'var(--md-primary)',
                                  borderBottom: '1px solid var(--md-border-light)',
                                }}
                                onClick={() => {
                                  api.downloadPdf(activeResult.id, activeResult.patient_ref);
                                  setShowOptions(false);
                                }}
                              >
                                <Download size={14} style={{ marginRight: 6 }} /> Export 1-Page PDF
                              </button>
                              <button
                                className="btn btn-primary"
                                style={{
                                  width: '100%',
                                  padding: '8px 12px',
                                  textAlign: 'left',
                                  fontSize: 12,
                                  border: 'none',
                                  background: 'transparent',
                                  color: 'var(--md-primary)',
                                  borderBottom: '1px solid var(--md-border-light)',
                                }}
                                onClick={() => {
                                  const top2 = (activeResult.attributions || []).slice(0, 2).map((a) => a.feature_name).join(', ');
                                  const brief = `CardioPrism Brief | ${activeResult.patient_ref} | ${activeResult.risk_tier} Risk (${(activeResult.prediction_probability * 100).toFixed(1)}%)\nTop Drivers: ${top2}\nModel: ${activeResult.model_version} | Completeness: ${activeResult.data_completeness}%`;
                                  navigator.clipboard?.writeText(brief);
                                  pushToast('Clinical note copied');
                                  setShowOptions(false);
                                }}
                              >
                                <Save size={14} style={{ marginRight: 6 }} /> Copy Note
                              </button>
                              <button
                                className="btn btn-primary"
                                style={{
                                  width: '100%',
                                  padding: '8px 12px',
                                  textAlign: 'left',
                                  fontSize: 12,
                                  border: 'none',
                                  background: 'transparent',
                                  color: 'var(--md-primary)',
                                  borderBottom: '1px solid var(--md-border-light)',
                                }}
                                onClick={() => {
                                  setShowOptions(false);
                                  setShowOverride(true);
                                }}
                              >
                                <ShieldAlert size={14} style={{ marginRight: 6 }} /> Flag / Disagree
                              </button>
                              <button
                                className="btn btn-primary"
                                style={{
                                  width: '100%',
                                  padding: '8px 12px',
                                  textAlign: 'left',
                                  fontSize: 12,
                                  border: 'none',
                                  background: 'transparent',
                                  color: 'var(--md-primary)',
                                }}
                                onClick={() => {
                                  api.downloadFhir(activeResult.id, activeResult.patient_ref);
                                  setShowOptions(false);
                                }}
                              >
                                FHIR R4
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                  </div>

                </div>

                <p style={{ fontSize: 13, color: 'var(--md-text-secondary)', marginTop: 14 }}>
                  {activeResult.clinical_summary}
                </p>

                {activeResult.longitudinal_diff && (
                  <div style={{ padding: 12, background: 'var(--md-canvas)', borderRadius: 10, border: '1px solid var(--md-border-light)', fontSize: 12, marginBottom: 12 }}>
                    <div style={{ fontWeight: 600, marginBottom: 6, color: 'var(--md-text-primary)' }}>
                      Missing-Data-Aware Longitudinal Diff
                    </div>
                    {activeResult.longitudinal_diff.physiological?.length === 0 &&
                    activeResult.longitudinal_diff.missing_artifacts?.length === 0 ? (
                      <span className="badge badge-low">No vital or lab changes since previous visit (identical profile)</span>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {(activeResult.longitudinal_diff.physiological || []).map((item, idx) => (
                          <span key={`p-${idx}`} className="badge" style={{ background: 'var(--md-primary-tint)', color: '#174EA6' }}>
                            {item}
                          </span>
                        ))}
                        {(activeResult.longitudinal_diff.missing_artifacts || []).map((item, idx) => (
                          <span key={`m-${idx}`} className="badge badge-moderate">
                            {item}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <LongitudinalSparkline history={activeResult.longitudinal_history} />

                {showOverride && (
                  <div style={{ padding: 12, background: 'var(--md-moderate-tint)', borderRadius: 8, margin: '12px 0' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Record Clinician Override / Disagreement</div>
                    <select value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} style={{ width: '100%', padding: 6, marginBottom: 6 }}>
                      <option value="Borderline labs">Borderline labs</option>
                      <option value="Patient history overrides">Patient history overrides</option>
                      <option value="Known measurement error">Known measurement error</option>
                      <option value="Other">Other</option>
                    </select>
                    <input
                      placeholder="Optional clinical rationale..."
                      value={overrideNote}
                      onChange={(e) => setOverrideNote(e.target.value)}
                      style={{ width: '100%', padding: 6, marginBottom: 8 }}
                    />
                    <button
                      className="btn btn-primary"
                      onClick={async () => {
                        await api.flagOverride(activeResult.id, overrideReason, overrideNote);
                        setShowOverride(false);
                        setOverrideNote('');
                        pushToast('Override logged to audit trail');
                        loadWorkspace();
                      }}
                    >
                      Submit Override
                    </button>
                  </div>
                )}

                <div style={{ fontSize: 12, color: 'var(--md-text-secondary)', marginTop: 10 }}>
                  Data Completeness: <b className="tabular-nums">{activeResult.data_completeness}%</b> · Model: {activeResult.model_version}
                </div>

                <h4 style={{ marginTop: 18, marginBottom: 10 }}>
                  Clinical Driver Insights {cfResult ? '(Live What-If Simulation)' : '(Integrated Gradients)'}
                </h4>
                {(() => {
                  const sourceAttrs = cfResult?.attributions || activeResult.attributions || [];
                  const nonZero = sourceAttrs.filter((a) => Math.abs(a.attribution_value) >= 0.0005);
                  const maxAbs = Math.max(0.01, ...nonZero.slice(0, 8).map((a) => Math.abs(a.attribution_value)));
                  const formatName = (name) =>
                    name
                      .replace('cholesterol_missing', 'Cholesterol Missing (Imputed)')
                      .replace('ChestPainType_', 'Chest Pain: ')
                      .replace('RestingECG_', 'Resting ECG: ')
                      .replace('ExerciseAngina_', 'Exercise Angina: ')
                      .replace('ST_Slope_', 'ST Slope: ')
                      .replace('Sex_', 'Sex: ');

                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {nonZero.slice(0, 6).map((a) => {
                        const pct = Math.min(100, (Math.abs(a.attribution_value) / maxAbs) * 100);
                        const isPos = a.attribution_value > 0;
                        return (
                          <div key={a.feature_name}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                              <span>{formatName(a.feature_name)}</span>
                              <span className="tabular-nums" style={{ color: isPos ? 'var(--md-high)' : 'var(--md-low)', fontWeight: 500 }}>
                                {isPos ? '+' : ''}{a.attribution_value.toFixed(4)}
                              </span>
                            </div>
                            <div style={{ height: 6, background: '#F1F3F4', borderRadius: 4, overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: isPos ? 'var(--md-high)' : 'var(--md-low)', transition: 'width 0.25s ease' }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {(() => {
                const res = activeResult;
                const prob = res ? (res.prediction_probability ?? 0) : 0;
                const pct = (prob * 100).toFixed(1);
                const tier = res?.risk_tier === 'High'
                  ? 'High'
                  : res?.risk_tier === 'Moderate'
                    ? 'Moderate'
                    : res?.risk_tier === 'Low'
                      ? 'Low'
                      : prob > 0.65
                        ? 'High'
                        : prob > 0.2
                          ? 'Moderate'
                          : 'Low';
                const tierCls = tier === 'Low' ? 'badge-low' : tier === 'Moderate' ? 'badge-moderate' : 'badge-high';
                const tierLabel = tier === 'Low' ? 'Low (<20%)' : tier === 'Moderate' ? 'Moderate (20–65%)' : 'High (>65%)';
                const attrs = (res && res.attributions) || [];
                const filtered = attrs.filter((a) => Math.abs(a.attribution_value) >= 0.0005);
                const positives = filtered
                  .filter((a) => a.attribution_value > 0)
                  .sort((a, b) => b.attribution_value - a.attribution_value)
                  .slice(0, 3);
                const negatives = filtered
                  .filter((a) => a.attribution_value < 0)
                  .sort((a, b) => a.attribution_value - b.attribution_value)
                  .slice(0, 3);
                const plainLabel = (name) => {
                  const map = {
                    RESTINGBP: 'blood pressure at rest',
                    Cholesterol: 'cholesterol (blood fat)',
                    MaxHR: 'maximum heart rate',
                    Oldpeak: 'heart stress test reading',
                    FastingBS: 'blood sugar when fasting',
                    Age: 'age',
                    Sex_M: 'being male',
                    Sex_F: 'being female',
                    ChestPainType_ASY: 'no chest pain during exercise',
                    ChestPainType_ATA: 'anginal chest pain',
                    ChestPainType_NAP: 'non-anginal chest pain',
                    ChestPainType_TA: 'typical angina chest pain',
                    ExerciseAngina_Y: 'chest pain when exercising',
                    ExerciseAngina_N: 'no chest pain when exercising',
                    ST_Slope_Flat: 'flat heart stress test pattern',
                    ST_Slope_Up: 'up-sloping heart stress test pattern',
                    ST_Slope_Down: 'down-sloping heart stress test pattern',
                    RestingECG_Normal: 'normal resting ECG',
                    RestingECG_ST: 'ST-segment change on resting ECG',
                    RestingECG_LVH: 'left ventricular hypertrophy',
                    FastingBS_0: 'normal fasting blood sugar',
                    FastingBS_1: 'elevated fasting blood sugar',
                  };
                  if (name in map) return map[name];
                  const parts = name.split(/(?=[A-Z])|_/).filter(Boolean);
                  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ');
                };
                const driverPct = (v) => Math.min(100, Math.abs(Number(v)) * 100);
                const topDrivers = positives.map((a) => plainLabel(a.feature_name)).join(', ') || 'none';
                const protectors = negatives.map((a) => plainLabel(a.feature_name)).join(', ') || 'none';
                const summarySentence = `Your risk goes up mainly because of ${topDrivers}, and comes down a bit because of ${protectors}.`;
                const recText =
                  tier === 'Low'
                    ? 'Keep up healthy habits and get routine checkups; contact your doctor if you notice new symptoms.'
                    : tier === 'Moderate'
                      ? 'Talk to a doctor about lifestyle changes (diet, activity, blood pressure) and possibly more tests.'
                      : 'Contact a doctor soon to discuss next steps and ways to lower your risk.';
                return (
                  <div className="card" style={{ marginTop: 10 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
                  <Info size={16} style={{ color: 'var(--md-primary)', flexShrink: 0 }} />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 600, color: 'var(--md-text-primary)', marginBottom: 6 }}>
                      Explainable AI
                    </div>
                    <p style={{ fontSize: 12.5, color: 'var(--md-text-secondary)', lineHeight: 1.5, margin: 0 }}>
                      A plain-language breakdown of what is driving this result, so you can understand it without a medical background.
                    </p>
                  </div>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--md-text-primary)', marginBottom: 6 }}>What this means</div>
                  <p style={{ fontSize: 13, color: 'var(--md-text-secondary)', lineHeight: 1.5, margin: 0 }}>
                    Your estimated chance of a cardiovascular (heart/blood-vessel) problem is <b className="tabular-nums">{pct}%</b> &mdash; doctors would call this <b className={"badge " + tierCls}>{tierLabel}</b> risk.
                  </p>
                </div>

                {positives.length > 0 && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--md-text-primary)', marginBottom: 6 }}>Why &mdash; top risk drivers</div>
                    <p style={{ fontSize: 12.5, color: 'var(--md-text-secondary)', lineHeight: 1.5, margin: '0 0 8px 0' }}>These factors raise the estimated risk:</p>
                    <ul style={{ margin: 0, paddingLeft: 16, color: 'var(--md-text-secondary)', lineHeight: 1.5 }}>
                      {positives.map((a) => (
                        <li key={a.feature_name} style={{ marginBottom: 5, fontSize: 13 }}>
                          {plainLabel(a.feature_name)} &mdash; this raises the risk by roughly <b className="tabular-nums">{driverPct(a.attribution_value)}%</b>.
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {negatives.length > 0 && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--md-text-primary)', marginBottom: 6 }}>What helps &mdash; protective factors</div>
                    <p style={{ fontSize: 12.5, color: 'var(--md-text-secondary)', lineHeight: 1.5, margin: '0 0 8px 0' }}>These factors lower the estimated risk:</p>
                    <ul style={{ margin: 0, paddingLeft: 16, color: 'var(--md-text-secondary)', lineHeight: 1.5 }}>
                      {negatives.map((a) => (
                        <li key={a.feature_name} style={{ marginBottom: 5, fontSize: 13 }}>
                          {plainLabel(a.feature_name)} &mdash; this lowers the risk by roughly <b className="tabular-nums">{driverPct(a.attribution_value)}%</b>.
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div style={{ marginBottom: 14, padding: 10, background: 'var(--md-low-tint)', borderRadius: 8, border: '1px solid var(--md-border-light)' }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--md-text-primary)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={14} style={{ color: 'var(--md-low)' }} /> Simple summary
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--md-text-secondary)', lineHeight: 1.5, margin: 0 }}>{summarySentence}</p>
                </div>

                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--md-text-primary)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={14} style={{ color: tier === "High" ? 'var(--md-high)' : 'var(--md-moderate)' }} /> What to do next
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--md-text-secondary)', lineHeight: 1.5, margin: 0 }}>{recText}</p>
                </div>
              </div>
                );
              })()
              }

              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ marginTop: 0, fontSize: 16 }}>Interactive "What-If" Counterfactual Simulation</h3>
                  <span className="badge" style={{ background: '#F1F3F4', color: 'var(--md-text-secondary)' }}>
                    <Lock size={12} /> Age &amp; Sex Locked
                  </span>
                </div>
                <p style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>
                  Adjust modifiable clinical targets or compute the minimum change needed to drop risk tier.
                </p>
                <button
                  className="btn btn-outlined"
                  style={{ marginBottom: 14 }}
                  onClick={async () => {
                    if (!activeBaseline) return;
                    const best = await api.minimumCounterfactual(activeBaseline);
                    if (best) {
                      setCfOverrides({ ...cfOverrides, ...best.overrides });
                      setCfResult(best);
                      pushToast(
                        best.already_lowest_tier
                          ? 'Patient is already in Low Risk tier'
                          : 'Minimum counterfactual computed'
                      );
                    }
                  }}
                >
                  Find Minimum Change to Drop Tier
                </button>
                <div className="form-group" style={{ marginBottom: 12 }}>
                  <label>
                    Cholesterol: {cfOverrides.Cholesterol === 0 ? '0 (Missing / Imputed 237 mg/dL)' : `${cfOverrides.Cholesterol} mg/dL`}
                  </label>
                  <input
                    type="range"
                    min="100"
                    max={Math.max(400, Number(cfOverrides.Cholesterol) || 237)}
                    value={cfOverrides.Cholesterol === 0 ? 237 : cfOverrides.Cholesterol}
                    onChange={(e) => handleCounterfactual({ ...cfOverrides, Cholesterol: Number(e.target.value) })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 12 }}>
                  <label>Resting BP: {cfOverrides.RestingBP} mmHg</label>
                  <input type="range" min="50" max="250" value={cfOverrides.RestingBP} onChange={(e) => handleCounterfactual({ ...cfOverrides, RestingBP: Number(e.target.value) })} />
                </div>
                <div className="form-group" style={{ marginBottom: 12 }}>
                  <label>Max HR: {cfOverrides.MaxHR} bpm</label>
                  <input type="range" min="60" max="220" value={cfOverrides.MaxHR} onChange={(e) => handleCounterfactual({ ...cfOverrides, MaxHR: Number(e.target.value) })} />
                </div>
                <div className="grid-2" style={{ gap: 10, marginBottom: 14 }}>
                  <div className="form-group">
                    <label>Oldpeak: {cfOverrides.Oldpeak}</label>
                    <input type="range" step="0.1" min="-2" max="10" value={cfOverrides.Oldpeak} onChange={(e) => handleCounterfactual({ ...cfOverrides, Oldpeak: Number(e.target.value) })} />
                  </div>
                  <div className="form-group">
                    <label>Fasting BS (&gt;120 mg/dL)</label>
                    <select value={cfOverrides.FastingBS} onChange={(e) => handleCounterfactual({ ...cfOverrides, FastingBS: Number(e.target.value) })}>
                      <option value={0}>0 (Normal)</option>
                      <option value={1}>1 (Elevated)</option>
                    </select>
                  </div>
                </div>
                {cfResult && (
                  <div style={{ padding: 14, background: 'var(--md-canvas)', borderRadius: 8, border: '1px solid var(--md-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>
                        Before → After: {(activeResult.prediction_probability * 100).toFixed(1)}% → {(cfResult.simulated_probability * 100).toFixed(1)}%
                      </div>
                      <div className="tabular-nums" style={{ fontSize: 26, fontWeight: 700, margin: '4px 0' }}>
                        {(cfResult.simulated_probability * 100).toFixed(1)}%
                      </div>
                      <RiskBadge tier={cfResult.simulated_tier} />
                    </div>
                    <button
                      className="btn btn-primary"
                      onClick={async () => {
                        await api.saveCounterfactual(activeResult.id, {
                          modified_features: cfOverrides,
                          simulated_probability: cfResult.simulated_probability,
                          simulated_tier: cfResult.simulated_tier,
                        });
                        pushToast('Scenario saved');
                        loadWorkspace();
                      }}
                    >
                      <Save size={15} /> Save Scenario
                    </button>
                  </div>
                )}

                </div>
                <hr style={{ border: 'none', borderTop: '1px solid var(--md-border-light)', margin: '20px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--md-text-secondary)', marginBottom: 6 }}>Clinician Follow-Up Notes &amp; Care Plan</div>
                    <div style={{ fontSize: 13, color: 'var(--md-text-primary)' }}>
                      {notesText || 'No notes recorded yet.'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--md-text-secondary)', marginTop: 4 }}>
                      Actions: {followUpActions.length ? followUpActions.join(', ') : 'None'}
                    </div>
                  </div>
                  <button
                    className="btn btn-primary"
                    onClick={async () => {
                      await openCarePlanAssessment(activeResult.id, activeResult.patient_ref);
                      setScreen('careplan');
                    }}
                  >
                    View Care Plan →
                  </button>
                </div>
              </div>
            </div>
          )}

          {screen === 'history' && (
            <div className="card">
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
                <input
                  placeholder="Filter by Patient Ref..."
                  value={filterRef}
                  onChange={(e) => setFilterRef(e.target.value)}
                  style={{ padding: '8px 12px', border: '1px solid var(--md-border)', borderRadius: 6 }}
                />
                <div className="pill-tabs">
                  {['All', 'High', 'Moderate', 'Low', 'Flagged', 'Batch'].map((f) => (
                    <button key={f} className={`pill-tab ${historyFilter === f ? 'active' : ''}`} onClick={() => setHistoryFilter(f)}>
                      {f}
                    </button>
                  ))}
                </div>
                <button className="btn btn-outlined" style={{ marginLeft: 'auto' }} onClick={() => api.downloadCsv()}>
                  <Download size={16} /> Export CSV
                </button>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Patient Ref</th>
                    <th>P(CVD)</th>
                    <th>Risk Tier</th>
                    <th>Completeness</th>
                    <th>Source</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAssessments.map((a) => (
                    <tr key={a.id}>
                      <td className="tabular-nums">#{a.id}</td>
                      <td className="tabular-nums">
                        {a.patient_ref} {a.is_flagged && <span className="badge badge-moderate" style={{ marginLeft: 4 }}>Override</span>}
                      </td>
                      <td className="tabular-nums">{(a.prediction_probability * 100).toFixed(1)}%</td>
                      <td><RiskBadge tier={a.risk_tier} /></td>
                      <td className="tabular-nums">{a.data_completeness}%</td>
                      <td>{a.input_source}</td>
                      <td style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-outlined" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => openAssessmentDetail(a.id)}>
                          View
                        </button>
                        <button className="btn btn-outlined" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => api.downloadPdf(a.id, a.patient_ref)}>
                          PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {screen === 'settings' && (
            <>
              <div className="grid-2">
                <div className="card">
                  <h3 style={{ marginTop: 0 }}>Model &amp; Data Governance</h3>
                <p style={{ fontSize: 13, color: 'var(--md-text-secondary)', marginBottom: 10 }}>
                  Active Engine: <b>{health?.model_version}</b> &nbsp;|&nbsp; Encoded Features: <b>{health?.features_count}</b> &nbsp;|&nbsp; Calibration Temperature (T): <b>{health?.temperature}</b>
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
                  {[['Mean CV Accuracy', health?.training_metrics?.mean_cv_accuracy], ['AUC-ROC', health?.training_metrics?.auc_roc], ['PR-AUC', health?.training_metrics?.pr_auc], ['Brier Score', health?.training_metrics?.brier_score], ['Sensitivity', health?.training_metrics?.sensitivity], ['Specificity', health?.training_metrics?.specificity]].map(([label, val]) => (
                    <div key={label} style={{ padding: '8px 12px', background: '#F1F3F4', borderRadius: 8, fontSize: 12, border: '1px solid var(--md-border-light)' }}>
                      <div style={{ fontSize: 11, color: 'var(--md-text-secondary)', marginBottom: 2 }}>{label}</div>
                      <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 600 }}>{val != null ? (typeof val === 'number' ? (val * 100).toFixed(1) + '%' : val) : '—'}</div>
                    </div>
                  ))}
                  <div style={{ padding: '8px 12px', background: '#F1F3F4', borderRadius: 8, fontSize: 12, border: '1px solid var(--md-border-light)' }}>
                    <div style={{ fontSize: 11, color: 'var(--md-text-secondary)', marginBottom: 2 }}>Dataset Size</div>
                    <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 600 }}>{health?.training_metrics?.dataset_size ?? 918}</div>
                  </div>
                </div>
                <p style={{ fontSize: 13, color: 'var(--md-text-secondary)' }}>
                  Stratified 5-Fold CV on UCI + Kaggle Heart Failure cohorts (n={health?.training_metrics?.dataset_size ?? 918}, 21 encoded features).
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
                  <button className="btn btn-outlined" onClick={() => api.downloadCsv()}>
                    <Download size={16} /> Export All CSV
                  </button>
                  <button className="btn btn-outlined" onClick={() => api.downloadSnapshot()}>
                    <Download size={16} /> Download Snapshot (.zip)
                  </button>
                  <button className="btn btn-outlined" style={{ color: 'var(--md-high)', borderColor: 'var(--md-high)' }} onClick={() => setShowResetModal(true)}>
                    <Trash2 size={16} /> Clear Local Database
                  </button>
                </div>
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Security &amp; Access</h3>
                <p style={{ fontSize: 13, color: 'var(--md-text-secondary)', marginBottom: 12 }}>
                  Single-user clinician session. Change your workstation password below; the token is stored in
                  localStorage and expires after 8 hours.
                </p>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--md-text-secondary)', display: 'block', marginBottom: 6 }}>Current Password</label>
                  <input
                    type="password"
                    value={cpw}
                    onChange={(e) => setCpw(e.target.value)}
                    placeholder="••••••••"
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--md-border)', borderRadius: 6, fontSize: 13 }}
                  />
                </div>
                <div style={{ marginBottom: 16 }}>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--md-text-secondary)', display: 'block', marginBottom: 6 }}>New Password</label>
                  <input
                    type="password"
                    value={npw}
                    onChange={(e) => setNpw(e.target.value)}
                    placeholder="••••••••"
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--md-border)', borderRadius: 6, fontSize: 13 }}
                  />
                </div>
                <button
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  onClick={async () => {
                    try {
                      await api.changePassword(cpw, npw);
                      setCpw(''); setNpw('');
                      pushToast('Password updated');
                    } catch (err) {
                      pushToast(`Password change failed: ${err.message}`);
                    }
                  }}
                >
                  Change Password
                </button>
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--md-border-light)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button className="btn btn-outlined" onClick={downloadAuditCsv}>
                    <Download size={14} style={{ marginRight: 4 }} /> Export Audit CSV
                  </button>
                  <button
                    className="btn btn-outlined"
                    style={{ color: 'var(--md-high)', borderColor: 'var(--md-high)' }}
                    onClick={() => {
                      setToken(null);
                      setAuthed(false);
                      pushToast('Session cleared — sign in again');
                    }}
                  >
                    <LogOut size={14} style={{ marginRight: 4 }} /> Clear Session
                  </button>
                </div>
              </div>
            </div>
              <div className="card" style={{ marginTop: '20px' }}>
                <h3 style={{ marginTop: 0 }}>Audit Trail Log</h3>
                <table>
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Target</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.slice(0, 8).map((log) => (
                      <tr key={log.id}>
                        <td><b>{log.action}</b></td>
                        <td className="tabular-nums">{log.target_ref}</td>
                        <td>{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card" style={{ marginTop: '20px' }}>
                <h3 style={{ marginTop: 0 }}>Batch Ingestion Job History</h3>
                {batches.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--md-text-secondary)' }}>No batch jobs executed yet.</div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Job ID</th>
                        <th>Filename</th>
                        <th>Status</th>
                        <th>Processed / Total</th>
                        <th>Created</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batches.map((b) => (
                        <tr key={b.id}>
                          <td className="tabular-nums">#{b.id}</td>
                          <td>{b.filename}</td>
                          <td><span className={`badge ${b.status === 'completed' ? 'badge-low' : 'badge-moderate'}`}>{b.status}</span></td>
                          <td className="tabular-nums">{b.processed_records} / {b.total_records}</td>
                          <td className="tabular-nums">{b.created_at?.slice(0, 16)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}

          {screen === 'careplan' &&
            (selectedPatient === null ? (
              <div className="card" style={{ maxWidth: 720, margin: '0 auto' }}>
                <div style={{ marginBottom: 16 }}>
                  <h3 style={{ margin: 0, fontSize: 18 }}>Care Plan — Select Patient</h3>
                  <p style={{ fontSize: 13, color: 'var(--md-text-secondary)', margin: '6px 0 0' }}>
                    Choose a patient to load their most recent assessment and build a care plan. Each patient is listed once, at their latest visit.
                  </p>
                </div>
                {latestAssessmentByPatient.length === 0 ? (
                  <div style={{ padding: 24, textAlign: 'center', color: 'var(--md-text-secondary)', fontSize: 13 }}>
                    No assessments available. Run a New Assessment first.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {latestAssessmentByPatient.map(({ patient_ref, assessment }) => (
                      <button
                        key={patient_ref}
                        type="button"
                        onClick={() => openCarePlanAssessment(assessment.id, patient_ref)}
                        style={{
                          width: '100%',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 12,
                          padding: '12px 14px',
                          textAlign: 'left',
                          background: 'var(--md-surface)',
                          border: '1px solid var(--md-border)',
                          borderRadius: 8,
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          transition: 'border-color 0.18s ease, background 0.18s ease, transform 0.12s ease',
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--md-primary)'; e.currentTarget.style.background = 'var(--md-primary-tint)'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--md-border)'; e.currentTarget.style.background = 'var(--md-surface)'; }}
                        onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--md-primary)'; e.currentTarget.style.background = 'var(--md-primary-tint)'; }}
                        onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--md-border)'; e.currentTarget.style.background = 'var(--md-surface)'; }}
                      >
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>
                            <b className="tabular-nums">{patient_ref}</b>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--md-text-secondary)', marginTop: 2 }}>
                            Latest visit: {assessment.created_at ? new Date(assessment.created_at).toLocaleString() : 'N/A'} · #{assessment.id}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span className="tabular-nums" style={{ fontSize: 16, fontWeight: 700 }}>
                            {(assessment.prediction_probability * 100).toFixed(1)}%
                          </span>
                          <RiskBadge tier={assessment.risk_tier} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : selectedAssessment ? (
              <div className="card" style={{ maxWidth: 860, margin: '0 auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--md-text-secondary)' }}>Patient Ref</span>
                      <b className="tabular-nums">{selectedAssessment.patient_ref}</b>
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 700 }}>
                      {(selectedAssessment.prediction_probability * 100).toFixed(1)}% CVD Risk{' '}
                      <RiskBadge tier={selectedAssessment.risk_tier} style={{ marginLeft: 8, fontSize: 12, padding: '2px 8px' }} />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--md-text-secondary)', marginTop: 4 }}>
                      Assessment #{selectedAssessment.id} &nbsp;·&nbsp; {selectedAssessment.created_at?.slice(0, 16) || 'N/A'} UTC
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} className="no-print">
                    <button className="btn btn-outlined" onClick={() => window.print()}>
                      <Printer size={14} style={{ marginRight: 4 }} /> Print Care Plan
                    </button>
                    <button className="btn btn-outlined" onClick={resetCarePlanSelection}>
                      Change Patient
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        loadDetailIntoResults(selectedAssessment);
                        setScreen('results');
                      }}
                    >
                      <RotateCcw size={14} style={{ marginRight: 4 }} /> Back to Results
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: 18, padding: 14, borderRadius: 12, background: 'var(--md-surface-alt)', border: '1px solid var(--md-border-light)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>Personalised Follow-Up Checklist ({followUpActions.length} selected)</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <label style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>Follow-Up Window:</label>
                      <select
                        value={followUpWindow}
                        onChange={(e) => setFollowUpWindow(e.target.value)}
                        style={{ padding: '5px 10px', borderRadius: 8, border: '1px solid var(--md-border)', background: 'var(--md-surface)', color: 'var(--md-text-primary)', fontSize: 12 }}
                      >
                        <option value="Within 48 hours">Within 48 hours</option>
                        <option value="2 weeks">2 weeks</option>
                        <option value="1 month">1 month</option>
                        <option value="3 months">3 months</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                    {Array.from(new Set(['Order Lipid Panel', 'Schedule Stress ECG', 'Lifestyle Counseling', 'Cardiology Referral', ...followUpActions])).map((act) => {
                      const checked = followUpActions.includes(act);
                      return (
                        <label
                          key={act}
                          style={{
                            fontSize: 12,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            cursor: 'pointer',
                            padding: '6px 10px',
                            borderRadius: 20,
                            border: `1px solid ${checked ? 'var(--md-primary)' : 'var(--md-border)'}`,
                            background: checked ? 'var(--md-primary-tint)' : 'var(--md-surface)',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setFollowUpActions((prev) =>
                                checked ? prev.filter((x) => x !== act) : [...prev, act]
                              )
                            }
                            style={{ accentColor: 'var(--md-primary)' }}
                          />
                          {act}
                        </label>
                      );
                    })}
                  </div>
                  <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      placeholder="Add custom order or follow-up action..."
                      value={customActionInput}
                      onChange={(e) => setCustomActionInput(e.target.value)}
                      style={{ flex: '1 1 220px', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--md-border)', background: 'var(--md-surface)', color: 'var(--md-text-primary)', fontSize: 12 }}
                    />
                    <button
                      type="button"
                      className="btn btn-outlined"
                      style={{ padding: '6px 12px', fontSize: 12 }}
                      onClick={() => {
                        const item = customActionInput.trim();
                        if (!item) return;
                        if (!followUpActions.includes(item)) setFollowUpActions((prev) => [...prev, item]);
                        setCustomActionInput('');
                      }}
                    >
                      <Plus size={14} /> Add Action
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: 18, padding: 14, borderRadius: 12, background: 'var(--md-surface-alt)', border: '1px solid var(--md-border-light)' }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Personalised Clinical Goals &amp; Guidance</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
                    <div className="form-group" style={{ flex: '1 1 180px' }}>
                      <label>Target Blood Pressure</label>
                      <input
                        value={carePlanTargets.target_bp}
                        onChange={(e) => setCarePlanTargets({ ...carePlanTargets, target_bp: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ flex: '1 1 180px' }}>
                      <label>Target Cholesterol</label>
                      <input
                        value={carePlanTargets.target_chol}
                        onChange={(e) => setCarePlanTargets({ ...carePlanTargets, target_chol: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ flex: '1 1 200px' }}>
                      <label>Weekly Activity Goal</label>
                      <input
                        value={carePlanTargets.activity_goal}
                        onChange={(e) => setCarePlanTargets({ ...carePlanTargets, activity_goal: e.target.value })}
                      />
                    </div>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--md-text-secondary)', marginBottom: 6 }}>
                    Lifestyle &amp; Medication Guidance
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {['DASH / Mediterranean Diet', 'Statin Therapy Review', 'Antihypertensive Titration', 'Smoking Cessation Support', 'Home BP Monitoring'].map((g) => {
                      const active = (carePlanTargets.guidance || []).includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          className={`btn ${active ? 'btn-primary' : 'btn-outlined'}`}
                          style={{ padding: '5px 10px', fontSize: 11, borderRadius: 16 }}
                          onClick={() =>
                            setCarePlanTargets((prev) => ({
                              ...prev,
                              guidance: active
                                ? (prev.guidance || []).filter((x) => x !== g)
                                : [...(prev.guidance || []), g],
                            }))
                          }
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div style={{ marginBottom: 18 }} className="no-print">
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>What-If Counterfactual Simulator</div>
                  <p style={{ fontSize: 12, color: 'var(--md-text-secondary)', margin: '0 0 12px' }}>
                    Adjust modifiable clinical targets to see the simulated before → after probability and risk tier. Age &amp; Sex remain locked.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 20px' }}>
                    <div className="form-group" style={{ flex: '1 1 240px' }}>
                      <label>
                        Cholesterol: {carePlanCfOverrides.Cholesterol === 0 ? '0 (Missing / Imputed 237 mg/dL)' : `${carePlanCfOverrides.Cholesterol} mg/dL`}
                      </label>
                      <input
                        type="range"
                        min="100"
                        max={Math.max(400, Number(carePlanCfOverrides.Cholesterol) || 237)}
                        value={carePlanCfOverrides.Cholesterol === 0 ? 237 : carePlanCfOverrides.Cholesterol}
                        onChange={(e) => handleCarePlanCounterfactual({ ...carePlanCfOverrides, Cholesterol: Number(e.target.value) })}
                      />
                    </div>
                    <div className="form-group" style={{ flex: '1 1 240px' }}>
                      <label>Resting BP: {carePlanCfOverrides.RestingBP} mmHg</label>
                      <input
                        type="range"
                        min="50"
                        max="250"
                        value={carePlanCfOverrides.RestingBP}
                        onChange={(e) => handleCarePlanCounterfactual({ ...carePlanCfOverrides, RestingBP: Number(e.target.value) })}
                      />
                    </div>
                    <div className="form-group" style={{ flex: '1 1 240px' }}>
                      <label>Max HR: {carePlanCfOverrides.MaxHR} bpm</label>
                      <input
                        type="range"
                        min="60"
                        max="220"
                        value={carePlanCfOverrides.MaxHR}
                        onChange={(e) => handleCarePlanCounterfactual({ ...carePlanCfOverrides, MaxHR: Number(e.target.value) })}
                      />
                    </div>
                    <div className="form-group" style={{ flex: '1 1 240px' }}>
                      <label>Oldpeak: {carePlanCfOverrides.Oldpeak}</label>
                      <input
                        type="range"
                        step="0.1"
                        min="-2"
                        max="10"
                        value={carePlanCfOverrides.Oldpeak}
                        onChange={(e) => handleCarePlanCounterfactual({ ...carePlanCfOverrides, Oldpeak: Number(e.target.value) })}
                      />
                    </div>
                    <div className="form-group" style={{ flex: '1 1 240px' }}>
                      <label>Fasting BS (&gt;120 mg/dL)</label>
                      <select
                        value={carePlanCfOverrides.FastingBS}
                        onChange={(e) => handleCarePlanCounterfactual({ ...carePlanCfOverrides, FastingBS: Number(e.target.value) })}
                      >
                        <option value={0}>0 (Normal)</option>
                        <option value={1}>1 (Elevated)</option>
                      </select>
                    </div>
                  </div>
                  {carePlanCfResult ? (
                    <div style={{ marginTop: 12, padding: 14, background: 'var(--md-canvas)', borderRadius: 8, border: '1px solid var(--md-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>
                          Before → After: {(selectedAssessment.prediction_probability * 100).toFixed(1)}% → {(carePlanCfResult.simulated_probability * 100).toFixed(1)}%
                        </div>
                        <div className="tabular-nums" style={{ fontSize: 26, fontWeight: 700, margin: '4px 0' }}>
                          {(carePlanCfResult.simulated_probability * 100).toFixed(1)}%
                        </div>
                        <RiskBadge tier={carePlanCfResult.simulated_tier} />
                      </div>
                      <button
                        className="btn btn-primary"
                        onClick={async () => {
                          await api.saveCounterfactual(selectedAssessment.id, {
                            modified_features: carePlanCfOverrides,
                            simulated_probability: carePlanCfResult.simulated_probability,
                            simulated_tier: carePlanCfResult.simulated_tier,
                          });
                          pushToast('Scenario saved');
                          loadWorkspace();
                        }}
                      >
                        <Save size={15} /> Save Scenario
                      </button>
                    </div>
                  ) : (
                    <div style={{ marginTop: 12, fontSize: 12, color: 'var(--md-text-secondary)' }}>Move a slider to run a simulation.</div>
                  )}
                </div>

                <div style={{ marginBottom: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>Clinical Notes</div>
                    <div className="no-print" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {[
                        { label: '+ Lipid Follow-Up', text: 'Repeat fasting lipid panel and review statin adherence.' },
                        { label: '+ BP Monitoring', text: 'Home blood pressure log twice daily; target <130/80 mmHg.' },
                        { label: '+ Stress Eval', text: 'Schedule exercise stress ECG to evaluate exertional ST response.' },
                      ].map((tpl) => (
                        <button
                          key={tpl.label}
                          type="button"
                          className="btn btn-outlined"
                          style={{ padding: '4px 8px', fontSize: 11 }}
                          onClick={() => setNotesText((prev) => (prev ? `${prev}\n${tpl.text}` : tpl.text))}
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={5}
                    value={notesText}
                    onChange={(e) => setNotesText(e.target.value)}
                    placeholder="Enter clinical observations, recommendations, and follow-up plan..."
                    style={{ width: '100%', padding: 12, borderRadius: 8, border: '1px solid var(--md-border)', background: 'var(--md-surface)', color: 'var(--md-text-primary)', fontFamily: 'inherit', fontSize: 13 }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                    <div style={{ fontSize: 11, color: 'var(--md-text-secondary)' }}>
                      {notesSavedAt ? `Last saved: ${notesSavedAt}` : 'Not yet saved'} · {notesText.length}/2000
                    </div>
                    <button
                      className="btn btn-primary no-print"
                      onClick={async () => {
                        await api.updateNotes(selectedAssessment.id, notesText, followUpActions, followUpWindow, carePlanTargets);
                        setNotesSavedAt(new Date().toLocaleString());
                        pushToast('Care plan saved');
                        loadWorkspace();
                      }}
                    >
                      <Save size={14} style={{ marginRight: 4 }} /> Save Care Plan
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Longitudinal History</div>
                  <LongitudinalSparkline history={selectedAssessment.longitudinal_history} />
                  {(!selectedAssessment.longitudinal_history || selectedAssessment.longitudinal_history.length < 2) && (
                    <div style={{ fontSize: 12, color: 'var(--md-text-secondary)', marginTop: 8 }}>
                      Only one visit on file for this patient — longitudinal history becomes available after the next assessment.
                    </div>
                  )}
                </div>

                <div style={{ padding: 12, background: 'var(--md-primary-tint)', borderRadius: 8, border: '1px solid #D2E3FC', fontSize: 12, color: '#174EA6' }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Clinical Decision Support — Not a Diagnostic Tool</div>
                  CardioPrism provides risk estimates and decision support only. Final diagnosis and treatment decisions
                  must be made by a qualified healthcare professional based on full clinical evaluation.
                </div>
              </div>
            ) : (
              <div className="card" style={{ maxWidth: 560, margin: '0 auto', textAlign: 'center', paddingTop: 60 }}>
                <div style={{ fontSize: 13, color: 'var(--md-text-secondary)', marginBottom: 12 }}>
                  {carePlanLoading ? 'Loading selected assessment...' : 'No assessment selected.'}
                </div>
                <button className="btn btn-primary" onClick={resetCarePlanSelection}>
                  Choose Another Patient
                </button>
              </div>
            ))}
        </main>

              </div>

      {showResetModal && (
<div className="modal-backdrop">
          <div className="card" style={{ width: 400 }}>
            <h3 style={{ marginTop: 0, color: 'var(--md-high)' }}>Clear Local Database?</h3>
            <p style={{ fontSize: 13, color: 'var(--md-text-secondary)' }}>
              This permanently removes all stored assessments, overrides, and batch logs from PostgreSQL. Audit logs remain recorded.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="btn btn-outlined" onClick={() => setShowResetModal(false)}>Cancel</button>
              <button
                className="btn btn-primary"
                style={{ background: 'var(--md-high)' }}
                onClick={async () => {
                  await api.resetDatabase();
                  setShowResetModal(false);
                  pushToast('Local database cleared');
                  loadWorkspace();
                }}
              >
                Confirm Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {pdfPreviewUrl && (
        <div className="modal-backdrop">
          <div className="card" style={{ width: '90vw', maxWidth: 820, height: '85vh', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>1-Page Clinical Report Preview</h3>
              <div style={{ display: 'flex', gap: 8 }}>
                {activeResult && (
                  <button className="btn btn-primary" onClick={() => api.downloadPdf(activeResult.id, activeResult.patient_ref)}>
                    <Download size={15} /> Download PDF
                  </button>
                )}
                <button
                  className="btn btn-outlined"
                  onClick={() => {
                    URL.revokeObjectURL(pdfPreviewUrl);
                    setPdfPreviewUrl(null);
                  }}
                >
                  Close
                </button>
              </div>
            </div>
            <iframe title="PDF Preview" src={pdfPreviewUrl} style={{ flex: 1, width: '100%', border: '1px solid var(--md-border)', borderRadius: 8 }} />
          </div>
        </div>
      )}

      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
