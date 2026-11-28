import api from "@/services/api";

export type DashboardRange = "today" | "week" | "month" | "year";
export type OfferStatus = "active" | "scheduled" | "expired";

export interface KpiValue {
  value: number;
  previous: number;
  change_pct: number | null;
}

export interface DashboardOffer {
  id: string;
  offer_title: string;
  offer_percentage: number;
  starts_date: string;
  ends_date: string | null;
  status: OfferStatus;
  days: number | null;
  products: number;
  orders: number;
  units: number;
  revenue: number;
  max_usage: number;
  usage_pct: number | null;
}

export interface DashboardModel {
  range: DashboardRange;
  period: { from: string; to: string; prev_from: string; prev_to: string };

  kpis: {
    revenue: KpiValue;
    orders: KpiValue;
    avg_order_value: KpiValue;
    net_profit: KpiValue;
    new_customers: KpiValue;
    items_sold: KpiValue;
    cancel_rate: KpiValue;
    pending_orders: number;
  };

  revenue_vs_expenses: { label: string; revenue: number; expenses: number }[];

  peak_hours: { hour: number; orders: number }[];

  orders_by_status: { status: string; count: number }[];

  sales_by_category: {
    category_id: string;
    category_name: string;
    category_name_ar: string;
    revenue: number;
    percent: number;
  }[];

  top_products: {
    id: string;
    product_name: string;
    product_name_ar: string;
    category_name: string;
    image: string | null;
    units_sold: number;
    revenue: number;
  }[];

  low_stock: {
    id: string;
    product_name: string;
    product_name_ar: string;
    image: string | null;
    stock_qty: number;
    days_left: number | null;
  }[];

  recent_orders: {
    id: string;
    created_at: string;
    total: number;
    status: string;
    user: { id: string; first_name: string; last_name: string };
    area: { id: string; area_name: string; area_name_ar: string };
  }[];

  sales_by_area: {
    area_id: string;
    area_name: string;
    area_name_ar: string;
    city_name: string;
    orders: number;
    revenue: number;
  }[];

  customers: {
    buyers: number;
    returning: number;
    new: number;
    top: { id: string; first_name: string; last_name: string; orders: number; spent: number }[];
  };

  offers: {
    active: number;
    scheduled: number;
    expiring_soon: number;
    products_on_offer: number;
    avg_discount: number;
    period: { orders: number; units: number; revenue: number; revenue_share: number };
    list: DashboardOffer[];
  };

  reviews: {
    average: number;
    count: number;
    new_today: number;
    latest: {
      id: string;
      rate: string;
      review: string;
      created_at: string;
      user: { first_name: string; last_name: string };
    }[];
  };
}

export const getDashboard = async (range: DashboardRange): Promise<DashboardModel> => {
  const response = await api.get(`/admin_apis/dashboard/`, { params: { range } });
  return response.data["data"];
};