import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'btn-main',
  secondary: '',
  outline: '',
  ghost: 'border-transparent hover:border-transparent hover:bg-sage/25',
  // Dark, not pink: pink says "go on", and this is the step to think about.
  destructive: 'btn-dark !bg-ink !border-ink',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({
  variant = 'primary', size = 'md', loading = false, leftIcon, rightIcon, fullWidth, disabled, className = '', children, ...props
}, ref) => (
  <button
    ref={ref}
    type="button"
    disabled={disabled || loading}
    aria-busy={loading}
    className={`btn ${VARIANTS[variant]} ${size === 'sm' ? 'btn-sm' : ''} ${fullWidth ? 'w-full' : ''} ${className}`}
    {...props}
  >
    {loading ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : leftIcon}
    {children}
    {!loading && rightIcon}
  </button>
));

Button.displayName = 'Button';
