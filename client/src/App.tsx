import { lazy, Suspense } from "react";
import { Switch, Route, useLocation, Router as WouterRouter, type BaseLocationHook } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import Studio from "@/pages/studio";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Loader2 } from "lucide-react";
import NotFound from "@/pages/not-found";
import AppShell from "@/components/AppShell";
import { AuthGate } from "@/components/AuthGate";

/**
 * Pages are split into their own chunks. The home screen no longer has to
 * download the scanner, the simulator and the ONNX model plumbing before a
 * judge sees anything — each workspace loads when it is opened.
 */
const PatientArchive = lazy(() => import("@/pages/patient-archive"));
const Settings = lazy(() => import("@/pages/settings"));
const ClinicalGuidelines = lazy(() => import("@/pages/clinical-guidelines"));
const Validation = lazy(() => import("@/pages/validation"));
const Annotate = lazy(() => import("@/pages/annotate"));
const Esthetic = lazy(() => import("@/pages/esthetic"));
const DesignPage = lazy(() => import("@/pages/design-page"));

function RouteFallback() {
  return (
    <div className="min-h-[60vh] w-full flex flex-col items-center justify-center gap-3 text-white/60">
      <Loader2 className="w-6 h-6 animate-spin text-accent" aria-hidden="true" />
      <p className="text-sm" role="status">
        Loading workspace…
      </p>
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Switch>
        <Route path="/patient-archive" component={PatientArchive} />
        <Route path="/settings" component={Settings} />
        <Route path="/clinical-guidelines" component={ClinicalGuidelines} />
        <Route path="/validation" component={Validation} />
        <Route path="/annotate" component={Annotate} />
        <Route path="/esthetic" component={Esthetic} />
        <Route path="/design-page" component={DesignPage} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

// wouter's hash location keeps the query string inside the path, so "/esthetic?w=..." never matched the "/esthetic" route
// and every share link fell through to the 404 page. Routing uses the path only; the pages read the query themselves.
function usePathOnlyHashLocation() {
  const [loc, nav] = useHashLocation();
  const path = loc.split("?")[0];
  return [path || "/", nav] as const;
}

function Frame() {
  const [path] = useLocation();
  if (path === "/") return <Studio />;
  return (
    <AppShell>
      <Router />
    </AppShell>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <AuthGate>
          {import.meta.env.VITE_STATIC ? (
            // wouter hands back a readonly tuple from usePathOnlyHashLocation and BaseLocationHook declares a mutable one. The
            // hook never mutates the tuple, so the cast is safe; it can go when wouter widens BaseLocationHook's return type.
            // Left unfixed it made npx tsc --noEmit permanently red, and a check that always fails is a check nobody reads.
            <WouterRouter hook={usePathOnlyHashLocation as unknown as BaseLocationHook}><Frame /></WouterRouter>
          ) : <Frame />}
        </AuthGate>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
