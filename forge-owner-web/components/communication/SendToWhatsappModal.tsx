'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Send, ShieldCheck } from 'lucide-react';
import { Modal } from '@/components/ui/Overlays';
import { StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import {
  ChannelAccountDto,
  communicationApi,
  DocumentWhatsappPreviewDto,
} from '@/lib/communication-api';

export interface SendWhatsappDocTarget {
  documentType: 'INVOICE' | 'PAYMENT_RECEIPT' | 'QUOTATION' | 'CREDIT_NOTE';
  documentId: string;
  documentNumber: string;
  title?: string;
}

export function SendToWhatsappModal({
  open,
  orgId,
  target,
  onClose,
  onSent,
  pushToast,
}: {
  open: boolean;
  orgId: string;
  target: SendWhatsappDocTarget | null;
  onClose: () => void;
  onSent?: () => void;
  pushToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [channels, setChannels] = useState<ChannelAccountDto[]>([]);
  const [channelId, setChannelId] = useState<string>('');
  const [language, setLanguage] = useState<'EN' | 'TA'>('EN');
  const [customNote, setCustomNote] = useState('');
  const [confirmedContactId, setConfirmedContactId] = useState('');
  const [preview, setPreview] = useState<DocumentWhatsappPreviewDto | null>(null);
  const [loadingPrev, setLoadingPrev] = useState(false);
  const [sending, setSending] = useState(false);
  const [prevError, setPrevError] = useState<string | null>(null);

  const loadChannels = useCallback(async () => {
    if (!orgId || !open) return;
    try {
      const ch = await communicationApi.listChannels(orgId);
      setChannels(ch.accounts);
      const def = ch.accounts.find((a) => a.isDefaultForOrg) ?? ch.accounts[0];
      setChannelId((cur) => cur || def?.id || '');
    } catch {
      // handled in preview
    }
  }, [orgId, open]);

  const loadPreview = useCallback(async () => {
    if (!open || !target) return;
    setLoadingPrev(true);
    setPrevError(null);
    try {
      const res = await communicationApi.sendDocumentWhatsapp(orgId, {
        documentType: target.documentType,
        documentId: target.documentId,
        channelAccountId: channelId || undefined,
        language,
        customNote: customNote.trim() || undefined,
        confirmedContactId: confirmedContactId || undefined,
        previewOnly: true,
      });
      setPreview(res);
    } catch (err: unknown) {
      setPrevError(err instanceof ApiClientError ? err.message : 'Unable to prepare document preview.');
    } finally {
      setLoadingPrev(false);
    }
  }, [open, target, orgId, channelId, language, customNote, confirmedContactId]);

  useEffect(() => {
    if (open) {
      setConfirmedContactId('');
      setCustomNote('');
      setPreview(null);
      setPrevError(null);
      void loadChannels();
    }
  }, [open, target?.documentId, loadChannels]);

  useEffect(() => {
    if (open && target) {
      void loadPreview();
    }
  }, [open, target, channelId, language, confirmedContactId, loadPreview]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setSending(true);
    try {
      const out = await communicationApi.sendDocumentWhatsapp(orgId, {
        documentType: target.documentType,
        documentId: target.documentId,
        channelAccountId: channelId || undefined,
        language,
        customNote: customNote.trim() || undefined,
        confirmedContactId: confirmedContactId || undefined,
        processImmediately: true,
      });
      pushToast(
        out.idempotentReplay
          ? `${target.documentNumber} already queued previously (idempotent replay, zero duplicate sent).`
          : `Queued & dispatched ${target.documentNumber} PDF via WhatsApp (Zero GL balance change).`,
        'success',
      );
      onSent?.();
      onClose();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to send document.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={open}
      title={`Send ${target?.documentNumber ?? 'Document'} to WhatsApp`}
      onClose={onClose}
    >
      <form onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 10px',
            borderRadius: 10,
            backgroundColor: 'var(--forge-surface-muted)',
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          <ShieldCheck size={15} />
          <span>Official PDFKit E-Bill • Zero Accounting Journal Mutation • Delivery Evidence Tracked</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 10 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            WhatsApp Channel Account
            <select
              className="forge-select"
              style={{ marginTop: 4 }}
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
            >
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.displayName} ({ch.providerMode} • {ch.connectionState})
                </option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Language
            <select
              className="forge-select"
              style={{ marginTop: 4 }}
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'EN' | 'TA')}
            >
              <option value="EN">English (EN)</option>
              <option value="TA">Tamil (TA)</option>
            </select>
          </label>
        </div>

        <label style={{ fontSize: 12, fontWeight: 700 }}>
          Optional Staff Note (appended cleanly)
          <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
            <input
              type="text"
              className="forge-input"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="e.g., Front desk timings 6 AM - 10 PM"
            />
            <button type="button" className="forge-btn-secondary" onClick={() => void loadPreview()}>
              Refresh
            </button>
          </div>
        </label>

        {loadingPrev ? (
          <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
            Generating verified PDF attachment &amp; checking recipient consent...
          </div>
        ) : null}

        {prevError ? (
          <div
            style={{
              padding: 10,
              borderRadius: 10,
              border: '1px solid var(--forge-danger)',
              color: 'var(--forge-danger)',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {prevError}
          </div>
        ) : null}

        {preview ? (
          <div className="forge-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                <FileText size={14} /> {preview.pdfFileName} ({Math.max(1, Math.round(preview.pdfBytes / 1024))} KB)
              </div>
              <StatusBadge
                status={preview.eligibility.eligible ? 'ACTIVE' : 'DENIED'}
                label={preview.eligibility.eligible ? 'Consent Eligible' : preview.eligibility.reasonCode ?? 'Blocked'}
              />
            </div>
            <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
              Recipient: <strong>{preview.recipientName}</strong> ({preview.recipientMasked}) • Template: {preview.templateCode} v{preview.templateVersion}
            </div>

            {preview.householdConflict?.required ? (
              <div
                style={{
                  padding: 10,
                  borderRadius: 10,
                  border: '1px solid var(--forge-warning)',
                  backgroundColor: 'rgba(234, 179, 8, 0.08)',
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <AlertTriangle size={14} /> Shared Household Phone Detected — Confirm Recipient
                </div>
                <select
                  className="forge-select"
                  value={confirmedContactId}
                  onChange={(e) => setConfirmedContactId(e.target.value)}
                  required
                >
                  <option value="">-- Select exact household recipient --</option>
                  {preview.householdConflict.candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.contactCode})
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <pre
              style={{
                margin: 0,
                padding: 10,
                borderRadius: 8,
                backgroundColor: 'var(--forge-surface-muted)',
                whiteSpace: 'pre-wrap',
                fontFamily: 'inherit',
                fontSize: 12,
                lineHeight: 1.45,
              }}
            >
              {preview.renderedMessage}
            </pre>

            {!preview.eligibility.eligible ? (
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--forge-danger)' }}>
                {preview.eligibility.reasonDetail}
              </div>
            ) : (
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <CheckCircle2 size={13} /> Ready for durable outbound queue ({preview.channelAccount.providerMode}).
              </div>
            )}
          </div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <button type="button" className="forge-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="forge-btn-primary"
            disabled={sending || loadingPrev || !preview?.eligibility.eligible || (Boolean(preview?.householdConflict?.required) && !confirmedContactId)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Send size={14} /> {sending ? 'Queueing...' : 'Send PDF to WhatsApp'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
