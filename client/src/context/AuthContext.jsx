import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

const AUTH_TOKEN_KEY = 'briefready_auth_token_v1';
const AI_PROVIDER_KEY = 'briefready_ai_provider_v1';
const AI_KEY_KEY = 'briefready_ai_key_v1';
const AI_MODEL_KEY = 'briefready_ai_model_v1';
const ONBOARDING_PENDING_KEY = 'briefready_onboarding_pending_v1';

export const AI_PROVIDERS = [
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'groq', label: 'Groq' }
];

export const DEFAULT_AI_MODELS = {
  gemini: 'gemini-3.5-flash-lite',
  groq: 'llama-3.3-70b-versatile'
};

function readStored(key, fallback = '') {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [authToken, setAuthToken] = useState(() => readStored(AUTH_TOKEN_KEY));
  const [onboardingPending, setOnboardingPending] = useState(
    () => readStored(ONBOARDING_PENDING_KEY) === 'true'
  );
  const [currentUser, setCurrentUser] = useState(null);
  const [sessionError, setSessionError] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const retrySession = useCallback(() => setSessionAttempt((attempt) => attempt + 1), []);
  const [authLoading, setAuthLoading] = useState(Boolean(authToken));
  const [customAiProvider, setCustomAiProvider] = useState(() => {
    const stored = readStored(AI_PROVIDER_KEY, 'gemini');
    return stored === 'groq' ? 'groq' : 'gemini';
  });
  const [rememberAiKey, setRememberAiKey] = useState(() => Boolean(readStored(AI_KEY_KEY)));
  const [customAiKey, setCustomAiKey] = useState(() => readStored(AI_KEY_KEY));
  const [customAiModel, setCustomAiModel] = useState(
    () => readStored(AI_MODEL_KEY) || DEFAULT_AI_MODELS.gemini
  );

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(ONBOARDING_PENDING_KEY);
      localStorage.removeItem(AI_PROVIDER_KEY);
      localStorage.removeItem(AI_KEY_KEY);
      localStorage.removeItem(AI_MODEL_KEY);
      // Never let one account resume another account's cached workspace.
      localStorage.removeItem('briefready_resume_v1');
      localStorage.removeItem('briefready_workspace_session_v1');
      localStorage.removeItem('briefready_history_autosave_v1');
      localStorage.removeItem('briefready_optin_draft_v1');
      sessionStorage.removeItem('briefready_workspace_session_v1');
    } catch {
      // ignore
    }
    setAuthToken('');
    setOnboardingPending(false);
    setCurrentUser(null);
    setCustomAiProvider('gemini');
    setRememberAiKey(false);
    setCustomAiKey('');
    setCustomAiModel(DEFAULT_AI_MODELS.gemini);
  }, []);

  useEffect(() => {
    setSessionError(false);
    if (!authToken) {
      setCurrentUser(null);
      setAuthLoading(false);
      return;
    }

    const controller = new AbortController();
    setAuthLoading(true);

    async function verifySession() {
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal
        });
        if (controller.signal.aborted) return;
        if ([401, 403, 404].includes(res.status)) {
          logout();
          return;
        }
        if (!res.ok) throw new Error('Session check failed');
        const { user } = await res.json();
        if (!user) throw new Error('Session response did not include a user');
        if (!controller.signal.aborted) setCurrentUser(user);
      } catch {
        if (!controller.signal.aborted) setSessionError(true);
      } finally {
        if (!controller.signal.aborted) setAuthLoading(false);
      }
    }

    verifySession();
    return () => controller.abort();
  }, [authToken, sessionAttempt, logout]);

  const login = useCallback(async ({ email, password, role }) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, ...(role ? { role } : {}) })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Sign in failed.');
    }
    localStorage.setItem(AUTH_TOKEN_KEY, data.token);
    setAuthToken(data.token);
    setCurrentUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async ({ name, email, password, role }) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, role })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Registration failed.');
    }
    localStorage.setItem(AUTH_TOKEN_KEY, data.token);
    try {
      localStorage.setItem(ONBOARDING_PENDING_KEY, 'true');
    } catch {
      // The tour still appears in this session if storage is unavailable.
    }
    setAuthToken(data.token);
    setOnboardingPending(true);
    setCurrentUser(data.user);
    return data.user;
  }, []);

  const completeOnboarding = useCallback(() => {
    try {
      localStorage.removeItem(ONBOARDING_PENDING_KEY);
    } catch {
      // Keep the in-memory completion even if storage is unavailable.
    }
    setOnboardingPending(false);
  }, []);

  const startOnboarding = useCallback(() => {
    try {
      localStorage.setItem(ONBOARDING_PENDING_KEY, 'true');
    } catch {
      // The tour still appears in this session if storage is unavailable.
    }
    setOnboardingPending(true);
  }, []);

  const saveCustomAiSettings = useCallback(({ provider, apiKey, model, remember = false }) => {
    const cleanProvider = provider === 'groq' ? 'groq' : 'gemini';
    const cleanKey = (apiKey || '').trim();
    const cleanModel = (model || DEFAULT_AI_MODELS[cleanProvider]).trim();
    try {
      localStorage.setItem(AI_PROVIDER_KEY, cleanProvider);
      if (remember && cleanKey) localStorage.setItem(AI_KEY_KEY, cleanKey);
      else localStorage.removeItem(AI_KEY_KEY);
      localStorage.setItem(AI_MODEL_KEY, cleanModel);
    } catch {
      // ignore
    }
    setCustomAiProvider(cleanProvider);
    setRememberAiKey(Boolean(remember && cleanKey));
    setCustomAiKey(cleanKey);
    setCustomAiModel(cleanModel);
  }, []);

  const clearCustomAiSettings = useCallback(() => {
    try {
      localStorage.removeItem(AI_PROVIDER_KEY);
      localStorage.removeItem(AI_KEY_KEY);
      localStorage.removeItem(AI_MODEL_KEY);
    } catch {
      // ignore
    }
    setCustomAiProvider('gemini');
    setRememberAiKey(false);
    setCustomAiKey('');
    setCustomAiModel(DEFAULT_AI_MODELS.gemini);
  }, []);

  // Headers the workspace forwards with every analysis request so the server
  // routes to the provider and model the user selected.
  const aiProviderHeaders = useCallback(() => {
    if (!customAiKey) return {};
    const headers = {
      'X-AI-Provider': customAiProvider,
      'X-AI-Model': customAiModel
    };
    if (customAiProvider === 'groq') {
      headers['X-Groq-Api-Key'] = customAiKey;
    } else {
      headers['X-Gemini-Api-Key'] = customAiKey;
    }
    return headers;
  }, [customAiKey, customAiProvider, customAiModel]);

  return (
    <AuthContext.Provider
      value={{
        authToken,
        currentUser,
        onboardingPending,
        completeOnboarding,
        startOnboarding,
        authLoading,
        sessionError,
        retrySession,
        rememberAiKey,
        customAiProvider,
        customAiKey,
        customAiModel,
        saveCustomAiSettings,
        clearCustomAiSettings,
        aiProviderHeaders,
        login,
        register,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
