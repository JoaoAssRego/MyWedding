import * as RadixDialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  FileSpreadsheet,
  FileText,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Settings,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useApiMutation, useCurrentSession } from "@/lib/hooks";
import { SESSION_KEY } from "@/lib/queryClient";
import type { SessionData } from "@/lib/types";
import { Button } from "./ui/button";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Another address that belongs to this item, reached from its page and not from the menu. */
  also?: string;
}

const NAV: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Visão geral",
    items: [
      { to: "/", label: "Painel", icon: LayoutDashboard },
      { to: "/mensal", label: "Controle mensal", icon: Wallet },
    ],
  },
  {
    heading: "Compromissos",
    items: [
      { to: "/contratos", label: "Contratos", icon: FileText, also: "/orcamento" },
      { to: "/parcelas", label: "Parcelas", icon: CalendarClock },
    ],
  },
  {
    heading: "Dinheiro",
    items: [
      { to: "/pagamentos", label: "Pagamentos", icon: Receipt },
      { to: "/contas", label: "Contas", icon: Landmark },
      { to: "/extratos", label: "Extratos", icon: FileSpreadsheet },
    ],
  },
  {
    heading: "Casamento",
    items: [
      { to: "/convidados", label: "Convidados", icon: Users },
      { to: "/historico", label: "Histórico", icon: History },
      { to: "/configuracoes", label: "Configurações", icon: Settings },
    ],
  },
];

function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
        <rect width="32" height="32" rx="8" className="fill-accent" />
        <circle cx="12.5" cy="16" r="6" fill="none" stroke="#faf7f2" strokeWidth="2" />
        <circle cx="19.5" cy="16" r="6" fill="none" stroke="#f0cdbf" strokeWidth="2" />
      </svg>
      <span className="font-display text-xl tracking-tight">MyWedding</span>
    </span>
  );
}

function Countdown({ days }: { days: number | null }) {
  if (days === null) return <span>Data ainda não definida</span>;
  if (days > 1) return <span>Faltam {days} dias</span>;
  if (days === 1) return <span>É amanhã</span>;
  if (days === 0) return <span>É hoje</span>;
  return <span>Já aconteceu</span>;
}

function Sidebar({ session, onNavigate }: { session: SessionData; onNavigate?: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const wedding = session.wedding!;

  const switchWedding = useApiMutation((weddingId: number) =>
    api.put<SessionData>("/session/wedding", { wedding_id: weddingId }),
  );
  const logout = useApiMutation(() => api.delete("/session"), {
    onSuccess: () => {
      queryClient.clear();
      queryClient.setQueryData(SESSION_KEY, null);
      navigate("/entrar");
    },
  });

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-5 pb-4">
        <Brand />
      </div>

      <div className="mx-3 rounded-lg bg-sunken px-3 py-2.5">
        {session.memberships.length > 1 ? (
          <label className="block">
            <span className="sr-only">Casamento</span>
            <select
              className="w-full truncate bg-transparent text-sm font-medium text-ink"
              value={wedding.id}
              onChange={(event) => switchWedding.mutate(Number(event.target.value))}
            >
              {session.memberships.map((membership) => (
                <option key={membership.wedding_id} value={membership.wedding_id}>
                  {membership.wedding_name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="truncate text-sm font-medium text-ink">{wedding.name}</p>
        )}
        <p className="mt-0.5 text-xs text-ink-soft">
          <Countdown days={wedding.days_until_wedding} />
        </p>
      </div>

      <nav className="mt-4 flex-1 space-y-5 overflow-y-auto px-3 pb-4" aria-label="Principal">
        {NAV.map((group) => (
          <div key={group.heading}>
            <p className="px-3 text-[11px] font-medium tracking-wider text-muted uppercase">{group.heading}</p>
            <ul className="mt-1.5 space-y-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.to === "/"}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                        isActive || (item.also && pathname.startsWith(item.also))
                          ? "bg-accent-soft font-medium text-accent-strong"
                          : "text-ink-soft hover:bg-sunken hover:text-ink",
                      )
                    }
                  >
                    <item.icon className="size-4 shrink-0" />
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="flex items-center gap-3 border-t border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{session.user.name}</p>
          <p className="truncate text-xs text-muted">{session.user.email}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Sair" title="Sair" disabled={logout.isPending} onClick={() => logout.mutate()}>
          <LogOut />
        </Button>
      </div>
    </div>
  );
}

/** The frame of every authenticated page: navigation on the left, content on the right. */
export function AppShell({ children }: { children: ReactNode }) {
  const session = useCurrentSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();

  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-line bg-surface lg:block">
        <Sidebar session={session} />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-3 backdrop-blur lg:hidden">
        <Brand />
        <RadixDialog.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <RadixDialog.Trigger asChild>
            <Button variant="ghost" size="icon" aria-label="Abrir menu">
              <Menu />
            </Button>
          </RadixDialog.Trigger>
          <RadixDialog.Portal>
            <RadixDialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-ink/40" />
            <RadixDialog.Content className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-surface shadow-pop" aria-describedby={undefined}>
              <RadixDialog.Title className="sr-only">Menu</RadixDialog.Title>
              <RadixDialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label="Fechar menu" className="absolute top-4 right-3">
                  <X />
                </Button>
              </RadixDialog.Close>
              <Sidebar session={session} onNavigate={() => setMenuOpen(false)} />
            </RadixDialog.Content>
          </RadixDialog.Portal>
        </RadixDialog.Root>
      </header>

      {/* The dashboard is a grid of panels and uses a wide screen; lists and forms read better in a narrower column. */}
      <main className={cn("mx-auto px-4 py-6 sm:px-8 sm:py-8", pathname === "/" ? "max-w-[92.5rem]" : "max-w-6xl")}>{children}</main>
    </div>
  );
}
