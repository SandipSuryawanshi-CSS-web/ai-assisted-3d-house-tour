import { lazy, Suspense, useEffect } from 'react';
import { useSession } from './stores/sessionStore';
import { useHashRoute } from './hooks/useHashRoute';
import { SignInPage } from './pages/SignInPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { Spinner, Toasts } from './components/ui';

const EditorPage = lazy(() => import('./pages/EditorPage'));
const ComparePage = lazy(() => import('./pages/ComparePage'));

export function App() {
  const { profile, ready, init } = useSession();
  const route = useHashRoute();
  useEffect(() => {
    void init();
  }, [init]);

  let body;
  if (!ready) body = <Center><Spinner label="Starting…" /></Center>;
  else if (!profile) body = <SignInPage />;
  else if (route.page === 'editor') body = <EditorPage key={route.projectId} projectId={route.projectId} />;
  else if (route.page === 'compare') body = <ComparePage projectId={route.projectId} a={route.a} b={route.b} />;
  else body = <ProjectsPage />;

  return (
    <>
      <Suspense fallback={<Center><Spinner label="Loading the 3D editor…" /></Center>}>{body}</Suspense>
      <Toasts />
    </>
  );
}

export function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full items-center justify-center">{children}</div>;
}
