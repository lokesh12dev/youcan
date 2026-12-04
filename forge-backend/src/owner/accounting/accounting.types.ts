import {
  AccountingDocType,
  AccountType,
  CashFlowCategory,
  NormalBalance,
  TaxMode,
} from '@prisma/client';
import { LosslessMoneyDto, MoneyHelper } from '../../common/money/money.helper';

export interface AccountGroupSeedDef {
  code: string;
  name: string;
  accountType: AccountType;
  normalBalance: NormalBalance;
  parentCode?: string;
  displayOrder: number;
}

export interface GymAccountSeedDef {
  code: string;
  name: string;
  groupCode: string;
  accountType: AccountType;
  subType: string;
  normalBalance: NormalBalance;
  cashFlowCategory: CashFlowCategory;
  isCashAccount?: boolean;
  isBankAccount?: boolean;
  isContra?: boolean;
  isSystem: boolean;
  allowManualPosting?: boolean;
  displayOrder: number;
  description: string;
}

export interface PostingRuleSeedDef {
  ruleCode: string;
  name: string;
  description: string;
  modulePhase: number;
  triggerEvent: string;
  debitAccountCode: string;
  creditAccountCode: string;
  taxAccountCodes?: string[];
}

export interface TaxCodeSeedDef {
  code: string;
  name: string;
  taxMode: TaxMode;
  rateBps: number;
  isIntraStateSplit: boolean;
  cgstRateBps: number;
  sgstRateBps: number;
  igstRateBps: number;
}

export const ACCOUNT_GROUP_TEMPLATES: AccountGroupSeedDef[] = [
  { code: '1000', name: 'Assets', accountType: 'ASSET', normalBalance: 'DEBIT', displayOrder: 10 },
  { code: '1001', name: 'Current & Liquid Assets', accountType: 'ASSET', normalBalance: 'DEBIT', parentCode: '1000', displayOrder: 11 },
  { code: '1300', name: 'Input Taxes & Prepayments', accountType: 'ASSET', normalBalance: 'DEBIT', parentCode: '1000', displayOrder: 12 },
  { code: '1500', name: 'Fixed & Long-Term Assets', accountType: 'ASSET', normalBalance: 'DEBIT', parentCode: '1000', displayOrder: 13 },

  { code: '2000', name: 'Liabilities', accountType: 'LIABILITY', normalBalance: 'CREDIT', displayOrder: 20 },
  { code: '2001', name: 'Payables & Customer Advances', accountType: 'LIABILITY', normalBalance: 'CREDIT', parentCode: '2000', displayOrder: 21 },
  { code: '2200', name: 'Statutory & Tax Liabilities', accountType: 'LIABILITY', normalBalance: 'CREDIT', parentCode: '2000', displayOrder: 22 },
  { code: '2300', name: 'Payroll & Expense Accruals', accountType: 'LIABILITY', normalBalance: 'CREDIT', parentCode: '2000', displayOrder: 23 },
  { code: '2500', name: 'Loans & Long-Term Debt', accountType: 'LIABILITY', normalBalance: 'CREDIT', parentCode: '2000', displayOrder: 24 },

  { code: '3000', name: 'Equity', accountType: 'EQUITY', normalBalance: 'CREDIT', displayOrder: 30 },
  { code: '4000', name: 'Income', accountType: 'INCOME', normalBalance: 'CREDIT', displayOrder: 40 },
  { code: '5000', name: 'Cost of Goods Sold & Direct Costs', accountType: 'COGS', normalBalance: 'DEBIT', displayOrder: 50 },
  { code: '6000', name: 'Operating Expenses', accountType: 'EXPENSE', normalBalance: 'DEBIT', displayOrder: 60 },
];

/**
 * Canonical 46-account Gym Chart of Accounts (zero code collisions).
 */
export const GYM_COA_TEMPLATES: GymAccountSeedDef[] = [
  // 1000 Assets
  { code: '1010', name: 'Cash in Hand', groupCode: '1001', accountType: 'ASSET', subType: 'CASH', normalBalance: 'DEBIT', cashFlowCategory: 'NONE', isCashAccount: true, isSystem: true, displayOrder: 1010, description: 'Front-desk physical cash drawer balance.' },
  { code: '1020', name: 'Operating Bank Account', groupCode: '1001', accountType: 'ASSET', subType: 'BANK', normalBalance: 'DEBIT', cashFlowCategory: 'NONE', isBankAccount: true, isSystem: true, displayOrder: 1020, description: 'Primary gym operating checking and UPI settlement bank account.' },
  { code: '1030', name: 'Payment Gateway Clearing Account', groupCode: '1001', accountType: 'ASSET', subType: 'CLEARING', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 1030, description: 'Captured Razorpay / card gateway receipts awaiting bank settlement.' },
  { code: '1040', name: 'Petty Cash', groupCode: '1001', accountType: 'ASSET', subType: 'CASH', normalBalance: 'DEBIT', cashFlowCategory: 'NONE', isCashAccount: true, isSystem: true, displayOrder: 1040, description: 'Branch petty cash float for minor floor outlays.' },
  { code: '1100', name: 'Accounts Receivable', groupCode: '1001', accountType: 'ASSET', subType: 'RECEIVABLE', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 1100, description: 'Unpaid member invoices and corporate plan receivables.' },
  { code: '1150', name: 'Staff Advances', groupCode: '1001', accountType: 'ASSET', subType: 'ADVANCE', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 1150, description: 'Recoverable salary and travel advances to gym staff.' },
  { code: '1200', name: 'Inventory', groupCode: '1001', accountType: 'ASSET', subType: 'INVENTORY', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 1200, description: 'Supplements, apparel, and cafe inventory at moving-average cost.' },
  { code: '1310', name: 'Prepaid Expenses', groupCode: '1300', accountType: 'ASSET', subType: 'PREPAID', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 1310, description: 'Advance lease rentals, annual SaaS subscriptions, and insurance.' },
  { code: '1320', name: 'Input CGST', groupCode: '1300', accountType: 'ASSET', subType: 'TAX_INPUT', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 1320, description: 'Input Tax Credit — Central GST on eligible vendor purchases.' },
  { code: '1330', name: 'Input SGST', groupCode: '1300', accountType: 'ASSET', subType: 'TAX_INPUT', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 1330, description: 'Input Tax Credit — State GST on eligible vendor purchases.' },
  { code: '1340', name: 'Input IGST', groupCode: '1300', accountType: 'ASSET', subType: 'TAX_INPUT', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 1340, description: 'Input Tax Credit — Integrated GST on interstate purchases.' },
  { code: '1400', name: 'Security Deposits Paid', groupCode: '1500', accountType: 'ASSET', subType: 'DEPOSIT', normalBalance: 'DEBIT', cashFlowCategory: 'INVESTING', isSystem: true, displayOrder: 1400, description: 'Refundable landlord and utility security deposits.' },
  { code: '1510', name: 'Gym Equipment', groupCode: '1500', accountType: 'ASSET', subType: 'FIXED_ASSET', normalBalance: 'DEBIT', cashFlowCategory: 'INVESTING', isSystem: true, displayOrder: 1510, description: 'Treadmills, power racks, cable stations, and free weights at cost.' },
  { code: '1519', name: 'Accumulated Depreciation — Equipment', groupCode: '1500', accountType: 'ASSET', subType: 'CONTRA_ASSET', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isContra: true, isSystem: true, displayOrder: 1519, description: 'Cumulative non-cash depreciation contra-asset for equipment.' },
  { code: '1520', name: 'Furniture & Fixtures', groupCode: '1500', accountType: 'ASSET', subType: 'FIXED_ASSET', normalBalance: 'DEBIT', cashFlowCategory: 'INVESTING', isSystem: true, displayOrder: 1520, description: 'Lockers, reception desk, benches, and lounge furnishings.' },
  { code: '1530', name: 'Computers & Electronics', groupCode: '1500', accountType: 'ASSET', subType: 'FIXED_ASSET', normalBalance: 'DEBIT', cashFlowCategory: 'INVESTING', isSystem: true, displayOrder: 1530, description: 'POS terminals, biometric turnstiles, tablets, and AV gear.' },
  { code: '1540', name: 'Leasehold Improvements', groupCode: '1500', accountType: 'ASSET', subType: 'FIXED_ASSET', normalBalance: 'DEBIT', cashFlowCategory: 'INVESTING', isSystem: true, displayOrder: 1540, description: 'Rubber flooring, mirrors, HVAC ducting, and interior fitouts.' },

  // 2000 Liabilities
  { code: '2010', name: 'Accounts Payable', groupCode: '2001', accountType: 'LIABILITY', subType: 'PAYABLE', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2010, description: 'Unpaid vendor bills and contractor invoices.' },
  { code: '2090', name: 'Goods Received Not Billed', groupCode: '2001', accountType: 'LIABILITY', subType: 'GRNI', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, allowManualPosting: false, displayOrder: 2090, description: 'Inventory receipts recorded before the supplier bill.' },
  { code: '2110', name: 'Unearned Membership Revenue', groupCode: '2001', accountType: 'LIABILITY', subType: 'DEFERRED_REVENUE', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2110, description: 'Prepaid multi-month membership liability awaiting monthly accrual recognition.' },
  { code: '2120', name: 'Customer Advances', groupCode: '2001', accountType: 'LIABILITY', subType: 'ADVANCE_LIABILITY', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2120, description: 'Booking deposits and unapplied member wallet balances before invoice.' },
  { code: '2130', name: 'Customer Security Deposits', groupCode: '2001', accountType: 'LIABILITY', subType: 'DEPOSIT_LIABILITY', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2130, description: 'Refundable locker key and access card security deposits from members.' },
  { code: '2210', name: 'Output CGST', groupCode: '2200', accountType: 'LIABILITY', subType: 'TAX_OUTPUT', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2210, description: 'Collected Central GST output liability (never Revenue).' },
  { code: '2220', name: 'Output SGST', groupCode: '2200', accountType: 'LIABILITY', subType: 'TAX_OUTPUT', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2220, description: 'Collected State GST output liability (never Revenue).' },
  { code: '2230', name: 'Output IGST', groupCode: '2200', accountType: 'LIABILITY', subType: 'TAX_OUTPUT', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2230, description: 'Collected Integrated GST output liability on interstate invoices.' },
  { code: '2240', name: 'TDS Payable', groupCode: '2200', accountType: 'LIABILITY', subType: 'STATUTORY', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2240, description: 'Withholding tax deducted from rent, professional fees, and salaries.' },
  { code: '2310', name: 'Salaries Payable', groupCode: '2300', accountType: 'LIABILITY', subType: 'PAYROLL', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2310, description: 'Accrued net staff salaries pending bank disbursement.' },
  { code: '2320', name: 'Trainer Commissions Payable', groupCode: '2300', accountType: 'LIABILITY', subType: 'PAYROLL', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2320, description: 'Accrued personal training commissions payable to trainers.' },
  { code: '2410', name: 'Accrued Expenses', groupCode: '2300', accountType: 'LIABILITY', subType: 'ACCRUAL', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 2410, description: 'Estimated incurred utility, rent, and maintenance expenses awaiting bills.' },
  { code: '2510', name: 'Equipment Loan Payable', groupCode: '2500', accountType: 'LIABILITY', subType: 'LOAN', normalBalance: 'CREDIT', cashFlowCategory: 'FINANCING', isSystem: true, displayOrder: 2510, description: 'Outstanding principal on gym equipment financing and term loans.' },

  // 3000 Equity
  { code: '3010', name: 'Owner Capital', groupCode: '3000', accountType: 'EQUITY', subType: 'CAPITAL', normalBalance: 'CREDIT', cashFlowCategory: 'FINANCING', isSystem: true, displayOrder: 3010, description: 'Founding owner equity share capital.' },
  { code: '3020', name: 'Owner Contributions', groupCode: '3000', accountType: 'EQUITY', subType: 'CONTRIBUTION', normalBalance: 'CREDIT', cashFlowCategory: 'FINANCING', isSystem: true, displayOrder: 3020, description: 'Subsequent paid-in capital injections by business owners.' },
  { code: '3030', name: 'Owner Drawings', groupCode: '3000', accountType: 'EQUITY', subType: 'DRAWINGS', normalBalance: 'DEBIT', cashFlowCategory: 'FINANCING', isContra: true, isSystem: true, displayOrder: 3030, description: 'Owner equity withdrawals (contra-equity; never Operating Expense).' },
  { code: '3100', name: 'Retained Earnings', groupCode: '3000', accountType: 'EQUITY', subType: 'RETAINED_EARNINGS', normalBalance: 'CREDIT', cashFlowCategory: 'NONE', isSystem: true, allowManualPosting: false, displayOrder: 3100, description: 'Cumulative closed fiscal-year net earnings transferred at year-end close.' },
  { code: '3900', name: 'Opening Balance Offset', groupCode: '3000', accountType: 'EQUITY', subType: 'OPENING_OFFSET', normalBalance: 'CREDIT', cashFlowCategory: 'NONE', isSystem: true, displayOrder: 3900, description: 'Temporary migration offset during initial opening balance onboarding.' },

  // 4000 Income
  { code: '4010', name: 'Membership Revenue', groupCode: '4000', accountType: 'INCOME', subType: 'OPERATING_REVENUE', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 4010, description: 'Earned recurring and monthly recognized gym membership revenue.' },
  { code: '4020', name: 'Personal Training Revenue', groupCode: '4000', accountType: 'INCOME', subType: 'OPERATING_REVENUE', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 4020, description: 'Earned personal training package and 1-on-1 coaching revenue.' },
  { code: '4030', name: 'Group Class Revenue', groupCode: '4000', accountType: 'INCOME', subType: 'OPERATING_REVENUE', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 4030, description: 'HIIT, yoga, strength camp, and spin studio class revenue.' },
  { code: '4040', name: 'Day Pass Revenue', groupCode: '4000', accountType: 'INCOME', subType: 'OPERATING_REVENUE', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 4040, description: 'Drop-in visitor passes and short trial access fees.' },
  { code: '4050', name: 'Registration & Admission Fees', groupCode: '4000', accountType: 'INCOME', subType: 'OPERATING_REVENUE', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 4050, description: 'One-time joining, onboarding assessment, and access fob fees.' },
  { code: '4060', name: 'Online Coaching Revenue', groupCode: '4000', accountType: 'INCOME', subType: 'OPERATING_REVENUE', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 4060, description: 'Remote programming and digital coaching subscriptions.' },
  { code: '4910', name: 'Gain on Equipment Disposal', groupCode: '4000', accountType: 'INCOME', subType: 'ASSET_DISPOSAL', normalBalance: 'CREDIT', cashFlowCategory: 'INVESTING', isSystem: true, allowManualPosting: false, displayOrder: 4910, description: 'Proceeds in excess of equipment carrying amount.' },
  { code: '4110', name: 'Merchandise & Supplement Sales', groupCode: '4000', accountType: 'INCOME', subType: 'RETAIL_REVENUE', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 4110, description: 'Whey protein, apparel, belts, and retail merchandise sales.' },
  { code: '4120', name: 'Café & Beverage Sales', groupCode: '4000', accountType: 'INCOME', subType: 'RETAIL_REVENUE', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 4120, description: 'Protein shakes, pre-workouts, water, and cafe counter revenue.' },
  { code: '4200', name: 'Miscellaneous Income', groupCode: '4000', accountType: 'INCOME', subType: 'OTHER_INCOME', normalBalance: 'CREDIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 4200, description: 'Plan freeze fees, locker rentals, and non-core ancillary income.' },

  // 5000 Cost of Goods Sold
  { code: '5010', name: 'Merchandise & Supplement COGS', groupCode: '5000', accountType: 'COGS', subType: 'RETAIL_COGS', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 5010, description: 'Moving-average inventory cost of merchandise & cafe stock sold.' },
  { code: '5110', name: 'Direct Coach Session Costs', groupCode: '5000', accountType: 'COGS', subType: 'DIRECT_COST', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 5110, description: 'Direct session fees paid to external studio instructors.' },
  { code: '5120', name: 'Direct Trainer Commissions', groupCode: '5000', accountType: 'COGS', subType: 'DIRECT_COST', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 5120, description: 'Trainer revenue-share commissions directly attributable to PT revenue.' },
  { code: '5130', name: 'Payment Gateway MDR / Fees', groupCode: '5000', accountType: 'COGS', subType: 'DIRECT_COST', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 5130, description: 'Razorpay / UPI / card merchant discount fees on member collections.' },

  // 6000 Operating Expenses
  { code: '6010', name: 'Rent & Lease Expense', groupCode: '6000', accountType: 'EXPENSE', subType: 'OPEX', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6010, description: 'Monthly commercial gym premises rent and CAM charges.' },
  { code: '6020', name: 'Electricity & Utilities', groupCode: '6000', accountType: 'EXPENSE', subType: 'OPEX', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6020, description: 'HVAC electricity, diesel backup, water, and broadband utilities.' },
  { code: '6030', name: 'Fixed Staff Salaries', groupCode: '6000', accountType: 'EXPENSE', subType: 'OPEX', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6030, description: 'Front-desk, branch manager, and base coach fixed salaries.' },
  { code: '6040', name: 'Equipment Repairs & AMC', groupCode: '6000', accountType: 'EXPENSE', subType: 'OPEX', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6040, description: 'Cable replacements, treadmill belts, and annual maintenance contracts.' },
  { code: '6050', name: 'Marketing & Advertising', groupCode: '6000', accountType: 'EXPENSE', subType: 'OPEX', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6050, description: 'Meta/Google lead campaigns, signage, and promotional events.' },
  { code: '6060', name: 'Housekeeping & Cleaning', groupCode: '6000', accountType: 'EXPENSE', subType: 'OPEX', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6060, description: 'Disinfectants, laundry, janitorial supplies, and gym floor hygiene.' },
  { code: '6070', name: 'Software & Subscriptions', groupCode: '6000', accountType: 'EXPENSE', subType: 'OPEX', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6070, description: 'Gym management software, music licensing, and cloud subscriptions.' },
  { code: '6080', name: 'Bank Charges', groupCode: '6000', accountType: 'EXPENSE', subType: 'OPEX', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6080, description: 'Bank account maintenance, SMS alerts, and wire transfer fees.' },
  { code: '6090', name: 'Loan Interest Expense', groupCode: '6000', accountType: 'EXPENSE', subType: 'FINANCE_COST', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6090, description: 'Interest portion of equipment term loans (excluded from EBITDA).' },
  { code: '6100', name: 'Depreciation Expense', groupCode: '6000', accountType: 'EXPENSE', subType: 'DEPRECIATION', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6100, description: 'Non-cash periodic depreciation of gym assets (excluded from EBITDA).' },
  { code: '6110', name: 'Bad Debt Expense', groupCode: '6000', accountType: 'EXPENSE', subType: 'OPEX', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6110, description: 'Written-off uncollectible Accounts Receivable.' },
  { code: '6120', name: 'Inventory Consumption', groupCode: '6000', accountType: 'EXPENSE', subType: 'INVENTORY_CONSUMPTION', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, allowManualPosting: false, displayOrder: 6120, description: 'Inventory issued for operating use.' },
  { code: '6130', name: 'Inventory Count Variance', groupCode: '6000', accountType: 'EXPENSE', subType: 'INVENTORY_VARIANCE', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, allowManualPosting: false, displayOrder: 6130, description: 'Inventory gains and losses from physical counts.' },
  { code: '6140', name: 'Purchase Return Valuation Difference', groupCode: '6000', accountType: 'EXPENSE', subType: 'PURCHASE_RETURN_VARIANCE', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, allowManualPosting: false, displayOrder: 6140, description: 'Difference between receipt cost and moving-average value when items are returned.' },
  { code: '6190', name: 'Loss on Equipment Disposal', groupCode: '6000', accountType: 'EXPENSE', subType: 'ASSET_DISPOSAL', normalBalance: 'DEBIT', cashFlowCategory: 'INVESTING', isSystem: true, allowManualPosting: false, displayOrder: 6190, description: 'Equipment carrying amount in excess of disposal proceeds.' },
  { code: '6990', name: 'Miscellaneous & Rounding Expenses', groupCode: '6000', accountType: 'EXPENSE', subType: 'OPEX', normalBalance: 'DEBIT', cashFlowCategory: 'OPERATING', isSystem: true, displayOrder: 6990, description: 'Minor sundry expenses and sub-paisa rounding clearings.' },
];

export const DEFAULT_TAX_CODES: TaxCodeSeedDef[] = [
  { code: 'GST_0_EXEMPT', name: 'No Tax / Exempt (0%)', taxMode: 'NONE', rateBps: 0, isIntraStateSplit: false, cgstRateBps: 0, sgstRateBps: 0, igstRateBps: 0 },
  { code: 'GST_5', name: 'GST 5% (2.5% CGST + 2.5% SGST)', taxMode: 'EXCLUSIVE', rateBps: 500, isIntraStateSplit: true, cgstRateBps: 250, sgstRateBps: 250, igstRateBps: 0 },
  { code: 'GST_12', name: 'GST 12% (6% CGST + 6% SGST)', taxMode: 'EXCLUSIVE', rateBps: 1200, isIntraStateSplit: true, cgstRateBps: 600, sgstRateBps: 600, igstRateBps: 0 },
  { code: 'GST_18', name: 'GST 18% (9% CGST + 9% SGST)', taxMode: 'EXCLUSIVE', rateBps: 1800, isIntraStateSplit: true, cgstRateBps: 900, sgstRateBps: 900, igstRateBps: 0 },
  { code: 'IGST_18', name: 'IGST 18% Interstate', taxMode: 'EXCLUSIVE', rateBps: 1800, isIntraStateSplit: false, cgstRateBps: 0, sgstRateBps: 0, igstRateBps: 1800 },
];

export const POSTING_RULE_TEMPLATES: PostingRuleSeedDef[] = [
  { ruleCode: 'MEM_INVOICE_UNEARNED', name: 'Multi-Month Membership Invoice', description: 'Debit AR (1100); Credit Unearned Membership Revenue (2110) + Output GST (2210/2220)', modulePhase: 3, triggerEvent: 'MEMBERSHIP_INVOICE_POSTED_DEFERRED', debitAccountCode: '1100', creditAccountCode: '2110', taxAccountCodes: ['2210', '2220', '2230'] },
  { ruleCode: 'MEM_INVOICE_IMMEDIATE', name: 'Single-Month Membership Invoice', description: 'Debit AR (1100); Credit Membership Revenue (4010) + Output GST', modulePhase: 3, triggerEvent: 'MEMBERSHIP_INVOICE_POSTED_EARNED', debitAccountCode: '1100', creditAccountCode: '4010', taxAccountCodes: ['2210', '2220', '2230'] },
  { ruleCode: 'REV_REC_MEMBERSHIP', name: 'Monthly Deferred Revenue Recognition', description: 'Debit Unearned Revenue (2110); Credit Membership Revenue (4010)', modulePhase: 3, triggerEvent: 'REVENUE_SCHEDULE_MATURED', debitAccountCode: '2110', creditAccountCode: '4010' },
  { ruleCode: 'PAYMENT_BANK_AR', name: 'Bank / UPI Payment Allocation', description: 'Debit Operating Bank (1020); Credit Accounts Receivable (1100)', modulePhase: 3, triggerEvent: 'PAYMENT_BANK_CONFIRMED', debitAccountCode: '1020', creditAccountCode: '1100' },
  { ruleCode: 'PAYMENT_CASH_AR', name: 'Cash Drawer Payment Allocation', description: 'Debit Cash in Hand (1010); Credit Accounts Receivable (1100)', modulePhase: 3, triggerEvent: 'PAYMENT_CASH_CONFIRMED', debitAccountCode: '1010', creditAccountCode: '1100' },
  { ruleCode: 'PAYMENT_PG_CLEARING', name: 'Gateway Captured Receipt Clearing', description: 'Debit Payment Gateway Clearing (1030); Credit Accounts Receivable (1100)', modulePhase: 3, triggerEvent: 'PAYMENT_GATEWAY_CAPTURED', debitAccountCode: '1030', creditAccountCode: '1100' },
  { ruleCode: 'PG_SETTLEMENT_FEE', name: 'Gateway Settlement with MDR Fee', description: 'Debit Operating Bank (1020) + Gateway MDR (5130); Credit Gateway Clearing (1030)', modulePhase: 3, triggerEvent: 'GATEWAY_BATCH_SETTLED', debitAccountCode: '1020', creditAccountCode: '1030' },
  { ruleCode: 'ADVANCE_BOOKING_RECEIPT', name: 'Unapplied Customer Advance Receipt', description: 'Debit Bank (1020); Credit Customer Advances (2120)', modulePhase: 3, triggerEvent: 'ADVANCE_RECEIVED', debitAccountCode: '1020', creditAccountCode: '2120' },
  { ruleCode: 'ADVANCE_ALLOCATE_INVOICE', name: 'Apply Customer Advance to AR', description: 'Debit Customer Advances (2120); Credit Accounts Receivable (1100)', modulePhase: 3, triggerEvent: 'ADVANCE_APPLIED', debitAccountCode: '2120', creditAccountCode: '1100' },
  { ruleCode: 'CREDIT_NOTE_UNEARNED', name: 'Credit Note for Unearned Balance + GST', description: 'Debit Unearned Revenue (2110) + Output GST; Credit Accounts Receivable (1100)', modulePhase: 3, triggerEvent: 'CREDIT_NOTE_POSTED', debitAccountCode: '2110', creditAccountCode: '1100', taxAccountCodes: ['2210', '2220'] },
  { ruleCode: 'CUSTOMER_REFUND_BANK', name: 'Bank Refund Payout to Member', description: 'Debit Customer Advances / AR (1100); Credit Operating Bank (1020)', modulePhase: 3, triggerEvent: 'REFUND_EXECUTED', debitAccountCode: '1100', creditAccountCode: '1020' },
  { ruleCode: 'PT_SESSION_REVENUE', name: 'Personal Training Package Recognition', description: 'Debit Accounts Receivable (1100); Credit Personal Training Revenue (4020) + GST', modulePhase: 3, triggerEvent: 'PT_PACKAGE_POSTED', debitAccountCode: '1100', creditAccountCode: '4020', taxAccountCodes: ['2210', '2220'] },
  { ruleCode: 'DAY_PASS_POS_CASH', name: 'Walk-in Day Pass Cash Sale', description: 'Debit Cash in Hand (1010); Credit Day Pass Revenue (4040) + GST', modulePhase: 3, triggerEvent: 'DAY_PASS_SOLD', debitAccountCode: '1010', creditAccountCode: '4040', taxAccountCodes: ['2210', '2220'] },
  { ruleCode: 'FREEZE_FEE_INCOME', name: 'Membership Freeze Administration Fee', description: 'Debit Accounts Receivable (1100); Credit Miscellaneous Income (4200) + GST', modulePhase: 4, triggerEvent: 'MEMBERSHIP_FREEZE_FEE', debitAccountCode: '1100', creditAccountCode: '4200', taxAccountCodes: ['2210', '2220', '2230'] },
  { ruleCode: 'MEMBERSHIP_EXTENSION_INCOME', name: 'Paid Membership Extension Fee', description: 'Debit Accounts Receivable (1100); Credit Unearned Membership Revenue (2110) + GST', modulePhase: 4, triggerEvent: 'MEMBERSHIP_EXTENSION_POSTED', debitAccountCode: '1100', creditAccountCode: '2110', taxAccountCodes: ['2210', '2220', '2230'] },
  { ruleCode: 'PT_DEFERRED_INVOICE', name: 'PT Package Purchase Liability Deferral', description: 'Debit Accounts Receivable (1100); Credit Unearned Package Revenue (2110) + GST', modulePhase: 4, triggerEvent: 'PT_PACKAGE_INVOICED_DEFERRED', debitAccountCode: '1100', creditAccountCode: '2110', taxAccountCodes: ['2210', '2220', '2230'] },
  { ruleCode: 'PT_SESSION_DELIVERED', name: 'PT Session Delivery Revenue Recognition', description: 'Debit Unearned Revenue (2110); Credit Personal Training Revenue (4020)', modulePhase: 4, triggerEvent: 'PT_SESSION_COMPLETED', debitAccountCode: '2110', creditAccountCode: '4020' },
  { ruleCode: 'PURCHASE_BILL_INVENTORY', name: 'Supplement / Retail Purchase Bill', description: 'Debit Inventory (1200) + Input GST (1320/1330); Credit Accounts Payable (2010)', modulePhase: 4, triggerEvent: 'PURCHASE_BILL_INVENTORY_POSTED', debitAccountCode: '1200', creditAccountCode: '2010', taxAccountCodes: ['1320', '1330', '1340'] },
  { ruleCode: 'RETAIL_SALE_AND_COGS', name: 'Supplement / Retail Sale & Moving Avg COGS', description: 'Debit Bank/Cash (1020) + COGS (5010); Credit Merchandise Sales (4110) + Inventory (1200)', modulePhase: 4, triggerEvent: 'RETAIL_POS_SALE', debitAccountCode: '5010', creditAccountCode: '1200' },
  { ruleCode: 'EQUIPMENT_CAPITALIZATION', name: 'Gym Equipment Capitalization', description: 'Debit Gym Equipment (1510) + Input GST; Credit Accounts Payable (2010)', modulePhase: 4, triggerEvent: 'EQUIPMENT_ASSET_ACQUIRED', debitAccountCode: '1510', creditAccountCode: '2010', taxAccountCodes: ['1320', '1330', '1340'] },
  { ruleCode: 'MONTHLY_DEPRECIATION', name: 'Monthly Equipment Depreciation', description: 'Debit Depreciation Expense (6100); Credit Accumulated Depreciation (1519)', modulePhase: 4, triggerEvent: 'DEPRECIATION_RUN', debitAccountCode: '6100', creditAccountCode: '1519' },
  { ruleCode: 'LOAN_EMI_PAYMENT', name: 'Equipment Loan EMI Principal + Interest', description: 'Debit Loan Payable (2510) + Loan Interest (6090); Credit Operating Bank (1020)', modulePhase: 4, triggerEvent: 'LOAN_EMI_PAID', debitAccountCode: '2510', creditAccountCode: '1020' },
  { ruleCode: 'PAYROLL_SALARY_ACCRUAL', name: 'Monthly Staff Salary & PT Commission Accrual', description: 'Debit Fixed Salaries (6030) + Trainer Commissions (5120); Credit Salaries Payable (2310) + Commissions Payable (2320) + TDS (2240)', modulePhase: 7, triggerEvent: 'PAYROLL_APPROVED', debitAccountCode: '6030', creditAccountCode: '2310', taxAccountCodes: ['2240'] },
  { ruleCode: 'PAYROLL_BANK_DISBURSEMENT', name: 'Payroll Bank Settlement', description: 'Debit Salaries Payable (2310) + Commissions Payable (2320); Credit Operating Bank (1020)', modulePhase: 7, triggerEvent: 'PAYROLL_PAID', debitAccountCode: '2310', creditAccountCode: '1020' },
];

export const DOC_PREFIX_DEFAULTS: Record<AccountingDocType, string> = {
  JOURNAL_VOUCHER: 'JV',
  OPENING_BALANCE: 'OB',
  REVERSAL: 'REV',
  ADJUSTMENT: 'ADJ',
  SYSTEM_POSTING: 'SYS',
  YEAR_END_CLOSE: 'YEC',
};

export function parseIsoDateStrict(isoDate: string): Date {
  const trimmed = isoDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid date format "${isoDate}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date "${isoDate}".`);
  }
  return dt;
}

export function formatDateIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function sanitizeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const text = String(raw);
  const needsPrefix = /^[=+\-@\t\r]/.test(text);
  const safe = needsPrefix ? `'${text}` : text;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function toMoney(
  paise: bigint,
  currency = 'INR',
  currencyExponent = 2,
): LosslessMoneyDto {
  return MoneyHelper.toLosslessMoneyDto(paise, currency, currencyExponent);
}
