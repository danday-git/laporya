import { forwardRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { Eye, EyeOff, LockKeyhole, type LucideIcon } from 'lucide-react';
import { tr } from '../lib/i18n';

type InputProps = ComponentPropsWithoutRef<'input'>;

export const AuthInput = forwardRef<HTMLInputElement, InputProps & {
  icon: LucideIcon;
  trailing?: ReactNode;
}>(function AuthInput({ icon: Icon, trailing, placeholder = ' ', ...props }, ref) {
  return (
    <div className="login-input" data-invalid={props['aria-invalid']}>
      <Icon className="login-field-icon" size={17} aria-hidden="true" />
      <input {...props} placeholder={placeholder} ref={ref} />
      {trailing}
    </div>
  );
});

export const AuthPasswordInput = forwardRef<HTMLInputElement, InputProps & { confirmation?: boolean }>(
  function AuthPasswordInput({ id, confirmation, ...props }, ref) {
    const [visible, setVisible] = useState(false);
    const label = confirmation
      ? visible ? 'Sembunyikan konfirmasi kata sandi' : 'Tampilkan konfirmasi kata sandi'
      : visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi';
    return (
      <AuthInput
        {...props} ref={ref} id={id} icon={LockKeyhole}
        type={visible ? 'text' : 'password'} spellCheck={false} autoCapitalize="none"
        trailing={
          <button
            className="icon-button login-visibility" type="button" aria-controls={id}
            aria-label={tr(label)}
            onClick={() => setVisible((current) => !current)}
          >
            {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
          </button>
        }
      />
    );
  },
);
