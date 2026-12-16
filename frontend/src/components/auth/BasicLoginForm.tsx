import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAuthStore } from '@/store/auth-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/section';
import { LogIn } from 'lucide-react';
import type { AuthConfig } from '@/types/auth';
import { safeReturnUrl } from '@/lib/return-url';

interface BasicLoginFormProps {
  showOIDC?: boolean;
  config?: AuthConfig | null;
}

export function BasicLoginForm({ showOIDC = false, config }: BasicLoginFormProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { loginAdmin, loginOIDC } = useAuthStore();

  const returnUrl = safeReturnUrl(searchParams.get('returnUrl'));
  const providerName = config?.oidc?.provider || 'single sign-on';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await loginAdmin(username, password);
      navigate(returnUrl);
    } catch {
      // The store shows the error toast.
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Username" htmlFor="username">
          <Input
            id="username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            disabled={isLoading}
            autoComplete="username"
            autoFocus
          />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            disabled={isLoading}
            autoComplete="current-password"
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={isLoading || !username || !password}>
          {isLoading ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      {showOIDC && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 text-[12.5px] text-[var(--muted-foreground)]">
            <span className="h-px flex-1 bg-[var(--border)]" />
            or
            <span className="h-px flex-1 bg-[var(--border)]" />
          </div>
          <Button type="button" variant="secondary" size="lg" className="w-full" onClick={loginOIDC}>
            <LogIn />
            Continue with {providerName}
          </Button>
        </div>
      )}
    </div>
  );
}
