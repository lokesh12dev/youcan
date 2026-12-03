'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState, FormField, StatusBadge } from '@/components/ui/Primitives';

export default function AccountingSettingsPage() {
  const { authenticated, activeOrgId, activeLegalEntityId, hasPermission, pushToast } =
    useOwnerApp();
  const [data, setData] = useState<Awaited<ReturnType<typeof accountingApi.getSettingsAndMetadata>> | null>(null);
  const [taxCode, setTaxCode] = useState('');
  const [taxName, setTaxName] = useState('');
  const [taxRatePct, setTaxRatePct] = useState('18');
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setErrorText(null);
    try {
      const res = await accountingApi.getSettingsAndMetadata(
        activeOrgId,
        activeLegalEntityId || undefined,
      );
      setData(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading settings.');
    }
  }, [activeLegalEntityId, activeOrgId, authenticated]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadData();
  }, [authenticated, activeOrgId, loadData]);

  async function toggleSetting(key: 'requireJournalApproval' | 'preventSelfApproval' | 'allowSoftCloseOverride', val: boolean) {
    if (!activeOrgId || !data) return;
    try {
      await accountingApi.updateSettings(activeOrgId, {
        legalEntityId: data.legalEntityId,
        [key]: val,
      });
      pushToast('Accounting policy updated.', 'success');
      await loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Update failed.', 'error');
    }
  }

  async function handleAddTaxCode(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrgId || !data) return;
    try {
      await accountingApi.createTaxCode(activeOrgId, {
        legalEntityId: data.legalEntityId,
        code: taxCode.trim(),
        name: taxName.trim(),
        taxMode: 'EXCLUSIVE',
        rateBps: Math.round(Number(taxRatePct) * 100),
      });
      setTaxCode('');
      setTaxName('');
      pushToast('Tax code created cleanly.', 'success');
      await loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed adding tax code.', 'error');
    }
  }

  return (
    <OwnerShell title="Accounting Governance, Tax Codes & Posting Rules" breadcrumbLabel="Accounting Settings">
      <AccountingSubNav />
      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState title="Restricted" description="Requires ACCOUNTING_READ." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadData} />
      ) : data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {data.settings ? (
            <div className="forge-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Approval & Period Governance</h3>
              {[
                { key: 'requireJournalApproval' as const, label: 'Require Review & Owner Approval before Posting Manuals', val: data.settings.requireJournalApproval },
                { key: 'preventSelfApproval' as const, label: 'Enforce Separation of Duties (Creator Cannot Self-Approve)', val: data.settings.preventSelfApproval },
                { key: 'allowSoftCloseOverride' as const, label: 'Allow Soft-Closed Period Override for Authorized Adjusting Entries', val: data.settings.allowSoftCloseOverride },
              ].map((s) => (
                <label key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={s.val}
                    disabled={!hasPermission('SETTINGS_WRITE')}
                    onChange={(e) => toggleSetting(s.key, e.target.checked)}
                  />
                  <span>{s.label}</span>
                </label>
              ))}
            </div>
          ) : null}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
            <div className="forge-card" style={{ padding: 20 }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>Configured Tax Codes</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                {data.taxCodes.map((tc) => (
                  <div key={tc.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '8px 10px', borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)' }}>
                    <div>
                      <strong>{tc.code}</strong> — {tc.name}
                    </div>
                    <span className="tabular-nums">{(tc.rateBps / 100).toFixed(2)}%</span>
                  </div>
                ))}
              </div>

              {hasPermission('ACCOUNT_UPDATE') ? (
                <form onSubmit={handleAddTaxCode} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 80px auto', gap: 8, alignItems: 'end' }}>
                  <FormField label="Code">
                    <input className="forge-input" value={taxCode} onChange={(e) => setTaxCode(e.target.value)} placeholder="GST_28" required />
                  </FormField>
                  <FormField label="Name">
                    <input className="forge-input" value={taxName} onChange={(e) => setTaxName(e.target.value)} placeholder="GST 28%" required />
                  </FormField>
                  <FormField label="Rate %">
                    <input className="forge-input" value={taxRatePct} onChange={(e) => setTaxRatePct(e.target.value)} required />
                  </FormField>
                  <button type="submit" className="forge-btn-primary" style={{ padding: '9px 12px' }}>Add</button>
                </form>
              ) : null}
            </div>

            <div className="forge-card" style={{ padding: 20 }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>
                Automated Posting Rule Templates ({data.postingRules.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
                {data.postingRules.map((pr) => (
                  <div key={pr.id} style={{ padding: '8px 10px', borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <strong>{pr.ruleCode}</strong>
                      <StatusBadge status="SETUP" label={`Phase ${pr.modulePhase}`} />
                    </div>
                    <div style={{ marginTop: 2 }}>{pr.name} (DR {pr.debitAccountCode} / CR {pr.creditAccountCode})</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="forge-card" style={{ padding: 24 }}>Loading settings...</div>
      )}
    </OwnerShell>
  );
}
