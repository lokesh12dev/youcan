'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Dumbbell, Plus, ShieldCheck, Wrench } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { Modal } from '@/components/ui/Overlays';
import {
  DeniedState,
  EmptyState,
  ErrorState,
  KpiCard,
  StatusBadge,
} from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import {
  EquipmentAssetDto,
  EquipmentFinancialsDto,
  EquipmentMaintenanceDto,
  inventoryOpsApi,
} from '@/lib/inventory-ops-api';

function formatInrMinor(minorStr: string | null | undefined): string {
  if (!minorStr) return '—';
  const n = Number(minorStr) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function EquipmentPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeWorkspace,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const branches = useMemo(() => activeWorkspace?.branches ?? [], [activeWorkspace]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const effectiveBranchId = useMemo(() => {
    if (selectedBranchId && branches.some((b) => b.id === selectedBranchId)) return selectedBranchId;
    if (activeBranchId && branches.some((b) => b.id === activeBranchId)) return activeBranchId;
    return branches[0]?.id ?? '';
  }, [selectedBranchId, activeBranchId, branches]);

  const [assets, setAssets] = useState<EquipmentAssetDto[]>([]);
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [maintenanceLogs, setMaintenanceLogs] = useState<EquipmentMaintenanceDto[]>([]);
  const [financials, setFinancials] = useState<EquipmentFinancialsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Register equipment modal
  const [regOpen, setRegOpen] = useState(false);
  const [assetTag, setAssetTag] = useState('');
  const [assetName, setAssetName] = useState('');
  const [serialNumber, setSerialNumber] = useState('');

  // Maintenance ticket modal
  const [maintOpen, setMaintOpen] = useState(false);
  const [maintTitle, setMaintTitle] = useState('Routine Belt Lubrication & Tension Check');
  const [maintDetail, setMaintDetail] = useState('Inspected deck Alignment and calibrated incline motor.');
  const [maintDate, setMaintDate] = useState(todayIso());
  const [nextServiceDate, setNextServiceDate] = useState('');
  const [resultingStatus, setResultingStatus] = useState<'ACTIVE' | 'OUT_OF_SERVICE'>('ACTIVE');

  const canWrite = hasPermission('EQUIPMENT_WRITE');

  const loadAssets = useCallback(async () => {
    if (!authenticated || !activeOrgId || !effectiveBranchId || !hasPermission('EQUIPMENT_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await inventoryOpsApi.listEquipment(activeOrgId, effectiveBranchId);
      const list = res.items ?? [];
      setAssets(list);
      setSelectedAssetId((prev) =>
        prev && list.some((a) => a.id === prev) ? prev : list[0]?.id ?? '',
      );
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Unable to load equipment assets.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, effectiveBranchId, hasPermission]);

  const loadSelectedAssetDetail = useCallback(async () => {
    if (!authenticated || !activeOrgId || !effectiveBranchId || !selectedAssetId) {
      setMaintenanceLogs([]);
      setFinancials(null);
      return;
    }
    try {
      const [mRes, fRes] = await Promise.all([
        inventoryOpsApi.listEquipmentMaintenance(activeOrgId, effectiveBranchId, selectedAssetId),
        inventoryOpsApi.getEquipmentFinancials(activeOrgId, effectiveBranchId, selectedAssetId),
      ]);
      setMaintenanceLogs(mRes.items ?? []);
      setFinancials(fRes);
    } catch {
      // Keep list visible if secondary panel lacks data
    }
  }, [authenticated, activeOrgId, effectiveBranchId, selectedAssetId]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  useEffect(() => {
    void loadSelectedAssetDetail();
  }, [loadSelectedAssetDetail]);

  const activeCount = useMemo(() => assets.filter((a) => a.status === 'ACTIVE').length, [assets]);
  const oosCount = useMemo(() => assets.filter((a) => a.status === 'OUT_OF_SERVICE').length, [assets]);
  const selectedAsset = useMemo(() => assets.find((a) => a.id === selectedAssetId) ?? null, [assets, selectedAssetId]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !effectiveBranchId) return;
    setBusy(true);
    try {
      const created = await inventoryOpsApi.registerEquipment(activeOrgId, effectiveBranchId, {
        assetTag: assetTag.trim().toUpperCase(),
        name: assetName.trim(),
        serialNumber: serialNumber.trim() || undefined,
      });
      setRegOpen(false);
      setAssetTag('');
      setAssetName('');
      setSerialNumber('');
      setSelectedAssetId(created.id);
      pushToast(`Registered ${created.assetTag} in branch equipment ledger.`, 'success');
      await loadAssets();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to register equipment.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !effectiveBranchId || !selectedAssetId) return;
    setBusy(true);
    try {
      await inventoryOpsApi.recordEquipmentMaintenance(activeOrgId, effectiveBranchId, selectedAssetId, {
        idempotencyKey: `mnt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        date: maintDate,
        title: maintTitle.trim(),
        detail: maintDetail.trim() || undefined,
        nextServiceDate: nextServiceDate.trim() || undefined,
        resultingStatus,
      });
      setMaintOpen(false);
      pushToast('AMC / maintenance event recorded.', 'success');
      await Promise.all([loadAssets(), loadSelectedAssetDetail()]);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to log maintenance.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!hasPermission('EQUIPMENT_READ')) {
    return (
      <OwnerShell title="Equipment">
        <DeniedState
          title="Equipment Ledger Restricted"
          description="Your active role does not hold EQUIPMENT_READ permission."
        />
      </OwnerShell>
    );
  }

  return (
    <OwnerShell title="Equipment & AMC Service Ledger" breadcrumbLabel="Phase 8 Equipment">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <select
          className="forge-select"
          style={{ width: 240 }}
          value={effectiveBranchId}
          onChange={(e) => {
            setSelectedBranchId(e.target.value);
            setSelectedAssetId('');
          }}
        >
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
          ))}
        </select>

        {canWrite ? (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="forge-btn-primary" onClick={() => setRegOpen(true)}>
              <Plus size={14} /> Register Equipment
            </button>
            {selectedAsset ? (
              <button type="button" className="forge-btn-secondary" onClick={() => setMaintOpen(true)}>
                <Wrench size={14} /> Log Maintenance
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {errorText ? <ErrorState message={errorText} onRetry={() => void loadAssets()} /> : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
        <KpiCard label="Registered Machines" value={String(assets.length)} subtext="Active branch floor equipment" badge={<Dumbbell size={16} />} />
        <KpiCard label="Floor Ready" value={String(activeCount)} subtext="Verified operational status" badge={<ShieldCheck size={16} />} />
        <KpiCard label="Out of Service" value={String(oosCount)} subtext="Flagged for AMC / repair" badge={<Wrench size={16} />} />
        <KpiCard
          label="Selected Carry Value"
          value={formatInrMinor(financials?.carryingMinor)}
          subtext={financials?.capitalizedOn ? `Life: ${financials.depreciatedMonths}/${financials.usefulLifeMonths ?? 0} mo` : 'Not capitalized on GL'}
        />
      </div>

      {loading ? (
        <div className="forge-card" style={{ padding: 24, fontSize: 13, color: 'var(--forge-ink-muted)' }}>
          Loading branch equipment registry...
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: 16 }}>
          <div className="forge-card" style={{ padding: 18 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>Floor Asset Directory</h3>
            {assets.length === 0 ? (
              <EmptyState title="No Equipment Registered" description="Register treadmills, racks, or machines to track AMC logs and fixed-asset carrying values." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {assets.map((asset) => {
                  const selected = asset.id === selectedAssetId;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => setSelectedAssetId(asset.id)}
                      style={{
                        textAlign: 'left',
                        padding: 12,
                        borderRadius: 12,
                        cursor: 'pointer',
                        border: selected ? '2px solid var(--forge-accent)' : '1px solid var(--forge-border)',
                        backgroundColor: selected ? 'var(--forge-surface-muted)' : 'var(--forge-surface)',
                        color: 'var(--forge-ink)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 14 }}>{asset.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 2 }}>
                          Tag: <strong>{asset.assetTag}</strong> {asset.serialNumber ? `· S/N ${asset.serialNumber}` : ''}
                        </div>
                      </div>
                      <StatusBadge
                        status={asset.status === 'ACTIVE' ? 'ACTIVE' : asset.status === 'OUT_OF_SERVICE' ? 'DENIED' : 'PAUSED'}
                        label={asset.status}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="forge-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
                {selectedAsset ? `${selectedAsset.assetTag} Service & Depreciation` : 'Asset Detail'}
              </h3>
              {canWrite && selectedAsset ? (
                <button type="button" className="forge-btn-secondary" style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => setMaintOpen(true)}>
                  + Log Service
                </button>
              ) : null}
            </div>

            {!selectedAsset ? (
              <EmptyState title="Select a Machine" description="Pick an asset on the left to inspect its AMC service history and depreciation book value." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {financials ? (
                  <div style={{ padding: 10, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <div style={{ color: 'var(--forge-ink-muted)', fontSize: 11 }}>Acquisition</div>
                      <strong>{formatInrMinor(financials.acquisitionMinor)}</strong>
                    </div>
                    <div>
                      <div style={{ color: 'var(--forge-ink-muted)', fontSize: 11 }}>Accum. Depreciation</div>
                      <strong>{formatInrMinor(financials.accumulatedMinor)}</strong>
                    </div>
                  </div>
                ) : null}

                <div>
                  <h4 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 800 }}>Maintenance History ({maintenanceLogs.length})</h4>
                  {maintenanceLogs.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>No AMC or repair records logged for this machine yet.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {maintenanceLogs.slice().reverse().map((m) => (
                        <div key={m.id} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--forge-border)', backgroundColor: 'var(--forge-bg)', fontSize: 12 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                            <strong>{m.title}</strong>
                            <StatusBadge status={m.resultingStatus === 'ACTIVE' ? 'ACTIVE' : 'DENIED'} label={m.resultingStatus} />
                          </div>
                          {m.detail ? <div style={{ color: 'var(--forge-ink-muted)', marginTop: 4 }}>{m.detail}</div> : null}
                          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                            Service: {m.serviceDate.slice(0, 10)}
                            {m.nextServiceDate ? ` · Next AMC: ${m.nextServiceDate.slice(0, 10)}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={regOpen} title="Register Branch Equipment Asset" onClose={() => setRegOpen(false)}>
        <form onSubmit={handleRegister} style={{ display: 'grid', gap: 10 }}>
          <input className="forge-input" placeholder="Asset Tag (e.g. EQ-TRD-01)" value={assetTag} onChange={(e) => setAssetTag(e.target.value)} required />
          <input className="forge-input" placeholder="Machine Name (e.g. Technogym Excite Run 700)" value={assetName} onChange={(e) => setAssetName(e.target.value)} required />
          <input className="forge-input" placeholder="Serial Number (optional)" value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} />
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Register Asset'}</button>
        </form>
      </Modal>

      <Modal open={maintOpen} title="Log AMC / Maintenance Event" onClose={() => setMaintOpen(false)}>
        <form onSubmit={handleRecordMaintenance} style={{ display: 'grid', gap: 10 }}>
          <input className="forge-input" type="date" value={maintDate} onChange={(e) => setMaintDate(e.target.value)} required />
          <input className="forge-input" placeholder="Service Title" value={maintTitle} onChange={(e) => setMaintTitle(e.target.value)} required />
          <textarea className="forge-input" rows={2} placeholder="Inspection / repair details" value={maintDetail} onChange={(e) => setMaintDetail(e.target.value)} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input className="forge-input" type="date" placeholder="Next Service Date" value={nextServiceDate} onChange={(e) => setNextServiceDate(e.target.value)} />
            <select className="forge-select" value={resultingStatus} onChange={(e) => setResultingStatus(e.target.value as 'ACTIVE' | 'OUT_OF_SERVICE')}>
              <option value="ACTIVE">Result: ACTIVE</option>
              <option value="OUT_OF_SERVICE">Result: OUT_OF_SERVICE</option>
            </select>
          </div>
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Logging...' : 'Save Maintenance Record'}</button>
        </form>
      </Modal>
    </OwnerShell>
  );
}
