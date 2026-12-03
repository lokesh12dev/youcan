'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calendar, CheckCircle2, FileText, Phone, UserPlus } from 'lucide-react';
import { ApiClientError } from '@/lib/api';
import { crmApi, CrmStageDto } from '@/lib/crm-api';
import { decimalToPaiseStr, formatMinorUnits, MoneyValue } from '@/lib/money';
import { Drawer, Modal } from '../ui/Overlays';
import { StatusBadge } from '../ui/Primitives';

interface BranchRef {
  id: string;
  code: string;
  name: string;
}

interface StaffOption {
  userId: string;
  name: string;
  role: string;
}

export function NewLeadModal({
  open,
  orgId,
  branches,
  defaultBranchId,
  staffOptions,
  onClose,
  onCreated,
  pushToast,
}: {
  open: boolean;
  orgId: string;
  branches: BranchRef[];
  defaultBranchId: string;
  staffOptions: StaffOption[];
  onClose: () => void;
  onCreated: () => void;
  pushToast: (t: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
}) {
  const [branchId, setBranchId] = useState(defaultBranchId || branches[0]?.id || '');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [source, setSource] = useState('WALK_IN');
  const [priority, setPriority] = useState('MEDIUM');
  const [interest, setInterest] = useState('');
  const [estDecimal, setEstDecimal] = useState('6000.00');
  const [assignedToUserId, setAssignedToUserId] = useState('');
  const [autoAssign, setAutoAssign] = useState(false);
  const [notes, setNotes] = useState('');
  const [dupInfo, setDupInfo] = useState<{
    candidates: Array<{ entityType: string; code: string; fullName: string; matchReason: string }>;
    householdWarning: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (defaultBranchId) setBranchId(defaultBranchId);
  }, [defaultBranchId]);

  const checkDupNow = async (nextPhone: string, nextEmail: string, nextName: string) => {
    if (!nextPhone.trim() && !nextEmail.trim()) {
      setDupInfo(null);
      return;
    }
    try {
      const res = await crmApi.checkDuplicates(orgId, {
        phone: nextPhone || undefined,
        email: nextEmail || undefined,
        fullName: nextName || undefined,
      });
      setDupInfo(res.candidates.length > 0 ? res : null);
    } catch {
      // Ignore transient check failure
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchId) return;
    setBusy(true);
    try {
      const paise = decimalToPaiseStr(estDecimal || '0');
      const res = await crmApi.createLead(orgId, {
        branchId,
        fullName: fullName.trim() || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        source,
        priority,
        membershipInterest: interest.trim() || undefined,
        estimatedValuePaiseStr: paise,
        assignedToUserId: !autoAssign && assignedToUserId ? assignedToUserId : undefined,
        autoAssign,
        autoClassify: true,
        notes: notes.trim() || undefined,
      });
      pushToast({
        tone: 'success',
        title: `Lead ${res.lead.leadNumber} created`,
        detail: res.duplicateScan.householdWarning ?? undefined,
      });
      setFullName('');
      setPhone('');
      setEmail('');
      setInterest('');
      setNotes('');
      setDupInfo(null);
      onCreated();
      onClose();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Create Lead Failed',
        detail: err instanceof ApiClientError ? err.message : 'Unable to save lead.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="New Gym Enquiry / Lead" onClose={onClose}>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Branch
            <select className="forge-input" value={branchId} onChange={(e) => setBranchId(e.target.value)} required>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Source
            <select className="forge-input" value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="WALK_IN">Walk-In</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="INSTAGRAM">Instagram</option>
              <option value="PHONE_ENQUIRY">Phone Call</option>
              <option value="WEBSITE">Website</option>
              <option value="REFERRAL">Referral</option>
              <option value="QR_FORM">QR Form</option>
              <option value="CORPORATE_PARTNERSHIP">Corporate</option>
            </select>
          </label>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
          Prospect Full Name
          <input
            className="forge-input"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            onBlur={() => void checkDupNow(phone, email, fullName)}
            placeholder="e.g. Karthik Rajan"
          />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Mobile / WhatsApp Number
            <input
              className="forge-input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => void checkDupNow(phone, email, fullName)}
              placeholder="+91 98400 11122"
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Email (Optional)
            <input
              className="forge-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => void checkDupNow(phone, email, fullName)}
              placeholder="name@example.com"
            />
          </label>
        </div>

        {dupInfo ? (
          <div
            style={{
              padding: 10,
              borderRadius: 10,
              border: '1px solid var(--forge-warning)',
              backgroundColor: 'rgba(217, 119, 6, 0.08)',
              fontSize: 12,
            }}
          >
            <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={14} /> Potential Existing Match ({dupInfo.candidates.length})
            </div>
            <div style={{ color: 'var(--forge-ink-muted)', marginTop: 4 }}>
              {dupInfo.householdWarning ??
                'Shared household phone numbers are never auto-merged. Proceed safely to create a separate contact.'}
            </div>
            <ul style={{ margin: '6px 0 0', paddingLeft: 16 }}>
              {dupInfo.candidates.slice(0, 3).map((c) => (
                <li key={`${c.entityType}-${c.code}`}>
                  {c.fullName} ({c.code}) via {c.matchReason}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Interest (Plan / PT)
            <input
              className="forge-input"
              value={interest}
              onChange={(e) => setInterest(e.target.value)}
              placeholder="3-Month Gold Membership"
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Est. Value (Not GL)
            <input
              className="forge-input"
              value={estDecimal}
              onChange={(e) => setEstDecimal(e.target.value)}
              placeholder="6000.00"
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Priority
            <select className="forge-input" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Assign Staff
            <select
              className="forge-input"
              value={assignedToUserId}
              disabled={autoAssign}
              onChange={(e) => setAssignedToUserId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {staffOptions.map((s) => (
                <option key={s.userId} value={s.userId}>
                  {s.name} ({s.role})
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, paddingBottom: 8 }}>
            <input type="checkbox" checked={autoAssign} onChange={(e) => setAutoAssign(e.target.checked)} />
            Auto-Assign
          </label>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
          Notes
          <textarea
            className="forge-input"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Preferred workout hours, goals, referral notes..."
          />
        </label>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
          <button type="button" className="forge-btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="forge-btn-primary" disabled={busy}>
            {busy ? 'Creating...' : 'Create Lead'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function QuotationModal({
  open,
  orgId,
  legalEntityId,
  branchId,
  leadId,
  contactId,
  contactName,
  plans,
  packages,
  onClose,
  onCreated,
  pushToast,
}: {
  open: boolean;
  orgId: string;
  legalEntityId: string;
  branchId: string;
  leadId?: string;
  contactId: string;
  contactName: string;
  plans: Array<Record<string, unknown>>;
  packages: Array<Record<string, unknown>>;
  onClose: () => void;
  onCreated: () => void;
  pushToast: (t: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
}) {
  const [itemType, setItemType] = useState<'MEMBERSHIP_PLAN' | 'PT_PACKAGE' | 'CUSTOM_SERVICE'>('MEMBERSHIP_PLAN');
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [selectedPkgId, setSelectedPkgId] = useState('');
  const [description, setDescription] = useState('3-Month Gold Membership');
  const [unitPriceDecimal, setUnitPriceDecimal] = useState('6000.00');
  const [discountDecimal, setDiscountDecimal] = useState('0.00');
  const [expiryDate, setExpiryDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [terms, setTerms] = useState('Valid for 7 days. Non-posting quotation until conversion.');
  const [busy, setBusy] = useState(false);

  const handlePlanChange = (pid: string) => {
    setSelectedPlanId(pid);
    const p = plans.find((x) => String(x.id) === pid);
    if (p) {
      setDescription(String(p.name ?? 'Membership Plan'));
      const priceObj = p.price as MoneyValue | undefined;
      if (priceObj?.amountDecimal) setUnitPriceDecimal(priceObj.amountDecimal);
    }
  };

  const handlePkgChange = (pkgId: string) => {
    setSelectedPkgId(pkgId);
    const p = packages.find((x) => String(x.id) === pkgId);
    if (p) {
      setDescription(`${String(p.name ?? 'PT Package')} (${String(p.totalSessions ?? '')} sessions)`);
      const priceObj = p.price as MoneyValue | undefined;
      if (priceObj?.amountDecimal) setUnitPriceDecimal(priceObj.amountDecimal);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const q = await crmApi.createQuotation(orgId, {
        legalEntityId: legalEntityId || undefined,
        branchId,
        leadId,
        contactId,
        issueDate: todayIso,
        expiryDate,
        taxMode: 'NONE',
        terms,
        lines: [
          {
            itemType,
            membershipPlanId: itemType === 'MEMBERSHIP_PLAN' && selectedPlanId ? selectedPlanId : undefined,
            trainingPackageId: itemType === 'PT_PACKAGE' && selectedPkgId ? selectedPkgId : undefined,
            description,
            quantity: '1',
            unitPricePaiseStr: decimalToPaiseStr(unitPriceDecimal),
            discountPaiseStr: decimalToPaiseStr(discountDecimal || '0'),
          },
        ],
      });
      pushToast({
        tone: 'success',
        title: `Quotation ${q.quotationNumber} created`,
        detail: `${formatMinorUnits(q.grandTotal)} • Zero GL entries posted`,
      });
      onCreated();
      onClose();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Quotation Failed',
        detail: err instanceof ApiClientError ? err.message : 'Unable to create quotation.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title={`New Quotation — ${contactName}`} onClose={onClose}>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            padding: 10,
            borderRadius: 10,
            backgroundColor: 'var(--forge-surface-muted)',
            fontSize: 12,
            color: 'var(--forge-ink-muted)',
          }}
        >
          Non-posting commercial estimate only: ZERO invoices, AR, cash, or GL revenue are touched until Lead Conversion.
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
          Line Item Type
          <select
            className="forge-input"
            value={itemType}
            onChange={(e) => setItemType(e.target.value as 'MEMBERSHIP_PLAN' | 'PT_PACKAGE' | 'CUSTOM_SERVICE')}
          >
            <option value="MEMBERSHIP_PLAN">Membership Plan</option>
            <option value="PT_PACKAGE">Personal Training Package</option>
            <option value="CUSTOM_SERVICE">Custom Gym Package</option>
          </select>
        </label>

        {itemType === 'MEMBERSHIP_PLAN' ? (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Select Approved Membership Plan
            <select className="forge-input" value={selectedPlanId} onChange={(e) => handlePlanChange(e.target.value)}>
              <option value="">Manual custom plan line</option>
              {plans.map((p) => (
                <option key={String(p.id)} value={String(p.id)}>
                  {String(p.code)} — {String(p.name)} ({formatMinorUnits(p.price as MoneyValue)})
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {itemType === 'PT_PACKAGE' ? (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Select PT Package
            <select className="forge-input" value={selectedPkgId} onChange={(e) => handlePkgChange(e.target.value)}>
              <option value="">Manual PT line</option>
              {packages.map((p) => (
                <option key={String(p.id)} value={String(p.id)}>
                  {String(p.name)} ({String(p.totalSessions)} sessions)
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
          Description
          <input className="forge-input" value={description} onChange={(e) => setDescription(e.target.value)} required />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Price
            <input className="forge-input" value={unitPriceDecimal} onChange={(e) => setUnitPriceDecimal(e.target.value)} required />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Discount
            <input className="forge-input" value={discountDecimal} onChange={(e) => setDiscountDecimal(e.target.value)} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Valid Until
            <input type="date" className="forge-input" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} required />
          </label>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
          Terms
          <input className="forge-input" value={terms} onChange={(e) => setTerms(e.target.value)} />
        </label>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="forge-btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="forge-btn-primary" disabled={busy}>
            {busy ? 'Saving...' : 'Create Quotation'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function BookTrialModal({
  open,
  orgId,
  legalEntityId,
  branchId,
  leadId,
  leadLabel,
  trainers,
  onClose,
  onBooked,
  pushToast,
}: {
  open: boolean;
  orgId: string;
  legalEntityId: string;
  branchId: string;
  leadId: string;
  leadLabel: string;
  trainers: Array<Record<string, unknown>>;
  onClose: () => void;
  onBooked: () => void;
  pushToast: (t: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
}) {
  const [trialType, setTrialType] = useState('FREE_TRIAL');
  const [startLocal, setStartLocal] = useState(() => {
    const d = new Date(Date.now() + 2 * 3600 * 1000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [assignedStaffUserId, setAssignedStaffUserId] = useState('');
  const [issueTempPass, setIssueTempPass] = useState(true);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await crmApi.createTrial(orgId, {
        legalEntityId: legalEntityId || undefined,
        branchId,
        leadId,
        trialType,
        assignedStaffUserId: assignedStaffUserId || undefined,
        scheduledStartIso: new Date(startLocal).toISOString(),
        durationMinutes,
        issueTemporaryPass: issueTempPass,
        notes: notes.trim() || undefined,
      });
      pushToast({
        tone: 'success',
        title: `Trial ${res.trialType} booked`,
        detail: res.temporaryPassCode ? `Visitor pass: ${res.temporaryPassCode}` : undefined,
      });
      onBooked();
      onClose();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Trial Booking Failed',
        detail: err instanceof ApiClientError ? err.message : 'Unable to schedule trial.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title={`Schedule Trial — ${leadLabel}`} onClose={onClose}>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Trial Type
            <select className="forge-input" value={trialType} onChange={(e) => setTrialType(e.target.value)}>
              <option value="FREE_TRIAL">Free Trial Workout</option>
              <option value="GYM_TOUR">Gym Tour</option>
              <option value="PT_CONSULTATION">PT Assessment / Consultation</option>
              <option value="PAID_TRIAL">Paid Day Trial</option>
              <option value="ORIENTATION">Equipment Orientation</option>
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Duration (mins)
            <select
              className="forge-input"
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
            >
              <option value={30}>30 mins</option>
              <option value={45}>45 mins</option>
              <option value={60}>60 mins</option>
              <option value={90}>90 mins</option>
            </select>
          </label>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
          Start Date & Time
          <input
            type="datetime-local"
            className="forge-input"
            value={startLocal}
            onChange={(e) => setStartLocal(e.target.value)}
            required
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
          Host Coach / Reception Staff
          <select
            className="forge-input"
            value={assignedStaffUserId}
            onChange={(e) => setAssignedStaffUserId(e.target.value)}
          >
            <option value="">Any available floor host</option>
            {trainers.map((t) => (
              <option key={String(t.userId ?? t.id)} value={String(t.userId ?? t.id)}>
                {String((t.user as Record<string, unknown> | undefined)?.name ?? t.name ?? t.userId)}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700 }}>
          <input type="checkbox" checked={issueTempPass} onChange={(e) => setIssueTempPass(e.target.checked)} />
          Issue temporary visitor pass code (non-GL)
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
          Notes
          <input className="forge-input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Fitness goals / health notes..." />
        </label>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="forge-btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="forge-btn-primary" disabled={busy}>
            {busy ? 'Booking...' : 'Confirm Trial Slot'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function Lead360Drawer({
  orgId,
  legalEntityId,
  leadId,
  lostReasons,
  plans,
  packages,
  bankAccounts,
  canConvert,
  onClose,
  onOpenQuoteModal,
  onOpenTrialModal,
  onMutated,
  pushToast,
}: {
  orgId: string;
  legalEntityId: string;
  leadId: string | null;
  lostReasons: Array<{ id: string; code: string; label: string }>;
  plans: Array<Record<string, unknown>>;
  packages: Array<Record<string, unknown>>;
  bankAccounts: Array<Record<string, unknown>>;
  canConvert: boolean;
  onClose: () => void;
  onOpenQuoteModal: (ctx: { branchId: string; leadId: string; contactId: string; contactName: string }) => void;
  onOpenTrialModal: (ctx: { branchId: string; leadId: string; leadLabel: string }) => void;
  onMutated: () => void;
  pushToast: (t: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
}) {
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'OVERVIEW' | 'CONVERT' | 'TIMELINE'>('OVERVIEW');
  const [noteSummary, setNoteSummary] = useState('');
  const [actKind, setActKind] = useState<'CALL_LOG' | 'NOTE' | 'MEETING'>('CALL_LOG');
  const [lostReasonId, setLostReasonId] = useState('');
  const [convKind, setConvKind] = useState<'MEMBERSHIP' | 'PT_PACKAGE'>('MEMBERSHIP');
  const [convPlanId, setConvPlanId] = useState('');
  const [convPkgId, setConvPkgId] = useState('');
  const [convQuoteId, setConvQuoteId] = useState('');
  const [convStart, setConvStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [convPayAmt, setConvPayAmt] = useState('');
  const [convBankId, setConvBankId] = useState('');
  const [busy, setBusy] = useState(false);

  const loadDetail = async (id: string) => {
    setLoading(true);
    try {
      const d = await crmApi.getLeadDetail(orgId, id);
      setDetail(d);
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Lead Load Failed',
        detail: err instanceof ApiClientError ? err.message : 'Unable to fetch lead.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (leadId) {
      setTab('OVERVIEW');
      void loadDetail(leadId);
    } else {
      setDetail(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId, orgId]);

  const lead = (detail?.lead ?? null) as Record<string, unknown> | null;
  const pipeline = (detail?.pipeline ?? null) as { stages?: CrmStageDto[] } | null;
  const dupScan = (detail?.duplicateCandidates ?? null) as {
    candidates?: Array<{ id: string; entityType: string; code: string; fullName: string }>;
    householdWarning?: string | null;
  } | null;

  const handleStageMove = async (toStageId: string) => {
    if (!lead) return;
    setBusy(true);
    try {
      await crmApi.moveLeadStage(orgId, String(lead.id), {
        toStageId,
        expectedVersion: Number(lead.version),
      });
      pushToast({ tone: 'success', title: 'Lead stage updated' });
      await loadDetail(String(lead.id));
      onMutated();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Stage Transition Blocked',
        detail: err instanceof ApiClientError ? err.message : 'Check stage requirements.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !noteSummary.trim()) return;
    setBusy(true);
    try {
      await crmApi.addActivity(orgId, {
        leadId: String(lead.id),
        kind: actKind,
        summary: noteSummary.trim(),
      });
      setNoteSummary('');
      await loadDetail(String(lead.id));
      onMutated();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Activity Failed',
        detail: err instanceof ApiClientError ? err.message : 'Unable to record activity.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead) return;
    setBusy(true);
    try {
      const res = await crmApi.convertLead(orgId, String(lead.id), {
        idempotencyKey: `ui-conv-${String(lead.id)}-${Date.now()}`,
        legalEntityId: legalEntityId || undefined,
        branchId: String(lead.branchId),
        quotationId: convQuoteId || undefined,
        conversionKind: convKind,
        membershipPlanId: convKind === 'MEMBERSHIP' ? convPlanId || undefined : undefined,
        trainingPackageId: convKind === 'PT_PACKAGE' ? convPkgId || undefined : undefined,
        startDate: convStart,
        postInvoice: true,
        ...(convPayAmt && convBankId
          ? {
              financialAccountId: convBankId,
              initialPaymentPaiseStr: decimalToPaiseStr(convPayAmt),
              initialPaymentMethod: 'UPI',
            }
          : {}),
      });
      pushToast({
        tone: 'success',
        title: 'Lead Converted to Paying Member',
        detail: `Invoice created • ${formatMinorUnits(res.conversion.commercialAmount)}`,
      });
      await loadDetail(String(lead.id));
      setTab('OVERVIEW');
      onMutated();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Conversion Failed',
        detail: err instanceof ApiClientError ? err.message : 'Verify plan/quotation & period status.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={Boolean(leadId)}
      title={lead ? `${String(lead.leadNumber)} • ${String(lead.fullName ?? lead.displayPhone ?? 'Enquiry')}` : 'Lead 360'}
      onClose={onClose}
    >
      {loading || !lead ? (
        <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>Loading lead profile...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <StatusBadge
              status={lead.status === 'CONVERTED' ? 'ALLOWED' : lead.status === 'LOST' ? 'DENIED' : 'ACTIVE'}
              label={String(lead.status)}
            />
            <span style={{ fontSize: 12, fontWeight: 700 }}>
              {(lead.currentStage as CrmStageDto)?.name} • {formatMinorUnits(lead.estimatedValue as MoneyValue)}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['OVERVIEW', 'CONVERT', 'TIMELINE'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={tab === t ? 'forge-btn-primary' : 'forge-btn-secondary'}
                style={{ padding: '5px 10px', fontSize: 11 }}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>

          {tab === 'OVERVIEW' ? (
            <>
              {dupScan && (dupScan.candidates?.length ?? 0) > 0 && !lead.isDuplicateDismissed ? (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    border: '1px solid var(--forge-warning)',
                    fontSize: 12,
                  }}
                >
                  <strong>Duplicate Review ({dupScan.candidates?.length}):</strong>{' '}
                  {dupScan.householdWarning ?? 'Verify before merging.'}
                  <div style={{ marginTop: 6 }}>
                    <button
                      type="button"
                      className="forge-btn-secondary"
                      style={{ padding: '4px 8px', fontSize: 11 }}
                      onClick={async () => {
                        await crmApi.dismissDuplicate(orgId, String(lead.id));
                        await loadDetail(String(lead.id));
                      }}
                    >
                      Dismiss as Separate Person
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="forge-card" style={{ padding: 12, fontSize: 12, display: 'grid', gap: 6 }}>
                <div>
                  <Phone size={12} style={{ marginRight: 5 }} />
                  {String(lead.displayPhone ?? 'No phone')} • {String(lead.email ?? 'No email')}
                </div>
                <div>Source: <strong>{String(lead.originalSource)}</strong> • Intent: <strong>{String(lead.detectedIntent ?? 'General')}</strong></div>
                <div>Interest: {String(lead.membershipInterest ?? '—')}</div>
              </div>

              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--forge-ink-muted)', marginBottom: 6 }}>
                  MOVE PIPELINE STAGE
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {(pipeline?.stages ?? [])
                    .filter((s) => s.category === 'OPEN')
                    .map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        disabled={busy || st.id === String(lead.currentStageId)}
                        className={st.id === String(lead.currentStageId) ? 'forge-btn-primary' : 'forge-btn-secondary'}
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        onClick={() => void handleStageMove(st.id)}
                      >
                        {st.name}
                      </button>
                    ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="forge-btn-secondary"
                  style={{ padding: '6px 10px', fontSize: 12 }}
                  onClick={() =>
                    onOpenTrialModal({
                      branchId: String(lead.branchId),
                      leadId: String(lead.id),
                      leadLabel: String(lead.fullName ?? lead.leadNumber),
                    })
                  }
                >
                  <Calendar size={13} style={{ marginRight: 4 }} /> Book Trial
                </button>
                <button
                  type="button"
                  className="forge-btn-secondary"
                  style={{ padding: '6px 10px', fontSize: 12 }}
                  onClick={() =>
                    onOpenQuoteModal({
                      branchId: String(lead.branchId),
                      leadId: String(lead.id),
                      contactId: String(lead.contactId),
                      contactName: String(lead.fullName ?? lead.leadNumber),
                    })
                  }
                >
                  <FileText size={13} style={{ marginRight: 4 }} /> New Quote
                </button>
                {canConvert && lead.status !== 'CONVERTED' ? (
                  <button
                    type="button"
                    className="forge-btn-primary"
                    style={{ padding: '6px 10px', fontSize: 12 }}
                    onClick={() => setTab('CONVERT')}
                  >
                    <UserPlus size={13} style={{ marginRight: 4 }} /> Convert
                  </button>
                ) : null}
              </div>

              {lead.status !== 'CONVERTED' && lead.status !== 'LOST' && lostReasons.length > 0 ? (
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <select
                    className="forge-input"
                    value={lostReasonId}
                    onChange={(e) => setLostReasonId(e.target.value)}
                    style={{ fontSize: 12 }}
                  >
                    <option value="">Mark Lost Reason...</option>
                    {lostReasons.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="forge-btn-danger"
                    style={{ padding: '6px 10px', fontSize: 11 }}
                    disabled={busy || !lostReasonId}
                    onClick={async () => {
                      await crmApi.markLeadLost(orgId, String(lead.id), {
                        lostReasonId,
                        expectedVersion: Number(lead.version),
                      });
                      await loadDetail(String(lead.id));
                      onMutated();
                    }}
                  >
                    Lost
                  </button>
                </div>
              ) : null}

              <form onSubmit={handleAddActivity} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--forge-ink-muted)' }}>LOG ACTIVITY</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <select
                    className="forge-input"
                    value={actKind}
                    onChange={(e) => setActKind(e.target.value as 'CALL_LOG' | 'NOTE' | 'MEETING')}
                    style={{ width: 110, fontSize: 12 }}
                  >
                    <option value="CALL_LOG">Call</option>
                    <option value="NOTE">Note</option>
                    <option value="MEETING">Meeting</option>
                  </select>
                  <input
                    className="forge-input"
                    value={noteSummary}
                    onChange={(e) => setNoteSummary(e.target.value)}
                    placeholder="Summary of interaction..."
                  />
                </div>
                <button type="submit" className="forge-btn-secondary" style={{ fontSize: 12 }} disabled={busy}>
                  Save Activity
                </button>
              </form>
            </>
          ) : null}

          {tab === 'CONVERT' ? (
            lead.status === 'CONVERTED' ? (
              <div className="forge-card" style={{ padding: 12, fontSize: 12 }}>
                <CheckCircle2 size={16} style={{ marginRight: 6 }} /> Lead already converted to Customer{' '}
                <strong>{String(lead.customerId ?? '')}</strong>.
              </div>
            ) : (
              <form onSubmit={handleConvert} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                  Atomically provisions Billing Customer, Membership/PT Contract & Posted Invoice.
                </div>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  Conversion Product
                  <select
                    className="forge-input"
                    value={convKind}
                    onChange={(e) => setConvKind(e.target.value as 'MEMBERSHIP' | 'PT_PACKAGE')}
                  >
                    <option value="MEMBERSHIP">Membership Plan</option>
                    <option value="PT_PACKAGE">Personal Training Package</option>
                  </select>
                </label>

                {convKind === 'MEMBERSHIP' ? (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                    Membership Plan
                    <select className="forge-input" value={convPlanId} onChange={(e) => setConvPlanId(e.target.value)} required>
                      <option value="">Select Plan...</option>
                      {plans.map((p) => (
                        <option key={String(p.id)} value={String(p.id)}>
                          {String(p.name)} ({formatMinorUnits(p.price as MoneyValue)})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                    PT Package
                    <select className="forge-input" value={convPkgId} onChange={(e) => setConvPkgId(e.target.value)} required>
                      <option value="">Select PT Package...</option>
                      {packages.map((p) => (
                        <option key={String(p.id)} value={String(p.id)}>
                          {String(p.name)} ({formatMinorUnits(p.price as MoneyValue)})
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  Link Accepted Quotation (Optional)
                  <select className="forge-input" value={convQuoteId} onChange={(e) => setConvQuoteId(e.target.value)}>
                    <option value="">None</option>
                    {((detail?.quotations as Array<Record<string, unknown>>) ?? [])
                      .filter((q) => q.status !== 'REJECTED' && q.status !== 'EXPIRED' && q.status !== 'CONVERTED')
                      .map((q) => (
                        <option key={String(q.id)} value={String(q.id)}>
                          {String(q.quotationNumber)} ({String(q.status)})
                        </option>
                      ))}
                  </select>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  Start Date
                  <input type="date" className="forge-input" value={convStart} onChange={(e) => setConvStart(e.target.value)} required />
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                    Initial Payment (Optional)
                    <input className="forge-input" value={convPayAmt} onChange={(e) => setConvPayAmt(e.target.value)} placeholder="4000.00" />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                    Deposit Account
                    <select className="forge-input" value={convBankId} onChange={(e) => setConvBankId(e.target.value)}>
                      <option value="">Leave Unpaid (AR)</option>
                      {bankAccounts.map((b) => (
                        <option key={String(b.id)} value={String(b.id)}>
                          {String(b.glAccountCode ?? '')} {String(b.displayName ?? b.accountName ?? '')}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <button type="submit" className="forge-btn-primary" disabled={busy}>
                  {busy ? 'Converting...' : 'Confirm Conversion & Post Invoice'}
                </button>
              </form>
            )
          ) : null}

          {tab === 'TIMELINE' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {((detail?.activities as Array<Record<string, unknown>>) ?? []).map((a) => (
                <div key={String(a.id)} className="forge-card" style={{ padding: 10, fontSize: 12 }}>
                  <div style={{ fontWeight: 700 }}>{String(a.summary)}</div>
                  {a.detail ? <div style={{ color: 'var(--forge-ink-muted)', marginTop: 2 }}>{String(a.detail)}</div> : null}
                  <div style={{ fontSize: 10, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                    {String(a.kind)} • {String(a.occurredAt).slice(0, 16).replace('T', ' ')}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </Drawer>
  );
}
