import { lazy, Suspense, type ComponentType } from "react";
import { Navigate, Outlet, Route, Routes, useLocation, useSearchParams } from "react-router";
import { AppShell } from "./components/AppShell";
import { Spinner } from "./components/ui/layout";
import { useSession } from "./lib/hooks";
import { CreateWeddingPage } from "./pages/auth/CreateWeddingPage";
import { LoginPage } from "./pages/auth/LoginPage";
import { SignupPage } from "./pages/auth/SignupPage";

// Each page is its own chunk, loaded on first visit: a guest opening /w/:slug
// does not download the charts and the forms of the app.
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(() => load().then((module) => ({ default: module[name] })));
}

const AcceptInvitePage = page(() => import("./pages/auth/AcceptInvitePage"), "AcceptInvitePage");
const AccountDetailPage = page(() => import("./pages/AccountDetailPage"), "AccountDetailPage");
const AccountsPage = page(() => import("./pages/AccountsPage"), "AccountsPage");
const AuditPage = page(() => import("./pages/AuditPage"), "AuditPage");
const BudgetPage = page(() => import("./pages/BudgetPage"), "BudgetPage");
const ContractDetailPage = page(() => import("./pages/ContractDetailPage"), "ContractDetailPage");
const ContractsPage = page(() => import("./pages/ContractsPage"), "ContractsPage");
const DashboardPage = page(() => import("./pages/DashboardPage"), "DashboardPage");
const GuestsPage = page(() => import("./pages/GuestsPage"), "GuestsPage");
const MonthlyPage = page(() => import("./pages/monthly/MonthlyPage"), "MonthlyPage");
const PublicWeddingPage = page(() => import("./pages/public/PublicWeddingPage"), "PublicWeddingPage");
const SettingsPage = page(() => import("./pages/SettingsPage"), "SettingsPage");

function FullPageSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner className="size-6" />
    </div>
  );
}

/** Everything under here needs a login and a wedding. */
function RequireSession() {
  const session = useSession();
  const location = useLocation();

  if (session.isPending) return <FullPageSpinner />;
  if (!session.data) return <Navigate to="/entrar" replace state={{ from: location.pathname }} />;
  // Logged in but in no wedding: removed from the only one, or never created it.
  if (!session.data.wedding) return <CreateWeddingPage />;

  return (
    <AppShell>
      <Suspense fallback={<FullPageSpinner />}>
        <Outlet />
      </Suspense>
    </AppShell>
  );
}

/** /pagamentos?installment_id=12 opened the payment form with that installment chosen, and still does. */
function OldPaymentsLink() {
  const [params] = useSearchParams();
  const installment = Number(params.get("installment_id"));
  return <Navigate to={installment ? `/mensal?pagar=${installment}` : "/mensal"} replace />;
}

/** Login and signup: someone already logged in goes straight to the app. */
function GuestOnly() {
  const session = useSession();
  if (session.isPending) return <FullPageSpinner />;
  if (session.data) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function App() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route element={<GuestOnly />}>
          <Route path="/entrar" element={<LoginPage />} />
          <Route path="/criar-conta" element={<SignupPage />} />
        </Route>
        <Route path="/convite/:token" element={<AcceptInvitePage />} />
        <Route path="/w/:slug" element={<PublicWeddingPage />} />

        <Route element={<RequireSession />}>
          <Route index element={<DashboardPage />} />
          <Route path="/mensal" element={<MonthlyPage />} />
          <Route path="/orcamento" element={<BudgetPage />} />
          <Route path="/contratos" element={<ContractsPage />} />
          {/* The vendor list became part of the contracts page; old links and bookmarks still work. */}
          <Route path="/fornecedores" element={<Navigate to="/contratos" replace />} />
          <Route path="/contratos/:id" element={<ContractDetailPage />} />
          {/* Three screens that became the monthly calendar; bookmarks and old e-mails still point at them. */}
          <Route path="/parcelas" element={<Navigate to="/mensal" replace />} />
          <Route path="/pagamentos" element={<OldPaymentsLink />} />
          <Route path="/extratos/*" element={<Navigate to="/mensal?abrir=extratos" replace />} />
          <Route path="/contas" element={<AccountsPage />} />
          <Route path="/contas/:id" element={<AccountDetailPage />} />
          <Route path="/convidados" element={<GuestsPage />} />
          <Route path="/historico" element={<AuditPage />} />
          <Route path="/configuracoes" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
