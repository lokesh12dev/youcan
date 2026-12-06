'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Moon, ShieldCheck, Sun } from 'lucide-react';
import { ApiClientError } from '@/lib/api';
import { useOwnerApp } from '@/components/owner-provider';
import { FormField } from '@/components/ui/Primitives';

export default function LoginPage() {
  const router = useRouter();
  const { authenticated, theme, toggleTheme, login } = useOwnerApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (authenticated) {
      router.replace('/owner/overview');
    }
  }, [router, authenticated]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorText(null);
    setBusy(true);
    try {
      await login(identifier.trim(), password);
      router.replace('/owner/overview');
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setErrorText(err.message);
      } else {
        setErrorText('Unable to sign in. Check API connectivity.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: 'var(--forge-bg)',
        display: 'grid',
        placeItems: 'center',
        padding: 20,
      }}
    >
      <div className="forge-card" style={{ width: '100%', maxWidth: 420, padding: 28 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #AD2720 0%, #9C2019 55%, #45120F 100%)',
                color: '#ffffff',
                border: '1px solid rgba(255, 109, 100, 0.35)',
                fontWeight: 900,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              F
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>FORGE OWNER OS</div>
              <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                Gym Business Console Sign In
              </div>
            </div>
          </div>

          <button
            type="button"
            className="forge-btn-secondary"
            style={{ padding: 8 }}
            onClick={toggleTheme}
            aria-label="Toggle theme"
          >
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <FormField label="Email or Phone">
            <input
              className="forge-input"
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="owner@forgefitness.app"
              required
              autoComplete="username"
            />
          </FormField>

          <FormField label="Password">
            <input
              className="forge-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              required
              autoComplete="current-password"
            />
          </FormField>

          {errorText ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                backgroundColor: 'rgba(220, 38, 38, 0.1)',
                border: '1px solid rgba(220, 38, 38, 0.3)',
                color: 'var(--forge-danger)',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {errorText}
            </div>
          ) : null}

          <button type="submit" className="forge-btn-primary" style={{ justifyContent: 'center' }} disabled={busy}>
            {busy ? 'Authenticating...' : 'Sign In to Owner Console'}
          </button>
        </form>

        <div
          style={{
            marginTop: 18,
            paddingTop: 14,
            borderTop: '1px solid var(--forge-border)',
            display: 'flex',
            gap: 8,
            fontSize: 11,
            color: 'var(--forge-ink-muted)',
            lineHeight: 1.45,
          }}
        >
          <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            Authoritative JWT authentication verified against PostgreSQL RBAC. Unprivileged pilot member accounts are denied access cleanly.
          </span>
        </div>
      </div>
    </div>
  );
}
