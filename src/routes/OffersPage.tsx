import { FormDialog, PageHeader } from "@/components/admin/kit";
import ErrorMessage from "@/components/ErrorMsg";
import LoadingSpinner from "@/components/LoadingSpinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSimpleToast } from "@/components/ui/toaster";
import { useGetOffers } from "@/hooks/useSiteData";
import { useI18n } from "@/lib/i18n";
import { createOffers, OffersModel, updateOffers } from "@/services/offersService";
import { Plus } from "lucide-react";
import { useState, type ReactNode } from "react";

type TKey = Parameters<ReturnType<typeof useI18n>["t"]>[0];

const toDateInput = (iso: string) => (iso ? iso.slice(0, 10) : "");

const todayStr = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const formatDate = (iso: string) => {
  const d = new Date(toDateInput(iso));
  return Number.isNaN(+d) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

type OfferState = "scheduled" | "active" | "expired";

const offerState = (o: OffersModel): OfferState => {
  const today = todayStr();
  if (toDateInput(o.starts_date) > today) return "scheduled";
  if (toDateInput(o.ends_date) < today) return "expired";
  return "active";
};

const STATE_KEYS: Record<OfferState, TKey> = {
  scheduled: "offers.state.scheduled",
  active: "offers.state.active",
  expired: "offers.state.expired",
};

const STATE_STYLE: Record<OfferState, string> = {
  scheduled: "bg-blue-500/15 text-blue-700",
  active: "bg-emerald-500/15 text-emerald-700",
  expired: "bg-muted text-muted-foreground",
};

function Field({ id, label, children }: { id?: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

const emptyOffer = {
  offer_title: "",
  offer_percentage: "",
  starts_date: "",
  ends_date: "",
  max_usage: "",
};

export default function OffersPage() {
  const { t } = useI18n();
  const { success, error } = useSimpleToast();
  const [isCreateUpdateLoading, setIsCreateUpdateLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyOffer);
  const set = (patch: Partial<typeof emptyOffer>) => setForm((f) => ({ ...f, ...patch }));
  const { data: offers, isLoading: isOffersLoading, error: isOffersError, refetch } = useGetOffers();

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyOffer);
    setOpen(true);
  };

  const openEdit = (o: OffersModel) => {
    setEditingId(o.id);
    setForm({
      offer_title: o.offer_title,
      offer_percentage: String(o.offer_percentage),
      starts_date: toDateInput(o.starts_date),
      ends_date: toDateInput(o.ends_date),
      max_usage: String(o.max_usage),
    });
    setOpen(true);
  };

  const reportError = (e: any) => {
    const errors = e.response?.data?.data;
    const message = errors ? Object.values(errors).flat().join(", ") : e.message || t("someThingWentWrong");
    error(message);
  };

  const percentage = Number(form.offer_percentage);
  const maxUsage = Number(form.max_usage);

  const validate = (): string | null => {
    if (
      !form.offer_title.trim() ||
      !form.starts_date ||
      !form.ends_date ||
      form.offer_percentage === "" ||
      form.max_usage === ""
    ) {
      return t("offers.required");
    }
    if (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100) return t("offers.percentageRange");
    if (!Number.isInteger(maxUsage) || maxUsage < 1) return t("offers.usageRange");
    if (form.ends_date < form.starts_date) return t("offers.datesOrder");
    return null;
  };

  const handleCreate = async () => {
    const problem = validate();
    if (problem) {
      error(problem);
      return;
    }
    setIsCreateUpdateLoading(true);
    try {
      const res = await createOffers({
        offer_title: form.offer_title.trim(),
        offer_percentage: percentage,
        starts_date: form.starts_date,
        ends_date: form.ends_date,
        max_usage: maxUsage,
      });
      if (res.status === 201) {
        await refetch();
        success(t("common.saved"));
        setOpen(false);
      }
    } catch (e: any) {
      reportError(e);
    } finally {
      setIsCreateUpdateLoading(false);
    }
  };

  const handleUpdate = async () => {
    const problem = validate();
    if (problem) {
      error(problem);
      return;
    }
    setIsCreateUpdateLoading(true);
    try {
      const item = offers?.find((x) => x.id === editingId);
      const formData = new FormData();
      formData.append("id", String(editingId));

      if (form.offer_title.trim() !== item?.offer_title) formData.append("offer_title", form.offer_title.trim());
      if (percentage !== item?.offer_percentage) formData.append("offer_percentage", String(percentage));
      if (form.starts_date !== toDateInput(item?.starts_date ?? "")) formData.append("starts_date", form.starts_date);
      if (form.ends_date !== toDateInput(item?.ends_date ?? "")) formData.append("ends_date", form.ends_date);
      if (maxUsage !== item?.max_usage) formData.append("max_usage", String(maxUsage));

      const res = await updateOffers(formData);
      if (res.status === 200) {
        await refetch();
        success(t("common.saved"));
        setOpen(false);
      }
    } catch (e: any) {
      reportError(e);
    } finally {
      setIsCreateUpdateLoading(false);
    }
  };

  if (isOffersLoading) return <LoadingSpinner />;
  if (isOffersError) return <ErrorMessage />;

  const rows = [...(offers ?? [])].sort((a, b) => toDateInput(b.starts_date).localeCompare(toDateInput(a.starts_date)));

  return (
    <>
    <PageHeader title={t("nav.offers")} subtitle={t("offers.subtitle")} />
      <div className="flex justify-end">
        <Button className="gap-2" disabled={isCreateUpdateLoading} onClick={openCreate}>
          <Plus className="size-4" />
          {isCreateUpdateLoading ? t("loading") : t("action.create")}
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="surface-card p-10 text-center text-sm text-muted-foreground">{t("common.noData")}</div>
      ) : (
        <div className="surface-card overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">{t("field.offerTitle")}</th>
                <th className="px-4 py-3 font-medium">{t("field.offerPercentage")}</th>
                <th className="px-4 py-3 font-medium">{t("field.offerPeriod")}</th>
                <th className="px-4 py-3 font-medium">{t("field.maxUsage")}</th>
                <th className="px-4 py-3 font-medium">{t("field.status")}</th>
                <th className="px-4 py-3 text-right font-medium">{t("field.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const state = offerState(o);
                return (
                  <tr key={o.id} className="border-b border-border last:border-0 hover:bg-muted/40">
                    <td className="max-w-xs px-4 py-3 font-medium">
                      <div className="truncate">{o.offer_title}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{o.offer_percentage}%</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {formatDate(o.starts_date)} → {formatDate(o.ends_date)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{o.max_usage}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${STATE_STYLE[state]}`}
                      >
                        {t(STATE_KEYS[state])}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => openEdit(o)}>
                          {t("action.edit")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <FormDialog
        open={open}
        isLoading={isCreateUpdateLoading}
        onOpenChange={setOpen}
        title={`${editingId ? t("action.edit") : t("action.create")} — ${t("nav.offers")}`}
        onSubmit={() => {
          if (editingId) handleUpdate();
          else handleCreate();
        }}
      >
        <Field id="offer_title" label={t("field.offerTitle")}>
          <Input
            id="offer_title"
            value={form.offer_title}
            onChange={(e) => set({ offer_title: e.target.value })}
            maxLength={150}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="offer_percentage" label={`${t("field.offerPercentage")} (%)`}>
            <Input
              id="offer_percentage"
              type="number"
              min={1}
              max={100}
              step="any"
              value={form.offer_percentage}
              onChange={(e) => set({ offer_percentage: e.target.value })}
            />
          </Field>

          <Field id="max_usage" label={t("field.maxUsage")}>
            <Input
              id="max_usage"
              type="number"
              min={1}
              step={1}
              value={form.max_usage}
              onChange={(e) => set({ max_usage: e.target.value })}
            />
          </Field>

          <Field id="starts_date" label={t("field.startsDate")}>
            <Input
              id="starts_date"
              type="date"
              value={form.starts_date}
              onChange={(e) => set({ starts_date: e.target.value })}
            />
          </Field>

          <Field id="ends_date" label={t("field.endsDate")}>
            <Input
              id="ends_date"
              type="date"
              min={form.starts_date || undefined}
              value={form.ends_date}
              onChange={(e) => set({ ends_date: e.target.value })}
            />
          </Field>
        </div>
      </FormDialog>
    </>
  );
}