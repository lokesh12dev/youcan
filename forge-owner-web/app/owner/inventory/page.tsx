'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  Boxes,
  ClipboardCheck,
  MinusCircle,
  PackagePlus,
  Warehouse,
} from 'lucide-react';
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
  inventoryOpsApi,
  InventoryProductDto,
  InventoryWarehouseDto,
  StockMovementDto,
  WarehouseStockRowDto,
} from '@/lib/inventory-ops-api';

function formatMilli(milliStr: string): string {
  const n = Number(milliStr || '0');
  if (!Number.isFinite(n)) return milliStr;
  return (n / 1000).toLocaleString('en-IN', {
    minimumFractionDigits: n % 1000 === 0 ? 0 : 2,
    maximumFractionDigits: 3,
  });
}

function formatInrMinor(minorStr: string): string {
  const n = Number(minorStr || '0') / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function InventoryPage() {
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

  const [products, setProducts] = useState<InventoryProductDto[]>([]);
  const [warehouses, setWarehouses] = useState<InventoryWarehouseDto[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [stockRows, setStockRows] = useState<WarehouseStockRowDto[]>([]);
  const [movements, setMovements] = useState<StockMovementDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Modals
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [sku, setSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodUnit, setProdUnit] = useState('UNIT');

  const [whModalOpen, setWhModalOpen] = useState(false);
  const [whCode, setWhCode] = useState('');
  const [whName, setWhName] = useState('');

  const [countModalOpen, setCountModalOpen] = useState(false);
  const [countProductId, setCountProductId] = useState('');
  const [countExpectedMilli, setCountExpectedMilli] = useState('0');
  const [countedQtyUnits, setCountedQtyUnits] = useState('1');
  const [countUnitCostInr, setCountUnitCostInr] = useState('500');
  const [countReason, setCountReason] = useState('Cycle stock verification');

  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issueProductId, setIssueProductId] = useState('');
  const [issueQtyUnits, setIssueQtyUnits] = useState('1');
  const [issueReason, setIssueReason] = useState('Gym floor / retail consumption');

  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferDestWhId, setTransferDestWhId] = useState('');
  const [transferProductId, setTransferProductId] = useState('');
  const [transferQtyUnits, setTransferQtyUnits] = useState('1');
  const [transferNote, setTransferNote] = useState('Branch stock rebalance');

  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const canWrite = hasPermission('INVENTORY_WRITE');

  const loadBase = useCallback(async () => {
    if (!authenticated || !activeOrgId || !effectiveBranchId || !hasPermission('INVENTORY_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const [prodRes, whRes] = await Promise.all([
        inventoryOpsApi.listProducts(activeOrgId),
        inventoryOpsApi.listWarehouses(activeOrgId, effectiveBranchId),
      ]);
      setProducts(prodRes.items ?? []);
      const whItems = whRes.items ?? [];
      setWarehouses(whItems);
      setSelectedWarehouseId((prev) =>
        prev && whItems.some((w) => w.id === prev) ? prev : whItems[0]?.id ?? '',
      );
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Unable to load inventory.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, effectiveBranchId, hasPermission]);

  const loadWarehouseLedger = useCallback(async () => {
    if (!authenticated || !activeOrgId || !effectiveBranchId || !selectedWarehouseId) {
      setStockRows([]);
      setMovements([]);
      return;
    }
    try {
      const [stockRes, movRes] = await Promise.all([
        inventoryOpsApi.getWarehouseStock(activeOrgId, effectiveBranchId, selectedWarehouseId),
        inventoryOpsApi.listWarehouseMovements(activeOrgId, effectiveBranchId, selectedWarehouseId),
      ]);
      setStockRows(stockRes.items ?? []);
      setMovements(movRes.items ?? []);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to load warehouse stock.', 'error');
    }
  }, [authenticated, activeOrgId, effectiveBranchId, selectedWarehouseId, pushToast]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    void loadWarehouseLedger();
  }, [loadWarehouseLedger]);

  const totalValuationMinor = useMemo(
    () => stockRows.reduce((acc, row) => acc + Number(row.stockValueMinor || '0'), 0),
    [stockRows],
  );
  const lowStockCount = useMemo(
    () => stockRows.filter((r) => Number(r.quantityMilli) <= 2000).length,
    [stockRows],
  );

  const openCountForProduct = (productId: string) => {
    const existing = stockRows.find((r) => r.productId === productId);
    const expMilli = existing?.quantityMilli ?? '0';
    setCountProductId(productId);
    setCountExpectedMilli(expMilli);
    setCountedQtyUnits(String(Math.max(1, Math.round(Number(expMilli) / 1000))));
    setCountUnitCostInr('500');
    setCountReason('Physical cycle count');
    setModalError(null);
    setCountModalOpen(true);
  };

  const openIssueForProduct = (productId: string) => {
    setIssueProductId(productId);
    setIssueQtyUnits('1');
    setIssueReason('Member issue / retail dispense');
    setModalError(null);
    setIssueModalOpen(true);
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId) return;
    setBusy(true);
    try {
      await inventoryOpsApi.createProduct(activeOrgId, {
        sku: sku.trim().toUpperCase(),
        name: prodName.trim(),
        unit: prodUnit.trim(),
      });
      setProductModalOpen(false);
      setSku('');
      setProdName('');
      pushToast('Product SKU created in organization catalog.', 'success');
      await loadBase();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unable to create SKU.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !effectiveBranchId) return;
    setBusy(true);
    try {
      const created = await inventoryOpsApi.createWarehouse(activeOrgId, effectiveBranchId, {
        code: whCode.trim().toUpperCase(),
        name: whName.trim(),
      });
      setWhModalOpen(false);
      setWhCode('');
      setWhName('');
      setSelectedWarehouseId(created.id);
      pushToast('Branch warehouse created.', 'success');
      await loadBase();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unable to create warehouse.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePostCount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !effectiveBranchId || !selectedWarehouseId || !countProductId) return;
    const countedMilliNum = Math.max(0, Math.round(Number(countedQtyUnits) * 1000));
    const expectedNum = Number(countExpectedMilli || '0');
    const addedToEmpty = expectedNum === 0 && countedMilliNum > 0;
    const unitCostMinorNum = Math.max(0, Math.round(Number(countUnitCostInr) * 100));
    setBusy(true);
    setModalError(null);
    try {
      await inventoryOpsApi.postStockCount(activeOrgId, effectiveBranchId, selectedWarehouseId, {
        idempotencyKey: `cnt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        postingDate: todayIso(),
        reason: countReason.trim(),
        lines: [
          {
            productId: countProductId,
            expectedQuantityMilli: countExpectedMilli,
            countedQuantityMilli: String(countedMilliNum),
            ...(addedToEmpty ? { unitCostMinor: String(unitCostMinorNum) } : {}),
          },
        ],
      });
      setCountModalOpen(false);
      pushToast('Stock count & valuation adjustment posted.', 'success');
      await loadWarehouseLedger();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Stock count rejected.';
      setModalError(msg);
      pushToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePostIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !effectiveBranchId || !selectedWarehouseId || !issueProductId) return;
    const qtyMilli = Math.max(1, Math.round(Number(issueQtyUnits) * 1000));
    setBusy(true);
    setModalError(null);
    try {
      await inventoryOpsApi.postStockIssue(activeOrgId, effectiveBranchId, selectedWarehouseId, {
        idempotencyKey: `iss_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        postingDate: todayIso(),
        reason: issueReason.trim(),
        lines: [{ productId: issueProductId, quantityMilli: qtyMilli }],
      });
      setIssueModalOpen(false);
      pushToast('Stock issue posted to Moving-Average ledger.', 'success');
      await loadWarehouseLedger();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Stock issue failed.';
      setModalError(msg);
      pushToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePostTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !effectiveBranchId || !selectedWarehouseId || !transferDestWhId || !transferProductId) return;
    const qtyMilli = Math.max(1, Math.round(Number(transferQtyUnits) * 1000));
    setBusy(true);
    try {
      await inventoryOpsApi.postStockTransfer(activeOrgId, effectiveBranchId, selectedWarehouseId, {
        idempotencyKey: `trf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        destinationWarehouseId: transferDestWhId,
        postingDate: todayIso(),
        note: transferNote.trim() || undefined,
        lines: [{ productId: transferProductId, quantityMilli: qtyMilli }],
      });
      setTransferModalOpen(false);
      pushToast('Inter-warehouse stock transfer posted.', 'success');
      await loadWarehouseLedger();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Transfer failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const productLookup = useMemo(() => {
    const map = new Map<string, InventoryProductDto>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const countNeedsUnitCost =
    Number(countExpectedMilli || '0') === 0 && Math.round(Number(countedQtyUnits || '0') * 1000) > 0;

  if (!hasPermission('INVENTORY_READ')) {
    return (
      <OwnerShell title="Inventory">
        <DeniedState
          title="Inventory Access Restricted"
          description="Your active role does not hold INVENTORY_READ permission."
        />
      </OwnerShell>
    );
  }

  return (
    <OwnerShell title="Inventory & Stock Valuation" breadcrumbLabel="Phase 8 Inventory">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <select
            className="forge-select"
            style={{ width: 220 }}
            value={effectiveBranchId}
            onChange={(e) => {
              setSelectedBranchId(e.target.value);
              setSelectedWarehouseId('');
            }}
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
            ))}
          </select>

          <select
            className="forge-select"
            style={{ width: 230 }}
            value={selectedWarehouseId}
            onChange={(e) => setSelectedWarehouseId(e.target.value)}
            disabled={warehouses.length === 0}
          >
            {warehouses.length === 0 ? (
              <option value="">No branch warehouses yet</option>
            ) : (
              warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
              ))
            )}
          </select>
        </div>

        {canWrite ? (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {activeWorkspace?.hasAllBranchAccess ? (
              <button type="button" className="forge-btn-secondary" onClick={() => setProductModalOpen(true)}>
                <PackagePlus size={14} /> New SKU
              </button>
            ) : null}
            <button type="button" className="forge-btn-secondary" onClick={() => setWhModalOpen(true)}>
              <Warehouse size={14} /> New Warehouse
            </button>
            {selectedWarehouseId && products.length > 0 ? (
              <>
                <button
                  type="button"
                  className="forge-btn-primary"
                  onClick={() => openCountForProduct(products[0].id)}
                >
                  <ClipboardCheck size={14} /> Stock Count / Receive
                </button>
                <button
                  type="button"
                  className="forge-btn-secondary"
                  onClick={() => openIssueForProduct(stockRows[0]?.productId ?? products[0].id)}
                >
                  <MinusCircle size={14} /> Issue Stock
                </button>
                {warehouses.length > 1 ? (
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    onClick={() => {
                      const other = warehouses.find((w) => w.id !== selectedWarehouseId);
                      setTransferDestWhId(other?.id ?? '');
                      setTransferProductId(stockRows[0]?.productId ?? products[0].id);
                      setTransferModalOpen(true);
                    }}
                  >
                    <ArrowLeftRight size={14} /> Transfer
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {errorText ? <ErrorState message={errorText} onRetry={() => void loadBase()} /> : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
        <KpiCard label="Catalog SKUs" value={String(products.length)} subtext="Organization-wide supplements & gear" badge={<Boxes size={16} />} />
        <KpiCard label="Branch Warehouses" value={String(warehouses.length)} subtext="Active stock storage nodes" badge={<Warehouse size={16} />} />
        <KpiCard label="Selected Warehouse Value" value={formatInrMinor(String(totalValuationMinor))} subtext="Moving-Average PostgreSQL valuation" />
        <KpiCard label="Low / Reorder SKUs" value={String(lowStockCount)} subtext="SKUs at or below 2.00 units" />
      </div>

      {loading ? (
        <div className="forge-card" style={{ padding: 24, fontSize: 13, color: 'var(--forge-ink-muted)' }}>
          Loading inventory SKUs and branch warehouses...
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 16 }}>
          <div className="forge-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>On-Hand Stock Balances</h3>
              <StatusBadge status={selectedWarehouseId ? 'ACTIVE' : 'SETUP'} label={selectedWarehouseId ? 'Live Ledger' : 'Create Warehouse'} />
            </div>

            {!selectedWarehouseId ? (
              <EmptyState
                title="No Warehouse Selected"
                description="Create a branch warehouse to track supplement, merch, and front-desk stock quantities."
              />
            ) : stockRows.length === 0 ? (
              <EmptyState
                title="Warehouse Empty"
                description="Use Stock Count / Receive to record initial physical inventory and unit cost valuation."
              />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="forge-table" style={{ width: '100%', fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th align="left">SKU</th>
                      <th align="left">Item</th>
                      <th align="right">On Hand</th>
                      <th align="right">Total Value</th>
                      {canWrite ? <th align="right">Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {stockRows.map((row) => (
                      <tr key={row.id}>
                        <td style={{ fontWeight: 800 }}>{row.product.sku}</td>
                        <td>{row.product.name}</td>
                        <td align="right">{formatMilli(row.quantityMilli)} {row.product.unit}</td>
                        <td align="right">{formatInrMinor(row.stockValueMinor)}</td>
                        {canWrite ? (
                          <td align="right" style={{ whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              className="forge-btn-secondary"
                              style={{ padding: '3px 7px', fontSize: 10, marginRight: 4 }}
                              onClick={() => openCountForProduct(row.productId)}
                            >
                              Count
                            </button>
                            <button
                              type="button"
                              className="forge-btn-secondary"
                              style={{ padding: '3px 7px', fontSize: 10 }}
                              onClick={() => openIssueForProduct(row.productId)}
                            >
                              Issue
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ marginTop: 18, borderTop: '1px solid var(--forge-border)', paddingTop: 14 }}>
              <h4 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 800 }}>Recent Stock Movements</h4>
              {movements.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>No stock movements recorded yet for this warehouse.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {movements.slice(-8).reverse().map((m) => {
                    const p = productLookup.get(m.productId);
                    const deltaNum = Number(m.quantityDeltaMilli);
                    return (
                      <div key={m.id} style={{ padding: '8px 10px', borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                        <div>
                          <strong>{p?.sku ?? m.productId.slice(-6)}</strong> · {m.kind}
                          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{m.postingDate.slice(0, 10)}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <span style={{ fontWeight: 800, color: deltaNum >= 0 ? 'var(--forge-emerald-ink)' : 'var(--forge-accent-glow)' }}>
                            {deltaNum >= 0 ? `+${formatMilli(m.quantityDeltaMilli)}` : formatMilli(m.quantityDeltaMilli)} {p?.unit ?? ''}
                          </span>
                          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{formatInrMinor(m.valuationDeltaMinor)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="forge-card" style={{ padding: 18 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800 }}>Organization Product Catalog</h3>
            {products.length === 0 ? (
              <EmptyState title="No Catalog SKUs" description="Create your first supplement, apparel, or locker SKU." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {products.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      padding: 10,
                      borderRadius: 12,
                      border: '1px solid var(--forge-border)',
                      backgroundColor: 'var(--forge-surface-muted)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>{p.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>SKU: {p.sku} · Unit: {p.unit}</div>
                    </div>
                    {canWrite && selectedWarehouseId ? (
                      <button
                        type="button"
                        className="forge-btn-secondary"
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        onClick={() => openCountForProduct(p.id)}
                      >
                        Count / Add
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={productModalOpen} title="Create Product SKU" onClose={() => setProductModalOpen(false)}>
        <form onSubmit={handleCreateProduct} style={{ display: 'grid', gap: 10 }}>
          <input className="forge-input" placeholder="SKU (e.g. WHEY_ISO_2KG)" value={sku} onChange={(e) => setSku(e.target.value)} required />
          <input className="forge-input" placeholder="Product Name (e.g. Isolate Whey 2kg)" value={prodName} onChange={(e) => setProdName(e.target.value)} required />
          <input className="forge-input" placeholder="Unit (e.g. TUB, BOTTLE, UNIT)" value={prodUnit} onChange={(e) => setProdUnit(e.target.value)} required />
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Create SKU'}</button>
        </form>
      </Modal>

      <Modal open={whModalOpen} title="Create Branch Warehouse" onClose={() => setWhModalOpen(false)}>
        <form onSubmit={handleCreateWarehouse} style={{ display: 'grid', gap: 10 }}>
          <input className="forge-input" placeholder="Code (e.g. FRONT_DESK)" value={whCode} onChange={(e) => setWhCode(e.target.value)} required />
          <input className="forge-input" placeholder="Warehouse Name (e.g. Reception Fuel Bar)" value={whName} onChange={(e) => setWhName(e.target.value)} required />
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Create Warehouse'}</button>
        </form>
      </Modal>

      <Modal open={countModalOpen} title="Cycle Stock Count & Valuation" onClose={() => { setModalError(null); setCountModalOpen(false); }}>
        <form onSubmit={handlePostCount} style={{ display: 'grid', gap: 10 }}>
          {modalError ? (
            <div style={{ padding: 10, borderRadius: 10, border: '1px solid var(--forge-danger)', backgroundColor: 'rgba(198, 40, 40, 0.14)', color: 'var(--forge-danger)', fontSize: 12, lineHeight: 1.45 }}>
              <div><strong>Posting blocked:</strong> {modalError}</div>
              {modalError.toLowerCase().includes('fiscalperiod') ? (
                <Link href="/owner/accounting" style={{ display: 'inline-block', marginTop: 6, color: '#ffffff', textDecoration: 'underline', fontWeight: 700 }}>
                  Configure Fiscal Period in Accounting →
                </Link>
              ) : null}
            </div>
          ) : null}
          <select className="forge-select" value={countProductId} onChange={(e) => openCountForProduct(e.target.value)}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
            ))}
          </select>
          <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
            Recorded On-Hand: <strong>{formatMilli(countExpectedMilli)}</strong> units
          </div>
          <input className="forge-input" type="number" step="0.001" min="0" placeholder="Counted Units" value={countedQtyUnits} onChange={(e) => setCountedQtyUnits(e.target.value)} required />
          {countNeedsUnitCost ? (
            <input className="forge-input" type="number" step="0.01" min="0" placeholder="Opening Unit Cost (INR)" value={countUnitCostInr} onChange={(e) => setCountUnitCostInr(e.target.value)} required />
          ) : null}
          <input className="forge-input" placeholder="Audit Reason" value={countReason} onChange={(e) => setCountReason(e.target.value)} required />
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Posting...' : 'Post Stock Count'}</button>
        </form>
      </Modal>

      <Modal open={issueModalOpen} title="Issue Stock from Warehouse" onClose={() => { setModalError(null); setIssueModalOpen(false); }}>
        <form onSubmit={handlePostIssue} style={{ display: 'grid', gap: 10 }}>
          {modalError ? (
            <div style={{ padding: 10, borderRadius: 10, border: '1px solid var(--forge-danger)', backgroundColor: 'rgba(198, 40, 40, 0.14)', color: 'var(--forge-danger)', fontSize: 12 }}>
              <strong>Issue blocked:</strong> {modalError}
            </div>
          ) : null}
          <select className="forge-select" value={issueProductId} onChange={(e) => setIssueProductId(e.target.value)}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
            ))}
          </select>
          <input className="forge-input" type="number" step="0.001" min="0.001" placeholder="Quantity to Issue" value={issueQtyUnits} onChange={(e) => setIssueQtyUnits(e.target.value)} required />
          <input className="forge-input" placeholder="Issue Reason" value={issueReason} onChange={(e) => setIssueReason(e.target.value)} required />
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Posting...' : 'Issue Stock'}</button>
        </form>
      </Modal>

      <Modal open={transferModalOpen} title="Inter-Warehouse Stock Transfer" onClose={() => setTransferModalOpen(false)}>
        <form onSubmit={handlePostTransfer} style={{ display: 'grid', gap: 10 }}>
          <select className="forge-select" value={transferDestWhId} onChange={(e) => setTransferDestWhId(e.target.value)} required>
            {warehouses.filter((w) => w.id !== selectedWarehouseId).map((w) => (
              <option key={w.id} value={w.id}>To: {w.code} — {w.name}</option>
            ))}
          </select>
          <select className="forge-select" value={transferProductId} onChange={(e) => setTransferProductId(e.target.value)}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
            ))}
          </select>
          <input className="forge-input" type="number" step="0.001" min="0.001" placeholder="Quantity" value={transferQtyUnits} onChange={(e) => setTransferQtyUnits(e.target.value)} required />
          <input className="forge-input" placeholder="Transfer Note" value={transferNote} onChange={(e) => setTransferNote(e.target.value)} />
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Transferring...' : 'Confirm Transfer'}</button>
        </form>
      </Modal>
    </OwnerShell>
  );
}
