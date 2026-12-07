'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

function HandoffContent() {
  const router = useRouter();
  const params = useSearchParams();
  const code = params.get('code')?.trim() ?? '';
  const startedRef = useRef(false);

  const [status, setStatus] = useState<'VERIFYING' | 'ERROR'>('VERIFYING');
  const [errorMessage, setErrorMessage] = useState<string>('');

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const hashRaw = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '';
    const hashParams = new URLSearchParams(hashRaw);
    const codeVerifier = hashParams.get('v')?.trim() ?? '';
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/handoff');
    }

    if (!code) {
      setStatus('ERROR');
      setErrorMessage('No authorization handoff code was provided.');
      return;
    }

    if (!codeVerifier || codeVerifier.length < 43) {
      setStatus('ERROR');
      setErrorMessage(
        'Missing required PKCE verifier binding. Please launch Owner Web again from the FORGE mobile app or sign in directly.',
      );
      return;
    }

    fetch('/api/auth/handoff', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forge-CSRF': '1',
      },
      body: JSON.stringify({ code, codeVerifier }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        if (!res.ok) {
          throw new Error(data.message || `Handoff rejected (HTTP ${res.status})`);
        }
        router.replace('/owner/overview');
      })
      .catch((err: unknown) => {
        setStatus('ERROR');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to redeem secure Owner Web session. Please sign in directly.',
        );
      });
  }, [code, router]);

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: '#141414',
        color: '#f5f5f5',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        className="forge-card"
        style={{
          maxWidth: 440,
          width: '100%',
          padding: 28,
          display: 'grid',
          gap: 14,
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.1em', color: '#ff6d64' }}>
          FORGE OWNER OS · SECURE SSO HANDOFF
        </div>
        {status === 'VERIFYING' ? (
          <>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
              Establishing Owner Session
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: '#a1a1aa', lineHeight: 1.5 }}>
              Redeeming single-use authorization code and verifying organization permissions...
            </p>
          </>
        ) : (
          <>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
              Owner Handoff Not Completed
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: '#f87171', lineHeight: 1.5 }}>
              {errorMessage}
            </p>
            <Link href="/login" className="forge-btn-primary" style={{ textDecoration: 'none' }}>
              Sign In to Owner Console
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function HandoffPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: '100vh',
            backgroundColor: '#141414',
            color: '#f5f5f5',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          Establishing Owner Session...
        </div>
      }
    >
      <HandoffContent />
    </Suspense>
  );
}
