import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect } from "react";

import { onAuthStateChange } from "@/lib/api";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { Toaster } from "@/components/Toaster/Toaster";
import styles from "./Root.module.scss";

function OnboardingGuard() {
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!user?.needs_onboarding) return;
    const pathname = router.state.location.pathname;
    if (pathname !== "/complete-registration" && pathname !== "/login") {
      void router.navigate({ to: "/complete-registration", replace: true });
    }
  }, [user, router]);

  return null;
}

function NotFoundComponent() {
  return (
    <div className={styles.screen}>
      <div className={styles.card}>
        <h1 className={styles.code}>404</h1>
        <h2 className={styles.notFoundTitle}>Page not found</h2>
        <p className={styles.description}>
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className={styles.actions}>
          <Link to="/" className={styles.primaryBtn}>
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className={styles.screen}>
      <div className={styles.card}>
        <h1 className={styles.errorTitle}>This page didn't load</h1>
        <p className={styles.description}>
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className={styles.actions}>
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className={styles.primaryBtn}
          >
            Try again
          </button>
          <a href="/" className={styles.secondaryBtn}>
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#FFFFFF" },
      { title: "Calazans Medicina e Diagnóstico" },
      { name: "description", content: "Gestão integrada da clínica e portal seguro do paciente." },
      { name: "author", content: "Calazans Medicina e Diagnóstico" },
      { property: "og:title", content: "Calazans Medicina e Diagnóstico" },
      {
        property: "og:description",
        content: "Gestão integrada da clínica e portal seguro do paciente.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "icon", href: "/favicon.png?v=2", type: "image/png" },
      { rel: "shortcut icon", href: "/favicon.png?v=2", type: "image/png" },
      { rel: "apple-touch-icon", href: "/favicon.png?v=2" },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  const router = useRouter();
  useEffect(() => {
    const subscription = onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        void queryClient.cancelQueries().then(() => {
          queryClient.clear();
          void router.navigate({ to: "/login", replace: true });
        });
      }
    });
    return () => subscription.unsubscribe();
  }, [queryClient, router]);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <OnboardingGuard />
        <HeadContent />
        <Outlet />
        <Toaster richColors position="top-right" />
      </AuthProvider>
    </QueryClientProvider>
  );
}
