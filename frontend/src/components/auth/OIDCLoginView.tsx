import { useAuthStore } from '@/store/auth-store';
import { Button } from '@/components/ui/button';
import { LogIn } from 'lucide-react';
import { AuthFrame } from './AuthFrame';

export function OIDCLoginView() {
  const { config, loginOIDC } = useAuthStore();
  const providerName = config?.oidc.provider || 'single sign-on';

  return (
    <AuthFrame description={`Use your ${providerName} account. You'll come back here once you're signed in.`}>
      <Button onClick={loginOIDC} className="w-full" size="lg">
        <LogIn />
        Continue with {providerName}
      </Button>
    </AuthFrame>
  );
}
