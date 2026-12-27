import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { Notice } from '../ui/kit';
import { Logo } from './Logo';

type AuthVariant = 'citizen' | 'staff';

interface AuthLayoutProps {
  variant: AuthVariant;
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Offers the way over to the other sign-in page. */
  switcher?: boolean;
}

const SIDE: Record<AuthVariant, { picture: string; title: string; lines: string[] }> = {
  citizen: {
    picture: 'creek-day',
    title: 'Tell the city. Then watch it get fixed.',
    lines: ['Add a photo and pin the spot.', 'It goes to the right team, with a deadline.', 'You see every step until it is done.'],
  },
  staff: {
    picture: 'creek-night',
    title: 'The work of the day, in order.',
    lines: ['The most urgent reports come first.', 'Each one says why it is urgent.', 'A photo of the repair closes it.'],
  },
};

/** The frame of every page before sign-in: the form on the left, the city on the right. */
export const AuthLayout: React.FC<AuthLayoutProps> = ({ variant, title, subtitle, children, footer, switcher }) => {
  const side = SIDE[variant];
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-5 pb-12 pt-6 md:px-12">
        <Logo />
        <div className="mx-auto my-auto w-full max-w-[430px] py-10">
          {switcher && (
            <nav aria-label="Who is signing in" className="segmented mb-8">
              <Link to="/auth/citizen-login" aria-current={variant === 'citizen' ? 'page' : undefined}>Resident</Link>
              <Link to="/auth/staff-login" aria-current={variant === 'staff' ? 'page' : undefined}>City staff</Link>
            </nav>
          )}
          <h1 className="text-balance text-[2.6rem]">{title}</h1>
          <p className="mb-8 mt-3 text-lg text-muted">{subtitle}</p>
          {children}
          {footer && <div className="mt-8 border-t border-line pt-5 text-muted">{footer}</div>}
        </div>
      </div>
      <aside className="on-forest relative hidden overflow-hidden bg-forest lg:block">
        <img src={`/story/v2/img/${side.picture}.webp`} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-x-6 bottom-6 rounded-2xl bg-ink px-8 py-7 text-paper">
          <h2 className="text-[2rem]">{side.title}</h2>
          <ul className="mt-4 grid gap-x-8 gap-y-2 text-mist xl:grid-cols-3">
            {side.lines.map(line => <li key={line}>{line}</li>)}
          </ul>
        </div>
      </aside>
    </div>
  );
};

interface FieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  hint?: string;
}

const Hint: React.FC<{ id?: string; children?: string }> = ({ id, children }) =>
  children ? <p id={id} className="mt-1.5 text-sm text-muted">{children}</p> : null;

export const TextField: React.FC<FieldProps & { type?: 'text' | 'email' }> = ({ id, label, type = 'text', onChange, hint, ...input }) => (
  <div className="mb-5">
    <label htmlFor={id} className="field-label">{label}</label>
    <input
      id={id} name={id} type={type} aria-describedby={hint ? `${id}-hint` : undefined}
      onChange={e => onChange(e.target.value)} className="field" {...input}
    />
    <Hint id={`${id}-hint`}>{hint}</Hint>
  </div>
);

export const PasswordField: React.FC<FieldProps & { minLength?: number }> = ({ id, label, onChange, hint, autoComplete = 'current-password', ...input }) => {
  const [show, setShow] = useState(false);
  return (
    <div className="mb-5">
      <label htmlFor={id} className="field-label">{label}</label>
      <div className="relative">
        <input
          id={id} name={id} type={show ? 'text' : 'password'} autoComplete={autoComplete}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={e => onChange(e.target.value)} className="field !pr-12" {...input}
        />
        <button
          type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
          className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-sage/30 hover:text-ink"
        >
          {show ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
      <Hint id={`${id}-hint`}>{hint}</Hint>
    </div>
  );
};

export const AuthAlert: React.FC<{ variant: 'error' | 'success'; message: string }> = ({ variant, message }) => (
  <Notice role="alert" late={variant === 'error'}>{message}</Notice>
);

/** What a page says after an action that needs no more typing. */
export const AuthSuccess: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <Notice title={title}>{children}</Notice>
);

export const AuthLink: React.FC<{ to: string; children: React.ReactNode }> = ({ to, children }) => (
  <Link to={to} className="link font-semibold text-ink">{children}</Link>
);
