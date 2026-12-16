import ModalFrame from './ModalFrame.jsx';
import React, { useState, useEffect } from 'react';
import {
  X,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Zap,
  RefreshCw
} from 'lucide-react';
import { useAuth, DEFAULT_AI_MODELS } from '../context/AuthContext.jsx';

const PROVIDERS = [
  { id: 'gemini', label: 'Google Gemini', placeholder: 'AIza...', hint: 'Get a key at aistudio.google.com' },
  { id: 'groq', label: 'Groq', placeholder: 'gsk_...', hint: 'Get a key at console.groq.com' }
];

const FALLBACK_MODELS = {
  gemini: ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash'],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768']
};

export default function ApiSettingsModal({ isOpen, onClose }) {
  const {
    currentUser,
    authToken,
    customAiProvider,
    customAiKey,
    customAiModel,
    rememberAiKey,
    saveCustomAiSettings,
    clearCustomAiSettings
  } = useAuth();

  const [remember, setRemember] = useState(rememberAiKey);
  const [provider, setProvider] = useState(customAiProvider || 'gemini');
  const [apiKeyInput, setApiKeyInput] = useState(customAiKey || '');
  const [modelInput, setModelInput] = useState(customAiModel || DEFAULT_AI_MODELS.gemini);
  const [models, setModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null); // { ok, message, testedKey, testedModel, provider }

  const providerMeta = PROVIDERS.find((p) => p.id === provider) || PROVIDERS[0];

  useEffect(() => {
    if (!isOpen) return;
    setProvider(customAiProvider || 'gemini');
    setApiKeyInput(customAiKey || '');
    setModelInput(customAiModel || DEFAULT_AI_MODELS[customAiProvider] || DEFAULT_AI_MODELS.gemini);
    setModels([]);
    setTestResult(null);
    setShowKey(false);
    setRemember(rememberAiKey);
    if (customAiKey) {
      fetchModels({ silent: true, providerOverride: customAiProvider, keyOverride: customAiKey });
    }
    // Fetching is intentionally tied to opening the dialog with saved credentials.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, customAiProvider, customAiKey, customAiModel, rememberAiKey]);

  if (!isOpen || currentUser?.role === 'client') return null;

  const trimmedKey = apiKeyInput.trim();
  const isVerifiedForCurrentInput = Boolean(
    testResult?.ok &&
      testResult.testedKey === trimmedKey &&
      testResult.testedModel === modelInput &&
      testResult.provider === provider
  );

  function handleProviderChange(nextProvider) {
    setProvider(nextProvider);
    setModels([]);
    setTestResult(null);
    setModelInput(DEFAULT_AI_MODELS[nextProvider] || '');
    setApiKeyInput(nextProvider === customAiProvider ? customAiKey || '' : '');
  }

  async function fetchModels({ silent = false, providerOverride, keyOverride } = {}) {
    const targetProvider = providerOverride || provider;
    const targetKey = (keyOverride ?? trimmedKey).trim();
    const targetLabel = PROVIDERS.find((p) => p.id === targetProvider)?.label || targetProvider;
    if (!targetKey) {
      if (!silent) setTestResult({ ok: false, message: `Enter your ${targetLabel} API key first.` });
      return [];
    }
    setLoadingModels(true);
    if (!silent) setTestResult(null);
    try {
      const res = await fetch('/api/settings/models', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ provider: targetProvider, apiKey: targetKey })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (!silent) {
          setTestResult({ ok: false, message: data.error || 'Could not list models for this key.' });
        }
        return [];
      }
      const list = Array.isArray(data.models) ? data.models : [];
      setModels(list);
      if (list.length > 0) {
        setModelInput((current) =>
          list.some((m) => m.id === current) ? current : list[0].id
        );
      }
      return list;
    } catch {
      if (!silent) setTestResult({ ok: false, message: 'Could not reach the BriefReady server.' });
      return [];
    } finally {
      setLoadingModels(false);
    }
  }

  async function handleTestConnection() {
    if (!trimmedKey) {
      setTestResult({ ok: false, message: `Enter your ${providerMeta.label} API key first.` });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/settings/test-provider', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ provider, apiKey: trimmedKey, model: modelInput })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setTestResult({ ok: false, message: data.error || 'Connection test failed.' });
      } else {
        setTestResult({
          ok: true,
          message: data.message || 'Connection verified!',
          testedKey: trimmedKey,
          testedModel: modelInput,
          provider
        });
        if (models.length === 0) fetchModels({ silent: true });
      }
    } catch {
      setTestResult({ ok: false, message: 'Could not reach the BriefReady server.' });
    } finally {
      setTesting(false);
    }
  }

  function handleSave(e) {
    e.preventDefault();
    if (!isVerifiedForCurrentInput) return;
    saveCustomAiSettings({ provider, apiKey: trimmedKey, model: modelInput, remember });
    onClose();
  }

  function handleReset() {
    clearCustomAiSettings();
    setProvider('gemini');
    setApiKeyInput('');
    setModelInput(DEFAULT_AI_MODELS.gemini);
    setModels([]);
    setTestResult({ ok: true, message: 'Reverted to the server default API configuration.' });
  }

  const modelOptions = (() => {
    const base = models.length > 0
      ? models.map((m) => ({ id: m.id, label: m.label || m.id }))
      : (FALLBACK_MODELS[provider] || []).map((id) => ({ id, label: id }));
    if (modelInput && !base.some((m) => m.id === modelInput)) {
      return [{ id: modelInput, label: modelInput }, ...base];
    }
    return base;
  })();

  return (
    <ModalFrame label="API Settings" onClose={onClose}>
      <div className="br-modal br-wizard-modal">
        <div className="br-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <KeyRound size={16} />
            <strong>API Settings</strong>
          </div>
          <button type="button" className="br-btn br-btn-sm" onClick={onClose} aria-label="Close settings">
            <X size={14} />
          </button>
        </div>

        <form className="br-card-body br-wizard-body" onSubmit={handleSave}>
          <div className="br-card-header-row">
            <span className="br-mono-tag">ACTIVE PROVIDER</span>
            {customAiKey ? (
              <span className="br-badge br-badge-confirmed">
                {customAiProvider === 'groq' ? 'Groq' : 'Gemini'} · ••••{customAiKey.slice(-4)} · {customAiModel}
              </span>
            ) : (
              <span className="br-badge br-badge-user">Server Default</span>
            )}
          </div>

          <p className="br-muted-note">
            Bring your own key for Gemini or Groq. The workspace routes each analysis to the
            provider and model you select here.
          </p>

          <div>
            <label className="br-field-label" htmlFor="settings-ai-provider">
              Provider
            </label>
            <select
              id="settings-ai-provider"
              className="br-input br-select"
              style={{ marginTop: '0.3rem' }}
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value)}
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="br-field-label" htmlFor="settings-ai-key">
              {providerMeta.label} API Key
            </label>
            <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.3rem' }}>
              <input
                id="settings-ai-key"
                type={showKey ? 'text' : 'password'}
                className="br-input"
                placeholder={providerMeta.placeholder}
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  setModels([]);
                  setTestResult(null);
                }}
                autoComplete="off"
              />
              <button
                type="button"
                className="br-btn br-btn-sm"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <div className="br-muted-note" style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>
              {providerMeta.hint}
            </div>
          </div>

          <div>
            <div className="br-card-header-row" style={{ marginBottom: '0.3rem' }}>
              <label className="br-field-label" htmlFor="settings-ai-model">
                Model
              </label>
              <button
                type="button"
                className="br-btn br-btn-sm"
                onClick={() => fetchModels()}
                disabled={loadingModels || !trimmedKey}
              >
                <RefreshCw size={13} />{' '}
                {loadingModels ? 'Fetching…' : models.length ? 'Refresh Models' : 'Fetch Models'}
              </button>
            </div>
            <select
              id="settings-ai-model"
              className="br-input br-select"
              value={modelInput}
              onChange={(e) => {
                setModelInput(e.target.value);
                setTestResult(null);
              }}
            >
              {modelOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            {models.length > 0 && (
              <div className="br-muted-note" style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>
                {models.length} models found for this key.
              </div>
            )}
          </div>

          {testResult && (
            <div
              className={`br-banner ${testResult.ok ? 'br-banner-green' : 'br-banner-error'}`}
              role="status"
              style={{ marginBottom: 0 }}
            >
              {testResult.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="br-wizard-actions" style={{ flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '0.45rem' }}>
              <button
                type="button"
                className="br-btn br-btn-sm"
                onClick={handleTestConnection}
                disabled={testing || !trimmedKey}
              >
                <Zap size={14} /> {testing ? 'Testing…' : 'Test Connection'}
              </button>
              {customAiKey && (
                <button type="button" className="br-btn br-btn-sm" onClick={handleReset}>
                  <RotateCcw size={14} /> Reset Default
                </button>
              )}
            </div>

            <label className="br-key-preference">
              <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
              Remember this API key in this browser
            </label>

            <button
              type="submit"
              className="br-btn br-btn-primary br-btn-sm"
              disabled={!isVerifiedForCurrentInput}
              title={
                isVerifiedForCurrentInput
                  ? 'Save verified key'
                  : 'Test the connection first to validate your key'
              }
            >
              Save &amp; Use Key
            </button>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
}
