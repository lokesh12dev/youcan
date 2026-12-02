'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  ApiClientError,
  ownerApi,
  OwnerContextResponse,
  OwnerWorkspaceDto,
} from '@/lib/api';

export interface ToastMessage {
  id: string;
  title: string;
  variant: 'info' | 'success' | 'error';
}

interface OwnerContextValue {
  token: string | null;
  contextData: OwnerContextResponse | null;
  activeWorkspace: OwnerWorkspaceDto | null;
  activeOrgId: string;
  activeBranchId: string; // '' means All Allowed Branches
  theme: 'light' | 'dark';
  initializing: boolean;
  authError: string | null;
  featureDisabled: boolean;
  toasts: ToastMessage[];
  setActiveOrgId: (orgId: string) => void;
  setActiveBranchId: (branchId: string) => void;
  toggleTheme: () => void;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => void;
  refreshContext: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
  pushToast: (title: string, variant?: ToastMessage['variant']) => void;
  dismissToast: (id: string) => void;
}

const OwnerAppContext = createContext<OwnerContextValue | null>(null);

const TOKEN_KEY = 'forge_owner_jwt';
const ORG_KEY = 'forge_owner_org_id';
const BRANCH_KEY = 'forge_owner_branch_id';
const THEME_KEY = 'forge_owner_theme';

export function OwnerProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [contextData, setContextData] = useState<OwnerContextResponse | null>(null);
  const [activeOrgId, setActiveOrgIdState] = useState<string>('');
  const [activeBranchId, setActiveBranchIdState] = useState<string>('');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [initializing, setInitializing] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [featureDisabled, setFeatureDisabled] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (title: string, variant: ToastMessage['variant'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, title, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyTheme = useCallback((next: 'light' | 'dark') => {
    setTheme(next);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', next);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_KEY, next);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(theme === 'light' ? 'dark' : 'light');
  }, [applyTheme, theme]);

  const loadWorkspaceContext = useCallback(async (jwt: string) => {
    const data = await ownerApi.getContext(jwt);
    setContextData(data);
    setAuthError(null);
    setFeatureDisabled(false);

    const savedOrg =
      typeof localStorage !== 'undefined' ? localStorage.getItem(ORG_KEY) : null;
    const validOrg = data.workspaces.find((w) => w.organization.id === savedOrg);
    const chosenOrg = validOrg?.organization.id ?? data.workspaces[0]?.organization.id ?? '';
    setActiveOrgIdState(chosenOrg);

    const workspace = data.workspaces.find((w) => w.organization.id === chosenOrg);
    const savedBranch =
      typeof localStorage !== 'undefined' ? localStorage.getItem(BRANCH_KEY) : '';
    const branchValid = workspace?.branches.some((b) => b.id === savedBranch);
    if (branchValid && savedBranch) {
      setActiveBranchIdState(savedBranch);
    } else if (workspace && !workspace.hasAllBranchAccess && workspace.branches.length > 0) {
      setActiveBranchIdState(workspace.branches[0].id);
    } else {
      setActiveBranchIdState('');
    }
  }, []);

  useEffect(() => {
    const storedTheme =
      typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_KEY) : null;
    applyTheme(storedTheme === 'dark' ? 'dark' : 'light');

    const consoleFlag = process.env.NEXT_PUBLIC_ENABLE_OWNER_CONSOLE;
    if (consoleFlag === 'false') {
      setFeatureDisabled(true);
      setInitializing(false);
      return;
    }

    const storedToken =
      typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
    if (!storedToken) {
      setInitializing(false);
      return;
    }

    setToken(storedToken);
    loadWorkspaceContext(storedToken)
      .catch((err: unknown) => {
        if (err instanceof ApiClientError) {
          if (err.statusCode === 401) {
            localStorage.removeItem(TOKEN_KEY);
            setToken(null);
            setContextData(null);
            setAuthError('Session expired. Please sign in again.');
          } else if (err.statusCode === 403) {
            setFeatureDisabled(true);
            setAuthError(err.message);
          } else {
            setAuthError(err.message);
          }
        } else {
          setAuthError('Unable to reach FORGE backend.');
        }
      })
      .finally(() => setInitializing(false));
  }, [applyTheme, loadWorkspaceContext]);

  const setActiveOrgId = useCallback(
    (orgId: string) => {
      setActiveOrgIdState(orgId);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ORG_KEY, orgId);
      }
      const nextWs = contextData?.workspaces.find((w) => w.organization.id === orgId);
      const nextBranch =
        nextWs && !nextWs.hasAllBranchAccess && nextWs.branches.length > 0
          ? nextWs.branches[0].id
          : '';
      setActiveBranchIdState(nextBranch);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(BRANCH_KEY, nextBranch);
      }
    },
    [contextData],
  );

  const setActiveBranchId = useCallback((branchId: string) => {
    setActiveBranchIdState(branchId);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BRANCH_KEY, branchId);
    }
  }, []);

  const login = useCallback(
    async (identifier: string, password: string) => {
      const auth = await ownerApi.login(identifier, password);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(TOKEN_KEY, auth.accessToken);
      }
      setToken(auth.accessToken);
      try {
        await loadWorkspaceContext(auth.accessToken);
      } catch (err) {
        if (err instanceof ApiClientError && err.statusCode === 403) {
          setFeatureDisabled(true);
        }
        throw err;
      }
    },
    [loadWorkspaceContext],
  );

  const logout = useCallback(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(ORG_KEY);
      localStorage.removeItem(BRANCH_KEY);
    }
    setToken(null);
    setContextData(null);
    setActiveOrgIdState('');
    setActiveBranchIdState('');
    setAuthError(null);
    setFeatureDisabled(false);
  }, []);

  const refreshContext = useCallback(async () => {
    if (!token) return;
    await loadWorkspaceContext(token);
  }, [loadWorkspaceContext, token]);

  const activeWorkspace = useMemo(() => {
    if (!contextData) return null;
    return (
      contextData.workspaces.find((w) => w.organization.id === activeOrgId) ??
      contextData.workspaces[0] ??
      null
    );
  }, [activeOrgId, contextData]);

  const hasPermission = useCallback(
    (perm: string) => {
      if (!activeWorkspace) return false;
      return activeWorkspace.permissions.includes(perm);
    },
    [activeWorkspace],
  );

  return (
    <OwnerAppContext.Provider
      value={{
        token,
        contextData,
        activeWorkspace,
        activeOrgId: activeWorkspace?.organization.id ?? '',
        activeBranchId,
        theme,
        initializing,
        authError,
        featureDisabled,
        toasts,
        setActiveOrgId,
        setActiveBranchId,
        toggleTheme,
        login,
        logout,
        refreshContext,
        hasPermission,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </OwnerAppContext.Provider>
  );
}

export function useOwnerApp() {
  const ctx = useContext(OwnerAppContext);
  if (!ctx) throw new Error('useOwnerApp must be used inside OwnerProvider');
  return ctx;
}
