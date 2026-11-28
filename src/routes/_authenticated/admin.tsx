import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Loader2,
  LayoutGrid,
  Wallet,
  Users,
  ShieldCheck,
  LogOut,
  Search,
  Snowflake,
  Sun,
  RefreshCw,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Calendar,
  List,
  Activity,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ArrowDownLeft,
  Globe,
  MessageSquare,
  Plus,
  FileText,
  CreditCard,
  History,
  IdCard,
  Mail,
  KeyRound,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Layers,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { EmailTemplateButton, EmailTemplatesSection } from "@/components/EmailTemplateModal";
import {
  consolidate30DayWithdrawals,
  consolidate7DayWithdrawals,
  type ConsolidatedWithdrawalBatch,
} from "@/lib/withdrawal-consolidation";
import { supabase } from "@/integrations/supabase/client";
import {
  verifyAdminCode,
  checkAdminToken,
  adminOverview,
  adminAddBalance,
  adminRemoveBalance,
  adminSetFreeze,
  adminSetRegion,
  adminListUsers,
  adminListWithdrawals,
  adminUpdateWithdrawalStatus,
  adminUpdateWithdrawalNote,
  adminSetAccountAge,
  adminListTransactions,
  adminGlobalSearch,
  adminListAuditLogs,
  adminListKyc,
  adminReviewKyc,
} from "@/lib/admin.functions";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin Operations — Moonlight Wallet" },
      { name: "description", content: "Moonlight internal operations and ledger suite." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Admin,
});

const ADMIN_CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "INR",
  "PHP",
  "SGD",
  "AUD",
  "CAD",
  "JPY",
  "CHF",
] as const;
const REGIONS = ["INDIA", "EUROPE", "PHILIPPINES", "GLOBAL"] as const;

export const COUNTRY_REGION_OPTIONS = [
  {
    region: "INDIA" as const,
    countryCode: "IN",
    preferredCurrency: "INR",
    flag: "🇮🇳",
    label: "India",
    methods: "UPI, IMPS, NetBanking",
  },
  {
    region: "EUROPE" as const,
    countryCode: "DE",
    preferredCurrency: "EUR",
    flag: "🇩🇪",
    label: "Germany / Europe",
    methods: "SEPA Instant, IBAN Bank Transfer",
  },
  {
    region: "EUROPE" as const,
    countryCode: "FR",
    preferredCurrency: "EUR",
    flag: "🇫🇷",
    label: "France / Eurozone",
    methods: "SEPA Instant, Eurozone Rails",
  },
  {
    region: "GLOBAL" as const,
    countryCode: "GB",
    preferredCurrency: "GBP",
    flag: "🇬🇧",
    label: "United Kingdom",
    methods: "Faster Payments, Sort Code",
  },
  {
    region: "GLOBAL" as const,
    countryCode: "US",
    preferredCurrency: "USD",
    flag: "🇺🇸",
    label: "United States",
    methods: "ACH, Fedwire, Domestic Routing",
  },
  {
    region: "PHILIPPINES" as const,
    countryCode: "PH",
    preferredCurrency: "PHP",
    flag: "🇵🇭",
    label: "Philippines",
    methods: "GCash, Maya, InstaPay",
  },
  {
    region: "GLOBAL" as const,
    countryCode: "GL",
    preferredCurrency: "USD",
    flag: "🌐",
    label: "Global / International",
    methods: "SWIFT, Multi-currency Wire",
  },
] as const;

type Section =
  | "overview"
  | "withdrawals"
  | "transactions"
  | "balance"
  | "users"
  | "controls"
  | "search"
  | "kyc"
  | "activity"
  | "emails";

const NAV: { id: Section; label: string; icon: typeof LayoutGrid }[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "withdrawals", label: "Withdrawals", icon: ArrowUpRight },
  { id: "users", label: "Users & Wallets", icon: Users },
  { id: "balance", label: "Balance Control", icon: Wallet },
  { id: "transactions", label: "Transactions", icon: List },
  { id: "controls", label: "Account Controls", icon: ShieldCheck },
  { id: "search", label: "Global Search", icon: Search },
  { id: "kyc", label: "KYC Review", icon: IdCard },
  { id: "activity", label: "Security & Audit", icon: Activity },
  { id: "emails", label: "Email Templates", icon: Mail },
];

type AdminUser = {
  id: string;
  user_id: string;
  wallet_code: string;
  balance_usd: number;
  status: string;
  is_frozen: boolean;
  full_name: string;
  email: string;
  region: string;
  country_code?: string;
  preferred_currency?: string;
  is_admin_region?: boolean;
  created_at: string;
  account_age_hours: number;
  account_age_days: number;
  activity_count: number;
};

type WithdrawalItem = {
  id: string;
  reference: string;
  user_id: string;
  wallet_id: string;
  amount: number;
  currency: string;
  amount_usd: number;
  fee: number;
  fee_usd: number;
  method: string;
  upi_id: string | null;
  provider: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  reason: string | null;
  status: string;
  transaction_id: string | null;
  created_at: string;
  updated_at: string;
};

type Overview = Awaited<ReturnType<typeof adminOverview>>;

function Admin() {
  const navigate = useNavigate();
  const verifyFn = useServerFn(verifyAdminCode);
  const check = useServerFn(checkAdminToken);
  const overviewFn = useServerFn(adminOverview);
  const listFn = useServerFn(adminListUsers);
  const listWithdrawalsFn = useServerFn(adminListWithdrawals);

  const [token, setToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authCode, setAuthCode] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [section, setSection] = useState<Section>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = typeof window !== "undefined" ? sessionStorage.getItem("ml_admin_token") : null;
    if (!t) {
      setCheckingAuth(false);
      return;
    }
    check({ data: { token: t } })
      .then((r) => {
        if (r?.ok) {
          setToken(t);
        } else {
          sessionStorage.removeItem("ml_admin_token");
        }
      })
      .catch((err) => {
        console.warn("[Admin] Saved token check failed:", err);
        sessionStorage.removeItem("ml_admin_token");
      })
      .finally(() => {
        setCheckingAuth(false);
      });
  }, [check]);

  async function handleAuthenticate(codeToUse?: string) {
    const targetCode = (codeToUse ?? authCode).trim();
    if (!targetCode) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await verifyFn({ data: { code: targetCode } });
      if (!res.ok) {
        setAuthError(res.error || "Authentication failed. Incorrect security code.");
        toast.error(res.error || "Authentication failed.");
        return;
      }
      sessionStorage.setItem("ml_admin_token", res.token);
      setToken(res.token);
      toast.success("Security Clearance Verified — Admin Session Established");
    } catch (err) {
      const msg = (err as Error)?.message || "Security verification timeout.";
      setAuthError(msg);
      toast.error(msg);
    } finally {
      setAuthBusy(false);
    }
  }

  const refresh = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [oRes, lRes, wRes] = await Promise.allSettled([
        overviewFn({ data: { token } }),
        listFn({ data: { token } }),
        listWithdrawalsFn({ data: { token } }),
      ]);

      if (oRes.status === "fulfilled") {
        setOverview(oRes.value);
      }
      if (lRes.status === "fulfilled") {
        setUsers((lRes.value?.users as AdminUser[]) || []);
      }
      if (wRes.status === "fulfilled") {
        setWithdrawals((wRes.value?.withdrawals as WithdrawalItem[]) || []);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, overviewFn, listFn, listWithdrawalsFn]);

  useEffect(() => {
    if (token) {
      refresh();
    }
  }, [token, refresh]);

  function exit() {
    sessionStorage.removeItem("ml_admin_token");
    setToken(null);
    navigate({ to: "/dashboard" });
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <p className="text-xs text-muted-foreground font-medium">
          Verifying administrative clearance...
        </p>
        <button
          type="button"
          onClick={() => setCheckingAuth(false)}
          className="mt-2 text-[11px] text-muted-foreground hover:text-foreground underline cursor-pointer"
        >
          Cancel and enter code manually
        </button>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="mx-auto max-w-sm pt-8 sm:pt-12 pb-12 animate-fade-up">
        <div className="mb-6">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors py-1.5"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Back to Dashboard
          </Link>
        </div>

        <div className="rounded-3xl border border-border/70 bg-card/90 p-7 sm:p-8 shadow-card text-center space-y-6 backdrop-blur-xl relative overflow-hidden">
          <div className="pointer-events-none absolute -top-16 -right-16 h-36 w-36 rounded-full bg-primary/10 blur-[50px]" />

          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 border border-primary/20 text-primary shadow-xs">
            <KeyRound className="h-7 w-7" strokeWidth={1.75} />
          </div>

          <div>
            <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold text-amber-500 tracking-widest uppercase mb-1">
              <ShieldCheck className="h-3.5 w-3.5 text-amber-500" />
              <span>Institutional Clearance</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Moonlight Control Center
            </h1>
            <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">
              Enter clearance authorization code to open the internal treasury ledger terminal.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAuthenticate();
            }}
            className="space-y-4"
          >
            <div>
              <Input
                type="password"
                inputMode="numeric"
                autoFocus
                placeholder="••••••••"
                value={authCode}
                onChange={(e) => setAuthCode(e.target.value)}
                className="h-12 rounded-2xl text-center font-mono text-lg tracking-[0.4em] bg-background/60 border-border/60 focus:border-ring focus:ring-1 focus:ring-ring/20"
                maxLength={32}
              />
              {authError && (
                <p className="mt-1.5 text-xs text-destructive text-center font-medium">
                  {authError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={authBusy || !authCode.trim()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-bold tracking-wider uppercase text-primary-foreground transition-all hover:opacity-95 active:scale-[0.98] disabled:opacity-50 shadow-soft cursor-pointer touch-manipulation"
            >
              {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Authenticate Terminal"}
            </button>
          </form>

          <div className="pt-2 border-t border-border/40 text-[10px] text-muted-foreground/70 space-y-1">
            <p>HMAC-SHA256 Signed Session · Rate Limited</p>
            <p>Direct institutional access for Moonlight internal operations.</p>
          </div>
        </div>
      </div>
    );
  }

  const pendingWdCount = withdrawals.filter((w) => w.status === "PROCESSING").length;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-20 animate-fade-in">
      {/* Top Admin Master Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Operational Master Terminal</span>
            </span>
            <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-500">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Security Clearance Active
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Moonlight Control Center
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Institutional management of wallets, balances, clearing rails, payouts, and compliance logs.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={refresh}
            disabled={loading}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-semibold text-foreground transition-colors cursor-pointer shadow-xs"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            <span>Refresh</span>
          </button>
          <button
            onClick={exit}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-destructive/20 bg-destructive/10 hover:bg-destructive/20 text-xs font-semibold text-destructive transition-colors cursor-pointer shadow-xs"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit Terminal</span>
          </button>
        </div>
      </div>

      {/* Primary Top Tab Navigation Bar */}
      <div className="border-b border-border/60 pb-1">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {NAV.map((n) => {
            const Icon = n.icon;
            const isActive = section === n.id;
            const badgeCount =
              n.id === "withdrawals"
                ? pendingWdCount
                : n.id === "users"
                  ? users.length
                  : undefined;

            return (
              <button
                key={n.id}
                onClick={() => setSection(n.id)}
                className={cn(
                  "flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer touch-manipulation whitespace-nowrap shrink-0",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-card/80 border border-border/60 text-muted-foreground hover:text-foreground hover:bg-secondary/70",
                )}
              >
                <Icon className="h-4 w-4" strokeWidth={isActive ? 2 : 1.75} />
                <span>{n.label}</span>
                {badgeCount !== undefined && badgeCount > 0 && (
                  <span
                    className={cn(
                      "px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none",
                      isActive
                        ? "bg-white/25 text-white"
                        : n.id === "withdrawals"
                          ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          : "bg-secondary text-foreground",
                    )}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Tab View */}
      <main className="w-full">
        {section === "overview" && (
          <OverviewSection
            data={overview}
            users={users}
            withdrawals={withdrawals}
            onSelectTab={setSection}
          />
        )}
        {section === "withdrawals" && (
          <WithdrawalsSection token={token} withdrawals={withdrawals} onDone={refresh} />
        )}
        {section === "transactions" && <TransactionsSection token={token} />}
        {section === "balance" && <BalanceSection token={token} users={users} onDone={refresh} />}
        {section === "users" && (
          <UsersSection users={users} withdrawals={withdrawals} token={token} onDone={refresh} />
        )}
        {section === "controls" && (
          <ControlsSection
            token={token}
            users={users}
            onDone={refresh}
            onSelectTab={setSection}
          />
        )}
        {section === "search" && (
          <GlobalSearchSection
            token={token}
            onSelectUser={() => {
              setSection("balance");
            }}
          />
        )}
        {section === "kyc" && <KycSection token={token} />}
        {section === "activity" && <ActivitySection token={token} />}
        {section === "emails" && <EmailTemplatesSection withdrawals={withdrawals} users={users} />}
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-2 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function OverviewSection({
  data,
  users,
  withdrawals,
  onSelectTab,
}: {
  data: Overview | null;
  users: AdminUser[];
  withdrawals: WithdrawalItem[];
  onSelectTab?: (s: Section) => void;
}) {
  const fallbackOverview: Overview = useMemo(() => {
    const weekAgo = Date.now() - 7 * 864e5;
    return {
      totalUsers: users.length,
      newSignups: users.filter((u) => new Date(u.created_at).getTime() >= weekAgo).length,
      totalBalanceUsd: users.reduce((a, x) => a + Number(x.balance_usd || 0), 0),
      frozen: users.filter((x) => x.is_frozen).length,
      totalTransactions: 0,
      totalWithdrawals: withdrawals.length,
      pendingWithdrawals: withdrawals.filter((w) => w.status === "PROCESSING").length,
      recentTransactions: [] as NonNullable<Overview>["recentTransactions"],
      recentActions: [] as NonNullable<Overview>["recentActions"],
    };
  }, [users, withdrawals]);

  const activeData = data || fallbackOverview;
  const recent = [...users].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6);
  const pendingWdCount = withdrawals.filter((w) => w.status === "PROCESSING").length;

  return (
    <div className="space-y-6">
      {/* Quick Launchpad */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => onSelectTab?.("balance")}
          className="p-3.5 rounded-2xl border border-primary/30 bg-primary/5 hover:bg-primary/10 transition-all text-left flex items-center justify-between group cursor-pointer shadow-xs"
        >
          <div>
            <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Balance Console</p>
            <p className="text-xs text-foreground font-semibold mt-0.5">+ Credit / − Debit</p>
          </div>
          <Wallet className="h-4 w-4 text-primary group-hover:scale-110 transition-transform" />
        </button>

        <button
          onClick={() => onSelectTab?.("withdrawals")}
          className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 transition-all text-left flex items-center justify-between group cursor-pointer shadow-xs"
        >
          <div>
            <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">Pending Payouts</p>
            <p className="text-xs text-foreground font-semibold mt-0.5">{pendingWdCount} Awaiting Review</p>
          </div>
          <ArrowUpRight className="h-4 w-4 text-amber-500 group-hover:scale-110 transition-transform" />
        </button>

        <button
          onClick={() => onSelectTab?.("controls")}
          className="p-3.5 rounded-2xl border border-blue-500/30 bg-blue-500/5 hover:bg-blue-500/10 transition-all text-left flex items-center justify-between group cursor-pointer shadow-xs"
        >
          <div>
            <p className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider">Account Policies</p>
            <p className="text-xs text-foreground font-semibold mt-0.5">Regions &amp; Freeze</p>
          </div>
          <ShieldCheck className="h-4 w-4 text-blue-500 group-hover:scale-110 transition-transform" />
        </button>

        <button
          onClick={() => onSelectTab?.("users")}
          className="p-3.5 rounded-2xl border border-border bg-card hover:bg-secondary/70 transition-all text-left flex items-center justify-between group cursor-pointer shadow-xs"
        >
          <div>
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">User Directory</p>
            <p className="text-xs text-foreground font-semibold mt-0.5">{users.length} Registered</p>
          </div>
          <Users className="h-4 w-4 text-muted-foreground group-hover:scale-110 transition-transform" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Total users" value={activeData.totalUsers} />
        <Stat label="New signups (7d)" value={activeData.newSignups} />
        <Stat label="Total wallet balance" value={formatMoney(activeData.totalBalanceUsd, "USD")} />
        <Stat label="Total transactions" value={activeData.totalTransactions} />
        <Stat label="Total withdrawals" value={activeData.totalWithdrawals ?? withdrawals.length} />
        <Stat label="Pending withdrawals" value={activeData.pendingWithdrawals ?? pendingWdCount} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Recent users">
          {recent.map((u) => (
            <Row
              key={u.id}
              left={u.full_name}
              sub={u.wallet_code}
              right={formatMoney(Number(u.balance_usd), "USD")}
            />
          ))}
        </Panel>
        <Panel title="Recent transactions">
          {activeData.recentTransactions.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium capitalize text-foreground">
                  {`${t.sender_name ?? "Moonlight"} → ${t.recipient_name ?? "Moonlight"}`}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {`${t.kind.replace("_", " ")} · ${new Date(t.created_at).toLocaleString()}`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {formatMoney(Number(t.amount), t.currency)}
                </span>
                <EmailTemplateButton
                  data={{
                    type: t.kind === "withdrawal" ? "kyc_hold" : "kyc_approved_key",
                    recipientName: t.recipient_name || "Valued Customer",
                    senderName: t.sender_name || "Brooklyn",
                    amount: t.amount,
                    currency: t.currency,
                    reference: t.reference,
                    date: new Date(t.created_at).toLocaleString(),
                    status: "COMPLETED",
                    destination: (t as any).upi_id || (t as any).destination || (t as any).account_number || (t as any).recipient_wallet_code || t.recipient_name || "Bank Account",
                    recipientEmail: (t as any).email || undefined,
                    recipientPhone: (t as any).phone || undefined,
                  }}
                  variant="compact"
                  label="Email"
                />
              </div>
            </div>
          ))}
        </Panel>
      </div>
      <Panel title="Admin activity">
        {activeData.recentActions.length === 0 && (
          <p className="py-4 text-sm text-muted-foreground">No admin actions yet.</p>
        )}
        {activeData.recentActions.map((a) => (
          <Row
            key={a.id}
            left={a.action.replace("_", " ")}
            sub={new Date(a.created_at).toLocaleString()}
            right={(a.details as { reason?: string })?.reason ?? ""}
          />
        ))}
      </Panel>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card">
      <h2 className="border-b border-border px-4 py-3 text-sm font-medium">{title}</h2>
      <div className="divide-y divide-border px-4">{children}</div>
    </section>
  );
}

function Row({ left, sub, right }: { left: string; sub?: string; right?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm capitalize">{left}</p>
        {sub && <p className="truncate text-xs text-muted-foreground">{sub}</p>}
      </div>
      {right && <p className="shrink-0 text-sm tabular-nums">{right}</p>}
    </div>
  );
}

function WalletPicker({
  users,
  value,
  onChange,
}: {
  users: AdminUser[];
  value: string;
  onChange: (v: string) => void;
}) {
  const match = users.find((u) => u.wallet_code.toUpperCase() === value.trim().toUpperCase());
  return (
    <div className="space-y-1.5">
      <label className="text-xs text-muted-foreground">Wallet ID</label>
      <Input
        list="admin-wallets"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="ML-XXXX-XXXX"
        className="h-12 rounded-xl font-mono uppercase"
      />
      <datalist id="admin-wallets">
        {users.map((u) => (
          <option key={u.id} value={u.wallet_code}>
            {u.full_name} · {u.email}
          </option>
        ))}
      </datalist>
      {match && (
        <p className="text-xs text-muted-foreground">
          {match.full_name} · {formatMoney(Number(match.balance_usd), "USD")} ·{" "}
          {match.is_frozen ? "Frozen" : "Active"}
        </p>
      )}
    </div>
  );
}

function BalanceSection({
  token,
  users,
  onDone,
}: {
  token: string;
  users: AdminUser[];
  onDone: () => void;
}) {
  const add = useServerFn(adminAddBalance);
  const remove = useServerFn(adminRemoveBalance);
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [walletCode, setWalletCode] = useState("");
  const [currency, setCurrency] = useState<(typeof ADMIN_CURRENCIES)[number]>("USD");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(amount);
    if (!(amt > 0)) {
      toast.error("Enter a valid amount.");
      return;
    }
    if (reason.trim().length < 3) {
      toast.error("Add a short reason.");
      return;
    }
    setBusy(true);
    try {
      const fn = mode === "add" ? add : remove;
      await fn({ data: { token, walletCode: walletCode.trim(), currency, amount: amt, reason } });
      toast.success(mode === "add" ? "Balance added." : "Balance removed.");
      setAmount("");
      setReason("");
      onDone();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="max-w-lg space-y-4 rounded-2xl border border-border bg-card p-5"
    >
      <div className="grid grid-cols-2 gap-1 rounded-full bg-secondary p-1">
        {(["add", "remove"] as const).map((m) => (
          <button
            type="button"
            key={m}
            onClick={() => setMode(m)}
            className={cn(
              "h-10 rounded-full text-sm transition-colors",
              mode === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            {m === "add" ? "Add balance" : "Remove balance"}
          </button>
        ))}
      </div>
      <WalletPicker users={users} value={walletCode} onChange={setWalletCode} />
      <div className="grid grid-cols-[1fr_7rem] gap-2">
        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground">Amount</label>
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="h-12 rounded-xl tabular-nums"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground">Currency</label>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as typeof currency)}
            className="h-12 w-full rounded-xl border border-input bg-background px-3 text-sm"
          >
            {ADMIN_CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>
      {/* Quick Preset Amounts */}
      <div className="space-y-1">
        <label className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
          Quick Preset Amounts
        </label>
        <div className="flex flex-wrap gap-1.5">
          {["10", "50", "100", "500", "1000", "5000"].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setAmount(preset)}
              className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-border bg-secondary/60 hover:bg-secondary text-foreground transition-colors cursor-pointer"
            >
              +{preset}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs text-muted-foreground">Reason (logged in audit trail)</label>
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={200}
          placeholder="e.g. Promotional credit"
          className="h-12 rounded-xl"
        />
        {/* Quick Reason Chips */}
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {["Promotional Credit", "Manual Settlement Correction", "KYC Clearance Reward", "Account Balance Adjustment"].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setReason(chip)}
              className="text-[10px] rounded-lg border border-border bg-secondary/60 hover:bg-secondary px-2 py-0.5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>
      <button
        disabled={busy || !walletCode || !amount}
        className="flex h-12 w-full items-center justify-center rounded-full bg-primary text-[15px] font-medium text-primary-foreground disabled:opacity-50"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : mode === "add" ? (
          "Add balance"
        ) : (
          "Remove balance"
        )}
      </button>
    </form>
  );
}

function WithdrawalsSection({
  token,
  withdrawals,
  onDone,
}: {
  token: string;
  withdrawals: WithdrawalItem[];
  onDone: () => void;
}) {
  const updateStatusFn = useServerFn(adminUpdateWithdrawalStatus);
  const updateNoteFn = useServerFn(adminUpdateWithdrawalNote);
  const [filter, setFilter] = useState<string>("ALL");
  const [q, setQ] = useState<string>("");
  const [selectedBatch, setSelectedBatch] = useState<ConsolidatedWithdrawalBatch | null>(null);
  const [expandedBatches, setExpandedBatches] = useState<Record<string, boolean>>({});

  type WithdrawalStatus =
    | "PROCESSING"
    | "SUCCESSFUL"
    | "FAILED"
    | "ON HOLD"
    | "UNDER REVIEW"
    | "KEY NEEDED"
    | "CANCELLED";

  const [newStatus, setNewStatus] = useState<WithdrawalStatus>("SUCCESSFUL");
  const [statusReason, setStatusReason] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);

  const statuses = [
    "ALL",
    "PROCESSING",
    "ON HOLD",
    "UNDER REVIEW",
    "SUCCESSFUL",
    "FAILED",
    "CANCELLED",
  ];

  const consolidatedBatches = useMemo(() => {
    return consolidate30DayWithdrawals(withdrawals as any);
  }, [withdrawals]);

  const toggleExpand = (batchId: string) => {
    setExpandedBatches((prev) => ({ ...prev, [batchId]: !prev[batchId] }));
  };

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return consolidatedBatches.filter((b) => {
      const matchesFilter =
        filter === "ALL" ||
        b.status === filter ||
        (filter === "UNDER REVIEW" && (b.status === "KEY NEEDED" || b.status === "UNDER REVIEW")) ||
        (filter === "ON HOLD" && (b.status === "HOLD" || b.status === "KYC HOLD" || b.status === "ON HOLD"));
      const matchesQuery =
        !s ||
        [
          b.primaryReference,
          b.beneficiaryName,
          b.email,
          b.method,
          b.upiId || "",
          b.provider || "",
          b.reason || "",
          ...b.withdrawals.map((w) => w.reference),
        ].some((v) => (v || "").toLowerCase().includes(s));
      return matchesFilter && matchesQuery;
    });
  }, [consolidatedBatches, filter, q]);

  async function handleUpdateStatus() {
    if (!selectedBatch) return;
    setBusy(true);
    try {
      await Promise.all(
        selectedBatch.withdrawals.map((w) =>
          updateStatusFn({
            data: {
              token,
              withdrawalId: w.id,
              newStatus,
              reason: statusReason.trim() || undefined,
            },
          }),
        ),
      );
      toast.success(
        selectedBatch.count > 1
          ? `All ${selectedBatch.count} withdrawals in 30-day batch updated to ${newStatus} & note saved.`
          : `Withdrawal status updated to ${newStatus} & note saved.`,
      );
      setSelectedBatch(null);
      setStatusReason("");
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateNoteOnly() {
    if (!selectedBatch) return;
    setBusy(true);
    try {
      await Promise.all(
        selectedBatch.withdrawals.map((w) =>
          updateNoteFn({
            data: {
              token,
              withdrawalId: w.id,
              note: statusReason.trim(),
            },
          }),
        ),
      );
      toast.success(
        selectedBatch.count > 1
          ? `Moonlight note saved to all ${selectedBatch.count} user receipts in batch.`
          : "Moonlight custom note saved to user receipt.",
      );
      setSelectedBatch(null);
      setStatusReason("");
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickBatchStatus(
    b: ConsolidatedWithdrawalBatch,
    status: WithdrawalStatus,
    customReason?: string,
  ) {
    setBusy(true);
    try {
      await Promise.all(
        b.withdrawals.map((w) =>
          updateStatusFn({
            data: {
              token,
              withdrawalId: w.id,
              newStatus: status,
              reason: customReason || b.reason || `Marked as ${status} via direct admin action.`,
            },
          }),
        ),
      );
      const readable =
        status === "ON HOLD"
          ? "KYC Hold"
          : status === "UNDER REVIEW" || status === "KEY NEEDED"
            ? "Key Needed"
            : status;
      toast.success(
        b.count > 1
          ? `All ${b.count} withdrawals in 30-day batch ${b.primaryReference} marked as ${readable}.`
          : `Withdrawal ${b.primaryReference} marked as ${readable}.`,
      );
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search reference, name, email, UPI, or notes..."
            className="h-11 rounded-xl pl-11"
          />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0 no-scrollbar">
          {statuses.map((st) => (
            <button
              key={st}
              onClick={() => setFilter(st)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium shrink-0 transition-colors cursor-pointer",
                filter === st
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "bg-secondary text-muted-foreground hover:text-foreground",
              )}
            >
              {st === "ON HOLD"
                ? "KYC Hold"
                : st === "UNDER REVIEW"
                  ? "Key Needed"
                  : st === "ALL"
                    ? "All"
                    : st === "PROCESSING"
                      ? "Processing"
                      : st === "SUCCESSFUL"
                        ? "Successful"
                        : st === "FAILED"
                          ? "Failed"
                          : "Cancelled"}
            </button>
          ))}
        </div>
      </div>

      <div className="divide-y divide-border rounded-2xl border border-border bg-card">
        {filtered.map((batch) => (
          <div key={batch.id} className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono font-bold text-xs bg-secondary px-2.5 py-1 rounded-md">
                  {batch.primaryReference}
                </span>
                <span
                  className={cn(
                    "text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase",
                    batch.status === "PROCESSING" &&
                      "bg-amber-500/15 text-amber-600 dark:text-amber-400",
                    batch.status === "SUCCESSFUL" &&
                      "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
                    (batch.status === "FAILED" || batch.status === "CANCELLED") &&
                      "bg-destructive/15 text-destructive",
                    batch.status === "ON HOLD" &&
                      "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30",
                    (batch.status === "UNDER REVIEW" || batch.status === "KEY NEEDED") &&
                      "bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30",
                  )}
                >
                  {batch.status === "ON HOLD"
                    ? "KYC HOLD"
                    : batch.status === "UNDER REVIEW" || batch.status === "KEY NEEDED"
                      ? "KEY NEEDED"
                      : batch.status}
                </span>

                {batch.reason?.toLowerCase().includes("key submitted") && (
                  <span className="bg-blue-500/15 border border-blue-500/30 text-blue-700 dark:text-blue-300 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    Key Submitted
                  </span>
                )}

                {batch.count > 1 && (
                  <span className="bg-purple-500/15 border border-purple-500/30 text-purple-600 dark:text-purple-300 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase flex items-center gap-1">
                    <Sparkles className="h-3 w-3 shrink-0" />
                    Combined 30-Day ({batch.count} withdrawals)
                  </span>
                )}

                <span className="text-xs text-muted-foreground">
                  {new Date(batch.latestCreatedAt).toLocaleString()}
                </span>
              </div>
              <div className="text-right">
                <p className="text-base font-bold tabular-nums text-foreground">
                  {formatMoney(Number(batch.totalAmount), batch.currency)}
                </p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  USD {formatMoney(Number(batch.totalAmountUsd), "USD")}
                </p>
                {batch.count > 1 && (
                  <span className="text-[10px] text-purple-500 font-medium">
                    ⚡ {batch.count} payouts merged
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2 text-xs bg-secondary/30 p-3 rounded-xl">
              <div>
                <p className="text-muted-foreground">Beneficiary / Email:</p>
                <p className="font-semibold text-foreground truncate">{batch.beneficiaryName}</p>
                <p className="text-muted-foreground truncate">{batch.email}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Payout Channel:</p>
                <p className="font-semibold text-foreground">{batch.method}</p>
                {batch.provider && <p className="text-primary font-medium">{batch.provider}</p>}
              </div>
              <div>
                <p className="text-muted-foreground">Destination Account / UPI:</p>
                <p className="font-mono font-semibold text-foreground truncate">
                  {batch.upiId || batch.email || "N/A"}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Withdrawal phone:</p>
                <p className="font-semibold text-foreground break-words">
                  {batch.primaryWithdrawal.phone || "Not provided"}
                </p>
              </div>
            </div>

            {/* Custom Moonlight Note on User Receipt */}
            {batch.reason && (
              <div className="flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/8 p-3 text-xs">
                <MessageSquare className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-primary block text-[11px] uppercase tracking-wider">
                    Moonlight Note on User Receipt:
                  </span>
                  <p className="text-foreground leading-relaxed mt-0.5">{batch.reason}</p>
                </div>
              </div>
            )}

            {/* 30-Day Itemized Sub-Withdrawals Toggle & Panel */}
            {batch.count > 1 && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => toggleExpand(batch.id)}
                  className="flex items-center justify-between w-full text-xs font-semibold py-2 px-3 rounded-xl bg-secondary/50 hover:bg-secondary border border-border/40 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Layers className="h-3.5 w-3.5 text-purple-500" />
                    <span>
                      {expandedBatches[batch.id] ? "Hide" : "Show"} Itemized 30-Day Breakdown ({batch.count} combined payouts · Total {formatMoney(batch.totalAmount, batch.currency)})
                    </span>
                  </div>
                  {expandedBatches[batch.id] ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>

                {expandedBatches[batch.id] && (
                  <div className="rounded-xl border border-border/60 bg-secondary/30 p-3 space-y-2 text-xs animate-in fade-in duration-150">
                    <div className="flex items-center justify-between pb-1.5 border-b border-border/40 text-[11px] flex-wrap gap-2">
                      <span className="font-semibold text-muted-foreground uppercase tracking-wider">
                        Consolidated Withdrawals (Last 7 Days · 10% Fee per Transaction)
                      </span>
                      <span className="font-mono font-bold text-foreground">
                        Gross: {formatMoney(batch.totalAmount, batch.currency)} · Fee: -{formatMoney(batch.totalFee, batch.currency)} · Net: {formatMoney(batch.totalAmount - batch.totalFee, batch.currency)}
                      </span>
                    </div>
                    <div className="divide-y divide-border/40">
                      {batch.withdrawals.map((subW) => {
                        const amt = Number(subW.amount);
                        const fee = Math.round(amt * 0.1 * 100) / 100;
                        const net = Math.round((amt - fee) * 100) / 100;
                        return (
                          <div
                            key={subW.id}
                            className="py-2 flex items-center justify-between gap-2 flex-wrap"
                          >
                            <div className="flex flex-col items-start gap-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                                  {subW.reference}
                                </span>
                                {subW.reference === batch.primaryReference && (
                                  <span className="text-[9px] font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded-full uppercase">
                                    Primary Ref
                                  </span>
                                )}
                                <span className="text-[11px] text-muted-foreground">
                                  {new Date(subW.created_at).toLocaleString()}
                                </span>
                              </div>
                              <span className="text-[10px] text-muted-foreground break-all">
                                Phone: {subW.phone || "Not provided"}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full uppercase bg-secondary text-foreground">
                                {subW.status}
                              </span>
                              <div className="text-right">
                                <span className="font-mono font-bold text-xs text-foreground block">
                                  {formatMoney(amt, subW.currency)}
                                </span>
                                <span className="text-[10px] text-muted-foreground font-mono block">
                                  Fee: -{formatMoney(fee, subW.currency)} · Net: {formatMoney(net, subW.currency)}
                                </span>
                              </div>
                              <Link
                                to="/withdrawals/$id"
                                params={{ id: subW.id }}
                                className="text-[11px] text-primary hover:underline font-medium inline-flex items-center gap-0.5"
                              >
                                Inspect <ExternalLink className="h-3 w-3" />
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/40">
              <div className="flex items-center gap-1.5 flex-wrap">
                {/* Step 1: Put on KYC Hold */}
                {batch.status !== "ON HOLD" && batch.status !== "SUCCESSFUL" && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      handleQuickBatchStatus(
                        batch,
                        "ON HOLD",
                        "Outbound clearing on hold pending mandatory KYC verification.",
                      )
                    }
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-[11px] font-semibold text-amber-600 dark:text-amber-400 transition-colors cursor-pointer disabled:opacity-50"
                    title="Put on KYC hold to require identity verification"
                  >
                    <AlertCircle className="h-3 w-3" />
                    <span>{batch.count > 1 ? `Hold KYC All (${batch.count})` : "Hold (KYC)"}</span>
                  </button>
                )}

                {/* Step 2: KYC Successful -> Advance to 5-Digit Key Hold */}
                {batch.status !== "UNDER REVIEW" && batch.status !== "SUCCESSFUL" && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      handleQuickBatchStatus(
                        batch,
                        "UNDER REVIEW",
                        "KYC approved. 5-digit verification key required.",
                      )
                    }
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-[11px] font-semibold text-purple-600 dark:text-purple-400 transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
                    title="Approve KYC and advance to 5-digit key hold (Key Needed)"
                  >
                    <KeyRound className="h-3 w-3" />
                    <span>
                      {batch.count > 1
                        ? `Approve KYC (Require Key All)`
                        : "Approve KYC (Require Key)"}
                    </span>
                  </button>
                )}

                {/* Step 3: Key Received -> Return to Processing */}
                {(batch.status === "UNDER REVIEW" || batch.status === "ON HOLD") && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      handleQuickBatchStatus(
                        batch,
                        "PROCESSING",
                        "Verification key received. Clearing in progress.",
                      )
                    }
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-[11px] font-semibold text-blue-600 dark:text-blue-400 transition-colors cursor-pointer disabled:opacity-50"
                    title="Mark key as received and return withdrawal to Processing"
                  >
                    <Clock className="h-3 w-3" />
                    <span>
                      {batch.count > 1 ? `Key Received (Process All)` : "Key Received → Processing"}
                    </span>
                  </button>
                )}

                {/* Step 4: Final Settlement Approval (ONLY after admin approves release) */}
                {batch.status !== "SUCCESSFUL" && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      handleQuickBatchStatus(
                        batch,
                        "SUCCESSFUL",
                        "Moonlight operations 100% completed. Outbound transaction has been transmitted to your receiving bank for routine inward clearance. Moonlight has zero control over funds now; money will reflect directly in your account upon bank review completion.",
                      )
                    }
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
                    title="Final settlement: Dispatched to user bank for review (zero Moonlight control)"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    <span>
                      {batch.count > 1 ? `Final Settle All (${batch.count})` : "🏛️ Final Settlement (Sent to Bank)"}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setSelectedBatch(batch);
                    setNewStatus(
                      batch.status === "ON HOLD"
                        ? "UNDER REVIEW"
                        : batch.status === "UNDER REVIEW"
                          ? "PROCESSING"
                          : batch.status === "PROCESSING"
                            ? "UNDER REVIEW"
                            : (batch.status as WithdrawalStatus),
                    );
                    setStatusReason(batch.reason || "");
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 text-xs font-semibold text-primary transition-colors cursor-pointer shadow-2xs"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>
                    {batch.count > 1 ? `Modify Batch (${batch.count})` : "Modify Status & Note"}
                  </span>
                </button>

                <EmailTemplateButton
                  data={{
                    type:
                      batch.status === "REJECTED"
                        ? "kyc_rejected"
                        : batch.status === "ON HOLD"
                          ? "kyc_hold"
                          : batch.status === "UNDER REVIEW" || batch.status === "KEY NEEDED"
                            ? "kyc_approved_key"
                            : batch.status === "SUCCESSFUL" || batch.status === "COMPLETED" || batch.status === "SETTLED"
                              ? "transaction_sent_to_bank"
                              : "first_transfer_clearance",
                    recipientName: batch.beneficiaryName || batch.email || "Valued Customer",
                    senderName: "Brooklyn",
                    amount: batch.totalAmount,
                    currency: batch.currency,
                    reference: batch.primaryReference,
                    date: new Date(batch.latestCreatedAt).toLocaleString(),
                    status: batch.status,
                    method: batch.method || "Unified Payments Interface (UPI)",
                    destination: batch.upiId || batch.email || "Bank Account",
                    recipientEmail: batch.email,
                    recipientPhone: batch.withdrawals[0]?.phone || undefined,
                    batchCount: batch.count,
                    itemizedWithdrawals: batch.withdrawals.map((w) => ({
                      reference: w.reference,
                      amount: w.amount,
                      currency: w.currency,
                      date: new Date(w.created_at).toLocaleString(),
                      status: w.status,
                    })),
                  }}
                  label={batch.count > 1 ? `Combined Email (${batch.count})` : "Email Template"}
                />

                <Link
                  to="/withdrawals/$id"
                  params={{ id: batch.id }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-secondary/60 hover:bg-secondary text-xs font-medium text-foreground transition-colors cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>Inspect</span>
                </Link>
              </div>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <p className="p-6 text-center text-sm text-muted-foreground">
            No withdrawal records found.
          </p>
        )}
      </div>

      {selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="space-y-1">
              <h3 className="font-semibold text-base flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                <span>
                  {selectedBatch.count > 1
                    ? `Update 30-Day Batch (${selectedBatch.count} Withdrawals)`
                    : "Update Withdrawal Status & Add Custom Note"}
                </span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Primary Ref:{" "}
                <span className="font-mono font-bold text-foreground">
                  {selectedBatch.primaryReference}
                </span>{" "}
                · {selectedBatch.beneficiaryName} (
                {formatMoney(Number(selectedBatch.totalAmount), selectedBatch.currency)})
              </p>
              {selectedBatch.count > 1 && (
                <div className="rounded-xl bg-purple-500/10 border border-purple-500/25 p-2.5 text-xs text-purple-700 dark:text-purple-300">
                  ⚡ <strong>Consolidated 30-Day Settlement:</strong> Updating status or saving a note will apply to all {selectedBatch.count} merged withdrawals under primary ID {selectedBatch.primaryReference}.
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>Target Withdrawal Status</span>
                <span className="text-[10px] text-primary font-normal">Choose preset or select below</span>
              </label>

              {/* 1-Tap Quick Action Presets */}
              <div className="space-y-1">
                <span className="text-[10px] font-semibold uppercase text-muted-foreground tracking-wider block">
                  1-Tap Status &amp; Reason Presets:
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNewStatus("SUCCESSFUL");
                      setStatusReason(
                        "Moonlight operations 100% completed. Outbound transaction has been transmitted to your receiving bank for routine inward clearance. Moonlight has zero control over funds now; money will reflect directly in your account upon bank review completion.",
                      );
                    }}
                    className={cn(
                      "p-2 rounded-xl border text-left text-xs font-semibold transition-all cursor-pointer",
                      newStatus === "SUCCESSFUL"
                        ? "bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-xs ring-1 ring-emerald-500/30"
                        : "bg-secondary/60 border-border hover:bg-secondary text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <div className="text-[11px] font-bold flex items-center gap-1">
                      <span>🏛️</span>
                      <span>Final Settlement</span>
                    </div>
                    <div className="text-[10px] text-muted-foreground font-normal truncate">
                      Sent to Bank for Review
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNewStatus("UNDER REVIEW");
                      setStatusReason(
                        "KYC verified and approved. 5-digit verification key required to release funds from escrow.",
                      );
                    }}
                    className={cn(
                      "p-2 rounded-xl border text-left text-xs font-semibold transition-all cursor-pointer",
                      newStatus === "UNDER REVIEW"
                        ? "bg-blue-500/20 border-blue-500 text-blue-700 dark:text-blue-300 shadow-xs ring-1 ring-blue-500/30"
                        : "bg-secondary/60 border-border hover:bg-secondary text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <div className="text-[11px] font-bold flex items-center gap-1">
                      <span>🔑</span>
                      <span>Key Needed</span>
                    </div>
                    <div className="text-[10px] text-muted-foreground font-normal truncate">
                      5-Digit Key Hold
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNewStatus("ON HOLD");
                      setStatusReason(
                        "Mandatory KYC verification required: Please email a live or recent photo matching your document, plus your ID (School ID, College ID, Library ID, Aadhaar, PAN, or Driving Licence) to moonlightwealthmanagement@gmail.com.",
                      );
                    }}
                    className={cn(
                      "p-2 rounded-xl border text-left text-xs font-semibold transition-all cursor-pointer",
                      newStatus === "ON HOLD"
                        ? "bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300 shadow-xs ring-1 ring-amber-500/30"
                        : "bg-secondary/60 border-border hover:bg-secondary text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <div className="text-[11px] font-bold flex items-center gap-1">
                      <span>🛡️</span>
                      <span>KYC Verification</span>
                    </div>
                    <div className="text-[10px] text-muted-foreground font-normal truncate">
                      Hold for ID / Photo
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNewStatus("PROCESSING");
                      setStatusReason(
                        "Interbank clearing review in progress. Delivery window: 2–5 business days (concludes Day 5).",
                      );
                    }}
                    className={cn(
                      "p-2 rounded-xl border text-left text-xs font-semibold transition-all cursor-pointer",
                      newStatus === "PROCESSING"
                        ? "bg-purple-500/20 border-purple-500 text-purple-700 dark:text-purple-300 shadow-xs ring-1 ring-purple-500/30"
                        : "bg-secondary/60 border-border hover:bg-secondary text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <div className="text-[11px] font-bold flex items-center gap-1">
                      <span>⏳</span>
                      <span>Processing</span>
                    </div>
                    <div className="text-[10px] text-muted-foreground font-normal truncate">
                      Interbank Clearing
                    </div>
                  </button>
                </div>
              </div>

              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as WithdrawalStatus)}
                className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm font-semibold"
              >
                <option value="SUCCESSFUL">🏛️ FINAL SETTLEMENT / SENT TO BANK (Moonlight 100% Cleared · Sent to Beneficiary Bank for Review)</option>
                <option value="PROCESSING">PROCESSING (Interbank Clearing / Key Submitted)</option>
                <option value="ON HOLD">ON HOLD (KYC Identity Verification Required)</option>
                <option value="UNDER REVIEW">KEY NEEDED (5-Digit Key Hold / KYC Approved)</option>
                <option value="FAILED">FAILED (Cancel &amp; Refund to Wallet Balance)</option>
                <option value="CANCELLED">CANCELLED (Cancel &amp; Refund to Wallet Balance)</option>
              </select>
            </div>

            {(newStatus === "FAILED" || newStatus === "CANCELLED") && (
              <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 p-2.5 rounded-xl border border-amber-500/20">
                ⚠️ Transitioning to FAILED or CANCELLED will automatically refund{" "}
                {formatMoney(Number(selectedBatch.totalAmountUsd), "USD")} back to the user's wallet balance!
              </p>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-primary" />
                  <span>Custom Note by Moonlight (Visible on User Receipt)</span>
                </label>
                <span className="text-[10px] text-muted-foreground">Live on receipt</span>
              </div>
              <textarea
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Write custom instructions, compliance update, or payout clearance message..."
                rows={3}
                maxLength={300}
                className="w-full rounded-xl border border-input bg-background p-3 text-xs leading-relaxed focus:outline-hidden focus:ring-1 focus:ring-ring font-sans"
              />

              {/* Quick Template Buttons */}
              <div className="space-y-1">
                <span className="text-[10px] font-semibold uppercase text-muted-foreground tracking-wider block">
                  Quick Note Templates (Tap to insert):
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {[
                    "Moonlight operations 100% completed. Outbound transaction has been transmitted to your receiving bank for routine inward clearance. Moonlight has zero control over funds now; money will reflect directly in your account upon bank review completion.",
                    "Verified and settled via banking rail.",
                    "Interbank clearing review in progress. Delivery window: 2–5 business days (concludes Day 5).",
                    "Mandatory KYC verification required: Please email a live or recent photo matching your document, plus your ID (School ID, College ID, Library ID, Aadhaar, PAN, or Driving Licence) to moonlightwealthmanagement@gmail.com.",
                    "KYC verified and approved. Payout scheduled for immediate reflection.",
                    "Destination rejected transfer. Amount refunded to wallet balance.",
                  ].map((tmpl) => (
                    <button
                      key={tmpl}
                      type="button"
                      onClick={() => setStatusReason(tmpl)}
                      className="text-[10px] rounded-lg border border-border/80 bg-secondary/60 hover:bg-secondary p-1.5 text-muted-foreground hover:text-foreground text-left transition-colors cursor-pointer"
                    >
                      + {tmpl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-border/40">
              <button
                type="button"
                onClick={() => setSelectedBatch(null)}
                className="h-11 px-4 rounded-xl border border-border text-xs font-semibold hover:bg-secondary transition-colors cursor-pointer sm:w-auto"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !statusReason.trim()}
                onClick={handleUpdateNoteOnly}
                className="flex-1 h-11 rounded-xl border border-primary/50 bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin mx-auto" /> : "Save Note Only"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleUpdateStatus}
                className="flex-1 h-11 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer shadow-soft"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin mx-auto" /> : "Save Status & Note"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function UsersSection({
  users,
  withdrawals,
  token,
  onDone,
}: {
  users: AdminUser[];
  withdrawals: WithdrawalItem[];
  token: string;
  onDone: () => void;
}) {
  const addBalanceFn = useServerFn(adminAddBalance);
  const removeBalanceFn = useServerFn(adminRemoveBalance);
  const setFreezeFn = useServerFn(adminSetFreeze);
  const setRegionFn = useServerFn(adminSetRegion);
  const setAgeFn = useServerFn(adminSetAccountAge);

  const [q, setQ] = useState("");
  const [selectedUserForBalance, setSelectedUserForBalance] = useState<AdminUser | null>(null);
  const [balanceMode, setBalanceMode] = useState<"add" | "remove">("add");
  const [balanceCurrency, setBalanceCurrency] = useState<(typeof ADMIN_CURRENCIES)[number]>("USD");
  const [balanceAmount, setBalanceAmount] = useState("");
  const [balanceReason, setBalanceReason] = useState("");

  const [selectedUserForRegion, setSelectedUserForRegion] = useState<AdminUser | null>(null);
  const [selectedUserForAge, setSelectedUserForAge] = useState<AdminUser | null>(null);
  const [selectedUserForHistory, setSelectedUserForHistory] = useState<AdminUser | null>(null);
  const [userHistoryLoading, setUserHistoryLoading] = useState(false);
  const [userHistoryData, setUserHistoryData] = useState<{
    transactions: any[];
    withdrawals: WithdrawalItem[];
  }>({
    transactions: [],
    withdrawals: [],
  });
  const [busy, setBusy] = useState(false);

  const withdrawalPhoneByUser = useMemo(() => {
    const phoneByUser = new Map<string, string>();
    const newestFirst = [...withdrawals].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    for (const withdrawal of newestFirst) {
      const phone = withdrawal.phone?.trim();
      if (phone && !phoneByUser.has(withdrawal.user_id)) {
        phoneByUser.set(withdrawal.user_id, phone);
      }
    }
    return phoneByUser;
  }, [withdrawals]);

  async function handleOpenHistory(user: AdminUser) {
    setSelectedUserForHistory(user);
    setUserHistoryLoading(true);
    try {
      const txRes = await supabase
        .from("transactions")
        .select("*")
        .or(`sender_wallet_id.eq.${user.id},recipient_wallet_id.eq.${user.id}`)
        .order("created_at", { ascending: false })
        .limit(20);
      const userWithdrawals = withdrawals
        .filter((withdrawal) => withdrawal.user_id === user.user_id)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 20);
      setUserHistoryData({
        transactions: txRes.data || [],
        withdrawals: userWithdrawals,
      });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setUserHistoryLoading(false);
    }
  }

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return users
      .filter(
        (u) =>
          !s ||
          [u.full_name, u.email, u.wallet_code, u.region, u.country_code || ""].some((v) =>
            v.toLowerCase().includes(s),
          ),
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [users, q]);

  async function handleToggleFreeze(user: AdminUser) {
    setBusy(true);
    try {
      await setFreezeFn({
        data: {
          token,
          walletCode: user.wallet_code,
          freeze: !user.is_frozen,
          reason: user.is_frozen ? "Admin account reactivated" : "Admin security freeze",
        },
      });
      toast.success(user.is_frozen ? `Wallet ${user.wallet_code} unfrozen.` : `Wallet ${user.wallet_code} frozen.`);
      onDone();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAdjustBalance(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedUserForBalance) return;
    const amt = Number(balanceAmount);
    if (!(amt > 0)) {
      toast.error("Enter a valid positive amount.");
      return;
    }
    if (balanceReason.trim().length < 3) {
      toast.error("Please add a reason (min 3 characters).");
      return;
    }
    setBusy(true);
    try {
      const fn = balanceMode === "add" ? addBalanceFn : removeBalanceFn;
      await fn({
        data: {
          token,
          walletCode: selectedUserForBalance.wallet_code,
          currency: balanceCurrency,
          amount: amt,
          reason: balanceReason.trim(),
        },
      });
      toast.success(
        balanceMode === "add"
          ? `Credited ${formatMoney(amt, balanceCurrency)} to ${selectedUserForBalance.full_name}.`
          : `Debited ${formatMoney(amt, balanceCurrency)} from ${selectedUserForBalance.full_name}.`,
      );
      setSelectedUserForBalance(null);
      setBalanceAmount("");
      setBalanceReason("");
      onDone();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSetRegion(user: AdminUser, opt: (typeof COUNTRY_REGION_OPTIONS)[number]) {
    setBusy(true);
    try {
      await setRegionFn({
        data: {
          token,
          walletCode: user.wallet_code,
          region: opt.region,
          countryCode: opt.countryCode,
          preferredCurrency: opt.preferredCurrency,
        },
      });
      toast.success(`Country set to ${opt.label} (${opt.countryCode}) with currency ${opt.preferredCurrency}.`);
      setSelectedUserForRegion(null);
      onDone();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSetAge(userId: string, hoursOld: number) {
    setBusy(true);
    try {
      const targetDate = new Date(Date.now() - hoursOld * 60 * 60 * 1000).toISOString();
      await setAgeFn({
        data: {
          token,
          userId,
          createdAtISO: targetDate,
        },
      });
      toast.success(
        hoursOld >= 48
          ? "Account age updated to 48+ hours (Withdrawals Unlocked)."
          : "Account age updated to under 48 hours (Withdrawals Locked).",
      );
      setSelectedUserForAge(null);
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Search Header */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email, wallet ID, or country..."
            className="h-12 rounded-xl pl-11"
          />
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono shrink-0 px-1">
          <span>{list.length} users</span>
          <span>·</span>
          <span className="text-destructive font-semibold">{users.filter((u) => u.is_frozen).length} frozen</span>
          <span>·</span>
          <span className="text-emerald-500 font-semibold">{users.filter((u) => u.account_age_hours >= 48).length} eligible</span>
        </div>
      </div>

      {/* Users Card List */}
      <div className="divide-y divide-border rounded-2xl border border-border bg-card overflow-hidden">
        {list.map((u) => {
          const is48hEligible = u.account_age_hours >= 48;
          const countryOpt = COUNTRY_REGION_OPTIONS.find(
            (c) => c.countryCode === u.country_code || (c.region === u.region && c.countryCode === "IN"),
          );
          const flag = countryOpt?.flag || (u.region === "EUROPE" ? "🇪🇺" : u.region === "PHILIPPINES" ? "🇵🇭" : "🇮🇳");

          return (
            <div key={u.id} className="p-4 sm:p-5 flex flex-col gap-3">
              {/* Top row: User Identity, Status & Balance */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-bold text-foreground">{u.full_name}</p>
                    <span
                      className={cn(
                        "text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider",
                        u.is_frozen
                          ? "bg-destructive/15 text-destructive border border-destructive/20"
                          : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20",
                      )}
                    >
                      {u.is_frozen ? "Frozen" : "Active"}
                    </span>
                    <span
                      className={cn(
                        "text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider",
                        is48hEligible
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-amber-500/15 text-amber-600 dark:text-amber-400",
                      )}
                    >
                      {is48hEligible ? "48h+ Eligible" : "Locked (<48h)"}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span className="truncate">{u.email}</span>
                    <span>·</span>
                    <span className="font-mono text-foreground font-semibold">{u.wallet_code}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Withdrawal phone: {withdrawalPhoneByUser.get(u.user_id) || "Not provided"}
                  </p>
                </div>

                {/* Balance & Country display */}
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-left sm:text-right">
                    <div className="text-base font-bold tabular-nums text-foreground">
                      {formatMoney(Number(u.balance_usd), "USD")}
                    </div>
                    <div className="flex items-center sm:justify-end gap-1 text-xs text-muted-foreground">
                      <span>{flag}</span>
                      <span className="font-semibold text-foreground">
                        {u.country_code || (u.region === "EUROPE" ? "DE" : u.region === "PHILIPPINES" ? "PH" : "IN")}
                      </span>
                      <span>({u.preferred_currency || (u.region === "EUROPE" ? "EUR" : u.region === "PHILIPPINES" ? "PHP" : "INR")})</span>
                      {u.is_admin_region && (
                        <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.2 rounded font-semibold ml-1">
                          Override
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Toolbar: 4 Direct Operations */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50">
                {/* 1. Adjust Balance */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUserForBalance(u);
                    setBalanceMode("add");
                    setBalanceAmount("");
                    setBalanceReason("");
                    setBalanceCurrency(
                      (ADMIN_CURRENCIES.find((c) => c === u.preferred_currency) as typeof ADMIN_CURRENCIES[number]) ||
                        "USD",
                    );
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 text-xs font-semibold text-primary transition-colors cursor-pointer shadow-2xs"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  <span>Adjust Balance</span>
                </button>

                {/* 2. Change Country / Region */}
                <button
                  type="button"
                  onClick={() => setSelectedUserForRegion(u)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-xs font-semibold text-blue-600 dark:text-blue-400 transition-colors cursor-pointer shadow-2xs"
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>Change Country ({flag} {u.country_code || u.region})</span>
                </button>

                {/* 3. Freeze / Unfreeze */}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleFreeze(u)}
                  className={cn(
                    "inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-2xs border",
                    u.is_frozen
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20"
                      : "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20",
                  )}
                >
                  {u.is_frozen ? <Sun className="h-3.5 w-3.5" /> : <Snowflake className="h-3.5 w-3.5" />}
                  <span>{u.is_frozen ? "Unfreeze Account" : "Freeze Account"}</span>
                </button>

                {/* 4. 48h Security Hold */}
                <button
                  type="button"
                  onClick={() => setSelectedUserForAge(u)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border/80 bg-secondary/60 hover:bg-secondary text-xs font-semibold text-foreground transition-colors cursor-pointer"
                >
                  <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>48h Age: {u.account_age_hours}h</span>
                </button>

                {/* 5. User Activity History */}
                <button
                  type="button"
                  onClick={() => handleOpenHistory(u)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border/80 bg-secondary/60 hover:bg-secondary text-xs font-semibold text-foreground transition-colors cursor-pointer"
                >
                  <History className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>Activity History</span>
                </button>
              </div>
            </div>
          );
        })}

        {list.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">No matching users found.</p>
        )}
      </div>

      {/* MODAL 1: Adjust Balance */}
      {selectedUserForBalance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAdjustBalance}
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="space-y-1">
              <h3 className="font-semibold text-base flex items-center gap-2">
                <Wallet className="h-4 w-4 text-primary" />
                <span>Adjust User Balance</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Target: <span className="font-bold text-foreground">{selectedUserForBalance.full_name}</span> ·{" "}
                <span className="font-mono">{selectedUserForBalance.wallet_code}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                Current Balance:{" "}
                <span className="font-bold text-foreground">
                  {formatMoney(Number(selectedUserForBalance.balance_usd), "USD")}
                </span>
              </p>
            </div>

            {/* Mode toggle */}
            <div className="grid grid-cols-2 gap-1 rounded-full bg-secondary p-1">
              {(["add", "remove"] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setBalanceMode(m)}
                  className={cn(
                    "h-9 rounded-full text-xs font-semibold transition-colors cursor-pointer",
                    balanceMode === m
                      ? m === "add"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "bg-destructive text-destructive-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {m === "add" ? "+ Credit / Increase" : "− Debit / Decrease"}
                </button>
              ))}
            </div>

            {/* Amount & Currency */}
            <div className="grid grid-cols-[1fr_6.5rem] gap-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Amount</label>
                <Input
                  inputMode="decimal"
                  value={balanceAmount}
                  onChange={(e) => setBalanceAmount(e.target.value)}
                  placeholder="0.00"
                  className="h-11 rounded-xl tabular-nums text-sm font-semibold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Currency</label>
                <select
                  value={balanceCurrency}
                  onChange={(e) => setBalanceCurrency(e.target.value as typeof balanceCurrency)}
                  className="h-11 w-full rounded-xl border border-input bg-background px-3 text-xs font-semibold"
                >
                  {ADMIN_CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Reason */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Reason / Ledger Memo</label>
              <Input
                value={balanceReason}
                onChange={(e) => setBalanceReason(e.target.value)}
                maxLength={200}
                placeholder="e.g. Promotional credit, KYC bonus, or correction"
                className="h-11 rounded-xl text-xs"
              />
              {/* Quick reason chips */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {["Promotional Credit", "Account Adjustment", "KYC Bonus", "Manual Correction"].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setBalanceReason(chip)}
                    className="text-[10px] rounded-lg border border-border bg-secondary/70 hover:bg-secondary px-2 py-1 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    + {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* Buttons */}
            <div className="flex gap-2 pt-2 border-t border-border/50">
              <button
                type="button"
                onClick={() => setSelectedUserForBalance(null)}
                className="flex-1 h-11 rounded-xl border border-border text-xs font-semibold hover:bg-secondary transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !balanceAmount}
                className={cn(
                  "flex-1 h-11 rounded-xl text-xs font-semibold transition-opacity disabled:opacity-50 cursor-pointer shadow-soft flex items-center justify-center gap-1.5",
                  balanceMode === "add"
                    ? "bg-primary text-primary-foreground hover:opacity-90"
                    : "bg-destructive text-destructive-foreground hover:opacity-90",
                )}
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : balanceMode === "add" ? (
                  "Confirm Credit"
                ) : (
                  "Confirm Debit"
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: Change Country / Region */}
      {selectedUserForRegion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="space-y-1">
              <h3 className="font-semibold text-base flex items-center gap-2">
                <Globe className="h-4 w-4 text-blue-500" />
                <span>Change User Country &amp; Banking Region</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Target: <span className="font-bold text-foreground">{selectedUserForRegion.full_name}</span> (
                {selectedUserForRegion.wallet_code})
              </p>
              <p className="text-xs text-muted-foreground">
                Current Setting:{" "}
                <span className="font-semibold text-foreground">
                  {selectedUserForRegion.country_code || selectedUserForRegion.region} (
                  {selectedUserForRegion.preferred_currency || "INR"})
                </span>
                {selectedUserForRegion.is_admin_region && " · Admin Override Active"}
              </p>
            </div>

            <div className="space-y-2 pt-1">
              <label className="text-xs font-semibold text-foreground block">
                Select Destination Country &amp; Capabilities:
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {COUNTRY_REGION_OPTIONS.map((opt) => {
                  const isCurrent =
                    selectedUserForRegion.country_code === opt.countryCode ||
                    (!selectedUserForRegion.country_code && selectedUserForRegion.region === opt.region);

                  return (
                    <button
                      key={`${opt.region}-${opt.countryCode}`}
                      type="button"
                      disabled={busy}
                      onClick={() => handleSetRegion(selectedUserForRegion, opt)}
                      className={cn(
                        "p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1",
                        isCurrent
                          ? "border-primary bg-primary/10 text-primary ring-1 ring-primary/40 font-semibold"
                          : "border-border hover:border-border/80 bg-card hover:bg-secondary/60 text-foreground",
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold flex items-center gap-1.5">
                          <span className="text-base">{opt.flag}</span>
                          <span>{opt.label}</span>
                        </span>
                        <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded bg-secondary">
                          {opt.preferredCurrency}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground line-clamp-1">{opt.methods}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedUserForRegion(null)}
              className="w-full h-11 rounded-xl border border-border text-xs font-semibold hover:bg-secondary transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* MODAL 3: 48h Age Security Hold */}
      {selectedUserForAge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 space-y-4 shadow-lg">
            <div className="space-y-1">
              <h3 className="font-semibold text-base flex items-center gap-2">
                <Calendar className="h-4 w-4 text-primary" />
                <span>Adjust Account 48h Security Hold</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Target User: <span className="font-semibold text-foreground">{selectedUserForAge.full_name}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                Current Age:{" "}
                <span className="font-bold text-foreground">
                  {selectedUserForAge.account_age_hours} hours ({selectedUserForAge.account_age_days} days)
                </span>
              </p>
            </div>

            <div className="space-y-2 pt-1">
              <button
                disabled={busy}
                onClick={() => handleSetAge(selectedUserForAge.user_id, 72)}
                className="w-full h-11 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-bold transition-colors cursor-pointer text-left px-3.5 flex items-center justify-between border border-emerald-500/20"
              >
                <span>Unlock Withdrawals (Set Age to 72 hours)</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </button>
              <button
                disabled={busy}
                onClick={() => handleSetAge(selectedUserForAge.user_id, 1)}
                className="w-full h-11 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-xs font-bold transition-colors cursor-pointer text-left px-3.5 flex items-center justify-between border border-amber-500/20"
              >
                <span>Lock Withdrawals (Reset Age to 1 hour old)</span>
                <Clock className="h-4 w-4 text-amber-500" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSelectedUserForAge(null)}
              className="w-full h-10 rounded-xl border border-border text-xs font-semibold hover:bg-secondary transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* MODAL 4: User Activity History */}
      {selectedUserForHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-xl max-h-[85vh] flex flex-col">
            <div className="space-y-1">
              <h3 className="font-semibold text-base flex items-center gap-2">
                <History className="h-4 w-4 text-primary" />
                <span>Financial Activity History</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Account: <span className="font-bold text-foreground">{selectedUserForHistory.full_name}</span> ·{" "}
                <span className="font-mono">{selectedUserForHistory.wallet_code}</span> ({selectedUserForHistory.email})
              </p>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 pr-1">
              {userHistoryLoading ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Withdrawals &amp; Payouts ({userHistoryData.withdrawals.length})
                    </h4>
                    {userHistoryData.withdrawals.length === 0 ? (
                      <p className="text-xs text-muted-foreground italic">No withdrawals recorded.</p>
                    ) : (
                      <div className="rounded-xl border border-border divide-y divide-border/60 overflow-hidden">
                        {userHistoryData.withdrawals.map((w: any) => (
                          <div key={w.id} className="p-3 text-xs flex items-center justify-between">
                            <div>
                              <p className="font-semibold text-foreground">
                                {w.method} · <span className="font-mono text-[11px]">{w.reference}</span>
                              </p>
                              <p className="text-[10px] text-muted-foreground">
                                {new Date(w.created_at).toLocaleString()}
                              </p>
                              <p className="mt-1 text-[10px] text-muted-foreground break-all">
                                <span className="font-medium text-foreground">Phone:</span>{" "}
                                {w.phone || "Not provided"}
                                {w.upi_id ? ` · Destination: ${w.upi_id}` : ""}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-bold text-foreground">
                                {formatMoney(Number(w.amount), w.currency)}
                              </p>
                              <span className="text-[10px] font-bold text-primary">{w.status}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Transfers &amp; Credits ({userHistoryData.transactions.length})
                    </h4>
                    {userHistoryData.transactions.length === 0 ? (
                      <p className="text-xs text-muted-foreground italic">No transactions recorded.</p>
                    ) : (
                      <div className="rounded-xl border border-border divide-y divide-border/60 overflow-hidden">
                        {userHistoryData.transactions.map((t: any) => (
                          <div key={t.id} className="p-3 text-xs flex items-center justify-between">
                            <div>
                              <p className="font-semibold text-foreground">
                                {t.kind} · <span className="font-mono text-[11px]">{t.reference}</span>
                              </p>
                              <p className="text-[10px] text-muted-foreground">
                                {t.note || "Transfer"} · {new Date(t.created_at).toLocaleString()}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-bold text-foreground">
                                {formatMoney(Number(t.amount), t.currency)}
                              </p>
                              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                {t.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="pt-2 border-t border-border/40 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedUserForHistory(null)}
                className="h-10 px-5 rounded-xl border border-border text-xs font-semibold hover:bg-secondary transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ControlsSection({
  token,
  users,
  onDone,
  onSelectTab,
}: {
  token: string;
  users: AdminUser[];
  onDone: () => void;
  onSelectTab?: (s: Section) => void;
}) {
  const freezeFn = useServerFn(adminSetFreeze);
  const regionFn = useServerFn(adminSetRegion);
  const ageFn = useServerFn(adminSetAccountAge);
  const [walletCode, setWalletCode] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const user = users.find((u) => u.wallet_code.toUpperCase() === walletCode.trim().toUpperCase());

  async function run(fn: () => Promise<unknown>, msg: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-xl space-y-4 rounded-2xl border border-border bg-card p-5">
      <div className="space-y-1">
        <h3 className="font-semibold text-base">Account Security &amp; Region Controls</h3>
        <p className="text-xs text-muted-foreground">
          Quickly inspect, freeze/unfreeze, or change the verified country of any Moonlight account by wallet ID.
        </p>
      </div>

      <WalletPicker users={users} value={walletCode} onChange={setWalletCode} />

      {user && (
        <>
          {/* User Info Card */}
          <div className="p-3.5 rounded-xl border border-border/80 bg-secondary/40 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-sm text-foreground">{user.full_name}</div>
                <div className="text-xs text-muted-foreground font-mono">{user.email}</div>
              </div>
              <div className="text-right">
                <div className="font-bold text-sm text-foreground">
                  {formatMoney(Number(user.balance_usd), "USD")}
                </div>
                <span
                  className={cn(
                    "text-[10px] font-bold px-2 py-0.5 rounded-full uppercase",
                    user.is_frozen
                      ? "bg-destructive/15 text-destructive"
                      : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
                  )}
                >
                  {user.is_frozen ? "Frozen" : "Active"}
                </span>
              </div>
            </div>
          </div>

          {/* Freeze / Unfreeze with Reason */}
          <div className="space-y-2 pt-1">
            <label className="text-xs font-semibold text-foreground">Security Action Memo (Optional)</label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. User requested freeze, compliance review, or cleared"
              maxLength={200}
              className="h-11 rounded-xl text-xs"
            />
            <button
              disabled={busy}
              onClick={() =>
                run(
                  () =>
                    freezeFn({
                      data: { token, walletCode: user.wallet_code, freeze: !user.is_frozen, reason },
                    }),
                  user.is_frozen ? "Wallet unfrozen successfully." : "Wallet frozen successfully.",
                )
              }
              className={cn(
                "flex h-11 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold transition-opacity disabled:opacity-50 cursor-pointer shadow-soft",
                user.is_frozen
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-destructive hover:bg-destructive/90 text-destructive-foreground",
              )}
            >
              {user.is_frozen ? <Sun className="h-4 w-4" /> : <Snowflake className="h-4 w-4" />}
              {user.is_frozen ? "Unfreeze Wallet" : "Freeze Wallet"}
            </button>
          </div>

          {/* Country & Region Switcher */}
          <div className="space-y-2 pt-2 border-t border-border/50">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">Verified Country &amp; Capabilities</label>
              <span className="text-[11px] font-mono text-muted-foreground">
                Current: <span className="font-bold text-foreground">{user.country_code || user.region}</span>
                {user.is_admin_region ? " (Override)" : " (Default)"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {COUNTRY_REGION_OPTIONS.map((opt) => {
                const isCurrent =
                  user.country_code === opt.countryCode ||
                  (!user.country_code && user.region === opt.region);

                return (
                  <button
                    key={`${opt.region}-${opt.countryCode}`}
                    disabled={busy || isCurrent}
                    onClick={() =>
                      run(
                        () =>
                          regionFn({
                            data: {
                              token,
                              walletCode: user.wallet_code,
                              region: opt.region,
                              countryCode: opt.countryCode,
                              preferredCurrency: opt.preferredCurrency,
                            },
                          }),
                        `Country set to ${opt.label} (${opt.countryCode}).`,
                      )
                    }
                    className={cn(
                      "p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1",
                      isCurrent
                        ? "border-primary bg-primary/10 text-primary ring-1 ring-primary/40 font-semibold"
                        : "border-border hover:border-border/80 bg-card hover:bg-secondary/60 text-foreground",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold flex items-center gap-1.5">
                        <span>{opt.flag}</span>
                        <span>{opt.label}</span>
                      </span>
                      <span className="font-mono text-[10px] font-semibold px-1 py-0.5 rounded bg-secondary">
                        {opt.preferredCurrency}
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground line-clamp-1">{opt.methods}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 48h Security Age Window */}
          <div className="space-y-2 pt-2 border-t border-border/50">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">Anti-Fraud 48h Security Clearance</label>
              <span className="text-[11px] font-mono text-muted-foreground">
                Current: <span className="font-bold text-foreground">{user.account_age_hours} hrs</span> ({user.account_age_days} days)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const targetDate = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
                  run(
                    () => ageFn({ data: { token, userId: user.user_id, createdAtISO: targetDate } }),
                    "Account age updated to 72 hours (Withdrawals Unlocked)."
                  );
                }}
                className="h-10 px-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Unlock (Set 72h)</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const targetDate = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();
                  run(
                    () => ageFn({ data: { token, userId: user.user_id, createdAtISO: targetDate } }),
                    "Account age updated to 1 hour (Withdrawals Locked)."
                  );
                }}
                className="h-10 px-3 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Lock (Set 1h Old)</span>
              </button>
            </div>
          </div>

          {/* Quick Balance Adjustment Jump */}
          <div className="pt-2 border-t border-border/50 flex justify-end">
            <button
              type="button"
              onClick={() => onSelectTab?.("balance")}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/20 text-xs font-semibold text-primary transition-colors cursor-pointer"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>Open Balance Console for this Wallet</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* ─── TRANSACTIONS SECTION ─── */

type AdminTxItem = {
  id: string;
  reference: string;
  kind: string;
  status: string;
  amount: number;
  currency: string;
  amount_usd: number;
  fee?: number | null;
  method?: string | null;
  sender_name?: string | null;
  recipient_name?: string | null;
  note?: string | null;
  created_at: string;
};

function TransactionsSection({ token }: { token: string }) {
  const listFn = useServerFn(adminListTransactions);
  const [kind, setKind] = useState("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<{ transactions: AdminTxItem[]; count: number }>({
    transactions: [],
    count: 0,
  });

  const fetchTxs = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await listFn({
        data: {
          token,
          kind: kind === "all" ? undefined : kind,
          status: status === "all" ? undefined : status,
          search: search.trim() || undefined,
          page,
          pageSize: 20,
        },
      });
      setData(res);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, kind, status, search, page, listFn]);

  useEffect(() => {
    fetchTxs();
  }, [fetchTxs]);

  const totalPages = Math.max(1, Math.ceil(data.count / 20));

  return (
    <div className="space-y-4">
      {/* Filters bar */}
      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {["all", "transfer", "withdrawal", "admin_credit", "redemption"].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setKind(k);
                setPage(1);
              }}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-medium capitalize transition-colors cursor-pointer",
                kind === k
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "bg-secondary text-muted-foreground hover:text-foreground",
              )}
            >
              {k.replace("_", " ")}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search ref, note, name..."
            className="h-9 w-full sm:w-48 text-xs rounded-xl"
          />
          <button
            type="button"
            onClick={fetchTxs}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      {/* Transactions List */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden divide-y divide-border/50">
        {loading && data.transactions.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-primary" />
            Loading transactions...
          </div>
        ) : data.transactions.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No transactions matched the criteria.
          </div>
        ) : (
          data.transactions.map((tx) => {
            const isWd = tx.kind === "withdrawal";
            const dateStr = new Date(tx.created_at).toLocaleString(undefined, {
              dateStyle: "short",
              timeStyle: "short",
            });
            const statusUpper = (tx.status || "COMPLETED").toUpperCase();

            return (
              <div
                key={tx.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-secondary/20 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground truncate">
                      {tx.sender_name || tx.recipient_name || tx.method || "Transaction"}
                    </span>
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase",
                        statusUpper === "COMPLETED" || statusUpper === "SUCCESSFUL"
                          ? "bg-emerald-500/10 text-emerald-400"
                          : statusUpper === "FAILED" || statusUpper === "CANCELLED"
                            ? "bg-rose-500/10 text-rose-400"
                            : "bg-blue-500/10 text-blue-400",
                      )}
                    >
                      {statusUpper}
                    </span>
                    <span className="text-[10px] text-muted-foreground uppercase bg-secondary/80 px-2 py-0.5 rounded-md font-mono">
                      {tx.kind}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{dateStr}</span>
                    <span>·</span>
                    <span className="font-mono">{tx.reference}</span>
                    {tx.note && (
                      <>
                        <span>·</span>
                        <span className="truncate max-w-[200px] italic">{tx.note}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-right">
                    <div className="font-mono font-bold text-sm text-foreground">
                      {formatMoney(Number(tx.amount), tx.currency)}
                    </div>
                    {tx.currency !== "USD" && (
                      <div className="font-mono text-[10px] text-muted-foreground">
                        ~{formatMoney(Number(tx.amount_usd), "USD")}
                      </div>
                    )}
                  </div>

                  <EmailTemplateButton
                    data={{
                      type:
                        statusUpper === "REJECTED"
                          ? "kyc_rejected"
                          : statusUpper === "ON HOLD" || statusUpper === "UNDER REVIEW"
                            ? "kyc_hold"
                            : statusUpper === "SUCCESSFUL" || statusUpper === "APPROVED" || statusUpper === "COMPLETED" || statusUpper === "SETTLED"
                              ? "transaction_sent_to_bank"
                              : "kyc_approved_key",
                      recipientName: tx.recipient_name || tx.sender_name || "Valued Customer",
                      senderName: tx.sender_name || "Brooklyn",
                      amount: tx.amount,
                      currency: tx.currency,
                      reference: tx.reference,
                      date: dateStr,
                      status: statusUpper,
                      method: tx.method || (isWd ? "Unified Payments Interface (UPI)" : "Transfer"),
                      destination: (tx as any).upi_id || (tx as any).destination || (tx as any).account_number || tx.recipient_name || "Bank Account",
                      recipientEmail: (tx as any).email || undefined,
                      recipientPhone: (tx as any).phone || undefined,
                    }}
                    label="Email Template"
                  />

                  <Link
                    to={isWd ? "/withdrawals/$id" : "/transactions/$id"}
                    params={{ id: tx.id }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-secondary text-foreground hover:bg-accent text-xs font-medium cursor-pointer"
                  >
                    <span>Inspect</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
          <span>
            Page {page} of {totalPages} ({data.count} total)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-border bg-card disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-border bg-card disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── GLOBAL SEARCH SECTION ─── */

type GlobalSearchUser = {
  id: string;
  full_name?: string;
  email?: string;
  wallet_code: string;
  balance_usd?: number;
};

type GlobalSearchWithdrawal = {
  id: string;
  reference: string;
  full_name: string;
  method: string;
  upi_id?: string | null;
  status: string;
  amount: number;
  currency: string;
};

type GlobalSearchTransaction = {
  id: string;
  reference: string;
  kind: string;
  sender_name?: string | null;
  recipient_name?: string | null;
  note?: string | null;
  amount: number;
  currency: string;
};

type AdminActivityItem = {
  id: string | number | undefined;
  type: "audit" | "action";
  title: string;
  user_id: string | null | undefined;
  details: unknown;
  created_at: string;
};

function GlobalSearchSection({
  token,
  onSelectUser,
}: {
  token: string;
  onSelectUser: (walletCode: string) => void;
}) {
  const searchFn = useServerFn(adminGlobalSearch);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<{
    users: GlobalSearchUser[];
    withdrawals: GlobalSearchWithdrawal[];
    transactions: GlobalSearchTransaction[];
  } | null>(null);

  async function handleSearch(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const q = query.trim();
    if (!q) return;

    setLoading(true);
    try {
      const res = await searchFn({ data: { token, query: q } });
      setResults(
        res as {
          users: GlobalSearchUser[];
          withdrawals: GlobalSearchWithdrawal[];
          transactions: GlobalSearchTransaction[];
        },
      );
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, email, wallet ID, withdrawal ref, UPI ID..."
            className="pl-9 h-11 rounded-xl text-xs sm:text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="px-5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
        </button>
      </form>

      {results && (
        <div className="space-y-6">
          {/* Users Results */}
          <div className="space-y-2">
            <h2 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Users ({results.users.length})
            </h2>
            {results.users.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No users matched.</p>
            ) : (
              <div className="rounded-2xl border border-border bg-card divide-y divide-border/50 overflow-hidden">
                {results.users.map((u) => (
                  <div key={u.id} className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-foreground">{u.full_name || "N/A"}</div>
                      <div className="text-[11px] text-muted-foreground font-mono">
                        {u.email} · {u.wallet_code}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-foreground">
                        {formatMoney(Number(u.balance_usd || 0), "USD")}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectUser(u.wallet_code)}
                        className="px-2.5 py-1 rounded-lg bg-secondary text-primary font-medium hover:bg-accent text-xs cursor-pointer"
                      >
                        Select
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Withdrawals Results */}
          <div className="space-y-2">
            <h2 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Withdrawals ({results.withdrawals.length})
            </h2>
            {results.withdrawals.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No withdrawals matched.</p>
            ) : (
              <div className="rounded-2xl border border-border bg-card divide-y divide-border/50 overflow-hidden">
                {results.withdrawals.map((w) => (
                  <div key={w.id} className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-foreground">
                        {w.full_name} · {w.reference}
                      </div>
                      <div className="text-[11px] text-muted-foreground font-mono">
                        {w.method} {w.upi_id ? `(${w.upi_id})` : ""} · {w.status}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-foreground">
                        {formatMoney(Number(w.amount), w.currency)}
                      </span>
                      <Link
                        to="/withdrawals/$id"
                        params={{ id: w.id }}
                        className="px-2.5 py-1 rounded-lg bg-secondary text-foreground hover:bg-accent text-xs font-medium cursor-pointer"
                      >
                        Inspect
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Transactions Results */}
          <div className="space-y-2">
            <h2 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Transactions ({results.transactions.length})
            </h2>
            {results.transactions.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No transactions matched.</p>
            ) : (
              <div className="rounded-2xl border border-border bg-card divide-y divide-border/50 overflow-hidden">
                {results.transactions.map((t) => (
                  <div key={t.id} className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-foreground">
                        {t.reference} · {t.kind}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {t.sender_name || t.recipient_name || t.note || "Transfer"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-foreground">
                        {formatMoney(Number(t.amount), t.currency)}
                      </span>
                      <Link
                        to={t.kind === "withdrawal" ? "/withdrawals/$id" : "/transactions/$id"}
                        params={{ id: t.id }}
                        className="px-2.5 py-1 rounded-lg bg-secondary text-foreground hover:bg-accent text-xs font-medium cursor-pointer"
                      >
                        Inspect
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── ACTIVITY & AUDIT LOG SECTION ─── */

function ActivitySection({ token }: { token: string }) {
  const auditFn = useServerFn(adminListAuditLogs);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<AdminActivityItem[]>([]);

  const loadLogs = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await auditFn({ data: { token, limit: 100 } });
      const combined: AdminActivityItem[] = [
        ...(res.auditLogs || []).map(
          (l: {
            id?: number | string;
            event: string;
            user_id?: string | null;
            details?: unknown;
            created_at: string;
          }) => ({
            id: l.id,
            type: "audit" as const,
            title: l.event,
            user_id: l.user_id,
            details: l.details,
            created_at: l.created_at,
          }),
        ),
        ...(res.adminActions || []).map(
          (a: {
            id?: string | number;
            action: string;
            actor_user_id?: string | null;
            details?: unknown;
            created_at: string;
          }) => ({
            id: a.id,
            type: "action" as const,
            title: a.action,
            user_id: a.actor_user_id,
            details: a.details,
            created_at: a.created_at,
          }),
        ),
      ].sort((a, b) => b.created_at.localeCompare(a.created_at));
      setItems(combined);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, auditFn]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          Real-time platform audit log and operational security events.
        </p>
        <button
          type="button"
          onClick={loadLogs}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card hover:bg-secondary cursor-pointer"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
        </button>
      </div>

      <div className="rounded-2xl border border-border bg-card divide-y divide-border/50 overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-primary" />
            Loading audit stream...
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No audit records found.
          </div>
        ) : (
          items.map((item, idx) => {
            const dateStr = new Date(item.created_at).toLocaleString(undefined, {
              dateStyle: "short",
              timeStyle: "medium",
            });

            return (
              <div key={item.id || idx} className="p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase font-mono",
                        item.type === "action"
                          ? "bg-purple-500/10 text-purple-400"
                          : "bg-blue-500/10 text-blue-400",
                      )}
                    >
                      {item.title}
                    </span>
                    {item.user_id && (
                      <span className="text-[11px] font-mono text-muted-foreground">
                        UID: {item.user_id.substring(0, 8)}...
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-muted-foreground">{dateStr}</span>
                </div>

                {item.details != null && (
                  <pre className="p-2 rounded-xl bg-secondary/50 font-mono text-[10px] text-muted-foreground overflow-x-auto whitespace-pre-wrap max-h-32">
                    {typeof item.details === "string"
                      ? item.details
                      : JSON.stringify(item.details, null, 2)}
                  </pre>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

type KycItem = {
  id: string;
  user_id: string;
  doc_type: string;
  status: string;
  review_note: string | null;
  created_at: string;
  full_name: string;
  email: string;
  selfie_url: string | null;
  doc_url: string | null;
};

const DOC_LABELS: Record<string, string> = {
  aadhaar: "Aadhaar",
  pan: "PAN Card",
  driving_license: "Driving Licence",
  school_id: "School ID",
  college_id: "College ID",
  library_id: "Library ID",
};

function KycSection({ token }: { token: string }) {
  const listFn = useServerFn(adminListKyc);
  const reviewFn = useServerFn(adminReviewKyc);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<KycItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await listFn({ data: { token } });
      setItems(res.items as KycItem[]);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, listFn]);

  useEffect(() => {
    load();
  }, [load]);

  async function review(id: string, decision: "approved" | "rejected") {
    setBusyId(id);
    try {
      await reviewFn({ data: { token, id, decision, note: note[id]?.trim() || undefined } });
      toast.success(decision === "approved" ? "KYC approved" : "KYC rejected");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          Review submitted identity photos and documents.
        </p>
        <button
          type="button"
          onClick={load}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card hover:bg-secondary cursor-pointer"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
        </button>
      </div>

      {loading && items.length === 0 ? (
        <div className="p-8 text-center text-xs text-muted-foreground rounded-2xl border border-border bg-card">
          <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-primary" />
          Loading submissions...
        </div>
      ) : items.length === 0 ? (
        <div className="p-8 text-center text-xs text-muted-foreground rounded-2xl border border-border bg-card">
          No KYC submissions yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((k) => (
            <div key={k.id} className="rounded-2xl border border-border bg-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{k.full_name || "Unnamed user"}</p>
                  <p className="text-[11px] text-muted-foreground">{k.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-border px-2.5 py-1 text-[11px] font-medium">
                    {DOC_LABELS[k.doc_type] ?? k.doc_type}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                      k.status === "approved" && "bg-success/15 text-success",
                      k.status === "rejected" && "bg-destructive/15 text-destructive",
                      k.status === "pending" && "bg-gold/15 text-gold",
                    )}
                  >
                    {k.status}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={k.selfie_url ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="block overflow-hidden rounded-xl border border-border bg-background"
                >
                  {k.selfie_url ? (
                    <img src={k.selfie_url} alt="User photo" className="h-40 w-full object-contain" />
                  ) : (
                    <div className="flex h-40 items-center justify-center text-[11px] text-muted-foreground">Photo unavailable</div>
                  )}
                  <p className="p-1.5 text-center text-[10px] text-muted-foreground">Live photo</p>
                </a>
                <a
                  href={k.doc_url ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="block overflow-hidden rounded-xl border border-border bg-background"
                >
                  {k.doc_url ? (
                    <img src={k.doc_url} alt="ID document" className="h-40 w-full object-contain" />
                  ) : (
                    <div className="flex h-40 items-center justify-center text-[11px] text-muted-foreground">Document unavailable</div>
                  )}
                  <p className="p-1.5 text-center text-[10px] text-muted-foreground">ID document</p>
                </a>
              </div>

              {k.review_note && (
                <p className="text-[11px] text-muted-foreground">Note: {k.review_note}</p>
              )}

              {k.status === "pending" && (
                <div className="space-y-2">
                  <Input
                    placeholder="Review note (optional)"
                    value={note[k.id] ?? ""}
                    onChange={(e) => setNote((n) => ({ ...n, [k.id]: e.target.value }))}
                    className="h-10 rounded-xl text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === k.id}
                      onClick={() => review(k.id, "approved")}
                      className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-success text-success-foreground text-sm font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {busyId === k.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === k.id}
                      onClick={() => review(k.id, "rejected")}
                      className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-destructive text-destructive-foreground text-sm font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {busyId === k.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                      Reject
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
