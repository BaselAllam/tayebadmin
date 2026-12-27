import {
  Bot, ChevronDown, ChevronRight, Circle, CreditCard, Eye, HelpCircle, Home, Info, LogIn, LogOut, Mail, Monitor,
  Search, ShoppingBag, ShoppingCart, Smartphone, Tablet, type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader, StatusPill, SwitchField } from "@/components/admin/kit";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { useGetUserJourneys } from "@/hooks/useSiteData";
import LoadingSpinner from "@/components/LoadingSpinner";
import ErrorMessage from "@/components/ErrorMsg";
import { UserJourneyActivityModel, UserJourneyModel } from "@/services/UserJourneyService";

/* ----------------------------------------------------------------- constants */

// the buying funnel, in order
const FUNNEL = ["home", "products", "product_details", "cart", "checkout"] as const;

const PAGE_ICON: Record<string, LucideIcon> = {
  home: Home, products: ShoppingBag, product_details: Eye, cart: ShoppingCart,
  checkout: CreditCard, about: Info, contact: Mail, faqs: HelpCircle,
};

const STEP_TONE: Record<string, string> = {
  checkout: "border-green-500/30 bg-green-500/10 text-green-600",
  cart: "border-amber-500/30 bg-amber-500/10 text-amber-600",
  product_details: "border-blue-500/30 bg-blue-500/10 text-blue-600",
};
const DEFAULT_STEP_TONE = "border-border bg-muted text-muted-foreground";

type Outcome = "checkout" | "cart" | "product" | "browse" | "bounce";
const OUTCOME_TONE: Record<Outcome, string> = {
  checkout: "success", cart: "warning", product: "info", browse: "neutral", bounce: "neutral",
};

const RANGES = [
  { key: "all", days: 0 },
  { key: "today", days: 1 },
  { key: "7", days: 7 },
  { key: "30", days: 30 },
] as const;

/* ------------------------------------------------------------------- helpers */

const humanize = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

// activity_time is a Django TimeField -> "HH:MM:SS" or "HH:MM:SS.ffffff"
const rawTime = (v?: string) => (v ? (v.includes("T") ? v.split("T")[1] : v) : "");
const timeStr = (v?: string) => rawTime(v).slice(0, 8);
// seconds since midnight (keeps fractions so ordering is exact)
const secs = (v?: string) => {
  const [h = 0, m = 0, s = 0] = rawTime(v).split(":").map(Number);
  return h * 3600 + m * 60 + (Number.isFinite(s) ? s : 0);
};
const fmtDur = (s: number) => {
  s = Math.round(s);
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};

const localDate = (d: Date) => d.toLocaleDateString("en-CA"); // YYYY-MM-DD in the browser's time zone

function parseUA(ua = "") {
  const bot = /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python|axios|monitor/i.test(ua);
  const browser = /edg\//i.test(ua) ? "Edge" : /opr\/|opera/i.test(ua) ? "Opera" : /firefox|fxios/i.test(ua) ? "Firefox"
    : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "Other";
  const os = /windows/i.test(ua) ? "Windows" : /android/i.test(ua) ? "Android" : /iphone|ipad|ios/i.test(ua) ? "iOS"
    : /mac os|macintosh/i.test(ua) ? "macOS" : /linux/i.test(ua) ? "Linux" : "Other";
  const device: "mobile" | "tablet" | "desktop" = /ipad|tablet|android(?!.*mobi)/i.test(ua) ? "tablet"
    : /mobi|iphone|android/i.test(ua) ? "mobile" : "desktop";
  return { bot, browser, os, device };
}

const DEVICE_ICON = { mobile: Smartphone, tablet: Tablet, desktop: Monitor };

interface Visit extends UserJourneyModel {
  acts: UserJourneyActivityModel[]; // sorted by time (a visitor = one ip + one day)
  pages: string[];
  ua: ReturnType<typeof parseUA>;
  entryTime: string; // time of first activity
  exitTime: string; // time of last activity
  firstSec: number;
  lastSec: number;
  duration: number; // seconds between first and last activity
  outcome: Outcome;
}

function enrich(v: UserJourneyModel): Visit {
  const acts = [...(v.activities ?? [])].sort((a, b) => secs(a.activity_time) - secs(b.activity_time));
  const pages = acts.map((a) => a.page);
  const outcome: Outcome = pages.includes("checkout") ? "checkout" : pages.includes("cart") ? "cart"
    : pages.includes("product_details") ? "product" : acts.length > 1 ? "browse" : "bounce";
  const firstSec = acts.length ? secs(acts[0].activity_time) : 0;
  const lastSec = acts.length ? secs(acts[acts.length - 1].activity_time) : 0;
  return {
    ...v,
    acts,
    pages,
    ua: parseUA(v.user_agent),
    entryTime: acts.length ? timeStr(acts[0].activity_time) : "",
    exitTime: acts.length ? timeStr(acts[acts.length - 1].activity_time) : "",
    firstSec,
    lastSec,
    duration: Math.max(0, lastSec - firstSec),
    outcome,
  };
}

/* ---------------------------------------------------------------------- page */

export default function UserJourneysPage() {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("today");
  const { data, isLoading, error, refetch } = useGetUserJourneys(range);
  const [hideBots, setHideBots] = useState(true);

  const tr = (key: string, fallback: string) => {
    const v = t(key as Parameters<typeof t>[0]);
    return v === key ? fallback : v;
  };
  const label = (prefix: string, value: string) => tr(`${prefix}.${value}`, humanize(value));

  const visits = useMemo(() => (data ?? []).map(enrich), [data]);

  const { filtered, botCount } = useMemo(() => {
    const days = RANGES.find((r) => r.key === range)?.days ?? 0;
    let cutoff = "";
    if (days) {
      const d = new Date();
      d.setDate(d.getDate() - (days - 1));
      cutoff = localDate(d);
    }
    const q = query.trim().toLowerCase();
    const inScope = visits
      .filter((v) => !cutoff || v.visit_date >= cutoff)
      .filter((v) => !q || `${v.user_ip} ${v.user_agent}`.toLowerCase().includes(q));
    return {
      botCount: inScope.filter((v) => v.ua.bot).length,
      // newest day first, and inside a day the most recent visitor first
      filtered: inScope
        .filter((v) => !hideBots || !v.ua.bot)
        .sort((a, b) => b.visit_date.localeCompare(a.visit_date) || b.lastSec - a.lastSec),
    };
  }, [visits, range, query, hideBots]);

  // group visitors by day
  const days = useMemo(() => {
    const map = new Map<string, Visit[]>();
    filtered.forEach((v) => {
      const list = map.get(v.visit_date);
      if (list) list.push(v);
      else map.set(v.visit_date, [v]);
    });
    return Array.from(map, ([date, list]) => ({ date, list }));
  }, [filtered]);

  const stats = useMemo(() => {
    const n = filtered.length;
    const totalPages = filtered.reduce((s, v) => s + v.pages.length, 0);
    const reached = (page: string) => filtered.filter((v) => v.pages.includes(page)).length;
    const funnel = FUNNEL.map((p) => ({ page: p, count: reached(p) }));
    return {
      n,
      avgPages: n ? totalPages / n : 0,
      cartRate: n ? (reached("cart") / n) * 100 : 0,
      checkoutRate: n ? (reached("checkout") / n) * 100 : 0,
      funnel,
    };
  }, [filtered]);

  /* ----------------------------------------------------------------- render */

  return (
    <>
      <PageHeader title={t("journeys.title")} subtitle={t("journeys.subtitle")} />

      {/* filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => {
                setRange(r.key);
                refetch(); // clicking any range reloads the data
              }}
              className={`rounded-full border px-3 py-1 text-sm transition-colors ${range === r.key ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
            >
              {t(`journeys.range.${r.key}` as Parameters<typeof t>[0])}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SwitchField
            label={`${t("journeys.hideBots")}${botCount ? ` (${botCount})` : ""}`}
            checked={hideBots}
            onChange={setHideBots}
          />
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-2.5 size-4 text-muted-foreground start-3" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("journeys.search")} className="ps-9" />
          </div>
        </div>
      </div>

      {isLoading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage />
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: t("journeys.visits"), value: stats.n.toLocaleString() },
              { label: t("journeys.avgPages"), value: stats.avgPages.toFixed(1) },
              { label: t("journeys.reachedCart"), value: `${stats.cartRate.toFixed(0)}%` },
              { label: t("journeys.reachedCheckout"), value: `${stats.checkoutRate.toFixed(0)}%` },
            ].map((k) => (
              <div key={k.label} className="rounded-xl bg-muted/50 p-3.5">
                <p className="text-xs text-muted-foreground">{k.label}</p>
                <p className="mt-1 text-2xl font-medium tabular-nums">{k.value}</p>
              </div>
            ))}
          </div>

          {/* funnel */}
          <section className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-medium">{t("journeys.funnel")}</h3>
              <span className="text-xs text-muted-foreground">{t("journeys.funnelHint")}</span>
            </div>
            {stats.funnel.map((step, i) => {
              const Icon = PAGE_ICON[step.page];
              const pct = stats.n ? (step.count / stats.n) * 100 : 0;
              const prev = i ? stats.funnel[i - 1].count : 0;
              const drop = i && prev ? Math.round((1 - step.count / prev) * 100) : null;
              return (
                <div key={step.page} className="flex items-center gap-3 border-t py-2 text-sm first:border-t-0">
                  <span className="flex w-36 shrink-0 items-center gap-2 truncate sm:w-44">
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    {label("journey.page", step.page)}
                  </span>
                  <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(pct, step.count ? 2 : 0)}%` }} />
                  </div>
                  <span className="w-20 shrink-0 text-end tabular-nums">{step.count} <span className="text-xs text-muted-foreground">({pct.toFixed(0)}%)</span></span>
                  <span className={`hidden w-16 shrink-0 text-end text-xs sm:block ${drop && drop >= 50 ? "text-red-600" : "text-muted-foreground"}`}>
                    {drop !== null ? `−${drop}%` : ""}
                  </span>
                </div>
              );
            })}
          </section>

          {/* ------------------------------------------ visitors, one under another */}
          {days.length === 0 ? (
            <p className="rounded-xl border bg-card py-10 text-center text-sm text-muted-foreground">
              {tr("journeys.empty", "No visits found")}
            </p>
          ) : (
            days.map(({ date, list }) => (
              <section key={date} className="space-y-3">
                <div className="flex items-center gap-3">
                  <h3 className="text-sm font-semibold" dir="ltr">{date}</h3>
                  <span className="text-xs text-muted-foreground">
                    {list.length} {tr("journeys.visitors", "visitors")}
                  </span>
                  <div className="h-px flex-1 bg-border" />
                </div>

                {list.map((v) => (
                  <VisitCard key={v.id} v={v} label={label} tr={tr} />
                ))}
              </section>
            ))
          )}
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------- visitor card */

function VisitCard({
  v, label, tr,
}: {
  v: Visit;
  label: (prefix: string, value: string) => string;
  tr: (key: string, fallback: string) => string;
}) {
  const DevIcon = DEVICE_ICON[v.ua.device];
  const [open, setOpen] = useState(false); // collapsed by default

  return (
    <article className="rounded-xl border bg-card">
      {/* header: who + summary (click to expand / collapse) */}
      <header
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen((o) => !o);
          }
        }}
        className={`flex cursor-pointer select-none flex-col gap-3 p-4 transition-colors hover:bg-muted/40 sm:flex-row sm:items-start sm:justify-between ${open ? "border-b" : ""}`}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-sm font-medium" dir="ltr">{v.user_ip}</p>
            <StatusPill label={label("journey.outcome", v.outcome)} tone={OUTCOME_TONE[v.outcome]} />
            {v.ua.bot && <Bot className="size-4 text-amber-600" />}
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <DevIcon className="size-3.5 shrink-0" />
            {v.ua.browser} · {v.ua.os} · {label("journeys.device", v.ua.device)}
          </p>
          <p className="break-all text-[11px] text-muted-foreground/80" dir="ltr">{v.user_agent}</p>
        </div>

        <div className="flex shrink-0 gap-5 text-sm">
          <Stat label={tr("journeys.entry", "Entered")} value={v.entryTime || "—"} mono />
          <Stat label={tr("journeys.exit", "Left")} value={v.exitTime || "—"} mono />
          <Stat label={t_dur(tr)} value={v.acts.length > 1 ? fmtDur(v.duration) : "—"} />
          <Stat label={tr("journeys.pages", "Pages")} value={String(v.pages.length)} />
          <ChevronDown className={`mt-3 size-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
        </div>
      </header>

      {!open ? null : v.acts.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">{tr("journeys.noActivity", "No activity")}</p>
      ) : (
        <div className="space-y-4 p-4">
          {/* path overview: the whole route at a glance */}
          <div className="flex flex-wrap items-center gap-1.5">
            {v.pages.slice(0, 20).map((p, i) => {
              const Icon = PAGE_ICON[p] ?? Circle;
              return (
                <span key={i} className="flex items-center gap-1.5">
                  {i > 0 && <ChevronRight className="size-3.5 text-muted-foreground rtl:rotate-180" />}
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${STEP_TONE[p] ?? DEFAULT_STEP_TONE}`}>
                    <Icon className="size-3" />
                    {label("journey.page", p)}
                  </span>
                </span>
              );
            })}
            {v.pages.length > 20 && <span className="text-xs text-muted-foreground">+{v.pages.length - 20}</span>}
          </div>

          {/* timeline: what they did, step by step */}
          <ol>
            {v.acts.map((a, i) => {
              const next = v.acts[i + 1];
              const stay = next ? secs(next.activity_time) - secs(a.activity_time) : null;
              const Icon = PAGE_ICON[a.page] ?? Circle;
              const isFirst = i === 0;
              const isLast = i === v.acts.length - 1;
              return (
                <li key={a.id} className="relative flex gap-3 pb-5 last:pb-0">
                  {next && <span className="absolute start-[15px] top-8 bottom-0 w-px bg-border" />}
                  <span className={`z-10 flex size-8 shrink-0 items-center justify-center rounded-full border ${STEP_TONE[a.page] ?? DEFAULT_STEP_TONE}`}>
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {label("journey.page", a.page)}
                        {isFirst && v.acts.length > 1 && (
                          <span className="inline-flex items-center gap-1 text-xs font-normal text-green-600">
                            <LogIn className="size-3 rtl:rotate-180" />{tr("journeys.entry", "Entered")}
                          </span>
                        )}
                        {isLast && v.acts.length > 1 && (
                          <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                            <LogOut className="size-3 rtl:rotate-180" />{tr("journeys.exit", "Left")}
                          </span>
                        )}
                      </p>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground" dir="ltr">{timeStr(a.activity_time)}</span>
                    </div>
                    {a.activity_details && (
                      <p className="break-words text-sm text-muted-foreground">{a.activity_details}</p>
                    )}
                    {stay !== null && stay >= 0 && (
                      <p className="mt-0.5 text-xs text-muted-foreground">{tr("journeys.stayed", "Stayed")} {fmtDur(stay)}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </article>
  );
}

const t_dur = (tr: (key: string, fallback: string) => string) => tr("journeys.duration", "Duration");

function Stat({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-sm font-medium tabular-nums ${mono ? "font-mono" : ""}`} dir="ltr">{value}</p>
    </div>
  );
}