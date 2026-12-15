import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

const AUTH_TOKEN_KEY = 'briefready_auth_token_v1';
const AI_PROVIDER_KEY = 'briefready_ai_provider_v1';
const AI_KEY_KEY = 'briefready_ai_key_v1';
const AI_MODEL_KEY = 'briefready_ai_model_v1';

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
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(Boolean(authToken));
  const [customAiProvider, setCustomAiProvider] = useState(() => {
    const stored = readStored(AI_PROVIDER_KEY, 'gemini');
    return stored === 'groq' ? 'groq' : 'gemini';
  });
  const [customAiKey, setCustomAiKey] = useState(() => readStored(AI_KEY_KEY));
  const [customAiModel, setCustomAiModel] = useState(
    () => readStored(AI_MODEL_KEY) || DEFAULT_AI_MODELS.gemini
  );

  useEffect(() => {
    if (!authToken) {
      setCurrentUser(null);
      setAuthLoading(false);
      return;
    }
    let cancelled = false;
    setAuthLoading(true);
    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${authToken}` }
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Unauthorized'))))
      .then((data) => {
        if (!cancelled) {
          setCurrentUser(data.user);
          setAuthLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          try {
            localStorage.removeItem(AUTH_TOKEN_KEY);
          } catch {
            // ignore
          }
          setAuthToken('');
          setCurrentUser(null);
          setAuthLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authToken]);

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
    setAuthToken(data.token);
    setCurrentUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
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
    setCurrentUser(null);
    setCustomAiProvider('gemini');
    setCustomAiKey('');
    setCustomAiModel(DEFAULT_AI_MODELS.gemini);
  }, []);

  const saveCustomAiSettings = useCallback(({ provider, apiKey, model }) => {
    const cleanProvider = provider === 'groq' ? 'groq' : 'gemini';
    const cleanKey = (apiKey || '').trim();
    const cleanModel = (model || DEFAULT_AI_MODELS[cleanProvider]).trim();
    try {
      localStorage.setItem(AI_PROVIDER_KEY, cleanProvider);
      localStorage.setItem(AI_KEY_KEY, cleanKey);
      localStorage.setItem(AI_MODEL_KEY, cleanModel);
    } catch {
      // ignore
    }
    setCustomAiProvider(cleanProvider);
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
        authLoading,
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
