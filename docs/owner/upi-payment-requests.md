# FORGE FITNESS Owner OS — UPI Payment Request Generation

## 1. Standard NPCI `upi://pay` URI & ISO 18004 QR Matrix

`POST /finance/invoices/:invoiceId/upi-qr` (`BILLING_READ`) constructs a live NPCI UPI intent URI against the legal entity's configured `BankAccountProfile.upiId` (or optional override) for the invoice's remaining `outstandingPaise` (or explicit requested partial amount `<= outstandingPaise`):

`upi://pay?pa=<merchantVpa>&pn=<payeeName>&am=<decimalAmount>&cu=INR&tr=<invoiceNumber>&tn=<note>`

`qr-svg.util.ts` encodes the URI using byte-mode deterministic **ISO/IEC 18004 QR Code** matrix generation with Reed-Solomon error correction (Level M), returning both `qrSvg` (for Desktop web rendering) and `qrModules: number[][]` (rendered natively via `QrMatrixPainter` inside Flutter Pocket Owner).

## 2. Strict Non-Settlement Invariant

Generating a UPI QR prepares a **payment request only**:
- It posts **zero accounting entries**.
- It leaves `Invoice.outstandingPaise` and `Invoice.paymentStatus` (`UNPAID` / `PARTIALLY_PAID`) unchanged until an authorized staff member manually records/verifies receipt with UTR or gateway sandbox settlement confirmation (`PAYMENT_RECORD` + `PAYMENT_VERIFY`).
