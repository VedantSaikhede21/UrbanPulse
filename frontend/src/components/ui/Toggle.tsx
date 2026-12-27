import React, { forwardRef } from 'react';

export interface ToggleProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg';
}

const sizeStyles = {
  sm: { track: 'w-10 h-6', handle: 'w-4 h-4', translateOn: 'peer-checked:[&>span]:translate-x-4' },
  md: { track: 'w-12 h-7', handle: 'w-5 h-5', translateOn: 'peer-checked:[&>span]:translate-x-5' },
  lg: { track: 'w-14 h-8', handle: 'w-6 h-6', translateOn: 'peer-checked:[&>span]:translate-x-6' },
};

export const Toggle = forwardRef<HTMLInputElement, ToggleProps>(
  ({ label, description, size = 'md', disabled, id, className = '', ...props }, ref) => {
    const generatedId = React.useId();
    const toggleId = id || `toggle-${generatedId}`;
    const { track, handle, translateOn } = sizeStyles[size];

    return (
      <label className={`inline-flex items-start gap-3 cursor-pointer ${className}`}>
        <div className="relative flex items-center">
          <input
            ref={ref}
            type="checkbox"
            id={toggleId}
            role="switch"
            disabled={disabled}
            className="sr-only peer"
            aria-checked={props.checked}
            {...props}
          />
          <span
            className={`
              relative inline-block rounded-full transition-all duration-200 ease-out
              peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-forest
              peer-checked:bg-forest
              peer-disabled:opacity-50 peer-disabled:cursor-not-allowed
              ${translateOn}
              ${track}
              bg-sage
            `}
            aria-hidden="true"
          >
            <span
              className={`
                absolute top-1/2 left-1 -translate-y-1/2 rounded-full bg-card
                transition-transform duration-200 ease-out
                ${handle}
              `}
              aria-hidden="true"
            />
          </span>
          {/* Touch target expansion for accessibility */}
          <span className="absolute inset-0 -inset-2" aria-hidden="true" />
        </div>
        {(label || description) && (
          <div className="flex flex-col leading-tight pt-0.5">
            {label && (
              <span className={`font-semibold ${disabled ? 'text-muted' : 'text-ink'}`}>
                {label}
              </span>
            )}
            {description && (
              <span className="text-sm text-muted">{description}</span>
            )}
          </div>
        )}
      </label>
    );
  }
);

Toggle.displayName = 'Toggle';