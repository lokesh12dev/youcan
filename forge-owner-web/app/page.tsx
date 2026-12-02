'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useOwnerApp } from '@/components/owner-provider';

export default function HomePage() {
  const router = useRouter();
  const { token, initializing } = useOwnerApp();

  useEffect(() => {
    if (initializing) return;
    router.replace(token ? '/owner/overview' : '/login');
  }, [initializing, router, token]);

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
      <div className="forge-card" style={{ padding: 24, fontWeight: 700 }}>
        Redirecting to FORGE Owner Console...
      </div>
    </div>
  );
}
