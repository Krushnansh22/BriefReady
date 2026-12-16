import { diffBriefVersions } from '../../../shared/briefDiff.js';
import { readAnalysisResponse } from '../utils/analysisResponse.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  HelpCircle,
  CircleDashed,
  UserCheck,
  Copy,
  Check,
  Sparkles,
  AlertTriangle,
  Eye,
  Edit3,
  BookOpen,
  RotateCcw,
  Trash2,
  ChevronDown,
  ChevronUp,
  FileText,
  ListChecks,
  MessageSquareMore,
  Save,
  History,
  Download,
  RefreshCw,
  FileDown,
  ArrowRight,
  Code2,
  Briefcase,
  Users
} from 'lucide-react';
import {
  buildClientBriefMarkdown,
  buildQuestionsCopyText,
  deriveProjectTitle
} from '../utils/briefHelpers.js';
import { useAuth } from '../context/AuthContext.jsx';
import QuestionWizardModal from '../components/QuestionWizardModal.jsx';
import InlineEditVoice from '../components/InlineEditVoice.jsx';
import VoiceWalkthroughBar from '../components/VoiceWalkthroughBar.jsx';
import ShareModal from '../components/ShareModal.jsx';
import VersionHistoryDrawer from '../components/VersionHistoryDrawer.jsx';
import FollowUpRecheckModal from '../components/FollowUpRecheckModal.jsx';
import SharedBriefView from '../components/SharedBriefView.jsx';
import HistoryDrawer from '../components/HistoryDrawer.jsx';
import ProjectHeader from '../components/ProjectHeader.jsx';
import ProjectSettingsModal from '../components/ProjectSettingsModal.jsx';
import DeveloperFeedbackPanel from '../components/DeveloperFeedbackPanel.jsx';
import { buildExecutiveSummary, recomputeBriefState, buildSharePayload } from '../../../shared/briefState.js';
import { deriveProjectSummary, PROJECT_TYPE_LABELS } from '../../../shared/projectMeta.js';
import { exportBriefAsPdf, exportBriefAsDocx, exportBriefAsMarkdown } from '../utils/exportBrief.js';
import { formatHistoryTime } from '../utils/historyGroups.js';
import { INR_BUDGET_RANGES, CUSTOM_BUDGET_OPTION, formatINR } from '../utils/budget.js';

const LOCAL_DRAFT_KEY = 'briefready_optin_draft_v1';
const SESSION_KEY = 'briefready_workspace_session_v1';
const AUTO_HISTORY_KEY = 'briefready_history_autosave_v1';
const RESUME_KEY = 'briefready_resume_v1';

const QUICK_DOMAINS = [
  { id: 'website', label: 'Website' },
  { id: 'mobile app', label: 'Mobile App' },
  { id: 'API / backend software', label: 'API / Software' },
  { id: 'UI/UX design', label: 'UI/UX Design' },
  { id: 'AI / ML feature', label: 'AI / ML' }
];

const ANALYSIS_STAGES = {
  extract: 'Reading your client message…',
  verify: 'Checking requirements against the client’s wording…',
  gaps: 'Finding missing decisions and preparing the brief…'
};
const LOADING_STAGES = [
  'Reading the request…',
  'Checking quotes…',
  'Finding missing decisions…',
  'Finalising the brief…'
];

const EMPTY_PROJECT_META = {
  publicId: '',
  projectType: 'general',
  projectTypeLabel: 'General Project',
  projectStatus: 'draft',
  projectStatusLabel: 'Draft',
  versionLabel: '',
  versionTag: 'v1',
  tags: [],
  archived: false,
  updatedAt: null
};

function projectMetaFromRecord(record = {}) {
  if (!record) return { ...EMPTY_PROJECT_META };
  const summary = deriveProjectSummary(record);
  return {
    publicId: summary.publicId,
    projectType: summary.projectType,
    projectTypeLabel: summary.projectTypeLabel,
    projectStatus: summary.projectStatus,
    projectStatusLabel: summary.projectStatusLabel,
    versionLabel: summary.versionLabel,
    versionTag: summary.versionTag,
    tags: summary.tags,
    archived: record.archived === true,
    updatedAt: record.updatedAt || null
  };
}

const FIELD_TO_GAP = {
  targetDeadline: 'gen_deadline',
  budget: 'gen_budget',
  definitionOfDone: 'gen_definition_of_done'
};

function resolvedGapIdForField(result, field) {
  const gapFieldId = FIELD_TO_GAP[field];
  if (!gapFieldId) return `FIELD-${field}`;
  const gap = (result?.missingEssentials || []).find((item) => item.fieldId === gapFieldId);
  return gap?.id || `FIELD-${field}`;
}

export default function WorkspacePage() {
  const { authToken, currentUser, aiProviderHeaders, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [deletingProjectId, setDeletingProjectId] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const briefParam = searchParams.get('brief');
  const isNewRequest = searchParams.get('new') === '1';
  const sourceRequestParam = searchParams.get('request');
  const [requestText, setRequestText] = useState('');
  const [saveDraftOptIn, setSaveDraftOptIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingStageIdx, setLoadingStageIdx] = useState(0);
  const [restoringBrief, setRestoringBrief] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [analysisStage, setAnalysisStage] = useState(null);
  const [result, setResult] = useState(null);

  // Clients never create or edit briefs. Their home is the client dashboard.
  useEffect(() => {
    if (currentUser?.role === 'client') {
      navigate('/dashboard', { replace: true });
    }
  }, [currentUser?.role, navigate]);

  // Interactive workspace states
  const [activeTab, setActiveTab] = useState('requirements'); // requirements | brief | questions | ledger | client
  const [statusFilter, setStatusFilter] = useState('open');
  const [showSource, setShowSource] = useState(false);
  const [showExecutiveSummary, setShowExecutiveSummary] = useState(false);
  const [highlightedSpan, setHighlightedSpan] = useState(null); // { start, end, id }
  const [showOtherConsiderations, setShowOtherConsiderations] = useState(false);
  const [showRawMarkdown, setShowRawMarkdown] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  // Assumption Ledger & Human Edits
  const [assumptionLedger, setAssumptionLedger] = useState([]);
  const [userOverrides, setUserOverrides] = useState({}); // { targetDeadline, budget }
  const [lastInlineEdit, setLastInlineEdit] = useState(null);
  const [editingTarget, setEditingTarget] = useState(null); // { type: 'item' | 'gap' | 'field', id, currentVal, label }
  const [editValue, setEditValue] = useState('');
  const [editReason, setEditReason] = useState('');

  // Clipboard feedback & fallback
  const [copiedKey, setCopiedKey] = useState(null);
  const [clipboardFallback, setClipboardFallback] = useState(null);
  const [showQuestionWizard, setShowQuestionWizard] = useState(false);

  // Quick-pick standardized intent builder
  const [quickDomain, setQuickDomain] = useState('');
  const [quickTimeline, setQuickTimeline] = useState('');
  const [quickBudget, setQuickBudget] = useState('');
  const [quickBudgetCustom, setQuickBudgetCustom] = useState('');
  const [quickIntent, setQuickIntent] = useState('');

  const [saveSuccessMsg, setSaveSuccessMsg] = useState(null);

  // Versioning, sharing, follow-up and export state
  const [activeBriefId, setActiveBriefId] = useState(null);
  const [currentVersion, setCurrentVersion] = useState(1);
  const [versions, setVersions] = useState([]);
  const [projectTitle, setProjectTitle] = useState('');
  const [sourceClientRequest, setSourceClientRequest] = useState(null);
  const [projectMeta, setProjectMeta] = useState({ ...EMPTY_PROJECT_META });
  const [showProjectSettings, setShowProjectSettings] = useState(false);
  const [projectMetaBusy, setProjectMetaBusy] = useState(false);
  const [projectMetaError, setProjectMetaError] = useState(null);
  const [versionBusy, setVersionBusy] = useState(false);
  const [versionError, setVersionError] = useState(null);
  const [shareState, setShareState] = useState({
    shareEnabled: false,
    shareToken: null,
    shareUpdatedAt: null
  });
  const [showShareModal, setShowShareModal] = useState(false);
  const [showVersionDrawer, setShowVersionDrawer] = useState(false);
  const [showFollowUp, setShowFollowUp] = useState(false);
  const [followUpBusy, setFollowUpBusy] = useState(false);
  const [followUpPreview, setFollowUpPreview] = useState(null);
  const [incomingReply, setIncomingReply] = useState(null);
  const [followUpError, setFollowUpError] = useState(null);
  const sourceLocked = Boolean(sourceClientRequest);
  const [savingBrief, setSavingBrief] = useState(false);
  const [exportBusy, setExportBusy] = useState(null);

  // Owner vs. shared access
  const [isOwner, setIsOwner] = useState(true);
  const [accessRole, setAccessRole] = useState('owner');
  const [workspaceSettings, setWorkspaceSettings] = useState({});
  const [accessList, setAccessList] = useState([]);
  const [accessError, setAccessError] = useState(null);
  const [clientResponses, setClientResponses] = useState([]);
  const [clientResponseBusy, setClientResponseBusy] = useState(null);
  const [clientResponseError, setClientResponseError] = useState(null);

  // Chat-style workspace history
  const [showHistory, setShowHistory] = useState(false);
  const [historyItems, setHistoryItems] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(null);
  const [historyOpeningId, setHistoryOpeningId] = useState(null);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [historyStatus, setHistoryStatus] = useState('idle');
  const [resumeHint, setResumeHint] = useState(null);
  const [autoHistory, setAutoHistory] = useState(() => {
    try {
      return localStorage.getItem(AUTO_HISTORY_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const autoSaveFingerprintRef = useRef('');

  const highlightRef = useRef(null);

  // Live 4-state recomputation: suppresses answered questions and reflects
  // voice/wizard/inline decisions without promoting client authority.
  const live = useMemo(
    () => recomputeBriefState({ result, userOverrides, assumptionLedger }),
    [result, userOverrides, assumptionLedger]
  );
  const questions = live.questions;

  const clientPreview = useMemo(() => {
    if (!result) return null;
    return buildSharePayload({
      result,
      userOverrides,
      assumptionLedger,
      projectTitle: projectTitle || deriveProjectTitle(result, userOverrides),
      versions,
      currentVersion,
      shareUpdatedAt: shareState.shareUpdatedAt,
      clientResponses
    });
  }, [result, userOverrides, assumptionLedger, projectTitle, versions, currentVersion, shareState.shareUpdatedAt, clientResponses]);

  function fingerprintBrief(resultValue, overrides = {}, ledger = []) {
    if (!resultValue) return '';
    return JSON.stringify({
      result: resultValue,
      userOverrides: overrides || {},
      assumptionLedger: ledger || []
    });
  }

  function cacheResumeHint(record) {
    if (!record?._id) return;
    const hint = {
      id: record._id,
      userId: currentUser?._id || '',
      title: record.projectTitle || 'Untitled Project Brief',
      updatedAt: record.updatedAt || new Date().toISOString(),
      currentVersion: record.currentVersion || 1
    };
    setResumeHint(hint);
    try {
      localStorage.setItem(RESUME_KEY, JSON.stringify(hint));
    } catch {
      // Ignore storage errors.
    }
  }

  function applyBriefRecord(record) {
    if (!record?.snapshot) return false;
    setResult(record.snapshot);
    setRequestText(record.snapshot.originalRequest || record.rawPrompt || '');
    setAssumptionLedger(record.assumptionLedger || []);
    setUserOverrides(record.userOverrides || {});
    setActiveBriefId(record._id || null);
    setCurrentVersion(record.currentVersion || 1);
    setVersions(record.versions || []);
    setProjectTitle(record.projectTitle || deriveProjectTitle(record.snapshot, record.userOverrides || {}));
    setProjectMeta(projectMetaFromRecord(record));
    setSourceClientRequest(record.sourceClientRequest || null);
    setIsOwner(record.isOwner !== false);
    setAccessRole(record.accessRole || (record.isOwner === false ? 'viewer' : 'owner'));
    setWorkspaceSettings(record.workspaceSettings || {});
    setClientResponses(Array.isArray(record.clientResponses) ? record.clientResponses : []);
    setShareState({
      shareEnabled: Boolean(record.shareEnabled),
      shareToken: record.shareToken || null,
      shareUpdatedAt: record.shareUpdatedAt || null
    });
    setActiveTab('requirements');
    setStatusFilter('open');
    setShowSource(false);
    setHighlightedSpan(null);
    setEditingTarget(null);
    autoSaveFingerprintRef.current = fingerprintBrief(
      record.snapshot,
      record.userOverrides || {},
      record.assumptionLedger || []
    );
    cacheResumeHint(record);
    setHistoryStatus('saved');
    setLiveAnnouncement(`Restored ${record.projectTitle || 'saved workspace'}.`);
    return true;
  }

  async function refreshHistory() {
    if (!authToken) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetch('/api/briefs', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        logout();
        navigate('/signin', { state: { from: location } });
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Could not load your history.');
      setHistoryItems(data.briefs || []);
    } catch (err) {
      setHistoryError(err.message || 'Could not load your history.');
    } finally {
      setHistoryLoading(false);
    }
  }

  async function persistWorkspace(mode = 'manual') {
    if (!result || !authToken) return null;
    if (!isOwner) {
      throw new Error('This project is shared with you as a read-only reviewer.');
    }
    const fingerprint = fingerprintBrief(result, userOverrides, assumptionLedger);
    const isAutosave = mode === 'autosave';
    const payload = {
      projectTitle: projectTitle.trim() || deriveProjectTitle(result, userOverrides),
      projectType: projectMeta.projectType,
      projectStatus: projectMeta.projectStatus,
      tags: projectMeta.tags,
      archived: projectMeta.archived,
      rawPrompt: result.originalRequest,
      result,
      userOverrides,
      assumptionLedger,
      sourceClientRequest,
      autosave: isAutosave,
      note: isAutosave
        ? 'Autosaved workspace'
        : activeBriefId
          ? `Updated revision (${assumptionLedger.length} ledger decisions)`
          : 'Initial brief'
    };
    const res = await fetch(activeBriefId ? `/api/briefs/${activeBriefId}` : '/api/briefs', {
      method: activeBriefId ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify(payload)
    });
    if (res.status === 401) {
      logout();
      navigate('/signin', { state: { from: location } });
      throw new Error('Signed out.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not save this workspace.');
    const saved = data.brief || {};
    setActiveBriefId(saved._id || activeBriefId);
    setCurrentVersion(saved.currentVersion || currentVersion);
    setVersions(saved.versions || versions);
    if (saved.projectTitle) setProjectTitle(saved.projectTitle);
    if (saved.projectTitle || saved.projectType) setProjectMeta(projectMetaFromRecord(saved));
    setSourceClientRequest(saved.sourceClientRequest || sourceClientRequest || null);
    setShareState({
      shareEnabled: Boolean(saved.shareEnabled),
      shareToken: saved.shareToken || null,
      shareUpdatedAt: saved.shareUpdatedAt || null
    });
    autoSaveFingerprintRef.current = fingerprint;
    setHistoryStatus('saved');
    cacheResumeHint(saved);
    if (saved._id && briefParam !== saved._id) {
      setSearchParams({ brief: saved._id }, { replace: true });
    }
    setHistoryRevision((revision) => revision + 1);
    return saved;
  }

  const historyFingerprint = useMemo(
    () => fingerprintBrief(result, userOverrides, assumptionLedger),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [result, userOverrides, assumptionLedger]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RESUME_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed?.id) return;
      if (!currentUser?._id || parsed.userId !== currentUser._id) {
        // A resume hint from another account must never be offered.
        localStorage.removeItem(RESUME_KEY);
        setResumeHint(null);
        return;
      }
      setResumeHint(parsed);
    } catch {
      // Ignore corrupted resume hints.
    }
  }, [currentUser?._id]);

  useEffect(() => {
    if (showHistory && authToken) refreshHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showHistory, authToken, historyRevision]);

  // Owners can see exactly which signed-in people have opened the share link.
  useEffect(() => {
    if (!authToken || !activeBriefId || !isOwner) {
      setAccessList([]);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/briefs/${activeBriefId}/access`, {
          headers: { Authorization: `Bearer ${authToken}` }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not load project access.');
        if (!cancelled) {
          setAccessList(Array.isArray(data.access) ? data.access : []);
          setAccessError(null);
        }
      } catch (err) {
        if (!cancelled) setAccessError(err.message || 'Could not load project access.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authToken, activeBriefId, isOwner]);

  // Autosave: keep one live "workspace" revision per session, debounced so
  // rapid edits do not spam history. Explicit Save still creates a snapshot.
  useEffect(() => {
    if (!autoHistory || !authToken || !result || !historyFingerprint || !isOwner) return undefined;
    if (historyFingerprint === autoSaveFingerprintRef.current) return undefined;
    setHistoryStatus('pending');
    const timer = setTimeout(async () => {
      // A manual save or restore may have completed while this timer was
      // pending; never overwrite that newer state with a stale autosave.
      if (historyFingerprint === autoSaveFingerprintRef.current) {
        setHistoryStatus('saved');
        return;
      }
      try {
        await persistWorkspace('autosave');
      } catch {
        setHistoryStatus('error');
      }
    }, 1400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoHistory, authToken, result, userOverrides, assumptionLedger, historyFingerprint, activeBriefId]);

  // Keep the project addressable: if the URL loses ?brief while a saved
  // workspace is still open (e.g. clicking the navbar Workspace link), restore it.
  useEffect(() => {
    if (briefParam || !activeBriefId || !result || restoringBrief) return;
    setSearchParams({ brief: activeBriefId }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [briefParam, activeBriefId, result, restoringBrief]);

  function handleOpenHistoryBrief(brief) {
    if (!brief?._id || historyOpeningId) return;
    setHistoryOpeningId(brief._id);
    setRestoringBrief(true);
    setHistoryError(null);
    (async () => {
      try {
        const res = await fetch(`/api/briefs/${brief._id}`, {
          headers: { Authorization: `Bearer ${authToken}` }
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          logout();
          navigate('/signin', { state: { from: location } });
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Could not open this workspace.');
        applyBriefRecord(data.brief || {});
        if (data.brief?.workspaceSettings?.defaultView === 'developer') {
          setActiveTab('developer');
        }
        setSearchParams({ brief: brief._id }, { replace: true });
        setShowHistory(false);
      } catch (err) {
        if (/not found|shared with you/i.test(err.message || '')) {
          // The project was deleted or access was revoked; drop the stale hint.
          setResumeHint(null);
          try {
            localStorage.removeItem(RESUME_KEY);
          } catch {
            // Ignore storage errors.
          }
        }
        setHistoryError(err.message || 'Could not open this workspace.');
        setErrorMsg(err.message || 'Could not open this workspace.');
      } finally {
        setHistoryOpeningId(null);
        setRestoringBrief(false);
      }
    })();
  }

  async function handleDeleteHistory(brief) {
    if (!brief?._id || !authToken || deletingProjectId) return;
    setDeletingProjectId(brief._id);
    setHistoryError(null);
    try {
      const res = await fetch(`/api/briefs/${brief._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (res.status === 401) {
        logout();
        navigate('/signin', { state: { from: location } });
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not delete this workspace.');
      }
      setHistoryItems((items) => items.filter((item) => item._id !== brief._id));
      if (activeBriefId === brief._id) {
        setActiveBriefId(null);
        setCurrentVersion(1);
        setVersions([]);
        setShareState({ shareEnabled: false, shareToken: null, shareUpdatedAt: null });
        autoSaveFingerprintRef.current = '';
        if (briefParam === brief._id) setSearchParams({}, { replace: true });
      }
      if (resumeHint?.id === brief._id) {
        setResumeHint(null);
        try {
          localStorage.removeItem(RESUME_KEY);
        } catch {
          // Ignore storage errors.
        }
      }
      setHistoryRevision((revision) => revision + 1);
      setLiveAnnouncement(`Deleted ${brief.projectTitle} from history.`);
      setProjectToDelete(null);
    } catch (err) {
      setHistoryError(err.message || 'Could not delete this workspace.');
    } finally {
      setDeletingProjectId(null);
    }
  }

  function toggleAutoHistory() {
    setAutoHistory((enabled) => {
      const next = !enabled;
      try {
        localStorage.setItem(AUTO_HISTORY_KEY, next ? 'on' : 'off');
      } catch {
        // Ignore storage errors.
      }
      setHistoryStatus(next ? 'idle' : 'off');
      return next;
    });
  }

  const handleLoadExample = useCallback(async () => {
    try {
      const res = await fetch('/api/example', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json();
      if (res.status === 401) {
        logout();
        navigate('/signin', { state: { from: location } });
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Could not load example request.');
      setRequestText(data.requestText || '');
      setErrorMsg(null);
    } catch {
      setErrorMsg('Could not load example request.');
    }
  }, [authToken, location, logout, navigate]);

  // Handle ?example=1 query, a full saved brief, a deep-linked project, or a legacy prompt
  useEffect(() => {
    const loadedBrief = location.state?.loadedBrief;
    if (loadedBrief) {
      if (loadedBrief.snapshot) {
        applyBriefRecord(loadedBrief);
        if (loadedBrief.workspaceSettings?.defaultView === 'developer') {
          setActiveTab('developer');
        }
      } else {
        setResult(null);
        setRequestText(loadedBrief.rawPrompt || '');
      }
      // Keep the project addressable so a refresh reopens this exact screen.
      navigate(
        {
          pathname: location.pathname,
          search: loadedBrief._id
            ? `?brief=${encodeURIComponent(loadedBrief._id)}`
            : location.search
        },
        { replace: true, state: {} }
      );
      return;
    }
    if (location.state?.loadedPrompt) {
      setResult(null);
      setRequestText(location.state.loadedPrompt);
      navigate(location.pathname, { replace: true, state: {} });
      return;
    }
    if (searchParams.get('example') === '1') {
      handleLoadExample();
      setSearchParams({}, { replace: true });
    }
  }, [location.state, location.pathname, navigate, searchParams, setSearchParams, handleLoadExample]);

  // Deep link: /workspace?brief=<id> always opens that project screen.
  useEffect(() => {
    if (!briefParam || !authToken) return undefined;
    if (result && activeBriefId === briefParam) return undefined;
    if (location.state?.loadedBrief?._id === briefParam) return undefined;

    let cancelled = false;
    setRestoringBrief(true);
    setErrorMsg(null);

    (async () => {
      try {
        const res = await fetch(`/api/briefs/${briefParam}`, {
          headers: { Authorization: `Bearer ${authToken}` }
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          logout();
          navigate('/signin', { state: { from: location } });
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Could not open this project.');
        if (cancelled) return;

        const record = data.brief || {};
        if (!applyBriefRecord(record)) {
          // Legacy saves may have no snapshot; still restore the project input.
          setResult(null);
          setRequestText(record.rawPrompt || '');
          setActiveBriefId(record._id || briefParam);
          setIsOwner(record.isOwner !== false);
          setAccessRole(record.accessRole || (record.isOwner === false ? 'viewer' : 'owner'));
          setWorkspaceSettings(record.workspaceSettings || {});
          setClientResponses(Array.isArray(record.clientResponses) ? record.clientResponses : []);
          setLiveAnnouncement(`Opened ${record.projectTitle || 'saved request'}.`);
        }
        setShowHistory(false);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err.message || 'Could not open this project.');
          setSearchParams({}, { replace: true });
        }
      } finally {
        if (!cancelled) setRestoringBrief(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [briefParam, authToken]);

  // Refresh resilience: restore in-progress work from this browser tab only.
  useEffect(() => {
    if (location.state?.loadedBrief) return;
    // ?new=1 always starts a blank request, even if this tab has an older draft.
    if (isNewRequest) {
      try {
        sessionStorage.removeItem(SESSION_KEY);
      } catch {
        // Ignore storage errors.
      }
      setResult(null);
      setRequestText('');
      setAssumptionLedger([]);
      setUserOverrides({});
      setActiveBriefId(null);
      setCurrentVersion(1);
      setVersions([]);
      setProjectTitle('');
      setSourceClientRequest(null);
      if (!sourceRequestParam) return;
      let cancelled = false;
      (async () => {
        try {
          const res = await fetch(
            `/api/client-requests/${encodeURIComponent(sourceRequestParam)}`
          );
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Could not load that project request.');
          if (cancelled) return;
          const request = data.request || {};
          // The request is the source of truth. Build one prompt that keeps the
          // client's summary, timeline and budget together so analysis sees the
          // same values the intake card shows.
          const promptParts = [request.summary || ''].map((value) => String(value).trim()).filter(Boolean);
          if (request.timeline) promptParts.push(`Target timeline: ${request.timeline}.`);
          if (request.budget) promptParts.push(`Budget: ${request.budget}.`);
          const prompt = promptParts.join(' ');
          setRequestText(prompt);
          setProjectTitle(request.projectTitle || '');
          setQuickDomain(request.projectType || '');
          setQuickTimeline(request.timeline || '');
          setQuickBudget(request.budget || '');
          setQuickIntent(request.projectTitle || '');
          setSourceClientRequest({
            id: request.id,
            projectTitle: request.projectTitle || '',
            clientName: request.clientName || 'Client',
            projectType: request.projectType || 'general',
            timeline: request.timeline || '',
            budget: request.budget || '',
            summary: request.summary || ''
          });
        } catch (err) {
          if (!cancelled) {
            setErrorMsg(
              err.message || 'Could not load that project request. You can still paste it manually.'
            );
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    }
    // A project URL is authoritative; let the deep-link effect fetch it.
    if (briefParam) return;
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved?.result) return;
      setResult(saved.result);
      setRequestText(saved.requestText || saved.result.originalRequest || '');
      setAssumptionLedger(saved.assumptionLedger || []);
      setUserOverrides(saved.userOverrides || {});
      setActiveBriefId(saved.activeBriefId || null);
      setCurrentVersion(saved.currentVersion || 1);
      setVersions(saved.versions || []);
      if (saved.shareState) setShareState(saved.shareState);
      if (saved.sourceClientRequest) setSourceClientRequest(saved.sourceClientRequest);
      if (saved.activeBriefId) {
        autoSaveFingerprintRef.current = fingerprintBrief(
          saved.result,
          saved.userOverrides || {},
          saved.assumptionLedger || []
        );
        setSearchParams({ brief: saved.activeBriefId }, { replace: true });
      }
    } catch {
      // Ignore corrupted session state.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist the active analysis (never the raw request) for refresh safety.
  useEffect(() => {
    try {
      if (!result) {
        sessionStorage.removeItem(SESSION_KEY);
        return;
      }
      sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify({
          result,
          requestText,
          userOverrides,
          assumptionLedger,
          activeBriefId,
          currentVersion,
          versions,
          shareState,
          sourceClientRequest
        })
      );
    } catch {
      // Ignore quota/storage errors.
    }
  }, [result, requestText, userOverrides, assumptionLedger, activeBriefId, currentVersion, versions, shareState, sourceClientRequest]);

  // Load opt-in draft on mount if user previously opted in
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LOCAL_DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.optIn) {
          setSaveDraftOptIn(true);
          if (parsed.requestText) setRequestText(parsed.requestText);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Persist opt-in draft
  useEffect(() => {
    try {
      if (saveDraftOptIn) {
        localStorage.setItem(
          LOCAL_DRAFT_KEY,
          JSON.stringify({ optIn: true, requestText })
        );
      } else {
        localStorage.removeItem(LOCAL_DRAFT_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [saveDraftOptIn, requestText]);

  // Named-stage loading progression
  useEffect(() => {
    if (!loading) return undefined;
    setLoadingStageIdx(0);
    const t1 = setTimeout(() => setLoadingStageIdx(1), 1600);
    const t2 = setTimeout(() => setLoadingStageIdx(2), 3400);
    const t3 = setTimeout(() => setLoadingStageIdx(3), 12000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [loading]);

  // Scroll highlighted span into view
  useEffect(() => {
    if (highlightedSpan && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedSpan, showSource]);

  async function handleAnalyze(e) {
    if (e) e.preventDefault();
    setErrorMsg(null);

    if (currentUser?.role === 'client') {
      navigate('/requests');
      return;
    }

    if (!requestText.trim()) {
      setErrorMsg('Please paste a client project request before analyzing.');
      return;
    }

    setAnalysisStage(null);
    setLoading(true);
    try {
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/x-ndjson',
        Authorization: `Bearer ${authToken}`,
        ...aiProviderHeaders()
      };
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers,
        body: JSON.stringify({ requestText })
      });
      const data = await readAnalysisResponse(res, setAnalysisStage);
      if (res.status === 401) {
        logout();
        navigate('/signin', { state: { from: location } });
        return;
      }
      if (!res.ok || data.error) {
        setErrorMsg(data.error || 'Analysis failed. Your input has been preserved.');
      } else {
        setResult(data);
        setAssumptionLedger([]);
        // A request-derived project keeps the client's timeline and budget on
        // the record. They are shown as the source values and are locked from
        // editing for the lifetime of this brief.
        const sourceOverrides = {};
        if (sourceClientRequest?.timeline) sourceOverrides.targetDeadline = sourceClientRequest.timeline;
        if (sourceClientRequest?.budget) sourceOverrides.budget = sourceClientRequest.budget;
        setUserOverrides(sourceOverrides);
        setHighlightedSpan(null);
        setActiveTab('requirements');
        setStatusFilter('open');
        setShowSource(false);
        setActiveBriefId(null);
        setCurrentVersion(1);
        setVersions([]);
        setProjectTitle(
          sourceClientRequest?.projectTitle || deriveProjectTitle(data, {})
        );
        setProjectMeta(
          projectMetaFromRecord({
            projectType: sourceClientRequest?.projectType,
            domains: data.context?.domains,
            rawPrompt: data.originalRequest,
            currentVersion: 1
          })
        );
        setShareState({ shareEnabled: false, shareToken: null, shareUpdatedAt: null });
        setIsOwner(true);
        setAccessRole('owner');
        setWorkspaceSettings({});
        setAccessList([]);
        if (briefParam || isNewRequest) setSearchParams({}, { replace: true });
        if (Array.isArray(data.questions) && data.questions.length > 0) {
          setShowQuestionWizard(true);
        }
        setLiveAnnouncement(
          `Analysis complete. ${data.counts.confirmed} confirmed, ${data.counts.unclear} unclear, ${data.counts.missing} missing.`
        );
      }
    } catch {
      setErrorMsg('Network error while reaching BriefReady server. Your input is preserved.');
    } finally {
      setLoading(false);
    }
  }

  function applyQuickBuilder({
    domain = quickDomain,
    timeline = quickTimeline,
    budget,
    intent = quickIntent
  } = {}) {
    const budgetValue =
      budget ?? (quickBudget === CUSTOM_BUDGET_OPTION ? formatINR(quickBudgetCustom) : quickBudget);
    const parts = [];
    if (domain || intent.trim()) {
      const subject = domain ? `We need a ${domain}` : 'We need a project';
      const goal = intent.trim() ? `: ${intent.trim().replace(/\.$/, '')}` : '';
      parts.push(`${subject}${goal}.`);
    }
    if (timeline) parts.push(`Target timeline: ${timeline}.`);
    if (budgetValue) parts.push(`Budget: ${budgetValue}.`);
    if (parts.length > 0) {
      setRequestText(parts.join(' '));
    }
  }

  function handleAnswerWizardQuestion({ question, answerValue, reason }) {
    if (!result) return;
    const resolvedId = question.linkedItemIds?.[0] || question.id;
    const label = question.question;
    const entry = {
      id: `LED-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      field: label,
      value: answerValue,
      reason,
      resolvedId,
      source: /^voice/i.test(reason) ? 'voice' : 'wizard',
      timestamp: new Date().toLocaleString()
    };

    setAssumptionLedger((prev) => [entry, ...prev]);
    setLiveAnnouncement(`Recorded a team decision for “${label}”.`);

    if (!sourceLocked && question.fieldId === 'gen_deadline') {
      setUserOverrides((prev) => ({ ...prev, targetDeadline: answerValue }));
    } else if (!sourceLocked && question.fieldId === 'gen_budget') {
      setUserOverrides((prev) => ({ ...prev, budget: answerValue }));
    } else if (question.fieldId === 'gen_definition_of_done') {
      setUserOverrides((prev) => ({ ...prev, definitionOfDone: answerValue }));
    }

    setResult((prev) => {
      if (!prev) return prev;
      const linkedReqId = (question.linkedItemIds || []).find((id) => id.startsWith('REQ-'));
      if (linkedReqId) {
        return {
          ...prev,
          items: prev.items.map((it) =>
            it.id === linkedReqId
              ? {
                  ...it,
                  status: 'user_confirmed',
                  reasonCode: 'USER_CONFIRMED',
                  reasonText: `${reason}: ${answerValue}`
                }
              : it
          )
        };
      }
      const linkedItem = prev.items.find((it) => it.id === resolvedId);
      const linkedGap = (prev.missingEssentials || []).find((gap) => gap.id === resolvedId);
      const baseDescription =
        linkedGap?.label || linkedItem?.description || question.question || 'Decision';
      const newUserItem = {
        id: `USR-${question.fieldId || question.id}`,
        category: 'deliverable',
        description: `${baseDescription} — ${answerValue}`,
        priority: 'must',
        status: 'user_confirmed',
        reasonCode: 'USER_CONFIRMED',
        reasonText: `${reason}`,
        origin: 'user_decision',
        evidence: { quote: '', start: -1, end: -1 }
      };
      const exists = prev.items.some((it) => it.id === newUserItem.id);
      return {
        ...prev,
        items: exists
          ? prev.items.map((it) => (it.id === newUserItem.id ? newUserItem : it))
          : [...prev.items, newUserItem]
      };
    });
  }

  function handleShowInRequest(item) {
    if (!item.evidence || item.evidence.start < 0 || item.evidence.end <= item.evidence.start) {
      return;
    }
    setHighlightedSpan({
      start: item.evidence.start,
      end: item.evidence.end,
      id: item.id,
      sourceId: item.evidence.sourceId
    });
    setShowSource(true);
    setLiveAnnouncement(`Showing quotation for ${item.id}: ${item.evidence.quote}`);
  }

  function startEditing(target) {
    setEditingTarget(target);
    setEditValue(target.currentVal || '');
    setEditReason('');
  }

  function submitEdit(e) {
    e.preventDefault();
    if (!editValue.trim() || !editReason.trim() || !editingTarget || !result) return;

    const timestamp = new Date().toLocaleString([], { hour: '2-digit', minute: '2-digit' });
    const entry = {
      id: `LEDGER-${assumptionLedger.length + 1}`,
      field: editingTarget.label,
      value: editValue.trim(),
      reason: editReason.trim(),
      resolvedId: resolvedGapIdForField(result, editingTarget.id),
      source: 'inline_edit',
      timestamp
    };

    const nextLedger = [entry, ...assumptionLedger];
    let nextResult = result;
    let nextOverrides = userOverrides;

    if (editingTarget.type === 'item') {
      nextResult = {
        ...result,
        items: result.items.map((it) =>
          it.id === editingTarget.id
            ? {
                ...it,
                description: editValue.trim(),
                status: 'user_confirmed',
                reasonCode: 'USER_CONFIRMED',
                reasonText: `Edited by you: ${editReason.trim()}`
              }
            : it
        )
      };
    } else if (editingTarget.type === 'gap') {
      const newUserItem = {
        id: `USR-${editingTarget.id}`,
        category: 'deliverable',
        description: `${editingTarget.label}: ${editValue.trim()}`,
        priority: 'must',
        status: 'user_confirmed',
        reasonCode: 'USER_CONFIRMED',
        reasonText: `You added: ${editReason.trim()}`,
        origin: 'user_decision',
        evidence: { quote: '', start: -1, end: -1 }
      };
      nextResult = {
        ...result,
        items: [...result.items, newUserItem]
      };
    } else if (editingTarget.type === 'field') {
      nextOverrides = {
        ...userOverrides,
        [editingTarget.id]: editValue.trim()
      };
    }

    setLastInlineEdit({
      before: { result, userOverrides, assumptionLedger },
      after: { result: nextResult, userOverrides: nextOverrides, assumptionLedger: nextLedger }
    });
    setResult(nextResult);
    setUserOverrides(nextOverrides);
    setAssumptionLedger(nextLedger);

    setEditingTarget(null);
    setEditValue('');
    setEditReason('');
  }

  const canUndoInlineEdit = lastInlineEdit?.after.result === result
    && lastInlineEdit.after.userOverrides === userOverrides
    && lastInlineEdit.after.assumptionLedger === assumptionLedger;

  function undoInlineEdit() {
    if (!canUndoInlineEdit) return;
    setResult(lastInlineEdit.before.result);
    setUserOverrides(lastInlineEdit.before.userOverrides);
    setAssumptionLedger(lastInlineEdit.before.assumptionLedger);
    setLastInlineEdit(null);
    setLiveAnnouncement('Last edit undone.');
  }

  async function handleCopy(key, text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        setTimeout(() => setCopiedKey(null), 2000);
      } else {
        setClipboardFallback({ title: key, text });
      }
    } catch {
      setClipboardFallback({ title: key, text });
    }
  }

  function handleReset() {
    setLastInlineEdit(null);
    setResult(null);
    setRequestText('');
    setErrorMsg(null);
    setHighlightedSpan(null);
    setAssumptionLedger([]);
    setUserOverrides({});
    setEditingTarget(null);
    setActiveBriefId(null);
    setCurrentVersion(1);
    setVersions([]);
    setProjectTitle('');
    setSourceClientRequest(null);
    setProjectMeta({ ...EMPTY_PROJECT_META });
    setShowProjectSettings(false);
    setProjectMetaError(null);
    setVersionError(null);
    setShareState({ shareEnabled: false, shareToken: null, shareUpdatedAt: null });
    setSaveSuccessMsg(null);
    autoSaveFingerprintRef.current = '';
    setHistoryStatus(autoHistory ? 'idle' : 'off');
    setSearchParams({ new: '1' }, { replace: true });
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors.
    }
  }

  function handleClearSavedDraft() {
    setSaveDraftOptIn(false);
    setRequestText('');
    localStorage.removeItem(LOCAL_DRAFT_KEY);
  }

  async function handleSaveBriefToDb() {
    if (!result || savingBrief) return;
    if (!authToken) {
      navigate('/signin', { state: { from: location } });
      return;
    }
    setSavingBrief(true);
    setErrorMsg(null);
    try {
      const saved = await persistWorkspace('manual');
      if (!saved) return;
      setSaveSuccessMsg(`Saved v${saved.currentVersion || currentVersion}`);
      setLiveAnnouncement(`Brief saved as version ${saved.currentVersion || currentVersion}.`);
      setTimeout(() => setSaveSuccessMsg(null), 3000);
    } catch (err) {
      if (err?.message !== 'Signed out.') {
        setErrorMsg(err?.message || 'Could not save brief.');
      }
    } finally {
      setSavingBrief(false);
    }
  }

  async function callBriefEndpoint(path, options = {}) {
    const res = await fetch(path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
        ...(options.headers || {})
      }
    });
    if (res.status === 401) {
      logout();
      navigate('/signin', { state: { from: location } });
      throw new Error('Signed out.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not update this project.');
    return data.brief || null;
  }

  function syncVersionState(record) {
    if (!record) return;
    setVersions(record.versions || []);
    setCurrentVersion(record.currentVersion || 1);
    setProjectMeta(projectMetaFromRecord(record));
    setHistoryRevision((revision) => revision + 1);
  }

  async function handleSaveProjectMeta(patch) {
    if (projectMetaBusy) return;
    if (!authToken) {
      navigate('/signin', { state: { from: location } });
      return;
    }
    setProjectMetaBusy(true);
    setProjectMetaError(null);
    try {
      let id = activeBriefId;
      if (!id) {
        const saved = await persistWorkspace('manual');
        id = saved?._id;
      }
      if (!id) throw new Error('Save this project before editing details.');
      const record = await callBriefEndpoint(`/api/briefs/${id}/meta`, {
        method: 'PATCH',
        body: JSON.stringify(patch)
      });
      if (record) {
        setProjectTitle(record.projectTitle || projectTitle);
        setProjectMeta(projectMetaFromRecord(record));
        setVersions(record.versions || versions);
        setCurrentVersion(record.currentVersion || currentVersion);
        if (record.userOverrides) setUserOverrides(record.userOverrides);
        if (record.workspaceSettings) setWorkspaceSettings(record.workspaceSettings);
        setHistoryRevision((revision) => revision + 1);
        setShowProjectSettings(false);
        setLiveAnnouncement('Project details updated.');
      }
    } catch (err) {
      if (err.message !== 'Signed out.') {
        setProjectMetaError(err.message || 'Could not update project details.');
      }
    } finally {
      setProjectMetaBusy(false);
    }
  }

  async function handleCreateVersion({ label = '', note = '' } = {}) {
    if (versionBusy) return;
    if (!authToken) {
      navigate('/signin', { state: { from: location } });
      return;
    }
    setVersionBusy(true);
    setVersionError(null);
    try {
      // Snapshot the live workspace first so the named version always matches
      // what the user is looking at, then label that new revision.
      const saved = await persistWorkspace('manual');
      const id = saved?._id || activeBriefId;
      if (!id) throw new Error('Save this project before creating a version.');
      let record = saved;
      if (saved?.currentVersion && (label || note)) {
        record = await callBriefEndpoint(`/api/briefs/${id}/versions/${saved.currentVersion}`, {
          method: 'PATCH',
          body: JSON.stringify({ label, note })
        });
      }
      syncVersionState(record || saved);
      setLiveAnnouncement(
        `Created version v${record?.currentVersion || saved?.currentVersion || currentVersion}.`
      );
    } catch (err) {
      if (err.message !== 'Signed out.') {
        setVersionError(err.message || 'Could not create a version.');
      }
    } finally {
      setVersionBusy(false);
    }
  }

  async function handleUpdateVersionMeta(targetVersion, patch) {
    if (!activeBriefId || versionBusy) return;
    setVersionBusy(true);
    setVersionError(null);
    try {
      const record = await callBriefEndpoint(
        `/api/briefs/${activeBriefId}/versions/${targetVersion}`,
        { method: 'PATCH', body: JSON.stringify(patch) }
      );
      syncVersionState(record);
    } catch (err) {
      if (err.message !== 'Signed out.') {
        setVersionError(err.message || 'Could not update this revision.');
      }
    } finally {
      setVersionBusy(false);
    }
  }

  async function handleDeleteVersion(targetVersion) {
    if (!activeBriefId || versionBusy) return;
    setVersionBusy(true);
    setVersionError(null);
    try {
      const record = await callBriefEndpoint(
        `/api/briefs/${activeBriefId}/versions/${targetVersion}`,
        { method: 'DELETE' }
      );
      syncVersionState(record);
      setLiveAnnouncement(`Deleted version v${targetVersion}.`);
    } catch (err) {
      if (err.message !== 'Signed out.') {
        setVersionError(err.message || 'Could not delete this revision.');
      }
    } finally {
      setVersionBusy(false);
    }
  }

  async function handleRestoreVersion(version) {
    if (!version?.snapshot) return;
    if (!activeBriefId) {
      setResult(version.snapshot);
      setAssumptionLedger(version.assumptionLedger || []);
      setUserOverrides(version.userOverrides || {});
      setCurrentVersion(version.version || 1);
      setShowVersionDrawer(false);
      setHighlightedSpan(null);
      setActiveTab('requirements');
      setStatusFilter('open');
      setShowSource(false);
      setLiveAnnouncement(
        `Restored version ${version.version}. Save to create a new revision from this state.`
      );
      return;
    }
    if (versionBusy) return;
    setVersionBusy(true);
    setVersionError(null);
    try {
      const record = await callBriefEndpoint(
        `/api/briefs/${activeBriefId}/versions/${version.version}/restore`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      if (record) {
        applyBriefRecord(record);
        setShowVersionDrawer(false);
        setLiveAnnouncement(
          `Restored v${version.version} as new version v${record.currentVersion || currentVersion}.`
        );
      }
    } catch (err) {
      if (err.message !== 'Signed out.') {
        setVersionError(err.message || 'Could not restore this revision.');
      }
    } finally {
      setVersionBusy(false);
    }
  }

  function handleVoiceFieldUpdate({ field, label, value, reason }) {
    if (!field || !value) return;
    if (sourceLocked && (field === 'budget' || field === 'targetDeadline')) {
      setLiveAnnouncement(
        'Budget and deadline come from the client request and are locked. They cannot be changed.'
      );
      return;
    }
    let normalized = value;
    if (field === 'budget' && /(₹|\brs\.?\b|\binr\b|rupees?)/i.test(value)) {
      normalized = formatINR(value) || value;
    }
    const entry = {
      id: `LED-VOICE-${Date.now()}`,
      field: label || field,
      value: normalized,
      reason: reason || `Voice update: ${label || field} set to “${normalized}”`,
      resolvedId: resolvedGapIdForField(result, field),
      source: 'voice',
      timestamp: new Date().toLocaleString()
    };
    setAssumptionLedger((prev) => [entry, ...prev]);
    setUserOverrides((prev) => ({ ...prev, [field]: normalized }));
    if (field === 'projectTitle') setProjectTitle(normalized);
    setLiveAnnouncement(`${label || field} updated by voice. Recorded in the Assumption Ledger.`);
  }

  function handleVoiceAnswerTopQuestion(payload) {
    handleAnswerWizardQuestion(payload);
  }

  async function handleFollowUpSubmit(replyText) {
    if (!result || followUpBusy || !isOwner) return false;
    const base = result;
    setFollowUpBusy(true);
    setFollowUpError(null);
    try {
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
        ...aiProviderHeaders()
      };
      const res = await fetch('/api/analyze/recheck', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          replyText,
          result,
          forceDegraded: Boolean(result.flags?.degradedMode)
        })
      });
      if (res.status === 401) {
        logout();
        navigate('/signin', { state: { from: location } });
        return false;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'The follow-up re-check could not be completed.');
      const candidate = data.result;
      const after = candidate.followUps.at(-1);
      if (incomingReply && after) after.clientReplyId = incomingReply.id;
      setFollowUpPreview({ base, candidate, diff: diffBriefVersions(base, candidate) });
      return true;
    } catch (err) {
      setFollowUpError(err.message || 'The follow-up re-check could not be completed.');
      return false;
    } finally {
      setFollowUpBusy(false);
    }
  }

  function closeFollowUp() {
    if (followUpBusy) return;
    setShowFollowUp(false);
    setFollowUpError(null);
    setFollowUpPreview(null);
    setIncomingReply(null);
    if (searchParams.has('reply')) {
      const next = new URLSearchParams(searchParams);
      next.delete('reply');
      setSearchParams(next, { replace: true });
    }
  }

  function applyFollowUp() {
    if (!followUpPreview || !isOwner) return;
    if (followUpPreview.base !== result) {
      setFollowUpPreview(null);
      setFollowUpError('The brief changed during review. Check the reply again.');
      return;
    }
    setResult(followUpPreview.candidate);
    setActiveTab('requirements');
    setStatusFilter('open');
    setHighlightedSpan(null);
    setShowSource(false);
    setLiveAnnouncement('Reviewed scope changes applied to the workspace.');
    closeFollowUp();
  }

  const incomingReplyId = searchParams.get('reply');
  useEffect(() => {
    if (!incomingReplyId || !activeBriefId || activeBriefId !== briefParam || !isOwner || restoringBrief) return;
    const controller = new AbortController();
    async function loadClientAnswer() {
      try {
        const response = await fetch(`/api/briefs/${encodeURIComponent(activeBriefId)}/client-review`, {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal
        });
        if (!response.ok) throw new Error('Could not load the submitted answer.');
        const { replies } = await response.json();
        const entry = replies.find((item) => item.id === incomingReplyId);
        if (!entry) throw new Error('Submitted answer is unavailable.');
        if (controller.signal.aborted) return;
        setIncomingReply(entry);
        setFollowUpPreview(null);
        setFollowUpError(null);
        setShowFollowUp(true);
      } catch (error) {
        if (!controller.signal.aborted) setErrorMsg(error.message);
      }
    }
    loadClientAnswer();
    return () => controller.abort();
  }, [incomingReplyId, activeBriefId, briefParam, authToken, isOwner, restoringBrief]);

  const pendingClientResponses = useMemo(
    () => clientResponses.filter((response) => response.status === 'pending'),
    [clientResponses]
  );

  function applyClientAnswerToBrief(response) {
    if (!result) return;
    const allQuestions = [...questions, ...(Array.isArray(result.questions) ? result.questions : [])];
    const question = allQuestions.find(
      (item) => item.id === response.questionId || item.displayId === response.questionId
    );
    const resolvedId = question?.linkedItemIds?.[0] || response.questionId;
    const label = response.questionText || question?.question || 'Client answer';
    const entry = {
      id: `LED-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      field: label,
      value: response.answerText,
      reason: 'Client replied via the shared link',
      resolvedId,
      source: 'client_reply',
      timestamp: new Date().toLocaleString()
    };
    setAssumptionLedger((prev) => [entry, ...prev]);

    if (!sourceLocked && question?.fieldId === 'gen_deadline') {
      setUserOverrides((prev) => ({ ...prev, targetDeadline: response.answerText }));
    } else if (!sourceLocked && question?.fieldId === 'gen_budget') {
      setUserOverrides((prev) => ({ ...prev, budget: response.answerText }));
    } else if (question?.fieldId === 'gen_definition_of_done') {
      setUserOverrides((prev) => ({ ...prev, definitionOfDone: response.answerText }));
    }

    setResult((prev) => {
      if (!prev) return prev;
      const newUserItem = {
        id: `USR-${question?.fieldId || response.questionId}`,
        category: 'deliverable',
        description: `${label} — ${response.answerText}`,
        priority: 'must',
        status: 'user_confirmed',
        reasonCode: 'USER_CONFIRMED',
        reasonText: 'Client reply verified and applied by the developer',
        origin: 'user_decision',
        evidence: { quote: '', start: -1, end: -1 }
      };
      const exists = prev.items.some((item) => item.id === newUserItem.id);
      return {
        ...prev,
        items: exists
          ? prev.items.map((item) => (item.id === newUserItem.id ? newUserItem : item))
          : [...prev.items, newUserItem]
      };
    });
    setLiveAnnouncement(`Applied the client reply for “${label}”.`);
  }

  async function updateClientResponse(response, status) {
    if (!isOwner || !activeBriefId) {
      setClientResponseError('Save the brief before reviewing client replies.');
      return;
    }
    if (clientResponseBusy) return;
    setClientResponseBusy(response.id);
    setClientResponseError(null);
    try {
      const res = await fetch(
        `/api/briefs/${encodeURIComponent(activeBriefId)}/responses/${encodeURIComponent(response.id)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({ status })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update this client reply.');
      if (Array.isArray(data.clientResponses)) setClientResponses(data.clientResponses);
      setLiveAnnouncement(
        status === 'applied' ? 'Client reply applied to the brief.' : 'Client reply dismissed.'
      );
    } catch (err) {
      setClientResponseError(err.message || 'Could not update this client reply.');
    } finally {
      setClientResponseBusy(null);
    }
  }

  async function handleVerifyClientResponse(response) {
    applyClientAnswerToBrief(response);
    await updateClientResponse(response, 'applied');
  }

  async function handleDismissClientResponse(response) {
    await updateClientResponse(response, 'dismissed');
  }

  async function handleExport(kind) {
    if (!result || exportBusy) return;
    setExportBusy(kind);
    try {
      const meta = {
        version: currentVersion,
        versions,
        projectTitle: projectTitle || deriveProjectTitle(result, userOverrides),
        projectType: projectMeta.projectType,
        preparedBy: currentUser?.name || '',
        questions
      };
      if (kind === 'pdf') {
        await exportBriefAsPdf(result, userOverrides, assumptionLedger, meta);
      } else if (kind === 'docx') {
        await exportBriefAsDocx(result, userOverrides, assumptionLedger, meta);
      } else {
        exportBriefAsMarkdown(result, userOverrides, assumptionLedger, meta);
      }
      setLiveAnnouncement(`Downloaded the ${kind.toUpperCase()} brief.`);
    } catch {
      setErrorMsg(`Could not build the ${kind.toUpperCase()} export in this browser.`);
    } finally {
      setExportBusy(null);
    }
  }

  const compiledMarkdown = useMemo(
    () => buildClientBriefMarkdown(result, userOverrides, assumptionLedger, questions),
    [result, userOverrides, assumptionLedger, questions]
  );

  const questionsCopyText = useMemo(
    () => buildQuestionsCopyText(questions),
    [questions]
  );

  // Partition items into the 4 always-ordered states (live recomputation)
  const confirmedItems = live.confirmedItems;
  const unclearItems = live.unclearItems;
  const userConfirmedItems = live.userConfirmedItems;
  const unresolvedMissing = live.unresolvedMissing;

  function renderHighlightedOriginal() {
    if (!result) return null;
    const reply = result.followUps?.find((entry) => entry.id === highlightedSpan?.sourceId);
    const text = reply?.text || result.originalRequest;
    if (!highlightedSpan || highlightedSpan.start < 0 || highlightedSpan.end > text.length) {
      return text;
    }
    const before = text.slice(0, highlightedSpan.start);
    const match = text.slice(highlightedSpan.start, highlightedSpan.end);
    const after = text.slice(highlightedSpan.end);
    return (
      <>
        {before}
        <mark ref={highlightRef} className="br-highlight-span">
          {match}
        </mark>
        {after}
      </>
    );
  }

  const previewMode = activeTab === 'developer' ? 'developer' : activeTab === 'client' ? 'client' : '';

  return (
    <div>
      <div className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>

      <main className="br-container br-workspace-page" data-tour="workspace-home">
        {result && !restoringBrief && (
          <ProjectHeader
            projectTitle={projectTitle || deriveProjectTitle(result, userOverrides)}
            projectId={projectMeta.publicId}
            projectTypeLabel={projectMeta.projectTypeLabel}
            projectStatus={projectMeta.projectStatus}
            projectStatusLabel={projectMeta.projectStatusLabel}
            versionTag={projectMeta.versionTag}
            updatedAt={projectMeta.updatedAt}
            counts={live.counts}
            questionCount={questions.length}
            savingBrief={savingBrief}
            saveLabel={saveSuccessMsg || 'Save version'}
            autosaveLabel={!autoHistory ? 'Autosave off' : ({ pending: 'Saving draft…', saved: 'Draft saved automatically', error: 'Draft autosave failed' }[historyStatus] || 'Autosave on')}
            isOwner={isOwner}
            accessRole={accessRole}
            lockProjectFields={sourceLocked}
            onOpenQuestions={() => setActiveTab('questions')}
            onShare={() => setShowShareModal(true)}
            finalizing={activeTab === 'brief'}
            onOpenDeveloperView={() => {
              if (!activeBriefId) {
                setErrorMsg('Save this project before opening the developer view in a new window.');
                return;
              }
              window.open(
                `/project/${activeBriefId}/developer`,
                '_blank',
                'noopener,noreferrer'
              );
            }}
            onOpenClientView={() => {
              if (!activeBriefId) {
                setErrorMsg('Save this project before opening the client view in a new window.');
                return;
              }
              window.open(
                `/project/${activeBriefId}/client`,
                '_blank',
                'noopener,noreferrer'
              );
            }}
            onSave={handleSaveBriefToDb}
            onOpenVersions={() => {
              setVersionError(null);
              setShowVersionDrawer(true);
            }}
            onOpenHistory={() => setShowHistory(true)}
            onFollowUp={() => {
              setFollowUpError(null);
              setShowFollowUp(true);
            }}
            onExport={handleExport}
            onOpenSettings={() => {
              setProjectMetaError(null);
              setShowProjectSettings(true);
            }}
            onNewRequest={handleReset}
          />
        )}
        {/* Opening a deep-linked project */}
        {restoringBrief && (
          <section className="br-input-shell" aria-label="Opening saved project" aria-busy="true">
            <div className="br-card br-restore-card">
              <span className="br-mono-tag">OPENING PROJECT</span>
              <h2 style={{ margin: '0.35rem 0' }}>Restoring your workspace…</h2>
              <p className="br-muted-note">
                Loading the saved brief, decisions, and version history for this project.
              </p>
            </div>
          </section>
        )}

        {/* Client landing: clients cannot create analysed briefs. */}
        {!result && !loading && !restoringBrief && currentUser?.role === 'client' && (
          <section className="br-input-shell" aria-label="Client project request">
            <div className="br-card br-card-body">
              <span className="br-mono-tag">CLIENT ACCOUNT</span>
              <h2 style={{ margin: '0.35rem 0' }}>Tell developers what you need built</h2>
              <p className="br-muted-note">
                Clients post a short project request instead of creating an analysed brief. Developers
                browse those requests, then build the verified scope in their workspace.
              </p>
              <div className="br-hero-ctas" style={{ marginTop: 14 }}>
                <Link to="/requests" className="br-btn br-btn-primary">
                  Post a project request <ArrowRight size={15} />
                </Link>
                <Link to="/briefs" className="br-btn">
                  View shared briefs
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Input View (contributors only) */}
        {!result && !loading && !restoringBrief && currentUser?.role !== 'client' && (
          <section className="br-input-shell" aria-label="Paste client project request" data-tour="workspace-input">
            {resumeHint && (
              <div className="br-banner br-banner-blue br-resume-banner" role="status">
                <History size={17} style={{ flexShrink: 0 }} />
                <div className="br-resume-copy">
                  <strong>Continue where you left off</strong>
                  <span>
                    {resumeHint.title}
                    {resumeHint.updatedAt ? ` · ${formatHistoryTime(resumeHint.updatedAt)}` : ''}
                  </span>
                </div>
                <div className="br-resume-actions">
                  <button
                    type="button"
                    className="br-btn br-btn-sm br-btn-primary"
                    onClick={() =>
                      handleOpenHistoryBrief({ _id: resumeHint.id, projectTitle: resumeHint.title })
                    }
                  >
                    Resume <ArrowRight size={13} />
                  </button>
                  <button
                    type="button"
                    className="br-btn br-btn-sm"
                    onClick={() => {
                      setResumeHint(null);
                      try {
                        localStorage.removeItem(RESUME_KEY);
                      } catch {
                        // Ignore storage errors.
                      }
                    }}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="br-banner br-banner-red" role="alert">
                <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                <div>{errorMsg}</div>
              </div>
            )}

            {sourceClientRequest && (
              <div className="br-banner br-banner-blue" role="status">
                <Briefcase size={16} />
                <span>
                  Creating your own brief from <strong>{sourceClientRequest.projectTitle}</strong>,
                  posted by {sourceClientRequest.clientName} on the public request board. The brief
                  belongs to your account — other developers can start their own separate brief.
                  {' '}
                  <Link to="/requests">Back to requests</Link>
                </span>
              </div>
            )}

            <form className="br-card" onSubmit={handleAnalyze}>
              <div className="br-card-header">
                <div>
                  <strong data-tour="workspace-intro">Paste Client Request</strong>
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                    See what is confirmed, what is unclear, and what to ask — before work begins.
                  </div>
                </div>
                <button
                  type="button"
                  className="br-btn br-btn-sm"
                  onClick={handleLoadExample}
                  disabled={sourceLocked}
                  title={sourceLocked ? 'This brief is locked to the client request.' : undefined}
                >
                  <Sparkles size={14} /> Try Example
                </button>
                <button
                  type="button"
                  className="br-btn br-btn-sm"
                  data-tour="workspace-history"
                  onClick={() => setShowHistory(true)}
                >
                  <History size={14} /> History
                </button>
              </div>

              <div className="br-card-body">
                {sourceLocked && (
                  <div className="br-quick-builder" aria-label="Client request details (locked)">
                    <div className="br-banner br-banner-blue" role="status" style={{ marginBottom: '0.85rem' }}>
                      <Briefcase size={16} />
                      <span>
                        This brief is copied from the client&apos;s request and is locked. The request
                        title, type, timeline, budget and text cannot be changed. Select
                        <strong> Analyze Request </strong>
                        to create your own brief from it.
                      </span>
                    </div>
                    <label className="br-field-label" htmlFor="locked-request-title">Project title</label>
                    <input
                      id="locked-request-title"
                      className="br-input"
                      value={sourceClientRequest.projectTitle || 'Untitled request'}
                      readOnly
                      aria-readonly="true"
                    />
                    <div className="br-project-settings-grid" style={{ marginTop: '0.75rem' }}>
                      <div>
                        <label className="br-field-label" htmlFor="locked-request-type">Project type</label>
                        <input
                          id="locked-request-type"
                          className="br-input"
                          value={PROJECT_TYPE_LABELS[sourceClientRequest.projectType] || 'General Project'}
                          readOnly
                          aria-readonly="true"
                        />
                      </div>
                      <div>
                        <label className="br-field-label" htmlFor="locked-request-timeline">Target timeline</label>
                        <input
                          id="locked-request-timeline"
                          className="br-input"
                          value={sourceClientRequest.timeline || 'Not specified'}
                          readOnly
                          aria-readonly="true"
                        />
                      </div>
                      <div>
                        <label className="br-field-label" htmlFor="locked-request-budget">Budget</label>
                        <input
                          id="locked-request-budget"
                          className="br-input"
                          value={sourceClientRequest.budget || 'Not specified'}
                          readOnly
                          aria-readonly="true"
                        />
                      </div>
                    </div>
                    <label className="br-field-label" htmlFor="locked-request-text" style={{ display: 'block', marginTop: '0.85rem', marginBottom: '0.35rem' }}>
                      Client request text
                    </label>
                    <textarea
                      id="locked-request-text"
                      className="br-textarea"
                      rows={5}
                      value={requestText}
                      readOnly
                      aria-readonly="true"
                    />
                  </div>
                )}
                {/* Standardized Quick Builder */}
                <div className="br-quick-builder" style={sourceLocked ? { display: 'none' } : undefined}>
                  <div className="br-quick-row">
                    <span className="br-field-label">1. Project Type (optional)</span>
                    <div className="br-chip-grid">
                      {QUICK_DOMAINS.map((d) => {
                        const active = quickDomain === d.id;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            className={`br-chip ${active ? 'is-selected' : ''}`}
                            onClick={() => {
                              const next = active ? '' : d.id;
                              setQuickDomain(next);
                              applyQuickBuilder({ domain: next });
                            }}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="br-quick-selects">
                    <div>
                      <label className="br-field-label" htmlFor="quick-timeline">2. Target Timeline</label>
                      <select
                        id="quick-timeline"
                        className="br-input br-select"
                        value={quickTimeline}
                        onChange={(e) => {
                          setQuickTimeline(e.target.value);
                          applyQuickBuilder({ timeline: e.target.value });
                        }}
                      >
                        <option value="">Not decided yet</option>
                        <option value="within 2 weeks">Within 2 weeks</option>
                        <option value="within 1 month">Within 1 month</option>
                        <option value="within 2-3 months">Within 2–3 months</option>
                        <option value="flexible">Flexible</option>
                      </select>
                    </div>
                    <div>
                      <label className="br-field-label" htmlFor="quick-budget">3. Budget Range (INR)</label>
                      <select
                        id="quick-budget"
                        className="br-input br-select"
                        value={quickBudget}
                        onChange={(e) => {
                          const next = e.target.value;
                          setQuickBudget(next);
                          applyQuickBuilder({
                            budget:
                              next === CUSTOM_BUDGET_OPTION ? formatINR(quickBudgetCustom) : next
                          });
                        }}
                      >
                        <option value="">Not decided yet</option>
                        {INR_BUDGET_RANGES.map((range) => (
                          <option key={range} value={range}>
                            {range}
                          </option>
                        ))}
                        <option value={CUSTOM_BUDGET_OPTION}>{CUSTOM_BUDGET_OPTION}</option>
                      </select>
                      {quickBudget === CUSTOM_BUDGET_OPTION && (
                        <div style={{ marginTop: '0.55rem' }}>
                          <div className="br-currency-input">
                            <span aria-hidden="true">₹</span>
                            <input
                              type="number"
                              className="br-input"
                              min="1"
                              step="1000"
                              inputMode="numeric"
                              placeholder="Enter amount, e.g. 75000"
                              aria-label="Custom budget amount in Indian rupees"
                              value={quickBudgetCustom}
                              onChange={(e) => {
                                setQuickBudgetCustom(e.target.value);
                                applyQuickBuilder({ budget: formatINR(e.target.value) });
                              }}
                            />
                          </div>
                          {formatINR(quickBudgetCustom) && (
                            <p className="br-muted-note" style={{ marginTop: '0.3rem' }}>
                              Added to the request as {formatINR(quickBudgetCustom)}.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="br-field-label" htmlFor="quick-intent">
                      4. One-sentence goal (auto-fills below, or paste full client email directly)
                    </label>
                    <input
                      id="quick-intent"
                      type="text"
                      className="br-input"
                      placeholder="e.g. Home, Menu, and Contact pages for our bakery, no blog"
                      value={quickIntent}
                      onChange={(e) => {
                        setQuickIntent(e.target.value);
                        applyQuickBuilder({ intent: e.target.value });
                      }}
                    />
                  </div>
                </div>

                <label htmlFor="client-request-input" className="br-field-label" style={{ display: sourceLocked ? 'none' : 'block', marginTop: '0.85rem', marginBottom: '0.35rem' }}>
                  Client Request Text
                </label>
                <textarea
                  id="client-request-input"
                  className="br-textarea"
                  data-tour="workspace-request"
                  placeholder='Describe in one sentence or paste a client email…'
                  value={requestText}
                  readOnly={sourceLocked}
                  style={sourceLocked ? { display: 'none' } : undefined}
                  onChange={(e) => setRequestText(e.target.value)}
                />
              </div>

              <p className="br-card-body br-muted-note br-intake-disclosure">
                Analysis may send this message to the configured AI provider. Remove anything you don’t need to share.
                {autoHistory ? ' Your result is automatically saved to your projects.' : ' Project autosave is off.'}
                {' '}
                <button type="button" className="br-btn br-btn-sm" onClick={toggleAutoHistory}>
                  {autoHistory ? 'Turn off autosave' : 'Turn on autosave'}
                </button>
              </p>

              <div className="br-card-footer">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={saveDraftOptIn}
                      onChange={(e) => setSaveDraftOptIn(e.target.checked)}
                    />
                    Save draft locally in browser
                  </label>
                  {saveDraftOptIn && (
                    <button
                      type="button"
                      className="br-btn br-btn-sm"
                      onClick={handleClearSavedDraft}
                    >
                      <Trash2 size={13} /> Clear
                    </button>
                  )}
                </div>

                <button type="submit" className="br-btn br-btn-primary" data-tour="workspace-analyze">
                  {sourceLocked ? 'Analyze this request' : 'Analyze Request'}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Named-Stage Loading */}
        {loading && (
          <section className="br-loading-card" aria-label="Analyzing request">
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Auditing client request…</h2>
            <p style={{ margin: '0.35rem 0 0', fontSize: '0.85rem', color: 'var(--ink-secondary)' }}>
              Running deterministic span, polarity, and gap checks.
              {loadingStageIdx === 3 && ' A slow AI provider can take up to 25 seconds; the request will fall back to rule-based mode rather than hang.'}
            </p>
            <ul className="br-step-list">
              {LOADING_STAGES.map((label, idx) => (
                <li
                  key={label}
                  className={`br-step-item ${idx === loadingStageIdx ? 'active' : ''}`}
                >
                  <span>{idx < loadingStageIdx ? '✓' : idx === loadingStageIdx ? '●' : '○'}</span>
                  <span>{label}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Result Workspace */}
        {result && !loading && !restoringBrief && (
          <>
            {/* Status & Exception Banners (concise) */}
            {result.flags.degradedMode && (
              <div className="br-banner br-banner-amber" role="status">
                <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Rule-based mode:</strong> AI verification is offline, so fewer items are marked Confirmed.
                  {result.degradedReason && (
                    <div style={{ marginTop: 4, fontSize: '0.85rem' }}>
                      {String(result.degradedReason).slice(0, 240)}
                    </div>
                  )}
                  <button
                    type="button"
                    className="br-btn br-btn-secondary br-btn-sm"
                    style={{ marginTop: 8 }}
                    onClick={() => handleAnalyze()}
                    disabled={loading}
                  >
                    Retry AI analysis
                  </button>
                </div>
              </div>
            )}

            {!result.isProjectRequest && (
              <div className="br-banner br-banner-red" role="status">
                <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Not a project request:</strong> {result.nonProjectReason || 'Showing general checks.'}
                </div>
              </div>
            )}

            {result.flags.isLowSignal && (
              <div className="br-banner br-banner-amber" role="status">
                <HelpCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Short request:</strong> Most details are still marked <em>To be confirmed</em>.
                </div>
              </div>
            )}

            {result.flags.coversEssentials && (
              <div className="br-banner br-banner-green" role="status">
                <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Essentials covered:</strong> No extra client questions needed.
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="br-banner br-banner-red" role="alert">
                <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>{errorMsg}</div>
              </div>
            )}

            <div className="br-view-switcher" aria-label="Workspace views">
              <div className="br-view-group">
                <span className="br-view-label">Workflow</span>
                <nav className="br-workflow" aria-label="Brief workflow" data-tour="workspace-workflow">
                  {[
                    ['requirements', 'Review scope'],
                    ['questions', 'Resolve decisions'],
                    ['brief', 'Finalize brief']
                  ].map(([view, label]) => (
                    <button key={view} type="button"
                      className={`br-btn br-btn-sm ${activeTab === view ? 'br-btn-primary' : ''}`}
                      data-tour={view === 'questions' ? 'workflow-questions' : undefined}
                      aria-current={activeTab === view ? 'step' : undefined}
                      onClick={() => setActiveTab(view)}>
                      {label}{view === 'questions' && questions.length > 0 ? ` (${questions.length})` : ''}
                    </button>
                  ))}
                </nav>
              </div>

              <div className="br-view-group">
                <span className="br-view-label">Role preview</span>
                <div className="br-role-switch" role="group" aria-label="Preview this project as another role">
                  <button
                    type="button"
                    className={`br-role-switch-btn ${activeTab === 'developer' ? 'is-active' : ''}`}
                    aria-pressed={activeTab === 'developer'}
                    onClick={() => setActiveTab('developer')}
                  >
                    <Code2 size={15} />
                    <span>
                      <strong>Developer view</strong>
                      <small>Scope, handover notes, and feedback</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`br-role-switch-btn ${activeTab === 'client' ? 'is-active' : ''}`}
                    aria-pressed={activeTab === 'client'}
                    onClick={() => setActiveTab('client')}
                  >
                    <Eye size={15} />
                    <span>
                      <strong>Client view</strong>
                      <small>Read-only shared status preview</small>
                    </span>
                  </button>
                </div>
              </div>

              <div className="br-view-group br-view-group-records">
                <span className="br-view-label">Records</span>
                <div className="br-filter-options" style={{ margin: 0 }}>
                  <button
                    type="button"
                    className={`br-btn br-btn-sm ${activeTab === 'ledger' ? 'br-btn-primary' : ''}`}
                    aria-current={activeTab === 'ledger' ? 'step' : undefined}
                    onClick={() => setActiveTab('ledger')}
                  >
                    <History size={14} /> Decision history
                  </button>
                  {isOwner && (
                    <button
                      type="button"
                      className={`br-btn br-btn-sm ${activeTab === 'feedback' ? 'br-btn-primary' : ''}`}
                      aria-current={activeTab === 'feedback' ? 'step' : undefined}
                      onClick={() => setActiveTab('feedback')}
                    >
                      <MessageSquareMore size={14} /> Developer feedback
                    </button>
                  )}
                </div>
              </div>
            </div>

            {previewMode && (
              <div className={`br-role-preview-banner is-${previewMode}`} role="status">
                {previewMode === 'developer' ? <Code2 size={18} /> : <Eye size={18} />}
                <div>
                  <strong>
                    {previewMode === 'developer' ? 'Developer view preview' : 'Client view preview'}
                  </strong>
                  <span>
                    {previewMode === 'developer'
                      ? 'This is how a shared developer understands the project. It is a preview for you; responsibilities and decisions stay owner-controlled.'
                      : 'This is exactly what a client sees on the shared link. It is read-only and never edits confirmed scope.'}
                  </span>
                </div>
                <button type="button" className="br-btn br-btn-sm" onClick={() => setActiveTab('requirements')}>
                  Return to owner workspace
                </button>
              </div>
            )}

            <div className="br-review-tools">
              <p role="status">
                <strong>{unclearItems.length + unresolvedMissing.length} items to review</strong>
                {questions.length > 0 && <> · {questions.length} open client {questions.length === 1 ? 'question' : 'questions'}</>}
              </p>
              {isOwner && canUndoInlineEdit && <button type="button" className="br-btn br-btn-sm"
                onClick={undoInlineEdit}>Undo last edit</button>}
              <button type="button" className="br-btn br-btn-sm" aria-expanded={showSource}
                aria-controls="br-original-message" onClick={() => setShowSource((visible) => !visible)}>
                {showSource ? 'Hide original message' : 'Show original message'}
              </button>
              <button type="button" className="br-btn br-btn-sm" aria-expanded={showExecutiveSummary}
                aria-controls="br-executive-summary" onClick={() => setShowExecutiveSummary((visible) => !visible)}>
                {showExecutiveSummary ? 'Hide executive summary' : 'Show executive summary'}
              </button>
              {isOwner && <details className="br-voice-tools">
                <summary>Voice tools</summary>
                <VoiceWalkthroughBar live={live} questions={questions} authToken={authToken}
                  onFieldUpdate={handleVoiceFieldUpdate} onAnswerTopQuestion={handleVoiceAnswerTopQuestion}
                  onAnnounce={setLiveAnnouncement} />
              </details>}
            </div>

            {showExecutiveSummary && (
              <section id="br-executive-summary" className="br-card" style={{ marginBottom: '1rem' }} aria-label="Executive summary">
                <div className="br-card-header">
                  <strong>Executive summary</strong>
                  <span className="br-badge br-badge-mono">
                    {confirmedItems.length} confirmed · {unclearItems.length + unresolvedMissing.length} open
                  </span>
                </div>
                <div className="br-card-body">
                  <p style={{ margin: 0, lineHeight: 1.55 }}>
                    {buildExecutiveSummary({
                      result,
                      live,
                      userOverrides,
                      assumptionLedger,
                      projectTitle: currentProjectTitle,
                      questions
                    })}
                  </p>
                </div>
              </section>
            )}

            <div className={`br-workspace ${showSource ? 'has-source' : 'without-source'}`}>
              <aside id="br-original-message" className="br-card br-pane-left" hidden={!showSource}
                aria-label="Client source message">
                <div className="br-card-header">
                  <strong>{highlightedSpan?.sourceId ? 'Client follow-up' : 'Original client message'}</strong>
                  {highlightedSpan?.sourceId && <button type="button" className="br-btn br-btn-sm"
                    onClick={() => setHighlightedSpan(null)}>Original message</button>}
                </div>
                <div className="br-original-scroll">{renderHighlightedOriginal()}</div>
              </aside>

              {/* RIGHT PANE: Interpretation, Brief, Questions, Ledger */}
              <section className="br-pane-right" aria-label="Brief review">
                {/* 4-State Interactive Summary Strip (click to filter) */}
                {activeTab === 'requirements' && <>
                <div className="br-summary-strip">
                  <button
                    type="button"
                    aria-pressed={statusFilter === 'confirmed'}
                    className={`br-stat-box ${statusFilter === 'confirmed' ? 'is-selected' : ''}`}
                    style={{ background: 'var(--status-confirmed-bg)' }}
                    onClick={() => {
                      setActiveTab('requirements');
                      setStatusFilter((f) => (f === 'confirmed' ? 'all' : 'confirmed'));
                    }}
                  >
                    <div className="br-stat-num">{confirmedItems.length}</div>
                    <div className="br-stat-label">Confirmed</div>
                  </button>
                  <button
                    type="button"
                    aria-pressed={statusFilter === 'unclear'}
                    className={`br-stat-box ${statusFilter === 'unclear' ? 'is-selected' : ''}`}
                    style={{ background: 'var(--status-unclear-bg)' }}
                    onClick={() => {
                      setActiveTab('requirements');
                      setStatusFilter((f) => (f === 'unclear' ? 'all' : 'unclear'));
                    }}
                  >
                    <div className="br-stat-num">{unclearItems.length}</div>
                    <div className="br-stat-label">Unclear</div>
                  </button>
                  <button
                    type="button"
                    aria-pressed={statusFilter === 'missing'}
                    className={`br-stat-box ${statusFilter === 'missing' ? 'is-selected' : ''}`}
                    style={{ background: 'var(--status-missing-bg)' }}
                    onClick={() => {
                      setActiveTab('requirements');
                      setStatusFilter((f) => (f === 'missing' ? 'all' : 'missing'));
                    }}
                  >
                    <div className="br-stat-num">{unresolvedMissing.length}</div>
                    <div className="br-stat-label">Missing</div>
                  </button>
                  <button
                    type="button"
                    aria-pressed={statusFilter === 'user_confirmed'}
                    className={`br-stat-box ${statusFilter === 'user_confirmed' ? 'is-selected' : ''}`}
                    style={{ background: 'var(--status-user-bg)' }}
                    onClick={() => {
                      setActiveTab('requirements');
                      setStatusFilter((f) => (f === 'user_confirmed' ? 'all' : 'user_confirmed'));
                    }}
                  >
                    <div className="br-stat-num">{userConfirmedItems.length}</div>
                    <div className="br-stat-label">User-confirmed</div>
                  </button>
                </div>
                <div className="br-filter-options" aria-label="Scope filters">
                  <button type="button" className="br-btn br-btn-sm" aria-pressed={statusFilter === 'open'}
                    onClick={() => setStatusFilter('open')}>Needs review</button>
                  <button type="button" className="br-btn br-btn-sm" aria-pressed={statusFilter === 'all'}
                    onClick={() => setStatusFilter('all')}>All items</button>
                </div>
                {statusFilter === 'open' && !unclearItems.length && !unresolvedMissing.length && (
                  <p className="br-muted-note">No scope items need review. View all items or finalize your brief.</p>
                )}
                </>}



                {!isOwner && (
                  <div className="br-banner br-banner-blue" role="status" style={{ marginBottom: '0.75rem' }}>
                    <Eye size={16} />
                    <span>
                      This project is shared with you as a read-only {accessRole === 'developer' ? 'developer' : 'client reviewer'}.
                      You can answer the developer's questions and request changes below, but only the owner can edit the brief.
                    </span>
                  </div>
                )}

                {!isOwner && activeBriefId && (
                  <div style={{ marginBottom: '0.75rem' }}>
                    <DeveloperFeedbackPanel
                      briefId={activeBriefId}
                      authToken={authToken}
                      isOwner={false}
                      allowSuggestions={accessRole === 'client' || workspaceSettings.allowDeveloperSuggestions !== false}
                      allowQuestion={accessRole === 'client'}
                      canReply={accessRole === 'developer'}
                      allowVoice={accessRole === 'developer' && workspaceSettings.allowVoiceFeedback !== false}
                      title={accessRole === 'client' ? 'Questions and change requests' : 'Developer feedback'}
                      tag="CLIENT REVIEW"
                      submitLabel="Send change request"
                      note="Your request goes to the developer for review. It never edits the brief or changes confirmed scope."
                    />
                  </div>
                )}

                {/* TAB 1: Four-State Requirements & Gaps (hover cards to inspect) */}
                {activeTab === 'requirements' && (
                  <div>
                    {/* 1. CONFIRMED */}
                    {(statusFilter === 'all' || statusFilter === 'confirmed') && (
                    <div className="br-section-group" data-tour="workspace-evidence">
                      <h2 className="br-section-heading">
                        <span>1. Confirmed (Client Wrote)</span>
                        <span className="br-badge br-badge-confirmed">
                          <CheckCircle2 size={13} /> {confirmedItems.length}
                        </span>
                      </h2>
                      {confirmedItems.length === 0 ? (
                        <div className="br-req-card" style={{ color: 'var(--ink-secondary)', fontSize: '0.86rem' }}>
                          No requirements have verified client evidence yet.
                        </div>
                      ) : (
                        <div className="br-item-list">
                          {confirmedItems.map((item) => (
                            <article
                              key={item.id}
                              className="br-req-card"
                              onMouseEnter={() => {
                                if (item.evidence?.start >= 0) {
                                  setHighlightedSpan({ start: item.evidence.start, end: item.evidence.end, id: item.id, sourceId: item.evidence.sourceId });
                                }
                              }}
                            >
                              <div className="br-req-top">
                                <span className="br-badge br-badge-confirmed">
                                  <CheckCircle2 size={13} /> Confirmed
                                </span>
                                <span className="br-badge br-badge-mono">
                                  {item.category}
                                </span>
                              </div>
                              <p className="br-req-desc">{item.description}</p>
                              <div className="br-hover-details">
                                {item.evidence?.quote && (
                                  <div className="br-quote-box">
                                    {item.evidence.sourceId ? 'Client replied' : 'Client wrote'}: "{item.evidence.quote}"
                                  </div>
                                )}
                                <div className="br-req-actions">
                                  <button
                                    type="button"
                                    className="br-btn br-btn-sm"
                                    onClick={() => handleShowInRequest(item)}
                                  >
                                    <Eye size={13} /> Show in request
                                  </button>
                                </div>
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                    )}

                    {/* 2. UNCLEAR */}
                    {(statusFilter === 'all' || statusFilter === 'open' || statusFilter === 'unclear') && (
                    <div className="br-section-group">
                      <h2 className="br-section-heading">
                        <span>2. Unclear (Hover to inspect & resolve)</span>
                        <span className="br-badge br-badge-unclear">
                          <HelpCircle size={13} /> {unclearItems.length}
                        </span>
                      </h2>
                      {unclearItems.length === 0 ? (
                        <div className="br-req-card" style={{ color: 'var(--ink-secondary)', fontSize: '0.86rem' }}>
                          No unclear or unverified items.
                        </div>
                      ) : (
                        <div className="br-item-list">
                          {unclearItems.map((item) => (
                            <article
                              key={item.id}
                              className={`br-req-card ${editingTarget?.id === item.id ? 'is-pinned' : ''}`}
                              onMouseEnter={() => {
                                if (item.evidence?.start >= 0 && !item.hideQuote) {
                                  setHighlightedSpan({ start: item.evidence.start, end: item.evidence.end, id: item.id, sourceId: item.evidence.sourceId });
                                }
                              }}
                            >
                              <div className="br-req-top">
                                <span className="br-badge br-badge-unclear">
                                  <HelpCircle size={13} /> Unclear
                                </span>
                                <span className="br-badge br-badge-mono">
                                  Needs clarification
                                </span>
                              </div>
                              <p className="br-req-desc">{item.description}</p>

                              <div className="br-hover-details">
                                {item.evidence?.quote && !item.hideQuote && (
                                  <div className="br-quote-box">
                                    {item.evidence.sourceId ? 'Client replied' : 'Client wrote'}: "{item.evidence.quote}"
                                  </div>
                                )}
                                <div className="br-reason-line">
                                  <strong>Why unclear:</strong> {item.reasonText}
                                </div>

                                <div className="br-req-actions">
                                  {item.evidence?.start >= 0 && !item.hideQuote && (
                                    <button
                                      type="button"
                                      className="br-btn br-btn-sm"
                                      onClick={() => handleShowInRequest(item)}
                                    >
                                      <Eye size={13} /> Show in request
                                    </button>
                                  )}
                                  {isOwner && (
                                    <button
                                      type="button"
                                      className="br-btn br-btn-sm"
                                      onClick={() =>
                                        startEditing({
                                          type: 'item',
                                          id: item.id,
                                          currentVal: item.description,
                                          label: item.category
                                        })
                                      }
                                    >
                                      <Edit3 size={13} /> Resolve / Accept as User-confirmed
                                    </button>
                                  )}
                                </div>

                                {isOwner && editingTarget?.id === item.id && (
                                  <form className="br-inline-form" onSubmit={submitEdit}>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                                      Your clarified decision (recorded as User-confirmed):
                                      <input
                                        className="br-input"
                                        value={editValue}
                                        onChange={(e) => setEditValue(e.target.value)}
                                        required
                                      />
                                    </label>
                                    <InlineEditVoice
                                      label={editingTarget?.label || item.description}
                                      authToken={authToken}
                                      onTranscript={setEditValue}
                                    />
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                                      Reason for Assumption Ledger (required):
                                      <input
                                        className="br-input"
                                        placeholder="e.g., Confirmed on discovery call / standard 4-page scope"
                                        value={editReason}
                                        onChange={(e) => setEditReason(e.target.value)}
                                        required
                                      />
                                    </label>
                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                      <button type="submit" className="br-btn br-btn-sm br-btn-primary">
                                        Save to Ledger
                                      </button>
                                      <button
                                        type="button"
                                        className="br-btn br-btn-sm"
                                        onClick={() => setEditingTarget(null)}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </form>
                                )}
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                    )}

                    {/* 3. MISSING */}
                    {(statusFilter === 'all' || statusFilter === 'open' || statusFilter === 'missing') && (
                    <div className="br-section-group">
                      <h2 className="br-section-heading">
                        <span>3. Missing Essential Decisions (Hover to decide)</span>
                        <span className="br-badge br-badge-missing">
                          <CircleDashed size={13} /> {unresolvedMissing.length}
                        </span>
                      </h2>
                      {unresolvedMissing.length === 0 ? (
                        <div className="br-req-card is-missing" style={{ color: 'var(--ink-secondary)', fontSize: '0.86rem' }}>
                          All essential domain decisions are either stated or recorded in your Assumption Ledger.
                        </div>
                      ) : (
                        <div className="br-item-list">
                          {unresolvedMissing.map((gap) => (
                            <article
                              key={gap.id}
                              className={`br-req-card is-missing ${editingTarget?.id === gap.id ? 'is-pinned' : ''}`}
                            >
                              <div className="br-req-top">
                                <span className="br-badge br-badge-missing">
                                  <CircleDashed size={13} /> Not stated by client
                                </span>
                                <span className="br-badge br-badge-mono">
                                  {gap.domain} · {gap.tier}
                                </span>
                              </div>
                              <p className="br-req-desc">{gap.label}</p>
                              <div className="br-hover-details">
                                <div className="br-reason-line">
                                  <strong>Why it matters:</strong> {gap.whyItMatters}
                                </div>
                                {isOwner && (
                                  <div className="br-req-actions">
                                    <button
                                      type="button"
                                      className="br-btn br-btn-sm"
                                      onClick={() =>
                                        startEditing({
                                          type: 'gap',
                                          id: gap.id,
                                          currentVal: '',
                                          label: gap.label
                                        })
                                      }
                                    >
                                      <Edit3 size={13} /> Record Your Decision
                                    </button>
                                  </div>
                                )}

                                {isOwner && editingTarget?.id === gap.id && (
                                  <form className="br-inline-form" onSubmit={submitEdit}>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                                      Decision / Assumption for "{gap.label}":
                                      <input
                                        className="br-input"
                                        placeholder="e.g., Client supplies copy & logo 1 week before launch"
                                        value={editValue}
                                        onChange={(e) => setEditValue(e.target.value)}
                                        required
                                      />
                                    </label>
                                    <InlineEditVoice
                                      label={gap.label}
                                      authToken={authToken}
                                      onTranscript={setEditValue}
                                    />
                                    <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                                      Reason for Assumption Ledger (required):
                                      <input
                                        className="br-input"
                                        placeholder="e.g., Standard agency assumption for quote"
                                        value={editReason}
                                        onChange={(e) => setEditReason(e.target.value)}
                                        required
                                      />
                                    </label>
                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                      <button type="submit" className="br-btn br-btn-sm br-btn-primary">
                                        Save to Ledger
                                      </button>
                                      <button
                                        type="button"
                                        className="br-btn br-btn-sm"
                                        onClick={() => setEditingTarget(null)}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </form>
                                )}
                              </div>
                            </article>
                          ))}
                        </div>
                      )}

                      {/* Recommended "Other considerations" collapsed by default */}
                      {result.recommendedConsiderations?.length > 0 && (
                        <div style={{ marginTop: '0.75rem' }}>
                          <button
                            type="button"
                            className="br-btn br-btn-sm"
                            onClick={() => setShowOtherConsiderations((s) => !s)}
                          >
                            {showOtherConsiderations ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            Other considerations ({result.recommendedConsiderations.length} recommended)
                          </button>
                          {showOtherConsiderations && (
                            <div className="br-item-list" style={{ marginTop: '0.5rem' }}>
                              {result.recommendedConsiderations.map((rec) => (
                                <div key={rec.id} className="br-req-card">
                                  <strong>{rec.label}</strong>
                                  <div className="br-reason-line">{rec.whyItMatters}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    )}

                    {/* 4. USER-CONFIRMED */}
                    {(statusFilter === 'all' || statusFilter === 'user_confirmed') && (
                    <div className="br-section-group">
                      <h2 className="br-section-heading">
                        <span>4. User-Confirmed (You Decided This)</span>
                        <span className="br-badge br-badge-user">
                          <UserCheck size={13} /> {userConfirmedItems.length}
                        </span>
                      </h2>
                      {userConfirmedItems.length === 0 ? (
                        <div className="br-req-card" style={{ color: 'var(--ink-secondary)', fontSize: '0.86rem' }}>
                          No human decisions recorded yet. Any item you edit or resolve appears here — never disguised as client text.
                        </div>
                      ) : (
                        <div className="br-item-list">
                          {userConfirmedItems.map((item) => (
                            <article key={item.id} className="br-req-card">
                              <div className="br-req-top">
                                <span className="br-badge br-badge-user">
                                  <UserCheck size={13} /> You added / edited
                                </span>
                                <span className="br-badge br-badge-user">Your decision</span>
                              </div>
                              <p className="br-req-desc">{item.description}</p>
                              <div className="br-hover-details">
                                <div className="br-reason-line">{item.reasonText}</div>
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                    )}
                  </div>
                )}

                {/* TAB 2: Standard Project Brief Document & Deliverables Checklist */}
                {activeTab === 'brief' && (
                  <div className="br-item-list">
                    <div className="br-card">
                      <div className="br-card-header">
                        <div>
                          <strong>Standard Project Brief Document</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                            Draft for Client Review — separates confirmed facts, open checklists, and client questions.
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="br-btn br-btn-sm"
                            onClick={() => handleExport('pdf')}
                            disabled={Boolean(exportBusy)}
                          >
                            <FileDown size={14} /> {exportBusy === 'pdf' ? 'Building…' : 'PDF'}
                          </button>
                          <button
                            type="button"
                            className="br-btn br-btn-sm"
                            onClick={() => handleExport('docx')}
                            disabled={Boolean(exportBusy)}
                          >
                            <FileDown size={14} /> {exportBusy === 'docx' ? 'Building…' : 'DOCX'}
                          </button>
                          <button
                            type="button"
                            className="br-btn br-btn-sm"
                            onClick={() => handleExport('md')}
                            disabled={Boolean(exportBusy)}
                          >
                            <Download size={14} /> Markdown
                          </button>
                          <button
                            type="button"
                            className="br-btn br-btn-sm"
                            onClick={() => setShowRawMarkdown((v) => !v)}
                          >
                            {showRawMarkdown ? 'Document View' : 'Raw Markdown'}
                          </button>
                          <button
                            type="button"
                            className="br-btn br-btn-sm br-btn-primary"
                            onClick={() => handleCopy('brief', compiledMarkdown)}
                          >
                            {copiedKey === 'brief' ? <Check size={14} /> : <Copy size={14} />}
                            {copiedKey === 'brief' ? 'Copied!' : 'Copy Brief'}
                          </button>
                        </div>
                      </div>

                      {showRawMarkdown ? (
                        <div className="br-card-body">
                          <pre
                            style={{
                              margin: 0,
                              padding: '0.85rem',
                              background: 'var(--bg-canvas)',
                              border: 'var(--border-brutal)',
                              borderRadius: 'var(--radius-pill)',
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.78rem',
                              whiteSpace: 'pre-wrap',
                              overflowX: 'auto'
                            }}
                          >
                            {compiledMarkdown}
                          </pre>
                        </div>
                      ) : (
                        <div className="br-card-body" style={{ display: 'grid', gap: '1rem' }}>
                          {/* Section 1: Project Title & Overview */}
                          <div style={{ borderBottom: 'var(--seam-light)', paddingBottom: '0.85rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <h3 style={{ margin: 0, fontSize: '1.08rem' }}>
                                {deriveProjectTitle(result, userOverrides)}
                              </h3>
                              {isOwner && !sourceLocked && (
                                <button
                                  type="button"
                                  className="br-btn br-btn-sm"
                                  onClick={() =>
                                    startEditing({
                                      type: 'field',
                                      id: 'projectTitle',
                                      currentVal: deriveProjectTitle(result, userOverrides),
                                      label: 'Project Title'
                                    })
                                  }
                                >
                                  <Edit3 size={12} /> Rename
                                </button>
                              )}
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.6rem', marginTop: '0.7rem' }}>
                              <div className="br-req-card">
                                <div style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>Target Deadline</div>
                                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginTop: '0.15rem' }}>
                                  {userOverrides.targetDeadline || result.brief.overview.targetDeadline.value}
                                </div>
                                {isOwner && !sourceLocked && (
                                  <button
                                    type="button"
                                    className="br-btn br-btn-sm"
                                    style={{ marginTop: '0.4rem' }}
                                    onClick={() =>
                                      startEditing({
                                        type: 'field',
                                        id: 'targetDeadline',
                                        currentVal:
                                          userOverrides.targetDeadline ||
                                          (result.brief.overview.targetDeadline.status === 'confirmed'
                                            ? result.brief.overview.targetDeadline.value
                                            : ''),
                                        label: 'Target Deadline'
                                      })
                                    }
                                  >
                                    <Edit3 size={11} /> Edit
                                  </button>
                                )}
                              </div>

                              <div className="br-req-card">
                                <div style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>Budget</div>
                                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginTop: '0.15rem' }}>
                                  {userOverrides.budget || result.brief.overview.budget.value}
                                </div>
                                {isOwner && !sourceLocked && (
                                  <button
                                    type="button"
                                    className="br-btn br-btn-sm"
                                    style={{ marginTop: '0.4rem' }}
                                    onClick={() =>
                                      startEditing({
                                        type: 'field',
                                        id: 'budget',
                                        currentVal:
                                          userOverrides.budget ||
                                          (result.brief.overview.budget.status === 'confirmed'
                                            ? result.brief.overview.budget.value
                                            : ''),
                                        label: 'Budget'
                                      })
                                    }
                                  >
                                    <Edit3 size={11} /> Edit
                                  </button>
                                )}
                              </div>

                              <div className="br-req-card">
                                <div style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)' }}>Definition of Done</div>
                                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginTop: '0.15rem' }}>
                                  {userOverrides.definitionOfDone || 'To be confirmed'}
                                </div>
                                {isOwner && (
                                  <button
                                    type="button"
                                    className="br-btn br-btn-sm"
                                    style={{ marginTop: '0.4rem' }}
                                    onClick={() =>
                                      startEditing({
                                        type: 'field',
                                        id: 'definitionOfDone',
                                        currentVal: userOverrides.definitionOfDone || '',
                                        label: 'Definition of Done'
                                      })
                                    }
                                  >
                                    <Edit3 size={11} /> Edit
                                  </button>
                                )}
                              </div>
                            </div>

                            {isOwner && editingTarget?.type === 'field' && (
                              <form className="br-inline-form" onSubmit={submitEdit}>
                                <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                                  Update {editingTarget.label}:
                                  <input
                                    className="br-input"
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    required
                                  />
                                </label>
                                <InlineEditVoice
                                  label={editingTarget.label}
                                  authToken={authToken}
                                  onTranscript={setEditValue}
                                />
                                <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                                  Reason for Assumption Ledger (required):
                                  <input
                                    className="br-input"
                                    placeholder="e.g., Agreed over phone / standard scope"
                                    value={editReason}
                                    onChange={(e) => setEditReason(e.target.value)}
                                    required
                                  />
                                </label>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                  <button type="submit" className="br-btn br-btn-sm br-btn-primary">
                                    Save to Ledger
                                  </button>
                                  <button
                                    type="button"
                                    className="br-btn br-btn-sm"
                                    onClick={() => setEditingTarget(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            )}
                          </div>

                          {/* Section 2: Deliverables Checklist (What is Confirmed vs Needs to Be Done) */}
                          <div style={{ borderBottom: 'var(--seam-light)', paddingBottom: '0.85rem' }}>
                            <strong style={{ fontSize: '0.92rem' }}>
                              Deliverables Checklist — What Is Done / Confirmed vs. Needs to Be Done
                            </strong>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.75rem', marginTop: '0.55rem' }}>
                              <div className="br-req-card" style={{ background: 'var(--bg-canvas)' }}>
                                <div style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                                  ✓ Confirmed / Ready ({live.deliverablesChecklist.confirmed.length + userConfirmedItems.length})
                                </div>
                                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.84rem', display: 'grid', gap: '0.35rem' }}>
                                  {live.deliverablesChecklist.confirmed.map((d) => (
                                    <li key={d.id}>
                                      <strong>[Confirmed]</strong> {d.text}
                                    </li>
                                  ))}
                                  {userConfirmedItems.map((u) => (
                                    <li key={u.id}>
                                      <strong>[You decided]</strong> {u.description}
                                    </li>
                                  ))}
                                  {live.deliverablesChecklist.confirmed.length === 0 &&
                                    userConfirmedItems.length === 0 && (
                                      <li style={{ color: 'var(--ink-secondary)' }}>
                                        None confirmed verbatim yet.
                                      </li>
                                    )}
                                </ul>
                              </div>

                              <div className="br-req-card is-missing" style={{ background: 'var(--bg-canvas)' }}>
                                <div style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                                  ☐ Needs to Be Done / Clarified ({live.deliverablesChecklist.provisional.length + unresolvedMissing.length})
                                </div>
                                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.84rem', display: 'grid', gap: '0.35rem' }}>
                                  {live.deliverablesChecklist.provisional.map((p) => (
                                    <li key={p.id}>{p.text}</li>
                                  ))}
                                  {unresolvedMissing.map((m) => (
                                    <li key={m.id}>
                                      Resolve: {m.label} <em>(To be confirmed)</em>
                                    </li>
                                  ))}
                                  {live.deliverablesChecklist.provisional.length === 0 &&
                                    unresolvedMissing.length === 0 && (
                                      <li style={{ color: 'var(--ink-secondary)' }}>
                                        No pending deliverable clarifications.
                                      </li>
                                    )}
                                </ul>
                              </div>
                            </div>
                          </div>

                          {/* Section 3: Potential Questions for the Client (at the end of the brief) */}
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '0.92rem' }}>
                                Potential Questions for the Client ({questions.length})
                              </strong>
                              <button
                                type="button"
                                className="br-btn br-btn-sm"
                                onClick={() => handleCopy('questions', questionsCopyText)}
                              >
                                {copiedKey === 'questions' ? <Check size={13} /> : <Copy size={13} />}
                                {copiedKey === 'questions' ? 'Copied Qs!' : 'Copy Questions'}
                              </button>
                            </div>
                            {questions.length === 0 ? (
                              <p style={{ margin: '0.4rem 0 0', fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                                No open questions needed — essentials are covered.
                              </p>
                            ) : (
                              <ol style={{ margin: '0.5rem 0 0', paddingLeft: '1.25rem', fontSize: '0.85rem', display: 'grid', gap: '0.35rem' }}>
                                {questions.map((q) => (
                                  <li key={q.displayId}>
                                    <span className="br-badge br-badge-mono" style={{ marginRight: 6 }}>
                                      {q.priorityBand}
                                    </span>
                                    {q.question}
                                  </li>
                                ))}
                              </ol>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Client replies submitted from the public share link */}
                {activeTab === 'questions' && (
                  <div className="br-card" style={{ marginBottom: '0.75rem' }}>
                    <div className="br-card-header">
                      <div>
                        <strong>Client replies</strong>
                        <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                          Answers submitted from the share link stay pending until you verify them.
                        </div>
                      </div>
                      <span className={`br-badge ${pendingClientResponses.length > 0 ? 'br-badge-user' : 'br-badge-mono'}`}>
                        {pendingClientResponses.length} pending
                      </span>
                    </div>
                    <div className="br-card-body">
                      {clientResponseError && (
                        <div className="br-banner br-banner-error" role="alert">
                          <span>{clientResponseError}</span>
                        </div>
                      )}
                      {clientResponses.filter((response) => response.status !== 'dismissed').length === 0 ? (
                        <p className="br-muted-note" style={{ margin: 0 }}>
                          No client replies yet. Share the brief link so the client can answer open questions.
                        </p>
                      ) : (
                        <div className="br-item-list">
                          {clientResponses
                            .filter((response) => response.status !== 'dismissed')
                            .map((response) => (
                              <article key={response.id} className="br-req-card">
                                <div className="br-req-top">
                                  <span className="br-badge br-badge-mono">
                                    {response.respondentName || 'Client'}
                                  </span>
                                  <span className={`br-badge ${response.status === 'applied' ? 'br-badge-confirmed' : 'br-badge-user'}`}>
                                    {response.status === 'applied' ? 'Applied to brief' : 'Awaiting your review'}
                                  </span>
                                </div>
                                {response.questionText && (
                                  <div className="br-reason-line">
                                    <strong>Question:</strong> {response.questionText}
                                  </div>
                                )}
                                <p className="br-req-desc">{response.answerText}</p>
                                {isOwner && response.status === 'pending' && (
                                  <div className="br-filter-options" style={{ marginTop: 8 }}>
                                    <button
                                      type="button"
                                      className="br-btn br-btn-sm br-btn-primary"
                                      disabled={clientResponseBusy === response.id}
                                      onClick={() => handleVerifyClientResponse(response)}
                                    >
                                      <UserCheck size={14} /> Verify &amp; Apply
                                    </button>
                                    <button
                                      type="button"
                                      className="br-btn br-btn-sm"
                                      disabled={clientResponseBusy === response.id}
                                      onClick={() => handleDismissClientResponse(response)}
                                    >
                                      Dismiss
                                    </button>
                                  </div>
                                )}
                              </article>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3: Ranked Client Questions (<= 8) */}
                {activeTab === 'questions' && (
                  <div className="br-card">
                    <div className="br-card-header">
                      <div>
                        <strong>Questions for the client</strong>
                        {pendingClientResponses.length > 0 && (
                          <span className="br-badge br-badge-user" style={{ marginLeft: 8 }}>
                            {pendingClientResponses.length} client {pendingClientResponses.length === 1 ? 'reply' : 'replies'}
                          </span>
                        )}
                        <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                          Ask these in order to resolve the decisions with the most impact.
                        </div>
                      </div>
                      <button
                        type="button"
                        className="br-btn br-btn-sm br-btn-primary"
                        onClick={() => handleCopy('questions', questionsCopyText)}
                      >
                        {copiedKey === 'questions' ? <Check size={14} /> : <Copy size={14} />}
                        {copiedKey === 'questions' ? 'Copied!' : 'Copy Questions'}
                      </button>
                    </div>
                    {isOwner && (
                      <div className="br-card-body br-filter-options">
                        {questions.length > 0 && <button type="button" className="br-btn br-btn-sm"
                          onClick={() => setShowQuestionWizard(true)}>Record decisions</button>}
                        <button type="button" className="br-btn br-btn-sm"
                          onClick={() => setShowFollowUp(true)}>Check a client reply</button>
                        {activeBriefId && <Link className="br-btn br-btn-sm" to={`/review/${encodeURIComponent(activeBriefId)}`}>Client review and approvals</Link>}
                      </div>
                    )}
                    <div className="br-card-body">
                      {questions.length === 0 ? (
                        <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                          No open questions required.
                        </p>
                      ) : (
                        <div className="br-item-list">
                          {questions.map((q) => (
                            <article key={q.displayId} className="br-req-card">
                              <div className="br-req-top">
                                <span className="br-badge br-badge-mono">
                                  {q.priorityBand}
                                </span>
                                <span className="br-badge">
                                  Dominant: {q.dominantFactor} (Score {q.score})
                                </span>
                              </div>
                              <p className="br-req-desc">{q.question}</p>
                              <div className="br-hover-details">
                                <div className="br-reason-line">
                                  <strong>Why it matters:</strong> {q.whyItMatters}
                                </div>
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 4: Assumption Ledger */}
                {activeTab === 'ledger' && (
                  <div className="br-card">
                    <div className="br-card-header">
                      <div>
                        <strong>Decision history</strong>
                        <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                          Every human decision recorded with reason and timestamp — never mixed into client facts.
                        </div>
                      </div>
                      <span className="br-badge br-badge-user">
                        {assumptionLedger.length} recorded
                      </span>
                    </div>
                    <div className="br-card-body">
                      {assumptionLedger.length === 0 ? (
                        <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: '0.9rem' }}>
                          No assumptions recorded yet. Resolve an Unclear/Missing item or edit a brief field to log a decision here.
                        </p>
                      ) : (
                        <div className="br-item-list">
                          {assumptionLedger.map((entry) => (
                            <article key={entry.id} className="br-req-card">
                              <div className="br-req-top">
                                <span className="br-badge br-badge-user">
                                  <UserCheck size={13} /> {entry.field}
                                </span>
                                <span className="br-badge br-badge-mono">{entry.timestamp}</span>
                              </div>
                              <p className="br-req-desc">{entry.value}</p>
                              <div className="br-reason-line">
                                <strong>Reason:</strong> {entry.reason} · Resolves: <code>{entry.resolvedId}</code>
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {/* TAB 6: Developer view (in-app) */}
                {activeTab === 'developer' && (
                  <div className="br-dev-grid">
                    <div>
                      <div className="br-card br-dev-section">
                        <h2>Project overview</h2>
                        <ul className="br-dev-list">
                          <li>
                            <strong>Target deadline:</strong>{' '}
                            {live.brief?.overview?.targetDeadline?.value || 'To be confirmed'}
                          </li>
                          <li>
                            <strong>Budget:</strong>{' '}
                            {live.brief?.overview?.budget?.value || 'To be confirmed'}
                          </li>
                          <li>
                            <strong>Definition of done:</strong>{' '}
                            {live.brief?.overview?.definitionOfDone?.value || 'To be confirmed'}
                          </li>
                          <li>
                            <strong>Domains:</strong>{' '}
                            {(result.context?.domains || ['general']).join(', ')}
                          </li>
                        </ul>
                      </div>
                      <div className="br-card br-dev-section">
                        <h2>Confirmed requirements</h2>
                        {confirmedItems.length === 0 ? (
                          <p className="br-muted-note">No requirements are confirmed verbatim yet.</p>
                        ) : (
                          <ul className="br-dev-list">
                            {confirmedItems.map((item) => (
                              <li key={item.id}>
                                {item.description}
                                {item.evidence?.quote && (
                                  <span className="br-dev-quote">“{item.evidence.quote}”</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className="br-card br-dev-section">
                        <h2>Deliverables</h2>
                        <ul className="br-dev-list">
                          {(live.deliverablesChecklist?.confirmed || []).map((item) => (
                            <li key={`dc-${item.id}`}>[x] {item.text}</li>
                          ))}
                          {userConfirmedItems.map((item) => (
                            <li key={`du-${item.id}`}>[x] {item.description} (team decision)</li>
                          ))}
                          {(live.deliverablesChecklist?.provisional || []).map((item) => (
                            <li key={`dp-${item.id}`}>[ ] {item.text}</li>
                          ))}
                          {unresolvedMissing.map((gap) => (
                            <li key={`dm-${gap.id}`}>[ ] Resolve: {gap.label} (to be confirmed)</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div>
                      <DeveloperFeedbackPanel
                        briefId={activeBriefId}
                        authToken={authToken}
                        isOwner={isOwner}
                        allowSuggestions={!isOwner || workspaceSettings.allowDeveloperSuggestions !== false}
                        allowQuestion
                        allowNote
                        allowChangeRequest={false}
                        canReply
                        replyLabel="Reply as developer"
                        allowVoice={isOwner || workspaceSettings.allowVoiceFeedback !== false}
                        title="Client questions and developer notes"
                        tag="PROJECT THREAD"
                      />
                      <button
                        type="button"
                        className="br-btn br-btn-sm"
                        style={{ marginTop: '0.6rem' }}
                        onClick={() => {
                          if (!activeBriefId) return;
                          window.open(
                            `/project/${activeBriefId}/developer`,
                            '_blank',
                            'noopener,noreferrer'
                          );
                        }}
                        disabled={!activeBriefId}
                      >
                        <Code2 size={14} /> Open Developer View in New Window
                      </button>
                      <button
                        type="button"
                        className="br-btn br-btn-sm"
                        style={{ marginTop: '0.6rem', marginLeft: '0.4rem' }}
                        onClick={() => {
                          if (!activeBriefId) return;
                          window.open(
                            `/project/${activeBriefId}/client`,
                            '_blank',
                            'noopener,noreferrer'
                          );
                        }}
                        disabled={!activeBriefId}
                      >
                        <Eye size={14} /> Open Client View in New Window
                      </button>
                    </div>
                  </div>
                )}

                {/* TAB 7: Client feedback dashboard (owner only) */}
                {activeTab === 'feedback' && isOwner && (
                  <div>
                    <DeveloperFeedbackPanel
                      briefId={activeBriefId}
                      authToken={authToken}
                      isOwner
                      allowSuggestions
                      allowQuestion
                      allowNote
                      allowChangeRequest={false}
                      canReply
                      replyLabel="Reply as developer"
                      allowVoice={false}
                      title="Client questions and developer notes"
                      tag="PROJECT THREAD"
                    />
                    <div className="br-card" style={{ marginTop: '0.75rem' }}>
                      <div className="br-card-header">
                        <strong>
                          <Users size={15} /> Shared access
                        </strong>
                        <span className="br-badge br-badge-mono">{accessList.length} people</span>
                      </div>
                      <div className="br-card-body">
                        {accessError && (
                          <div className="br-banner br-banner-error" role="alert">
                            <span>{accessError}</span>
                          </div>
                        )}
                        {accessList.length === 0 ? (
                          <p className="br-muted-note" style={{ margin: 0 }}>
                            No one else has opened this project yet. Share the link to invite developers.
                          </p>
                        ) : (
                          <div className="br-access-list">
                            {accessList.map((entry) => (
                              <div key={entry.userId} className="br-access-row">
                                <div className="br-access-identity">
                                  <strong>{entry.name || 'Signed-in user'}</strong>
                                  <span>{entry.email || 'No email on record'}</span>
                                </div>
                                <span className="br-badge br-badge-user">
                                  {entry.role === 'developer' ? 'Developer' : 'Client'}
                                </span>
                                <span className="br-muted-note">
                                  {entry.grantedVia === 'direct' ? 'Granted directly' : 'Via share link'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 8: Client View preview (exact public share layout) */}
                {activeTab === 'client' && (
                  <div>
                    <div className="br-banner br-banner-blue" role="status" style={{ marginBottom: '0.75rem' }}>
                      <Eye size={16} />
                      <span>
                        This previews your current workspace. Open Share brief to preview the saved version or manage the
                        public link{activeBriefId ? '' : ' (save the brief first)'}.
                      </span>
                    </div>
                    <SharedBriefView
                      payload={clientPreview}
                      onQuoteClick={handleShowInRequest}
                      onExport={handleExport}
                    />
                  </div>
                )}
              </section>
            </div>

          </>
        )}

        {/* Clipboard Fallback Modal-less Box if Permission Denied */}
        {clipboardFallback && (
          <div className="br-card" style={{ marginTop: '1rem' }}>
            <div className="br-card-header">
              <strong>Manual Copy ({clipboardFallback.title})</strong>
              <button
                type="button"
                className="br-btn br-btn-sm"
                onClick={() => setClipboardFallback(null)}
              >
                Close
              </button>
            </div>
            <div className="br-card-body">
              <textarea
                className="br-textarea"
                readOnly
                value={clipboardFallback.text}
                onFocus={(e) => e.target.select()}
              />
            </div>
          </div>
        )}

        <QuestionWizardModal
          isOpen={showQuestionWizard && Boolean(result)}
          questions={questions}
          authToken={authToken}
          onClose={() => setShowQuestionWizard(false)}
          onAnswerQuestion={handleAnswerWizardQuestion}
          onComplete={() => {
            setShowQuestionWizard(false);
            setActiveTab('brief');
          }}
        />

        <ShareModal
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          briefId={activeBriefId}
          authToken={authToken}
          shareEnabled={shareState.shareEnabled}
          shareToken={shareState.shareToken}
          shareUpdatedAt={shareState.shareUpdatedAt}
          onShareChange={setShareState}
          onAccessChange={setAccessList}
        />

        <VersionHistoryDrawer
          isOpen={showVersionDrawer}
          onClose={() => setShowVersionDrawer(false)}
          versions={versions}
          currentVersion={currentVersion}
          onCreate={handleCreateVersion}
          onUpdateMeta={handleUpdateVersionMeta}
          onDelete={handleDeleteVersion}
          onRestore={handleRestoreVersion}
          busy={versionBusy}
          error={versionError}
        />

        <ProjectSettingsModal
          isOpen={showProjectSettings}
          project={{
            projectTitle: projectTitle || (result ? deriveProjectTitle(result, userOverrides) : ''),
            projectType: projectMeta.projectType,
            projectStatus: projectMeta.projectStatus,
            tags: projectMeta.tags,
            userOverrides,
            workspaceSettings
          }}
          saving={projectMetaBusy}
          error={projectMetaError}
          sourceLocked={sourceLocked}
          onClose={() => setShowProjectSettings(false)}
          onSave={handleSaveProjectMeta}
          onPreviewRole={(role) => {
            setShowProjectSettings(false);
            if (role === 'client' && activeBriefId) {
              window.open(`/project/${activeBriefId}/client`, '_blank', 'noopener,noreferrer');
              return;
            }
            setActiveTab(role === 'client' ? 'client' : 'developer');
          }}
        />

        <FollowUpRecheckModal
          isOpen={showFollowUp}
          onClose={closeFollowUp}
          incomingReply={incomingReply && {
            ...incomingReply,
            applied: incomingReply.applied || result?.followUps?.some((item) => item.clientReplyId === incomingReply.id)
          }}
          preview={followUpPreview}
          onApply={applyFollowUp}
          onEdit={() => setFollowUpPreview(null)}
          onSubmit={handleFollowUpSubmit}
          busy={followUpBusy}
          error={followUpError}
        />

        {projectToDelete && (
          <ConfirmDialog title="Delete project?" confirmLabel="Delete project"
            onCancel={() => setProjectToDelete(null)}
            onConfirm={() => handleDeleteHistory(projectToDelete)}
            confirmationText={projectToDelete.projectTitle}
            busy={deletingProjectId === projectToDelete._id}
            error={historyError}>
            “{projectToDelete.projectTitle}” and its versions will be permanently deleted.
          </ConfirmDialog>
        )}

        <HistoryDrawer
          isOpen={showHistory}
          onClose={() => setShowHistory(false)}
          briefs={historyItems}
          loading={historyLoading}
          error={historyError}
          activeBriefId={activeBriefId}
          openingId={historyOpeningId}
          onOpen={handleOpenHistoryBrief}
          onDelete={setProjectToDelete}
          onRefresh={refreshHistory}
          onNew={() => {
            setShowHistory(false);
            handleReset();
          }}
          autoHistory={autoHistory}
          onToggleAutoHistory={toggleAutoHistory}
          historyStatus={historyStatus}
        />
      </main>
    </div>
  );
}
