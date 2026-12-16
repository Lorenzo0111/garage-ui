import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAuthStore } from '@/store/auth-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/section';
import { safeReturnUrl } from '@/lib/return-url';

export function TokenLoginForm() {
  const [token, setToken] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { loginToken } = useAuthStore();

  const returnUrl = safeReturnUrl(searchParams.get('returnUrl'));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await loginToken(token);
      navigate(returnUrl);
    } catch {
      // The store shows the error toast.
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field label="Admin token" htmlFor="admin-token" hint="The admin_token from the [admin] section of garage.toml.">
        <Input
          id="admin-token"
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          required
          disabled={isLoading}
          autoComplete="off"
          autoFocus
          className="font-mono"
        />
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={isLoading || !token}>
        {isLoading ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
