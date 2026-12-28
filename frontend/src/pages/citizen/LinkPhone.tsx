import React, { useState } from 'react';
import { t } from '../../lib/i18n';
import { apiJson } from '../../lib/staff';
import { fieldClass, plainButton } from '../../components/ui/kit';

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
    <form onSubmit={submit} className="mt-8 space-y-4">
      <div>
        <h3 className="text-xl font-semibold">{t('Link your WhatsApp number')}</h3>
        <p className="mt-1 text-muted">{t('Reports you send on WhatsApp will then show up in this account.')}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="field-label w-56">
          {t('WhatsApp number')}
          <input type="tel" required autoComplete="tel" placeholder="+91 98765 43210" value={phone} disabled={codeSent}
            onChange={e => setPhone(e.target.value)} className={`${fieldClass} !bg-white mt-1.5 font-normal`} />
        </label>
        {codeSent && (
          <label className="field-label w-36">
            {t('6-digit code')}
            <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={e => setCode(e.target.value)} className={`${fieldClass} !bg-white mt-1.5 font-normal`} />
          </label>
        )}
        <button type="submit" disabled={busy} className="btn btn-white">
          {busy ? t('Please wait…') : codeSent ? t('Confirm code') : t('Send code')}
        </button>
        {codeSent && (
          <button type="button" className={plainButton} onClick={() => { setCodeSent(false); setCode(''); setMessage(null); }}>
            {t('Change number')}
          </button>
        )}
      </div>
      {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'w-fit marked' : 'text-forest'}>{message.text}</p>}
    </form>
  );
};
