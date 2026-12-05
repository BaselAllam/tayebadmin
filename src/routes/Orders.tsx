import { ArrowRight, Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable, FormDialog, PageHeader, SelectField, StatusPill, TextAreaField, TextField, type Column } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { useGetAllUsers, useGetCities, useGetOrders, useGetProducts } from "@/hooks/useSiteData";
import { useSimpleToast } from "@/components/ui/toaster";
import LoadingSpinner from "@/components/LoadingSpinner";
import ErrorMessage from "@/components/ErrorMsg";
import {
  createOrder,
  createOrderItem,
  deleteOrderItem,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  updateOrder,
  updateOrderItem,
  type OrderModel,
} from "@/services/OrdersServices";
import { imgUrl } from "@/services/api";

/* ----------------------------------------------------------------- helpers */

const ALL = "all";
const fmt = (n: number | string | null | undefined) =>
  Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;
const shortId = (id: string) => `#${id.slice(0, 6).toUpperCase()}`;
const fmtDate = (iso?: string) => (iso ? iso.slice(0, 16).replace("T", " ") : "—");
const humanize = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const extractError = (e: any, fallback: string) => {
  const errors = e?.response?.data?.data;
  return errors ? Object.values(errors).flat().join(", ") : e?.message || fallback;
};

const ORDER_TONE: Record<string, string> = {
  pending: "warning", confirmed: "info", processing: "info", shipped: "info",
  delivered: "success", cancelled: "danger", refunded: "neutral",
};
const PAY_TONE: Record<string, string> = {
  pending: "warning", paid: "success", failed: "danger", refunded: "neutral", partially_refunded: "warning",
};
// the "happy path": one tap moves an order to its next step
const NEXT_STATUS: Record<string, string> = {
  pending: "confirmed", confirmed: "processing", processing: "shipped", shipped: "delivered",
};

// item maths: subtotal = price x qty, total = subtotal - discount (discount treated as an amount)
const calcItem = (price: number, qty: number, discount: number) => {
  const subtotal = round2(price * qty);
  return { subtotal, total_price: round2(Math.max(0, subtotal - discount)) };
};

const showVal = (v: unknown) => {
  if (v === null || v === undefined || v === "") return "";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
};

const emptyForm = {
  user: "",
  shipping_address: "",
  status: "pending",
  payment_status: "pending",
  payment_method: "cash",
  payment_notes_ref: "",
  discount: "0",
  tax: "0",
  customer_notes: "",
  cancel_customer_notes: "",
  refund_customer_notes: "",
  admin_notes: "",
};

const emptyItem = { product: "", price: "", quantity: "1", discount: "0", notes: "" };

interface DraftItem { key: string; product: string; price: string; quantity: string; discount: string; notes: string }
interface Line {
  key: string; name: string; nameAr?: string; image?: string | null;
  price: number; quantity: number; discount: number; total: number;
}

function Thumb({ src }: { src?: string | null }) {
  return src ? (
    <img src={`${imgUrl}${src}`} alt="" className="size-10 shrink-0 rounded-md border object-cover" />
  ) : (
    <div className="size-10 shrink-0 rounded-md border border-dashed" />
  );
}

function Totals({ rows }: { rows: { label: string; value: number; strong?: boolean }[] }) {
  return (
    <div className="ms-auto w-full max-w-xs space-y-1 text-sm">
      {rows.map((r) => (
        <div key={r.label} className={`flex justify-between gap-4 ${r.strong ? "border-t pt-1.5 text-base font-semibold" : "text-muted-foreground"}`}>
          <span>{r.label}</span>
          <span className="tabular-nums">{fmt(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------- page */

export default function OrdersPage() {
  const { t } = useI18n();
  const { success, error } = useSimpleToast();
  const { data: orders, isLoading, error: isError, refetch } = useGetOrders();
  const { data: users } = useGetAllUsers();
  const { data: products } = useGetProducts();
  const { data: cities } = useGetCities();

  const label = (prefix: string, value: string) => {
    const key = `${prefix}.${value}`;
    const v = t(key as Parameters<typeof t>[0]); // dynamic key: cast, then fall back to a humanized value
    return v === key ? humanize(value) : v;
  };

  // list filters
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState(ALL);

  // order dialog
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const set = (patch: Partial<typeof emptyForm>) => setForm((f) => ({ ...f, ...patch }));
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]); // create mode only
  const [isSaving, setIsSaving] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);

  // item dialog (sibling of the order dialog)
  const [itemOpen, setItemOpen] = useState(false);
  const [itemTarget, setItemTarget] = useState<string | null>(null); // null = adding
  const [itemForm, setItemForm] = useState(emptyItem);
  const [isItemSaving, setIsItemSaving] = useState(false);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);

  const editingOrder = orders?.find((o) => o.id === editingId);
  const productsById = useMemo(() => new Map((products ?? []).map((p) => [p.id, p])), [products]);

  /* ------------------------------------------------------------ list data */

  const statusCounts = useMemo(() => {
    const c: Record<string, number> = {};
    (orders ?? []).forEach((o) => { c[o.status] = (c[o.status] ?? 0) + 1; });
    return c;
  }, [orders]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (orders ?? [])
      .filter((o) => statusFilter === ALL || o.status === statusFilter)
      .filter(
        (o) =>
          !q ||
          `${o.id} ${o.user?.first_name} ${o.user?.last_name} ${o.user?.phone}`.toLowerCase().includes(q),
      )
      .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  }, [orders, query, statusFilter]);

  const columns: Column<OrderModel>[] = [
    { key: "id", header: t("orders.order"), cell: (o) => <span className="font-mono text-xs">{shortId(o.id)}</span> },
    {
      key: "customer",
      header: t("field.user"),
      cell: (o) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{o.user?.first_name} {o.user?.last_name}</p>
          <p className="text-xs text-muted-foreground" dir="ltr">{o.user?.phone}</p>
        </div>
      ),
    },
    { key: "items", header: t("orders.items"), cell: (o) => o.items?.length ?? 0 },
    { key: "total", header: t("field.total"), cell: (o) => <span className="font-medium tabular-nums">{fmt(o.total)}</span> },
    {
      key: "payment",
      header: t("field.paymentStatus"),
      cell: (o) => (
        <div className="flex flex-col items-start gap-1">
          <StatusPill label={label("payment.status", o.payment_status)} tone={PAY_TONE[o.payment_status] ?? "neutral"} />
          <span className="text-xs text-muted-foreground">{label("payment.method", o.payment_method)}</span>
        </div>
      ),
    },
    { key: "status", header: t("common.status"), cell: (o) => <StatusPill label={label("order.status", o.status)} tone={ORDER_TONE[o.status] ?? "neutral"} /> },
    { key: "date", header: t("field.createdAt"), cell: (o) => <span className="whitespace-nowrap text-muted-foreground">{fmtDate(o.created_at)}</span> },
  ];

  /* --------------------------------------------------- create-mode helpers */

  const customer = (users ?? []).find((u) => u.id === form.user);
  const addresses = customer?.user_addresses ?? [];
  const selectedAddress = addresses.find((a) => a.id === form.shipping_address);
  const cityOfArea = (areaId?: string) => cities?.find((c) => c.area_city?.some((a) => a.id === areaId));
  const addressLabel = (a: (typeof addresses)[number]) =>
    `${cityOfArea(a.area?.id)?.city_name ?? ""} ${cityOfArea(a.area?.id) ? "— " : ""}${a.area?.area_name ?? ""}, ${a.street_name}`;

  const draftLines: Line[] = draftItems.map((d) => {
    const p = productsById.get(d.product);
    const price = Number(d.price) || 0, qty = Number(d.quantity) || 1, discount = Number(d.discount) || 0;
    return {
      key: d.key, name: p?.product_name ?? "—", nameAr: p?.product_name_ar, image: p?.imgs?.[0]?.image_url ?? null,
      price, quantity: qty, discount, total: calcItem(price, qty, discount).total_price,
    };
  });
  const draftSubtotal = round2(draftLines.reduce((s, l) => s + l.total, 0));
  const draftShipping = Number(selectedAddress?.area?.delivery_fee) || 0; // estimate; the backend sets the real shipping_cost
  const draftDiscount = Number(form.discount) || 0;
  const draftTax = Number(form.tax) || 0;
  const draftTotal = round2(Math.max(0, draftSubtotal - draftDiscount + draftTax + draftShipping));

  const serverLines: Line[] = (editingOrder?.items ?? []).map((it) => ({
    key: it.id, name: it.product?.name ?? "—", nameAr: it.product?.name_ar, image: it.product?.image,
    price: Number(it.price), quantity: it.quantity, discount: Number(it.discount || 0), total: Number(it.total_price),
  }));
  const lines = editingId ? serverLines : draftLines;

  /* ------------------------------------------------------------ open / close */

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setDraftItems([]);
    setOpen(true);
  };

  const openEdit = (o: OrderModel) => {
    setEditingId(o.id);
    setForm({
      ...emptyForm,
      user: o.user?.id ?? "",
      shipping_address: o.shipping_address?.id ?? "",
      status: o.status,
      payment_status: o.payment_status,
      payment_method: o.payment_method,
      payment_notes_ref: o.payment_notes_ref ?? "",
      customer_notes: o.customer_notes ?? "",
      cancel_customer_notes: o.cancel_customer_notes ?? "",
      refund_customer_notes: o.refund_customer_notes ?? "",
      admin_notes: o.admin_notes ?? "",
    });
    setOpen(true);
  };

  /* --------------------------------------------------------- order: create */

  const handleCreate = async () => {
    if (!form.user || !selectedAddress) return error(t("orders.requiredCustomer"));
    if (!draftItems.length) return error(t("orders.requiredItems"));
    setIsSaving(true);
    try {
      const res = await createOrder({
        area: selectedAddress.area.id,
        user: form.user,
        shipping_address: form.shipping_address,
        status: form.status,
        payment_status: form.payment_status,
        payment_notes_ref: form.payment_notes_ref,
        subtotal: draftSubtotal,
        tax: draftTax,
        total: draftTotal,
        discount: draftDiscount,
        payment_method: form.payment_method,
        customer_notes: form.customer_notes,
        cancel_customer_notes: "",
        refund_customer_notes: "",
        admin_notes: form.admin_notes,
      });

      if (res.status === 201) {
        const newId = res.data?.data?.id ?? res.data?.id;
        if (!newId) {
          await refetch();
          error(t("orders.itemsNotAttached"));
          setOpen(false);
          return;
        }
        let failed = 0;
        for (const d of draftItems) {
          const price = Number(d.price) || 0, qty = Number(d.quantity) || 1, discount = Number(d.discount) || 0;
          const { subtotal, total_price } = calcItem(price, qty, discount);
          try {
            await createOrderItem({ order: newId, product: d.product, price, quantity: qty, discount, subtotal, total_price, notes: d.notes });
          } catch {
            failed++;
          }
        }
        await refetch();
        if (failed) error(`${failed} ${t("orders.itemsFailed")}`);
        else success(t("common.saved"));
        setOpen(false);
      }
    } catch (e) {
      error(extractError(e, t("someThingWentWrong")));
    } finally {
      setIsSaving(false);
    }
  };

  /* --------------------------------------------------------- order: update */

  const handleUpdate = async () => {
    if (!editingId || !editingOrder) return;
    const formData = new FormData();
    formData.append("id", editingId);
    let changes = 0;
    (["status", "payment_status", "payment_method", "payment_notes_ref", "customer_notes", "cancel_customer_notes", "refund_customer_notes", "admin_notes"] as const).forEach((k) => {
      if (form[k] !== ((editingOrder as any)[k] ?? "")) {
        formData.append(k, form[k]);
        changes++;
      }
    });
    if (!changes) return setOpen(false);

    setIsSaving(true);
    try {
      const res = await updateOrder(formData);
      if (res.status === 200) {
        await refetch();
        success(t("common.saved"));
        setOpen(false);
      }
    } catch (e) {
      error(extractError(e, t("someThingWentWrong")));
    } finally {
      setIsSaving(false);
    }
  };

  const handleAdvance = async () => {
    const next = editingOrder && NEXT_STATUS[editingOrder.status];
    if (!editingId || !next) return;
    setIsAdvancing(true);
    try {
      const fd = new FormData();
      fd.append("id", editingId);
      fd.append("status", next);
      await updateOrder(fd);
      await refetch();
      set({ status: next });
      success(t("common.saved"));
    } catch (e) {
      error(extractError(e, t("someThingWentWrong")));
    } finally {
      setIsAdvancing(false);
    }
  };

  /* ------------------------------------------------------------------ items */

  const openItem = (key?: string) => {
    if (!key) {
      setItemTarget(null);
      setItemForm(emptyItem);
    } else if (editingId) {
      const it = editingOrder?.items.find((i) => i.id === key);
      if (!it) return;
      setItemTarget(key);
      setItemForm({
        product: it.product?.id ?? "", price: String(it.price), quantity: String(it.quantity),
        discount: String(it.discount ?? 0), notes: it.notes ?? "",
      });
    } else {
      const d = draftItems.find((i) => i.key === key);
      if (!d) return;
      setItemTarget(key);
      setItemForm({ product: d.product, price: d.price, quantity: d.quantity, discount: d.discount, notes: d.notes });
    }
    setItemOpen(true);
  };

  const handleSaveItem = async () => {
    if (!itemForm.product) return error(t("orders.requiredProduct"));
    const price = Number(itemForm.price) || 0;
    const quantity = Math.max(1, Math.floor(Number(itemForm.quantity) || 1));
    const discount = Number(itemForm.discount) || 0;
    const { subtotal, total_price } = calcItem(price, quantity, discount);

    // create mode: just edit the local list, nothing is sent until the order is created
    if (!editingId) {
      const draft: DraftItem = { ...itemForm, quantity: String(quantity), key: itemTarget ?? `draft-${Date.now()}` };
      setDraftItems((prev) => (itemTarget ? prev.map((d) => (d.key === itemTarget ? draft : d)) : [...prev, draft]));
      setItemOpen(false);
      return;
    }

    setIsItemSaving(true);
    try {
      if (itemTarget) {
        const current = editingOrder?.items.find((i) => i.id === itemTarget);
        if (!current) return;
        const fd = new FormData();
        fd.append("id", itemTarget);
        if (itemForm.product !== current.product?.id) fd.append("product", itemForm.product);
        if (itemForm.notes !== (current.notes ?? "")) fd.append("notes", itemForm.notes);
        if (price !== Number(current.price) || quantity !== current.quantity || discount !== Number(current.discount || 0)) {
          fd.append("price", String(price));
          fd.append("quantity", String(quantity));
          fd.append("discount", String(discount));
          fd.append("subtotal", String(subtotal));
          fd.append("total_price", String(total_price));
        }
        await updateOrderItem(fd);
      } else {
        await createOrderItem({ order: editingId, product: itemForm.product, price, quantity, discount, subtotal, total_price, notes: itemForm.notes });
      }
      await refetch();
      success(t("common.saved"));
      setItemOpen(false);
    } catch (e) {
      error(extractError(e, t("someThingWentWrong")));
    } finally {
      setIsItemSaving(false);
    }
  };

  const handleDeleteItem = async (key: string) => {
    if (!window.confirm(t("orders.confirmDeleteItem"))) return;
    if (!editingId) {
      setDraftItems((prev) => prev.filter((d) => d.key !== key));
      return;
    }
    setDeletingItemId(key);
    try {
      await deleteOrderItem(key);
      await refetch();
      success(t("orders.itemDeleted"));
    } catch (e) {
      error(extractError(e, t("someThingWentWrong")));
    } finally {
      setDeletingItemId(null);
    }
  };

  const itemPreview = calcItem(Number(itemForm.price) || 0, Math.max(1, Number(itemForm.quantity) || 1), Number(itemForm.discount) || 0);
  const showClosingNotes =
    ["cancelled", "refunded"].includes(form.status) || !!form.cancel_customer_notes || !!form.refund_customer_notes;
  const nextStatus = editingOrder ? NEXT_STATUS[editingOrder.status] : undefined;

  /* ------------------------------------------------------------------ render */

  return (
    <>
      <PageHeader
        title={t("orders.title")}
        subtitle={t("orders.subtitle")}
        action={
          <Button className="gap-2" onClick={openCreate}>
            <Plus className="size-4" />
            {t("orders.create")}
          </Button>
        }
      />

      <div className="relative w-full sm:max-w-sm">
        <Search className="pointer-events-none absolute top-2.5 size-4 text-muted-foreground start-3" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("orders.searchPlaceholder")} className="ps-9" />
      </div>

      {/* status chips with live counts */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {[ALL, ...ORDER_STATUSES].map((s) => {
          const count = s === ALL ? orders?.length ?? 0 : statusCounts[s] ?? 0;
          const active = statusFilter === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`shrink-0 rounded-full border px-3 py-1 text-sm transition-colors ${active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
            >
              {s === ALL ? t("orders.all") : label("order.status", s)}
              <span className="ms-1.5 text-xs opacity-70">{count}</span>
            </button>
          );
        })}
      </div>

      {isLoading ? <LoadingSpinner /> : isError ? <ErrorMessage /> : <DataTable columns={columns} rows={rows} onEdit={openEdit} />}

      {/* ------------------------------------------------------ order dialog */}
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        isLoading={isSaving}
        wide
        title={editingId ? `${t("orders.order")} ${shortId(editingId)}` : t("orders.create")}
        onSubmit={() => (editingId ? handleUpdate() : handleCreate())}
      >
        <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          {/* edit mode: customer / address summary + quick next step */}
          {editingOrder && (
            <div className="space-y-3 rounded-lg border bg-muted/40 p-3 text-sm sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill label={label("order.status", editingOrder.status)} tone={ORDER_TONE[editingOrder.status] ?? "neutral"} />
                  <StatusPill label={label("payment.status", editingOrder.payment_status)} tone={PAY_TONE[editingOrder.payment_status] ?? "neutral"} />
                  <span className="text-xs text-muted-foreground">{fmtDate(editingOrder.created_at)}</span>
                </div>
                {nextStatus && (
                  <Button type="button" size="sm" className="gap-1.5" disabled={isAdvancing} onClick={handleAdvance}>
                    {isAdvancing ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowRight className="size-3.5 rtl:rotate-180" />}
                    {t("orders.markAs")} {label("order.status", nextStatus)}
                  </Button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <div>
                  <p className="text-xs text-muted-foreground">{t("field.user")}</p>
                  <p className="truncate font-medium">{editingOrder.user?.first_name} {editingOrder.user?.last_name}</p>
                  <p className="text-xs text-muted-foreground" dir="ltr">{editingOrder.user?.phone}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{t("field.address")}</p>
                  <p className="break-words">
                    {[editingOrder.shipping_address?.city, editingOrder.shipping_address?.area].filter(Boolean).join(" — ")}
                  </p>
                  <p className="break-words text-xs text-muted-foreground">
                    {editingOrder.shipping_address?.street_name} · {t("field.apartmentNumber")} {editingOrder.shipping_address?.apartment_number} · {t("field.flatNumber")} {editingOrder.shipping_address?.flat_number}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* create mode: who + where */}
          {!editingId && (
            <>
              <SelectField
                label={t("field.user")}
                value={form.user}
                onChange={(v) => set({ user: v, shipping_address: "" })}
                options={(users ?? []).map((u) => ({ value: u.id, label: `${u.first_name} ${u.last_name} · ${u.phone}` }))}
              />
              <SelectField
                label={t("field.address")}
                value={form.shipping_address}
                onChange={(v) => set({ shipping_address: v })}
                options={addresses.map((a) => ({ value: a.id, label: addressLabel(a) }))}
              />
              {customer && addresses.length === 0 && (
                <p className="text-xs text-amber-600 sm:col-span-2">{t("orders.noAddresses")}</p>
              )}
            </>
          )}

          {/* status + payment (all modes) */}
          <SelectField
            label={t("common.status")}
            value={form.status}
            onChange={(v) => set({ status: v })}
            options={ORDER_STATUSES.map((s) => ({ value: s, label: label("order.status", s) }))}
          />
          <SelectField
            label={t("field.paymentStatus")}
            value={form.payment_status}
            onChange={(v) => set({ payment_status: v })}
            options={PAYMENT_STATUSES.map((s) => ({ value: s, label: label("payment.status", s) }))}
          />
          <SelectField
            label={t("field.paymentMethod")}
            value={form.payment_method}
            onChange={(v) => set({ payment_method: v })}
            options={PAYMENT_METHODS.map((s) => ({ value: s, label: label("payment.method", s) }))}
          />
          <TextField label={t("field.paymentNotesRef")} value={form.payment_notes_ref} onChange={(v) => set({ payment_notes_ref: v })} />

          {!editingId && (
            <>
              <TextField label={t("field.discount")} type="number" value={form.discount} onChange={(v) => set({ discount: v })} />
              <TextField label={t("field.tax")} type="number" value={form.tax} onChange={(v) => set({ tax: v })} />
            </>
          )}

          {/* items */}
          <div className="space-y-2 pt-2 sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-sm font-semibold">{t("orders.items")} ({lines.length})</Label>
              <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => openItem()}>
                <Plus className="size-3.5" />
                {t("orders.addItem")}
              </Button>
            </div>

            {lines.length === 0 ? (
              <p className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">{t("orders.noItems")}</p>
            ) : (
              <ul className="divide-y overflow-hidden rounded-md border">
                {lines.map((l) => (
                  <li key={l.key} className="flex items-center gap-3 px-3 py-2.5">
                    <Thumb src={l.image} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{l.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {fmt(l.price)} × {l.quantity}
                        {l.discount ? ` − ${fmt(l.discount)}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-medium tabular-nums">{fmt(l.total)}</span>
                    <Button type="button" size="icon" variant="ghost" className="shrink-0" onClick={() => openItem(l.key)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="shrink-0 text-destructive"
                      disabled={deletingItemId === l.key}
                      onClick={() => handleDeleteItem(l.key)}
                    >
                      {deletingItemId === l.key ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            {editingOrder ? (
              <Totals
                rows={[
                  { label: t("field.subtotal"), value: editingOrder.subtotal },
                  { label: t("field.discount"), value: -Number(editingOrder.discount || 0) },
                  { label: t("field.tax"), value: Number(editingOrder.tax || 0) },
                  { label: t("field.shippingCost"), value: Number(editingOrder.shipping_cost || 0) },
                  { label: t("field.total"), value: editingOrder.total, strong: true },
                ]}
              />
            ) : (
              <Totals
                rows={[
                  { label: t("field.subtotal"), value: draftSubtotal },
                  { label: t("field.discount"), value: -draftDiscount },
                  { label: t("field.tax"), value: draftTax },
                  { label: `${t("field.shippingCost")} (${t("orders.estimate")})`, value: draftShipping },
                  { label: t("field.total"), value: draftTotal, strong: true },
                ]}
              />
            )}
          </div>

          {/* notes */}
          <TextAreaField label={t("field.customerNotes")} value={form.customer_notes} onChange={(v) => set({ customer_notes: v })} rows={2} />
          <TextAreaField label={t("field.adminNotes")} value={form.admin_notes} onChange={(v) => set({ admin_notes: v })} rows={2} />
          {editingId && showClosingNotes && (
            <>
              <TextAreaField label={t("field.cancelNotes")} value={form.cancel_customer_notes} onChange={(v) => set({ cancel_customer_notes: v })} rows={2} />
              <TextAreaField label={t("field.refundNotes")} value={form.refund_customer_notes} onChange={(v) => set({ refund_customer_notes: v })} rows={2} />
            </>
          )}

          {/* activity timeline (read-only) */}
          {editingOrder && (
            <div className="space-y-2 pt-2 sm:col-span-2">
              <Label className="text-sm font-semibold">{t("orders.activity")}</Label>
              {editingOrder.activities?.length ? (
                <ol className="space-y-3 border-s ps-4">
                  {[...editingOrder.activities]
                    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
                    .map((a) => {
                      const from = showVal(a.old_value), to = showVal(a.new_value);
                      return (
                        <li key={a.id} className="relative text-sm">
                          <span className="absolute -start-[1.3rem] top-1.5 size-2 rounded-full bg-primary" />
                          <p className="font-medium">{label("activity.type", a.activity_type)}</p>
                          {a.description && <p className="break-words text-muted-foreground">{a.description}</p>}
                          {(from || to) && (
                            <p className="break-words text-xs text-muted-foreground">
                              {from} {from && to && "→"} {to}
                            </p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {a.user?.first_name} {a.user?.last_name} · {fmtDate(a.created_at)}
                          </p>
                        </li>
                      );
                    })}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">{t("orders.noActivity")}</p>
              )}
            </div>
          )}
        </div>
      </FormDialog>

      {/* ------------------------------------------------------- item dialog
          sibling of the order dialog, so its submit can't bubble into the order form */}
      <FormDialog
        open={itemOpen}
        onOpenChange={setItemOpen}
        isLoading={isItemSaving}
        title={itemTarget ? t("orders.editItem") : t("orders.addItem")}
        onSubmit={handleSaveItem}
      >
        <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <div className="sm:col-span-2">
            <SelectField
              label={t("field.product")}
              value={itemForm.product}
              onChange={(v) => {
                const p = productsById.get(v);
                setItemForm((f) => ({ ...f, product: v, price: p ? String(p.price) : f.price }));
              }}
              options={(products ?? []).map((p) => ({
                value: p.id,
                label: `${p.product_name} · ${fmt(p.price)}${p.stock_qty <= 0 ? ` · ${t("products.outOfStock")}` : ""}`,
              }))}
            />
          </div>
          <TextField label={t("field.unitPrice")} type="number" value={itemForm.price} onChange={(v) => setItemForm((f) => ({ ...f, price: v }))} />
          <TextField label={t("field.quantity")} type="number" value={itemForm.quantity} onChange={(v) => setItemForm((f) => ({ ...f, quantity: v }))} />
          <TextField label={t("field.discount")} type="number" value={itemForm.discount} onChange={(v) => setItemForm((f) => ({ ...f, discount: v }))} />
          <div className="flex items-end justify-between rounded-md bg-muted/50 px-3 py-2 text-sm">
            <span className="text-muted-foreground">{t("field.total")}</span>
            <span className="text-base font-semibold tabular-nums">{fmt(itemPreview.total_price)}</span>
          </div>
          <TextAreaField label={t("field.notes")} value={itemForm.notes} onChange={(v) => setItemForm((f) => ({ ...f, notes: v }))} className="sm:col-span-2" rows={2} />
        </div>
      </FormDialog>
    </>
  );
}