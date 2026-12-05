import api from "@/services/api";

export const ORDER_STATUSES = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "refunded"] as const;
export const PAYMENT_STATUSES = ["pending", "paid", "failed", "refunded", "partially_refunded"] as const;
export const PAYMENT_METHODS = ["visa", "bank_transfer", "cash", "wallet"] as const;

export interface OrderUser {
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
}

export interface OrderActivitiesModel {
  id: string;
  order: {
    id: string;
    user: string;
    status: string;
    payment_status: string;
    total: number;
    created_at: string;
  };
  activity_type: string;
  description: string;
  old_value: unknown;
  new_value: unknown;
  created_at: string;
  notes: string;
  user: OrderUser;
}

export interface OrderItemModel {
  id: string;
  product: {
    id: string;
    name: string;
    name_ar: string;
    price: number;
    image: string | null;
  };
  price: number;
  quantity: number;
  discount: number;
  subtotal: number;
  total_price: number;
  notes: string;
  created_at: string;
}

export interface OrderModel {
  id: string;
  user: OrderUser;
  status: string;
  payment_status: string;
  payment_notes_ref: string;
  subtotal: number;
  total: number;
  tax: number;
  shipping_cost: number;
  shipping_address: {
    id: string;
    city: string | null;
    area: string | null;
    street_name: string;
    apartment_number: number;
    flat_number: number;
  };
  discount: number;
  payment_method: string;
  customer_notes: string;
  cancel_customer_notes: string;
  refund_customer_notes: string;
  admin_notes: string;
  is_reviewed: boolean;
  created_at: string;
  items: OrderItemModel[];
  activities: OrderActivitiesModel[];
}

/* ------------------------------------------------------------------- orders */

export const getOrders = async (): Promise<OrderModel[]> => {
  const response = await api.get(`/admin_apis/orders/orders/`);
  return response.data["data"];
};

export const createOrder = async (formData: {
  area: string;
  user: string;
  shipping_address: string;
  status: string;
  payment_status: string;
  payment_notes_ref: string;
  subtotal: number;
  tax: number;
  total: number;
  discount: number;
  payment_method: string;
  customer_notes: string;
  cancel_customer_notes: string;
  refund_customer_notes: string;
  admin_notes: string;
}) => {
  const data = new FormData();
  data.append("area", formData.area);
  data.append("user", formData.user);
  data.append("shipping_address", formData.shipping_address);
  data.append("status", formData.status);
  data.append("payment_status", formData.payment_status);
  data.append("payment_notes_ref", formData.payment_notes_ref);
  data.append("subtotal", String(formData.subtotal));
  data.append("tax", String(formData.tax));
  data.append("total", String(formData.total));
  data.append("discount", String(formData.discount));
  data.append("payment_method", formData.payment_method);
  data.append("customer_notes", formData.customer_notes);
  data.append("cancel_customer_notes", formData.cancel_customer_notes);
  data.append("refund_customer_notes", formData.refund_customer_notes);
  data.append("admin_notes", formData.admin_notes);

  return api.post("/admin_apis/orders/orders/", data);
};

export const updateOrder = async (formData: FormData) => {
  return api.patch(`/admin_apis/orders/orders/`, formData);
};

/* -------------------------------------------------------------- order items */

export const createOrderItem = async (formData: {
  order: string;
  product: string;
  price: number;
  quantity: number;
  discount: number;
  subtotal: number;
  total_price: number;
  notes: string;
}) => {
  const data = new FormData();
  data.append("order", formData.order);
  data.append("product", formData.product);
  data.append("price", String(formData.price));
  data.append("quantity", String(formData.quantity));
  data.append("discount", String(formData.discount));
  data.append("subtotal", String(formData.subtotal));
  data.append("total_price", String(formData.total_price));
  data.append("notes", formData.notes);

  return api.post("/admin_apis/orders/order_items/", data);
};

export const updateOrderItem = async (formData: FormData) => {
  return api.patch(`/admin_apis/orders/order_items/`, formData);
};

export const deleteOrderItem = async (id: string) => {
  return api.delete(`/admin_apis/orders/order_items/`, { params: { id } });
};