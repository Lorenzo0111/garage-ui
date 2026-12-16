import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAuthStore } from '@/store/auth-store';
import { BasicLoginForm } from '@/components/auth/BasicLoginForm';
import { OIDCLoginView } from '@/components/auth/OIDCLoginView';
import { TokenLoginForm } from '@/components/auth/TokenLoginForm';
import { LoadingSpinner } from '@/components/auth/LoadingSpinner';
import { AuthFrame } from '@/components/auth/AuthFrame';
import { safeReturnUrl } from '@/lib/return-url';

export function Login() {
  const { config, isLoading, initialize, isAuthenticated } = useAuthStore();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const loginSuccess = searchParams.get('login');
  const returnUrl = safeReturnUrl(searchParams.get('returnUrl'));

  useEffect(() => {
    if (loginSuccess === 'success') {
      initialize().then(() => {
        navigate(returnUrl);
      });
    }
  }, [loginSuccess, initialize, navigate, returnUrl]);

  useEffect(() => {
    if (isAuthenticated && !loginSuccess) {
      navigate(returnUrl);
    }
  }, [isAuthenticated, navigate, returnUrl, loginSuccess]);

  if (isLoading || loginSuccess === 'success') {
    return <LoadingSpinner />;
  }

  // No auth enabled, redirect to dashboard immediately
  if (config && !config.admin.enabled && !config.oidc.enabled && !config.token.enabled) {
    navigate('/');
    return null;
  }

  const showAdmin = config?.admin.enabled || false;
  const showOIDC = config?.oidc.enabled || false;
  const showToken = config?.token.enabled || false;

  // Token-only auth (zero-config fallback)
  if (showToken && !showAdmin && !showOIDC) {
    return (
      <AuthFrame description="Enter the admin token of your Garage cluster.">
        <TokenLoginForm />
      </AuthFrame>
    );
  }

  // Both admin and OIDC enabled
  if (showAdmin && showOIDC) {
    return (
      <AuthFrame description="Use your console account or single sign-on.">
        <BasicLoginForm showOIDC={true} config={config} />
      </AuthFrame>
    );
  }

  // Only OIDC
  if (showOIDC) {
    return <OIDCLoginView />;
  }

  // Only admin
  if (showAdmin) {
    return (
      <AuthFrame description="Use the console account set in the Garage UI configuration.">
        <BasicLoginForm />
      </AuthFrame>
    );
  }

  return <LoadingSpinner />;
}
