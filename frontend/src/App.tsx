import { lazy, Suspense, useEffect } from 'react';
import {BrowserRouter, Navigate, Route, Routes} from 'react-router';
import {QueryClientProvider} from '@tanstack/react-query';
import {ThemeProvider} from '@/components/theme-provider';
import {useTheme} from '@/components/theme-context';
import {Layout} from '@/components/layout/layout';
import {BucketDetailShell} from '@/components/layout/bucket-detail-shell';
import {Dashboard} from '@/pages/Dashboard';
import {Buckets} from '@/pages/Buckets';
import {BucketObjects} from '@/pages/BucketObjects';
import {Toaster} from 'sonner';
import {queryClient} from '@/lib/query-client';
import {useAuthStore} from '@/store/auth-store';
import {ProtectedRoute} from '@/components/auth/ProtectedRoute';
import {routerBasename} from '@/lib/base-path';
import {LoadingSpinner} from '@/components/auth/LoadingSpinner';

// The overview, bucket list and object browser ship in the main chunk: they
// are where nearly every session starts. Every other page is split into its
// own chunk and fetched on first visit, which keeps zod, react-hook-form and
// the configuration editors out of the initial download.
const ObjectDetailsView = lazy(() =>
  import('@/components/buckets/ObjectDetailsView').then((m) => ({ default: m.ObjectDetailsView })),
);
const BucketPermissions = lazy(() => import('@/pages/BucketPermissions').then((m) => ({ default: m.BucketPermissions })));
const BucketWebsite = lazy(() => import('@/pages/BucketWebsite').then((m) => ({ default: m.BucketWebsite })));
const BucketSettings = lazy(() => import('@/pages/BucketSettings').then((m) => ({ default: m.BucketSettings })));
const BucketLifecycle = lazy(() => import('@/pages/BucketLifecycle').then((m) => ({ default: m.BucketLifecycle })));
const BucketCors = lazy(() => import('@/pages/BucketCors').then((m) => ({ default: m.BucketCors })));
const BucketUploads = lazy(() => import('@/pages/BucketUploads').then((m) => ({ default: m.BucketUploads })));
const Cluster = lazy(() => import('@/pages/Cluster').then((m) => ({ default: m.Cluster })));
const AccessControl = lazy(() => import('@/pages/AccessControl').then((m) => ({ default: m.AccessControl })));
const Login = lazy(() => import('@/pages/Login').then((m) => ({ default: m.Login })));

function ThemedToaster() {
  const { theme } = useTheme();
  return (
    <Toaster
      richColors
      position="bottom-right"
      theme={theme}
      toastOptions={{
        classNames: {
          toast:
            'rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] font-sans shadow-lg',
          title: 'text-[14px] font-medium',
          description: 'text-[13px] text-[var(--muted-foreground)]',
        },
      }}
    />
  );
}

function App() {
  const { initialize, isLoading } = useAuthStore();

  useEffect(() => {
    initialize();
  }, [initialize]);

  if (isLoading) {
    return <LoadingSpinner />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="system" storageKey="Noooste/garage-ui-theme">
        {/* basename keeps client-side routing working when the app is served
            from a subpath (issue #107); it is "/" for a root deployment. */}
        <BrowserRouter basename={routerBasename()}>
          {/* Outermost boundary: covers the login page and any lazy page
              rendered outside the layout's own boundary. */}
          <Suspense fallback={<LoadingSpinner />}>
          <Routes>
            <Route path="/login" element={<Login />} />

            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Dashboard />} />
              <Route path="buckets" element={<Buckets />} />
              <Route path="buckets/:bucketName" element={<BucketDetailShell />}>
                <Route index element={<Navigate to="objects" replace />} />
                <Route path="objects" element={<BucketObjects />} />
                <Route path="objects/*" element={<ObjectDetailsView />} />
                <Route path="permissions" element={<BucketPermissions />} />
                <Route path="lifecycle" element={<BucketLifecycle />} />
                <Route path="cors" element={<BucketCors />} />
                <Route path="website" element={<BucketWebsite />} />
                <Route path="uploads" element={<BucketUploads />} />
                <Route path="settings" element={<BucketSettings />} />
              </Route>
              <Route path="cluster" element={<Cluster />} />
              <Route path="access" element={<AccessControl />} />
            </Route>
          </Routes>
          </Suspense>
        </BrowserRouter>
        <ThemedToaster />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
