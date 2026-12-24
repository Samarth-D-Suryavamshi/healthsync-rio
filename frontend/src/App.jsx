import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  ClipboardList,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  Settings,
  ShieldCheck,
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
  return <span className={`badge ${cls}`}>{tier} Risk</span>;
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
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [toasts, setToasts] = useState([]);

  // Assessment & Results state
  const [inputMode, setInputMode] = useState('manual');
  const [form, setForm] = useState(INITIAL_FORM);
  const [activeResult, setActiveResult] = useState(null);
  const [activeBaseline, setActiveBaseline] = useState(null);
  const [cfResult, setCfResult] = useState(null);
  const [cfOverrides, setCfOverrides] = useState({ Cholesterol: 246, RestingBP: 138, MaxHR: 142 });

  // Batch state
  const [batchPreview, setBatchPreview] = useState(null);
  const [filterRef, setFilterRef] = useState('');
  const [filterTier, setFilterTier] = useState('');
  const [notesText, setNotesText] = useState('');
  const [followUpActions, setFollowUpActions] = useState([]);
  const [showOverride, setShowOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('Borderline labs');
  const [overrideNote, setOverrideNote] = useState('');

  const pushToast = (msg) => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, msg }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  };

  const loadWorkspace = async () => {
    try {
      const [h, s, list, notifs] = await Promise.all([
        api.health(),
        api.summary(),
        api.listAssessments(),
        api.notifications(),
      ]);
      setHealth(h);
      setSummary(s);
      setAssessments(list);
      setNotifications(notifs);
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
      } else if (e.key.toLowerCase() === 'n' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        setScreen('assess');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authed]);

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
      setCfOverrides({ Cholesterol: form.Cholesterol, RestingBP: form.RestingBP, MaxHR: form.MaxHR });
      setCfResult(null);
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
      pushToast(`Validated ${prev.valid_records}/${prev.total_records} rows`);
    } catch (err) {
      pushToast(err.message);
    }
  };

  const handleRunBatch = async () => {
    if (!batchPreview) return;
    try {
      const res = await api.runBatch(batchPreview.batch_id);
      pushToast(`Batch completed: ${res.processed_records} assessments saved`);
      setBatchPreview(null);
      setScreen('history');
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
      setCfOverrides({ Cholesterol: detail.cholesterol, RestingBP: detail.resting_bp, MaxHR: detail.max_hr });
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
    const matchTier = !filterTier || a.risk_tier === filterTier;
    return matchRef && matchTier;
  });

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
          <ClipboardList size={18} /> Assessment History
        </button>
        <button className={`nav-item ${screen === 'settings' ? 'active' : ''}`} onClick={() => setScreen('settings')}>
          <Settings size={18} /> Model & Settings
        </button>
        <div style={{ marginTop: 'auto', padding: '12px 8px' }}>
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
            {screen === 'settings' && 'Model Information & Data Export'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, position: 'relative' }}>
            <span className="badge" style={{ background: '#F1F3F4', color: 'var(--md-text-secondary)' }}>
              0 External Calls • Local Postgres
            </span>
            <span className={`badge ${health?.model_loaded ? 'badge-low' : 'badge-high'}`}>
              <Activity size={13} /> {health?.model_loaded ? 'DL Model Ready' : 'Model Offline'}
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
            Clinical Decision-Support & Educational Tool — Not an Autonomous Diagnostic Platform. All patient_ref tokens
            are non-PII.
          </span>
        </div>

        <main className="content">
          {screen === 'dashboard' && (
            <>
              <div className="grid-4" style={{ marginBottom: 20 }}>
                <div className="card">
                  <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>Total Assessments</div>
                  <div className="tabular-nums" style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>
                    {summary?.total_assessments ?? 0}
                  </div>
                </div>
                <div className="card">
                  <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>High-Risk Flags (&gt;65%)</div>
                  <div className="tabular-nums" style={{ fontSize: 28, fontWeight: 600, color: 'var(--md-high)', marginTop: 6 }}>
                    {summary?.high_risk_count ?? 0}
                  </div>
                </div>
                <div className="card">
                  <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>Mean Calibrated Risk</div>
                  <div className="tabular-nums" style={{ fontSize: 28, fontWeight: 600, marginTop: 6 }}>
                    {((summary?.average_risk_probability ?? 0) * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="card">
                  <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>Recent Batch Status</div>
                  <div style={{ fontSize: 20, fontWeight: 600, marginTop: 10 }}>
                    {summary?.last_batch_status ?? 'None'}
                  </div>
                </div>
              </div>

              <div className="grid-2" style={{ marginBottom: 20 }}>
                <div className="card">
                  <h3 style={{ marginTop: 0, fontSize: 16 }}>Risk Tier Distribution</h3>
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
                        <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div><span className="badge badge-low">Low</span> {low}</div>
                          <div><span className="badge badge-moderate">Moderate</span> {mod}</div>
                          <div><span className="badge badge-high">High</span> {high}</div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
                <div className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: 16 }}>Recent Assessments</h3>
                    <button className="btn btn-outlined" onClick={() => setScreen('history')}>
                      View All
                    </button>
                  </div>
                <table>
                  <thead>
                    <tr>
                      <th>Patient Ref</th>
                      <th>Age / Sex</th>
                      <th>Calibrated P(CVD)</th>
                      <th>Risk Tier</th>
                      <th>Source</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assessments.slice(0, 8).map((a) => (
                      <tr key={a.id}>
                        <td className="tabular-nums">{a.patient_ref}</td>
                        <td className="tabular-nums">
                          {a.age} yrs / {a.sex}
                        </td>
                        <td className="tabular-nums">{(a.prediction_probability * 100).toFixed(1)}%</td>
                        <td>
                          <RiskBadge tier={a.risk_tier} />
                        </td>
                        <td>{a.input_source}</td>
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
              <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
                <button
                  className={`btn ${inputMode === 'manual' ? 'btn-primary' : 'btn-outlined'}`}
                  onClick={() => setInputMode('manual')}
                >
                  Manual Entry
                </button>
                <button
                  className={`btn ${inputMode === 'batch' ? 'btn-primary' : 'btn-outlined'}`}
                  onClick={() => setInputMode('batch')}
                >
                  <FileSpreadsheet size={16} /> Upload CSV / XLSX
                </button>
              </div>

              {inputMode === 'manual' ? (
                <form onSubmit={handlePredict}>
                  <div className="grid-4" style={{ marginBottom: 16 }}>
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
                      <label>Chest Pain Type</label>
                      <select value={form.ChestPainType} onChange={(e) => setForm({ ...form, ChestPainType: e.target.value })}>
                        <option value="ASY">ASY (Asymptomatic)</option>
                        <option value="ATA">ATA (Atypical Angina)</option>
                        <option value="NAP">NAP (Non-Anginal)</option>
                        <option value="TA">TA (Typical Angina)</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label>Resting BP (50–250 mmHg)</label>
                      <input type="number" min="50" max="250" value={form.RestingBP} onChange={(e) => setForm({ ...form, RestingBP: Number(e.target.value) })} required />
                    </div>
                    <div className="form-group">
                      <label>Cholesterol (0–600 mg/dL)</label>
                      <input type="number" min="0" max="600" value={form.Cholesterol} onChange={(e) => setForm({ ...form, Cholesterol: Number(e.target.value) })} required />
                    </div>
                    <div className="form-group">
                      <label>Fasting BS (&gt;120 mg/dL)</label>
                      <select value={form.FastingBS} onChange={(e) => setForm({ ...form, FastingBS: Number(e.target.value) })}>
                        <option value={0}>0 (No)</option>
                        <option value={1}>1 (Yes)</option>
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
                  <button className="btn btn-primary" type="submit">
                    Run Risk Assessment
                  </button>
                </form>
              ) : (
                <div>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16 }}>
                    <input
                      type="file"
                      accept=".csv,.xlsx"
                      onChange={(e) => e.target.files?.[0] && handleBatchUpload(e.target.files[0])}
                    />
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
                        File: <b>{batchPreview.filename}</b> — Valid: {batchPreview.valid_records} /{' '}
                        {batchPreview.total_records}
                      </div>
                      {batchPreview.errors?.length > 0 && (
                        <div style={{ marginBottom: 12, fontSize: 12, color: 'var(--md-high)' }}>
                          {batchPreview.errors.map((err, i) => (
                            <div key={i}>Row {err.row}: {err.error}</div>
                          ))}
                        </div>
                      )}
                      <button className="btn btn-primary" onClick={handleRunBatch}>
                        Run Batch Analysis
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {screen === 'results' && activeResult && (
            <div className="grid-2">
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>
                      Patient Ref: {activeResult.patient_ref}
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
                      {activeResult.ood_flags?.length > 0 && (
                        <span className="badge badge-moderate">Outside Training Distribution</span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className="btn btn-outlined"
                      onClick={() => api.downloadPdf(activeResult.id, activeResult.patient_ref)}
                    >
                      <Download size={16} /> Export PDF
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
                    <button
                      className="btn btn-outlined"
                      onClick={() => api.downloadFhir(activeResult.id, activeResult.patient_ref)}
                    >
                      FHIR R4
                    </button>
                  </div>
                </div>
                <p style={{ fontSize: 13, color: 'var(--md-text-secondary)', marginTop: 14 }}>
                  {activeResult.clinical_summary}
                </p>
                {showOverride && (
                  <div style={{ padding: 12, background: 'var(--md-moderate-tint)', borderRadius: 8, marginBottom: 12 }}>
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
                      }}
                    >
                      Submit Override
                    </button>
                  </div>
                )}
                <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>
                  Data Completeness: <b className="tabular-nums">{activeResult.data_completeness}%</b>
                </div>

                <h4 style={{ marginTop: 20, marginBottom: 10 }}>Integrated Gradients Feature Attributions</h4>
                {(activeResult.attributions || []).slice(0, 8).map((a) => {
                  const pct = Math.min(100, Math.abs(a.attribution_value) * 400);
                  const isPos = a.attribution_value > 0;
                  return (
                    <div key={a.feature_name} style={{ marginBottom: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span>{a.feature_name}</span>
                        <span className="tabular-nums">{a.attribution_value > 0 ? '+' : ''}{a.attribution_value.toFixed(4)}</span>
                      </div>
                      <div style={{ height: 6, background: '#F1F3F4', borderRadius: 4, overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${pct}%`,
                            height: '100%',
                            background: isPos ? 'var(--md-high)' : 'var(--md-low)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ marginTop: 0, fontSize: 16 }}>Interactive "What-If" Counterfactual Simulation</h3>
                  <span style={{ fontSize: 11, color: 'var(--md-text-secondary)' }}>Age &amp; Sex Locked</span>
                </div>
                <p style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>
                  Adjust modifiable clinical parameters or compute the minimum change needed to drop risk tier.
                </p>
                <button
                  className="btn btn-outlined"
                  style={{ marginBottom: 14 }}
                  onClick={async () => {
                    if (!activeBaseline) return;
                    const best = await api.minimumCounterfactual(activeBaseline);
                    if (best) {
                      setCfOverrides(best.overrides);
                      setCfResult(best);
                      pushToast('Minimum counterfactual computed');
                    }
                  }}
                >
                  Find Minimum Change to Drop Tier
                </button>
                <div className="form-group" style={{ marginBottom: 14 }}>
                  <label>Cholesterol: {cfOverrides.Cholesterol} mg/dL</label>
                  <input
                    type="range"
                    min="100"
                    max="400"
                    value={cfOverrides.Cholesterol}
                    onChange={(e) => handleCounterfactual({ ...cfOverrides, Cholesterol: Number(e.target.value) })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 14 }}>
                  <label>Resting BP: {cfOverrides.RestingBP} mmHg</label>
                  <input
                    type="range"
                    min="80"
                    max="220"
                    value={cfOverrides.RestingBP}
                    onChange={(e) => handleCounterfactual({ ...cfOverrides, RestingBP: Number(e.target.value) })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 18 }}>
                  <label>Max HR: {cfOverrides.MaxHR} bpm</label>
                  <input
                    type="range"
                    min="70"
                    max="210"
                    value={cfOverrides.MaxHR}
                    onChange={(e) => handleCounterfactual({ ...cfOverrides, MaxHR: Number(e.target.value) })}
                  />
                </div>
                {cfResult && (
                  <div style={{ padding: 14, background: 'var(--md-canvas)', borderRadius: 8, border: '1px solid var(--md-border)' }}>
                    <div style={{ fontSize: 12, color: 'var(--md-text-secondary)' }}>Simulated Risk</div>
                    <div className="tabular-nums" style={{ fontSize: 28, fontWeight: 700, margin: '4px 0' }}>
                      {(cfResult.simulated_probability * 100).toFixed(1)}%
                    </div>
                    <RiskBadge tier={cfResult.simulated_tier} />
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
          )}

          {screen === 'history' && (
            <div className="card">
              <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
                <input
                  placeholder="Filter by Patient Ref..."
                  value={filterRef}
                  onChange={(e) => setFilterRef(e.target.value)}
                  style={{ padding: '8px 12px', border: '1px solid var(--md-border)', borderRadius: 6 }}
                />
                <select
                  value={filterTier}
                  onChange={(e) => setFilterTier(e.target.value)}
                  style={{ padding: '8px 12px', border: '1px solid var(--md-border)', borderRadius: 6 }}
                >
                  <option value="">All Risk Tiers</option>
                  <option value="Low">Low</option>
                  <option value="Moderate">Moderate</option>
                  <option value="High">High</option>
                </select>
                <button className="btn btn-outlined" onClick={() => api.downloadCsv()}>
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
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAssessments.map((a) => (
                    <tr key={a.id}>
                      <td className="tabular-nums">#{a.id}</td>
                      <td className="tabular-nums">{a.patient_ref}</td>
                      <td className="tabular-nums">{(a.prediction_probability * 100).toFixed(1)}%</td>
                      <td>
                        <RiskBadge tier={a.risk_tier} />
                      </td>
                      <td className="tabular-nums">{a.data_completeness}%</td>
                      <td>{a.input_source}</td>
                      <td>
                        <button className="btn btn-outlined" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => openAssessmentDetail(a.id)}>
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {screen === 'settings' && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Model & System Configuration</h3>
              <p style={{ fontSize: 13, color: 'var(--md-text-secondary)' }}>
                Active Engine: <b>{health?.model_version}</b> | Features: <b>{health?.features_count}</b> |
                Calibration Temperature: <b>{health?.temperature}</b>
              </p>
              <p style={{ fontSize: 13, color: 'var(--md-text-secondary)' }}>
                5-Fold CV Mean Accuracy:{' '}
                <b>{((health?.training_metrics?.mean_cv_accuracy ?? 0) * 100).toFixed(2)}%</b> (n=
                {health?.training_metrics?.dataset_size ?? 918})
              </p>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="btn btn-primary" onClick={() => api.downloadCsv()}>
                  <Download size={16} /> Download Full CSV Backup
                </button>
                <button className="btn btn-outlined" onClick={() => api.downloadSnapshot()}>
                  <Download size={16} /> Download Snapshot (.zip)
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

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
