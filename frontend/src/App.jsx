import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  Lock,
  LogOut,
  PlusCircle,
  RotateCcw,
  Save,
  Settings,
  ShieldAlert,
  ShieldCheck,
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
  const pts = history.slice(-8);
  const w = 380;
  const h = 112;
  const padL = 34;
  const padR = 16;
  const padT = 14;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const yFor = (prob) => padT + (1 - Math.max(0, Math.min(1, prob))) * plotH;

  const points = pts.map((p, i) => ({
    ...p,
    x: padL + (i / Math.max(1, pts.length - 1)) * plotW,
    y: yFor(p.prediction_probability),
    pct: (p.prediction_probability * 100).toFixed(1),
    label: p.created_at ? p.created_at.slice(5, 10) : `#${i + 1}`,
  }));

  const poly = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${points[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} ${poly} ${points[points.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)}`;
  const y65 = yFor(0.65);
  const y20 = yFor(0.2);

  return (
    <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: 'var(--md-canvas)', border: '1px solid var(--md-border-light)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--md-text-primary)' }}>
          Longitudinal Risk Trajectory ({pts.length} visits)
        </span>
        <span style={{ fontSize: 11, color: 'var(--md-text-secondary)' }}>
          Bands: Low &lt;20% · Mod 20–65% · High &gt;65%
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {/* Semantic risk-tier background bands */}
        <rect x={padL} y={padT} width={plotW} height={y65 - padT} fill="rgba(217, 48, 37, 0.06)" />
        <rect x={padL} y={y65} width={plotW} height={y20 - y65} fill="rgba(249, 171, 0, 0.07)" />
        <rect x={padL} y={y20} width={plotW} height={padT + plotH - y20} fill="rgba(30, 142, 62, 0.06)" />

        {/* Threshold guide lines */}
        <line x1={padL} y1={y65} x2={padL + plotW} y2={y65} stroke="rgba(217, 48, 37, 0.35)" strokeDasharray="3 3" />
        <line x1={padL} y1={y20} x2={padL + plotW} y2={y20} stroke="rgba(30, 142, 62, 0.35)" strokeDasharray="3 3" />
        <text x={4} y={y65 + 3} fontSize="9" fill="#D93025">65%</text>
        <text x={4} y={y20 + 3} fontSize="9" fill="#1E8E3E">20%</text>

        {/* Area + trajectory line */}
        <polygon points={area} fill="rgba(26, 115, 232, 0.12)" />
        <polyline fill="none" stroke="var(--md-primary)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={poly} />

        {/* Visit nodes + labels */}
        {points.map((p, i) => {
          const fill = p.prediction_probability > 0.65 ? '#D93025' : p.prediction_probability >= 0.2 ? '#B06000' : '#1E8E3E';
          return (
            <g key={p.id || i}>
              <circle cx={p.x} cy={p.y} r="4.2" fill="#FFFFFF" stroke={fill} strokeWidth="2" />
              <text x={p.x} y={Math.max(10, p.y - 7)} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#202124">
                {p.pct}%
              </text>
              <text x={p.x} y={h - 5} textAnchor="middle" fontSize="9" fill="#5F6368">
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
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
  const [overrideReason, setOverrideReason] = useState('Borderline labs');
  const [overrideNote, setOverrideNote] = useState('');
  const [showResetModal, setShowResetModal] = useState(false);

  const pushToast = (msg) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  };

  const loadWorkspace = async () => {
    try {
      const [h, s, list, notifs, logs] = await Promise.all([
        api.health(),
        api.summary(),
        api.listAssessments(),
        api.notifications(),
        api.getAuditLogs(),
      ]);
      setHealth(h);
      setSummary(s);
      setAssessments(list);
      setNotifications(notifs);
      setAuditLogs(logs);
    } catch (e) {
      if (e.message === 'SESSION_EXPIRED') setAuthed(false);
    }
  };

  useEffect(() => {
    if (authed) loadWorkspace();
  }, [authed]);

  useEffect(() => {
    const onKey = (e) => {
      if (!authed) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setScreen((prev) => (prev === 'dashboard' ? 'history' : 'dashboard'));
      } else if (
        e.key.toLowerCase() === 'n' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
      ) {
        setScreen('assess');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authed]);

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

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginErr('');
    try {
      await api.login(loginUser, loginPass);
      setAuthed(true);
      pushToast('Signed in to HealthSync Clinical Workstation');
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

  if (!authed) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--md-canvas)' }}>
        <form className="card" style={{ width: 380 }} onSubmit={handleLogin}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <ShieldCheck size={24} color="#1A73E8" />
            <div>
              <div style={{ fontSize: 18, fontWeight: 600 }}>HealthSync</div>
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
        <div className="brand">
          <div className="brand-title">HealthSync</div>
          <div className="brand-sub">CVD Risk Engine v2.0</div>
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
        <button className={`nav-item ${screen === 'settings' ? 'active' : ''}`} onClick={() => setScreen('settings')}>
          <Settings size={18} /> Model &amp; Settings
        </button>
        <div style={{ marginTop: 'auto', padding: '12px 8px' }}>
          <div style={{ fontSize: 11, color: 'var(--md-text-secondary)', padding: '0 14px 8px' }}>
            Shortcuts: Ctrl+K (Switch) · N (New)
          </div>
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
            <span className="badge" style={{ background: '#F1F3F4', color: 'var(--md-text-secondary)' }}>
              0 External Calls • Local Postgres
            </span>
            <span className={`badge ${health?.model_loaded ? 'badge-low' : 'badge-high'}`}>
              <Activity size={13} /> {health?.model_loaded ? 'Model v2.0 Ready' : 'Model Offline'}
            </span>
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

              <div className="grid-2" style={{ marginBottom: 20 }}>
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
                    <h3 style={{ margin: 0, fontSize: 15 }}>Recent Assessments</h3>
                    <button className="btn btn-outlined" onClick={() => setScreen('history')}>
                      View All
                    </button>
                  </div>
                  <table>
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
                    <div className="tabular-nums" style={{ fontSize: 36, fontWeight: 700, margin: '6px 0' }}>
                      {(activeResult.prediction_probability * 100).toFixed(1)}%
                      {activeResult.sensitivity_band != null && (
                        <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--md-text-secondary)', marginLeft: 8 }}>
                          ± {(activeResult.sensitivity_band * 100).toFixed(1)}%
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <RiskBadge tier={activeResult.risk_tier} />
                      {activeResult.cholesterol === 0 && (
                        <span className="badge badge-moderate">Cholesterol Imputed</span>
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
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn btn-primary" onClick={() => api.downloadPdf(activeResult.id, activeResult.patient_ref)}>
                      <Download size={16} /> Export 1-Page PDF
                    </button>
                    <button
                      className="btn btn-outlined"
                      onClick={() => {
                        const top2 = (activeResult.attributions || []).slice(0, 2).map((a) => a.feature_name).join(', ');
                        const brief = `HealthSync Brief | ${activeResult.patient_ref} | ${activeResult.risk_tier} Risk (${(activeResult.prediction_probability * 100).toFixed(1)}%)\nTop Drivers: ${top2}\nModel: ${activeResult.model_version} | Completeness: ${activeResult.data_completeness}%`;
                        navigator.clipboard?.writeText(brief);
                        pushToast('Clinical note copied');
                      }}
                    >
                      Copy Note
                    </button>
                    <button className="btn btn-outlined" onClick={() => setShowOverride(!showOverride)}>
                      Flag / Disagree
                    </button>
                    <button className="btn btn-outlined" onClick={() => api.downloadFhir(activeResult.id, activeResult.patient_ref)}>
                      FHIR R4
                    </button>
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
                  const riskDrivers = nonZero.filter((a) => a.attribution_value > 0).slice(0, 4);
                  const protective = nonZero.filter((a) => a.attribution_value < 0).slice(0, 4);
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
                      <div className="grid-2" style={{ gap: 10 }}>
                        <div style={{ padding: 10, borderRadius: 8, background: 'var(--md-high-tint)', border: '1px solid #FAD2CF' }}>
                          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--md-high)', marginBottom: 6 }}>
                            Risk-Elevating Drivers
                          </div>
                          {riskDrivers.length === 0 ? (
                            <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>No significant upward drivers</div>
                          ) : (
                            riskDrivers.map((a) => (
                              <div key={a.feature_name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                                <span>{formatName(a.feature_name)}</span>
                                <b className="tabular-nums" style={{ color: 'var(--md-high)' }}>+{a.attribution_value.toFixed(3)}</b>
                              </div>
                            ))
                          )}
                        </div>
                        <div style={{ padding: 10, borderRadius: 8, background: 'var(--md-low-tint)', border: '1px solid #CEEAD6' }}>
                          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--md-low)', marginBottom: 6 }}>
                            Protective Factors
                          </div>
                          {protective.length === 0 ? (
                            <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>No significant protective drivers</div>
                          ) : (
                            protective.map((a) => (
                              <div key={a.feature_name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                                <span>{formatName(a.feature_name)}</span>
                                <b className="tabular-nums" style={{ color: 'var(--md-low)' }}>{a.attribution_value.toFixed(3)}</b>
                              </div>
                            ))
                          )}
                        </div>
                      </div>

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

                <hr style={{ border: 'none', borderTop: '1px solid var(--md-border-light)', margin: '20px 0' }} />
                <h4 style={{ margin: '0 0 8px' }}>Clinician Follow-Up Notes &amp; Care Plan</h4>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  {['Order Lipid Panel', 'Schedule Stress ECG', 'Lifestyle Counseling', 'Cardiology Referral'].map((act) => {
                    const checked = followUpActions.includes(act);
                    return (
                      <label key={act} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setFollowUpActions((prev) =>
                              checked ? prev.filter((x) => x !== act) : [...prev, act]
                            )
                          }
                        />
                        {act}
                      </label>
                    );
                  })}
                </div>
                <textarea
                  rows={3}
                  value={notesText}
                  onChange={(e) => setNotesText(e.target.value)}
                  placeholder="Enter clinical observations or follow-up plan..."
                  style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid var(--md-border)', fontFamily: 'inherit', fontSize: 13, marginBottom: 10 }}
                />
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    await api.updateNotes(activeResult.id, notesText, followUpActions);
                    pushToast('Clinician notes saved');
                  }}
                >
                  Save Notes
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
            <div className="grid-2">
              <div className="card">
                <h3 style={{ marginTop: 0 }}>Model &amp; Data Governance</h3>
                <p style={{ fontSize: 13, color: 'var(--md-text-secondary)' }}>
                  Active Engine: <b>{health?.model_version}</b> | Encoded Features: <b>{health?.features_count}</b> |
                  Calibration Temperature (T): <b>{health?.temperature}</b>
                </p>
                <p style={{ fontSize: 13, color: 'var(--md-text-secondary)' }}>
                  Stratified 5-Fold CV Mean Accuracy:{' '}
                  <b>{((health?.training_metrics?.mean_cv_accuracy ?? 0) * 100).toFixed(2)}%</b> (n=
                  {health?.training_metrics?.dataset_size ?? 918}, UCI + Kaggle Heart Failure cohorts)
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
            </div>
          )}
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
