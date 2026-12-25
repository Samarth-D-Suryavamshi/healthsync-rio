const API_BASE = '/api/v1';

export function getToken() {
  return localStorage.getItem('healthsync_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('healthsync_token', token);
  else localStorage.removeItem('healthsync_token');
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 401) {
    setToken(null);
    throw new Error('SESSION_EXPIRED');
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }
  return res;
}

export const api = {
  async login(username, password) {
    const res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    setToken(data.access_token);
    return data;
  },
  async health() {
    const res = await fetch(`${API_BASE}/health`);
    return res.json();
  },
  async summary() {
    return (await request('/analytics/summary')).json();
  },
  async listAssessments(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return (await request(`/assessments${qs ? `?${qs}` : ''}`)).json();
  },
  async getAssessment(id) {
    return (await request(`/assessments/${id}`)).json();
  },
  async predict(payload) {
    return (await request('/assessments/predict', { method: 'POST', body: JSON.stringify(payload) })).json();
  },
  async counterfactual(baseline, overrides) {
    return (
      await request('/assessments/counterfactual', {
        method: 'POST',
        body: JSON.stringify({ baseline, overrides }),
      })
    ).json();
  },
  async previewBatch(file) {
    const fd = new FormData();
    fd.append('file', file);
    return (await request('/batches/preview', { method: 'POST', body: fd })).json();
  },
  async runBatch(batchId) {
    return (await request(`/batches/${batchId}/run`, { method: 'POST' })).json();
  },
  async notifications() {
    return (await request('/notifications')).json();
  },
  async markRead(id) {
    return (await request(`/notifications/${id}/read`, { method: 'POST' })).json();
  },
  async downloadPdf(id, patientRef) {
    const res = await request(`/assessments/${id}/pdf`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `healthsync_${patientRef}_${id}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  },
  async downloadCsv() {
    const res = await request('/export/csv');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'healthsync_assessments_export.csv';
    a.click();
    URL.revokeObjectURL(url);
  },
  async updateNotes(id, clinician_notes, follow_up_actions, follow_up_window = '2 weeks', care_plan = {}) {
    return (
      await request(`/assessments/${id}/notes`, {
        method: 'PATCH',
        body: JSON.stringify({ clinician_notes, follow_up_actions, follow_up_window, care_plan }),
      })
    ).json();
  },
  async fetchPdfBlobUrl(id) {
    const res = await request(`/assessments/${id}/pdf`);
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
  async listBatches() {
    return (await request('/batches')).json();
  },
  async downloadFhir(id, patientRef) {
    const res = await request(`/assessments/${id}/fhir`);
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/fhir+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `healthsync_${patientRef}_${id}_fhir.json`;
    a.click();
    URL.revokeObjectURL(url);
  },
  async minimumCounterfactual(baseline) {
    return (
      await request('/assessments/counterfactual/minimum', {
        method: 'POST',
        body: JSON.stringify(baseline),
      })
    ).json();
  },
  async flagOverride(id, reason_code, note) {
    return (
      await request(`/assessments/${id}/override`, {
        method: 'POST',
        body: JSON.stringify({ reason_code, note }),
      })
    ).json();
  },
  async downloadSnapshot() {
    const res = await request('/export/snapshot');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'healthsync_snapshot_bundle.zip';
    a.click();
    URL.revokeObjectURL(url);
  },
  async saveCounterfactual(id, payload) {
    return (
      await request(`/assessments/${id}/counterfactuals`, {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).json();
  },
  async getAuditLogs() {
    return (await request('/audit-logs')).json();
  },
  async resetDatabase() {
    return (await request('/database/reset', { method: 'POST' })).json();
  },
  async changePassword(current_password, new_password) {
    return (
      await request('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password, new_password }),
      })
    ).json();
  },
};
