# FORGE FITNESS Owner OS — Financial Document PDF Generation

## 1. Real Binary `%PDF-1.4` Generation (`pdf-generator.util.ts`)

Both invoice PDFs (`GET /finance/invoices/:invoiceId/pdf`) and official payment receipt PDFs (`GET /finance/payments/:paymentId/receipt.pdf`) generate deterministic, self-contained binary `%PDF-1.4` documents (`Content-Type: application/pdf`, `Content-Disposition: attachment; filename="..."`):
- Multi-section layout rendered with Helvetica/Helvetica-Bold PDF content streams, clean bounding boxes, tabular alignment, and legal entity tax registration header (GSTIN/PAN when configured).
- **Invoice PDF:** Renders `invoiceNumber ?? draftNumber`, customer billing info, branch, issue/due date, status, line-item table, subtotal, CGST/SGST/IGST breakdown, grand total, paid/outstanding summary, and optional UPI remittance instructions.
- **Receipt PDF:** Renders official `receiptNumber` (`RCP-xxxxxx`), payment date, method, transaction reference/UTR, allocated invoices, unallocated advance balance (`2120`), and verification status.

## 2. Automated Verification

Both `owner-phase3-finance.e2e-spec.ts` (API binary buffer check asserting `%PDF-` magic header + voucher/invoice strings) and Chrome Playwright desktop verification (`page.waitForEvent('download')` asserting `%PDF-`) verify real binary generation end-to-end.
