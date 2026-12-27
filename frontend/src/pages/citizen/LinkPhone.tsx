import React, { useState } from 'react';
import { apiJson } from '../../lib/staff';
import { fieldClass, plainButton, primaryButton } from '../dept/ui';

/** Add a WhatsApp number: send a code to it, then type the code back. */
export const LinkPhone: React.FC<{ onLinked: () => void }> = ({ onLinked }) => {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiJson<{ status: string; message: string }>('/api/citizen/link-phone', {
        method: 'POST',
        body: JSON.stringify(codeSent ? { phone, code: code.trim() } : { phone }),
      });
      setMessage({ text: res.message, error: false });
      if (codeSent) onLinked();
      else setCodeSent(true);
    } catch (err) {
      setMessage({ text: (err as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-border-default bg-panel-card p-5">
      <div>
        <h2 className="text-sm font-semibold">Link your WhatsApp number</h2>
        <p className="mt-1 text-xs text-text-tertiary">Reports you send on WhatsApp will then show up in this account.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="w-56 text-xs text-text-tertiary">
          WhatsApp number
          <input type="tel" required autoComplete="tel" placeholder="+91 98765 43210" value={phone} disabled={codeSent}
            onChange={e => setPhone(e.target.value)} className={`${fieldClass} mt-1`} />
        </label>
        {codeSent && (
          <label className="w-36 text-xs text-text-tertiary">
            6-digit code
            <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={e => setCode(e.target.value)} className={`${fieldClass} mt-1`} />
          </label>
        )}
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? 'Please wait…' : codeSent ? 'Confirm code' : 'Send code'}
        </button>
        {codeSent && (
          <button type="button" className={plainButton} onClick={() => { setCodeSent(false); setCode(''); setMessage(null); }}>
            Change number
          </button>
        )}
      </div>
      {message && <p role={message.error ? 'alert' : 'status'} className={`text-xs ${message.error ? 'text-status-escalated' : 'text-status-resolved'}`}>{message.text}</p>}
    </form>
  );
};
