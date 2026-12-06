'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, ClipboardList, FileText, PackageCheck, Plus, RefreshCw, X } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, EmptyState, ErrorState, KpiCard, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import { financeApi } from '@/lib/finance-api';
import {
  GoodsReceiptDto,
  inventoryOpsApi,
  InventoryProductDto,
  InventoryWarehouseDto,
  PurchaseBillDto,
  PurchaseRequestDto,
} from '@/lib/inventory-ops-api';
import { formatMinorUnits } from '@/lib/money';

type Tab = 'REQUESTS' | 'SUPPLIERS';

export default function PurchasingPage() {
  const { authenticated, activeOrgId, activeBranchId, activeWorkspace, hasPermission, pushToast } = useOwnerApp();
  const [branchId, setBranchId] = useState('');
  const [tab, setTab] = useState<Tab>('REQUESTS');
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [requests, setRequests] = useState<PurchaseRequestDto[]>([]);
  const [products, setProducts] = useState<InventoryProductDto[]>([]);
  const [warehouses, setWarehouses] = useState<InventoryWarehouseDto[]>([]);
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string; category: string; phone: string | null; email: string | null }>>([]);

  // New PR form
  const [prProductId, setPrProductId] = useState('');
  const [prQty, setPrQty] = useState('10');
  const [prNotes, setPrNotes] = useState('');

  // Issue PO modal/inline state per PR
  const [poForPrId, setPoForPrId] = useState<string | null>(null);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poUnitRupees, setPoUnitRupees] = useState('1200');

  // GRN & Bill viewer per ordered PR
  const [activeOrderPr, setActiveOrderPr] = useState<PurchaseRequestDto | null>(null);
  const [receipts, setReceipts] = useState<GoodsReceiptDto[]>([]);
  const [bills, setBills] = useState<PurchaseBillDto[]>([]);
  const [grnWarehouseId, setGrnWarehouseId] = useState('');
  const [billInvNo, setBillInvNo] = useState('');

  // Supplier form
  const [supName, setSupName] = useState('');
  const [supCat, setSupCat] = useState('SUPPLEMENTS');
  const [supPhone, setSupPhone] = useState('');

  const currency = activeWorkspace?.organization.baseCurrency ?? 'INR';

  useEffect(() => {
    const branches = activeWorkspace?.branches ?? [];
    if (activeBranchId) {
      setBranchId(activeBranchId);
    } else if (!branchId && branches.length > 0) {
      setBranchId(branches[0].id);
    }
  }, [activeBranchId, activeWorkspace, branchId]);

  const loadData = useCallback(async () => {
    if (!authenticated || !activeOrgId || !branchId || !hasPermission('PURCHASING_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const [prRes, prodRes, whRes, supRes] = await Promise.all([
        inventoryOpsApi.listPurchaseRequests(activeOrgId, branchId),
        inventoryOpsApi.listProducts(activeOrgId),
        inventoryOpsApi.listWarehouses(activeOrgId, branchId),
        financeApi.listSuppliers(activeOrgId).catch(() => []),
      ]);
      setRequests(prRes.items);
      setProducts(prodRes.items);
      setWarehouses(whRes.items);
      setSuppliers(supRes);
      if (!prProductId && prodRes.items.length > 0) setPrProductId(prodRes.items[0].id);
      if (!poSupplierId && supRes.length > 0) setPoSupplierId(supRes[0].id);
      if (!grnWarehouseId && whRes.items.length > 0) setGrnWarehouseId(whRes.items[0].id);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Unable to load Purchasing workspace.');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, authenticated, branchId, grnWarehouseId, hasPermission, poSupplierId, prProductId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadOrderDocs = async (pr: PurchaseRequestDto) => {
    setActiveOrderPr(pr);
    if (!activeOrgId || !branchId || !pr.order) return;
    try {
      const [rec, bil] = await Promise.all([
        inventoryOpsApi.listOrderReceipts(activeOrgId, branchId, pr.order.id),
        inventoryOpsApi.listOrderBills(activeOrgId, branchId, pr.order.id).catch(() => ({ items: [], nextCursor: null })),
      ]);
      setReceipts(rec.items);
      setBills(bil.items);
    } catch {
      setReceipts([]);
      setBills([]);
    }
  };

  const handleSubmitPr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !branchId || !prProductId) return;
    const qtyMilli = Math.round(Number(prQty) * 1000);
    if (!qtyMilli || qtyMilli < 1) return;
    try {
      await inventoryOpsApi.submitPurchaseRequest(activeOrgId, branchId, {
        idempotencyKey: `pr_${Date.now()}`,
        notes: prNotes.trim() || undefined,
        lines: [{ productId: prProductId, quantityMilli: qtyMilli }],
      });
      pushToast('Purchase Request submitted', 'success');
      setPrNotes('');
      void loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Submit PR failed', 'error');
    }
  };

  const handleDecide = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    if (!activeOrgId || !branchId) return;
    try {
      await inventoryOpsApi.decidePurchaseRequest(activeOrgId, branchId, id, { status });
      pushToast(`Purchase Request ${status}`, 'success');
      void loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Decision failed', 'error');
    }
  };

  const handleIssuePo = async (pr: PurchaseRequestDto) => {
    if (!activeOrgId || !branchId || !poSupplierId) return;
    const unitMinor = String(Math.round(Number(poUnitRupees) * 100));
    try {
      await inventoryOpsApi.issuePurchaseOrder(activeOrgId, branchId, pr.id, {
        supplierId: poSupplierId,
        lines: pr.lines.map((l) => ({ requestLineId: l.id, unitPriceMinor: unitMinor })),
      });
      pushToast('Purchase Order issued cleanly', 'success');
      setPoForPrId(null);
      void loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Issue PO failed', 'error');
    }
  };

  const handleReceiveGrn = async (pr: PurchaseRequestDto) => {
    if (!activeOrgId || !branchId || !pr.order || !grnWarehouseId) return;
    const today = new Date().toISOString().slice(0, 10);
    try {
      await inventoryOpsApi.createGoodsReceipt(activeOrgId, branchId, pr.order.id, {
        idempotencyKey: `grn_${Date.now()}`,
        warehouseId: grnWarehouseId,
        receivedDate: today,
        supplierDeliveryReference: `DC-${Date.now().toString().slice(-5)}`,
        lines: pr.order.lines.map((l) => ({ orderLineId: l.id, quantityMilli: l.quantityMilli })),
      });
      pushToast('Goods Receipt (GRN) posted to warehouse stock!', 'success');
      void loadOrderDocs(pr);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'GRN failed', 'error');
    }
  };

  const handlePostBill = async (pr: PurchaseRequestDto) => {
    if (!activeOrgId || !branchId || !pr.order || receipts.length === 0) return;
    const latestReceipt = receipts[0];
    const today = new Date().toISOString().slice(0, 10);
    let totalMinor = 0n;
    const lines = latestReceipt.lines.map((rl) => {
      const oLine = pr.order!.lines.find((ol) => ol.id === rl.orderLineId);
      const unitMinor = BigInt(oLine?.unitPriceMinor ?? '10000');
      const netMinor = (unitMinor * BigInt(rl.quantityMilli)) / 1000n;
      totalMinor += netMinor;
      return {
        receiptLineId: rl.id,
        quantityMilli: rl.quantityMilli,
        unitPriceMinor: unitMinor.toString(),
        netMinor: netMinor.toString(),
      };
    });
    try {
      await inventoryOpsApi.createPurchaseBill(activeOrgId, branchId, pr.order.id, {
        idempotencyKey: `bill_${Date.now()}`,
        supplierInvoiceNumber: billInvNo.trim() || `VINV-${Date.now().toString().slice(-5)}`,
        invoiceDate: today,
        dueDate: today,
        postingDate: today,
        totalMinor: totalMinor.toString(),
        lines,
      });
      pushToast('Vendor Purchase Bill posted to AP & GL!', 'success');
      setBillInvNo('');
      void loadOrderDocs(pr);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Posting bill failed', 'error');
    }
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !supName.trim()) return;
    try {
      await financeApi.createSupplier(activeOrgId, {
        name: supName.trim(),
        category: supCat,
        phone: supPhone.trim() || undefined,
      });
      pushToast('Vendor supplier added', 'success');
      setSupName('');
      setSupPhone('');
      void loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to create supplier', 'error');
    }
  };

  return (
    <OwnerShell title="Purchasing & Procurement" breadcrumbLabel="Purchasing">
      {!hasPermission('PURCHASING_READ') ? (
        <DeniedState
          title="Purchasing Restricted"
          description="Your role does not hold PURCHASING_READ permissions."
        />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadData} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="forge-card" style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>Suppliers, PR → PO → GRN → Vendor Bills</div>
              <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                Three-way procurement lifecycle synchronized with branch Inventory Warehouses &amp; Accounts Payable.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select className="forge-select" value={branchId} onChange={(e) => setBranchId(e.target.value)} style={{ width: 'auto' }}>
                {(activeWorkspace?.branches ?? []).map((b) => (
                  <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
                ))}
              </select>
              <button type="button" className={tab === 'REQUESTS' ? 'forge-btn-primary' : 'forge-btn-secondary'} onClick={() => setTab('REQUESTS')}>
                Purchase Lifecycle ({requests.length})
              </button>
              <button type="button" className={tab === 'SUPPLIERS' ? 'forge-btn-primary' : 'forge-btn-secondary'} onClick={() => setTab('SUPPLIERS')}>
                Vendors ({suppliers.length})
              </button>
              <button type="button" className="forge-btn-secondary" onClick={loadData}>
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
            <KpiCard label="Purchase Requests" value={String(requests.length)} subtext={`${requests.filter((r) => r.status === 'SUBMITTED').length} awaiting approval`} />
            <KpiCard label="Issued Orders" value={String(requests.filter((r) => Boolean(r.order)).length)} subtext="Active Purchase Orders" />
            <KpiCard label="Registered Vendors" value={String(suppliers.length)} subtext="Approved branch suppliers" />
            <KpiCard label="Catalog SKUs" value={String(products.length)} subtext={`${warehouses.length} branch warehouse(s)`} />
          </div>

          {tab === 'SUPPLIERS' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
              <form onSubmit={handleAddSupplier} className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Add Vendor Supplier</h2>
                <input type="text" className="forge-input" placeholder="Supplier / Distributor Name" value={supName} onChange={(e) => setSupName(e.target.value)} required />
                <select className="forge-select" value={supCat} onChange={(e) => setSupCat(e.target.value)}>
                  <option value="SUPPLEMENTS">Supplements &amp; Nutrition</option>
                  <option value="EQUIPMENT">Equipment &amp; Spares</option>
                  <option value="OPERATIONS">Facility &amp; Cleaning</option>
                  <option value="MERCHANDISE">Apparel &amp; Merch</option>
                </select>
                <input type="text" className="forge-input" placeholder="Contact Phone" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} />
                <button type="submit" className="forge-btn-primary">
                  <Plus size={14} /> Save Supplier
                </button>
              </form>

              <div className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Active Vendors</h2>
                {suppliers.length === 0 ? (
                  <EmptyState title="No Suppliers Yet" description="Add your first vendor on the left to issue Purchase Orders." />
                ) : (
                  suppliers.map((s) => (
                    <div key={s.id} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--forge-border)', backgroundColor: 'var(--forge-surface-muted)' }}>
                      <div style={{ fontSize: 13, fontWeight: 800 }}>{s.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{s.category} · {s.phone ?? 'No phone'}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {hasPermission('PURCHASING_WRITE') && products.length > 0 ? (
                <form onSubmit={handleSubmitPr} className="forge-card" style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, alignItems: 'end' }}>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>
                    Catalog SKU
                    <select className="forge-select" style={{ marginTop: 4 }} value={prProductId} onChange={(e) => setPrProductId(e.target.value)}>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>{p.sku} — {p.name} ({p.unit})</option>
                      ))}
                    </select>
                  </label>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>
                    Quantity
                    <input type="number" min="1" className="forge-input" style={{ marginTop: 4 }} value={prQty} onChange={(e) => setPrQty(e.target.value)} required />
                  </label>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>
                    Notes
                    <input type="text" className="forge-input" style={{ marginTop: 4 }} placeholder="Restock reason..." value={prNotes} onChange={(e) => setPrNotes(e.target.value)} />
                  </label>
                  <button type="submit" className="forge-btn-primary" style={{ whiteSpace: 'nowrap' }}>
                    <ClipboardList size={14} /> Submit PR
                  </button>
                </form>
              ) : null}

              <div className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Purchase Requests &amp; Orders</h2>
                {loading ? (
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>Loading procurement records...</div>
                ) : requests.length === 0 ? (
                  <EmptyState title="No Purchase Requests" description="Submit a Purchase Request above or create SKUs in Inventory first." />
                ) : (
                  requests.map((pr) => (
                    <div key={pr.id} style={{ padding: 12, borderRadius: 12, border: '1px solid var(--forge-border)', backgroundColor: 'var(--forge-surface-muted)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 800 }}>
                            {pr.lines.map((l) => `${l.productName} × ${l.quantityMilli / 1000} ${l.unit}`).join(', ')}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                            {pr.notes || 'Standard restock'} · {new Date(pr.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          <StatusBadge status={pr.status === 'REJECTED' ? 'DENIED' : pr.status === 'ORDERED' ? 'ACTIVE' : 'SETUP'} label={pr.status} />
                          {pr.status === 'SUBMITTED' && hasPermission('PURCHASING_APPROVE') ? (
                            <>
                              <button type="button" className="forge-btn-primary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => void handleDecide(pr.id, 'APPROVED')}>
                                <Check size={12} /> Approve
                              </button>
                              <button type="button" className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => void handleDecide(pr.id, 'REJECTED')}>
                                <X size={12} /> Reject
                              </button>
                            </>
                          ) : null}
                          {pr.status === 'APPROVED' && hasPermission('PURCHASING_WRITE') ? (
                            <button type="button" className="forge-btn-primary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => setPoForPrId(poForPrId === pr.id ? null : pr.id)}>
                              Issue Purchase Order
                            </button>
                          ) : null}
                          {pr.order ? (
                            <button type="button" className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => void loadOrderDocs(pr)}>
                              <PackageCheck size={12} /> GRN &amp; Bills ({formatMinorUnits(pr.order.totalMinor, '0.00', currency)})
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {poForPrId === pr.id ? (
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 8, borderTop: '1px solid var(--forge-border)' }}>
                          <select className="forge-select" value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)} style={{ width: 'auto' }}>
                            {suppliers.map((s) => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                          </select>
                          <input type="number" min="1" className="forge-input" style={{ width: 140 }} placeholder="Unit Price" value={poUnitRupees} onChange={(e) => setPoUnitRupees(e.target.value)} />
                          <button type="button" className="forge-btn-primary" onClick={() => void handleIssuePo(pr)}>
                            Confirm PO
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>

              {activeOrderPr?.order ? (
                <div className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>
                      Order Fulfilment: {activeOrderPr.lines.map((l) => l.productName).join(', ')}
                    </h2>
                    <button type="button" className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => setActiveOrderPr(null)}>
                      Close
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <select className="forge-select" value={grnWarehouseId} onChange={(e) => setGrnWarehouseId(e.target.value)} style={{ width: 'auto' }}>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                      ))}
                    </select>
                    <button type="button" className="forge-btn-primary" onClick={() => void handleReceiveGrn(activeOrderPr)}>
                      <PackageCheck size={14} /> Receive Goods (GRN)
                    </button>
                    {receipts.length > 0 ? (
                      <>
                        <input type="text" className="forge-input" style={{ width: 180 }} placeholder="Vendor Invoice #" value={billInvNo} onChange={(e) => setBillInvNo(e.target.value)} />
                        <button type="button" className="forge-btn-secondary" onClick={() => void handlePostBill(activeOrderPr)}>
                          <FileText size={14} /> Post Vendor Bill ({bills.length} posted)
                        </button>
                      </>
                    ) : null}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                    Receipts recorded: <strong>{receipts.length}</strong> · Vendor bills posted: <strong>{bills.length}</strong>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </OwnerShell>
  );
}
