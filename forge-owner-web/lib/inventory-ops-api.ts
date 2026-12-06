'use client';

import { bffRequest } from './api';

export interface InventoryProductDto {
  id: string;
  organizationId: string;
  sku: string;
  name: string;
  unit: string;
  createdAt: string;
}

export interface InventoryWarehouseDto {
  id: string;
  organizationId: string;
  branchId: string;
  code: string;
  name: string;
  createdAt: string;
}

export interface WarehouseStockRowDto {
  id: string;
  warehouseId: string;
  productId: string;
  quantityMilli: string;
  stockValueMinor: string;
  product: { sku: string; name: string; unit: string };
}

export interface StockMovementDto {
  id: string;
  warehouseId: string;
  productId: string;
  kind: string;
  quantityDeltaMilli: string;
  valuationDeltaMinor: string;
  postingDate: string;
  createdAt: string;
}

export interface EquipmentAssetDto {
  id: string;
  branchId: string;
  organizationId: string;
  name: string;
  assetTag: string;
  status: string;
  serialNumber: string | null;
  createdAt: string;
}

export interface EquipmentMaintenanceDto {
  id: string;
  equipmentId: string;
  title: string;
  detail: string | null;
  serviceDate: string;
  nextServiceDate: string | null;
  resultingStatus: 'ACTIVE' | 'OUT_OF_SERVICE';
  createdAt: string;
}

export interface EquipmentFinancialsDto {
  id: string;
  status: string;
  capitalizedOn: string | null;
  disposedOn: string | null;
  acquisitionMinor: string | null;
  residualMinor: string | null;
  usefulLifeMonths: number | null;
  depreciatedMonths: number;
  accumulatedMinor: string;
  carryingMinor: string;
  postings: Array<{
    id: string;
    kind: string;
    postingDate: string;
    amountMinor: string;
    journalId: string | null;
  }>;
}

export const inventoryOpsApi = {
  listProducts(orgId: string, after?: string) {
    const qs = after ? `?after=${encodeURIComponent(after)}` : '';
    return bffRequest<{ items: InventoryProductDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/inventory/products${qs}`,
    );
  },

  createProduct(orgId: string, body: { sku: string; name: string; unit: string }) {
    return bffRequest<InventoryProductDto>(`/owner/organizations/${orgId}/inventory/products`, {
      method: 'POST',
      body,
    });
  },

  listWarehouses(orgId: string, branchId: string, after?: string) {
    const qs = after ? `?after=${encodeURIComponent(after)}` : '';
    return bffRequest<{ items: InventoryWarehouseDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/branches/${branchId}/inventory/warehouses${qs}`,
    );
  },

  createWarehouse(orgId: string, branchId: string, body: { code: string; name: string }) {
    return bffRequest<InventoryWarehouseDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/inventory/warehouses`,
      { method: 'POST', body },
    );
  },

  getWarehouseStock(orgId: string, branchId: string, warehouseId: string, after?: string) {
    const qs = after ? `?after=${encodeURIComponent(after)}` : '';
    return bffRequest<{ items: WarehouseStockRowDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/branches/${branchId}/inventory/warehouses/${warehouseId}/stock${qs}`,
    );
  },

  listWarehouseMovements(orgId: string, branchId: string, warehouseId: string, after?: string) {
    const qs = after ? `?after=${encodeURIComponent(after)}` : '';
    return bffRequest<{ items: StockMovementDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/branches/${branchId}/inventory/warehouses/${warehouseId}/movements${qs}`,
    );
  },

  postStockCount(
    orgId: string,
    branchId: string,
    warehouseId: string,
    body: {
      idempotencyKey: string;
      postingDate: string;
      reason: string;
      lines: Array<{
        productId: string;
        expectedQuantityMilli: string;
        countedQuantityMilli: string;
        unitCostMinor?: string;
      }>;
    },
  ) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/branches/${branchId}/inventory/warehouses/${warehouseId}/counts`,
      { method: 'POST', body },
    );
  },

  postStockIssue(
    orgId: string,
    branchId: string,
    warehouseId: string,
    body: {
      idempotencyKey: string;
      postingDate: string;
      reason: string;
      lines: Array<{ productId: string; quantityMilli: number }>;
    },
  ) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/branches/${branchId}/inventory/warehouses/${warehouseId}/issues`,
      { method: 'POST', body },
    );
  },

  postStockTransfer(
    orgId: string,
    branchId: string,
    warehouseId: string,
    body: {
      idempotencyKey: string;
      destinationWarehouseId: string;
      postingDate: string;
      note?: string;
      lines: Array<{ productId: string; quantityMilli: number }>;
    },
  ) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/branches/${branchId}/inventory/warehouses/${warehouseId}/transfers`,
      { method: 'POST', body },
    );
  },

  listEquipment(orgId: string, branchId: string, after?: string) {
    const qs = after ? `?after=${encodeURIComponent(after)}` : '';
    return bffRequest<{ items: EquipmentAssetDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/branches/${branchId}/equipment${qs}`,
    );
  },

  registerEquipment(
    orgId: string,
    branchId: string,
    body: { assetTag: string; name: string; serialNumber?: string },
  ) {
    return bffRequest<EquipmentAssetDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/equipment`,
      { method: 'POST', body },
    );
  },

  listEquipmentMaintenance(orgId: string, branchId: string, equipmentId: string) {
    return bffRequest<{ items: EquipmentMaintenanceDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/branches/${branchId}/equipment/${equipmentId}/maintenance`,
    );
  },

  recordEquipmentMaintenance(
    orgId: string,
    branchId: string,
    equipmentId: string,
    body: {
      idempotencyKey: string;
      date: string;
      title: string;
      detail?: string;
      nextServiceDate?: string;
      resultingStatus: 'ACTIVE' | 'OUT_OF_SERVICE';
    },
  ) {
    return bffRequest<EquipmentMaintenanceDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/equipment/${equipmentId}/maintenance`,
      { method: 'POST', body },
    );
  },

  getEquipmentFinancials(orgId: string, branchId: string, equipmentId: string) {
    return bffRequest<EquipmentFinancialsDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/equipment/${equipmentId}/financials`,
    );
  },

  // Phase 4 Purchasing Workflow
  listPurchaseRequests(orgId: string, branchId: string, status?: string) {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return bffRequest<{ items: PurchaseRequestDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/branches/${branchId}/purchasing/requests${qs}`,
    );
  },

  submitPurchaseRequest(
    orgId: string,
    branchId: string,
    body: {
      idempotencyKey: string;
      notes?: string;
      lines: Array<{ productId: string; quantityMilli: number }>;
    },
  ) {
    return bffRequest<PurchaseRequestDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/purchasing/requests`,
      { method: 'POST', body },
    );
  },

  decidePurchaseRequest(
    orgId: string,
    branchId: string,
    requestId: string,
    body: { status: 'APPROVED' | 'REJECTED'; reason?: string },
  ) {
    return bffRequest<PurchaseRequestDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/purchasing/requests/${requestId}/decision`,
      { method: 'POST', body },
    );
  },

  issuePurchaseOrder(
    orgId: string,
    branchId: string,
    requestId: string,
    body: {
      supplierId: string;
      lines: Array<{ requestLineId: string; unitPriceMinor: string }>;
    },
  ) {
    return bffRequest<PurchaseRequestDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/purchasing/requests/${requestId}/order`,
      { method: 'POST', body },
    );
  },

  listOrderReceipts(orgId: string, branchId: string, orderId: string) {
    return bffRequest<{ items: GoodsReceiptDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/branches/${branchId}/purchasing/orders/${orderId}/receipts`,
    );
  },

  createGoodsReceipt(
    orgId: string,
    branchId: string,
    orderId: string,
    body: {
      idempotencyKey: string;
      warehouseId: string;
      receivedDate: string;
      supplierDeliveryReference?: string;
      lines: Array<{ orderLineId: string; quantityMilli: number }>;
    },
  ) {
    return bffRequest<GoodsReceiptDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/purchasing/orders/${orderId}/receipts`,
      { method: 'POST', body },
    );
  },

  listOrderBills(orgId: string, branchId: string, orderId: string) {
    return bffRequest<{ items: PurchaseBillDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/branches/${branchId}/purchasing/orders/${orderId}/bills`,
    );
  },

  createPurchaseBill(
    orgId: string,
    branchId: string,
    orderId: string,
    body: {
      idempotencyKey: string;
      supplierInvoiceNumber: string;
      invoiceDate: string;
      dueDate: string;
      postingDate: string;
      totalMinor: string;
      lines: Array<{
        receiptLineId: string;
        quantityMilli: number;
        unitPriceMinor: string;
        netMinor: string;
      }>;
    },
  ) {
    return bffRequest<PurchaseBillDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/purchasing/orders/${orderId}/bills`,
      { method: 'POST', body },
    );
  },
};

export interface PurchaseRequestDto {
  id: string;
  organizationId: string;
  branchId: string;
  status: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'ORDERED';
  notes: string | null;
  createdAt: string;
  lines: Array<{
    id: string;
    productId: string;
    sku: string;
    productName: string;
    unit: string;
    quantityMilli: number;
  }>;
  order: {
    id: string;
    supplierId: string;
    status: string;
    totalMinor: string;
    createdAt: string;
    lines: Array<{
      id: string;
      requestLineId: string;
      productId: string;
      quantityMilli: number;
      unitPriceMinor: string;
      lineTotalMinor: string;
    }>;
  } | null;
}

export interface GoodsReceiptDto {
  id: string;
  receivedDate: string;
  supplierDeliveryReference: string | null;
  lines: Array<{
    id: string;
    orderLineId: string;
    productId: string;
    quantityMilli: number;
  }>;
}

export interface PurchaseBillDto {
  id: string;
  supplierInvoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  totalMinor: string;
  status: string;
}
