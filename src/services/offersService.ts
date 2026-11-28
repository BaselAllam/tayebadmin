import api from "@/services/api";
import axios from "axios";

export interface OfferProductsModel {
    id: string;
    offer: OffersModel;
    is_active: boolean;
}

export interface OffersModel {
    id: string;
    offer_title: string;
    offer_percentage: number;
    starts_date: string;
    ends_date: string;
    max_usage: number;
}

export const getOffers = async (): Promise<OffersModel[]> => {
    try {
    const response = await api.get<{data: OffersModel[]}>('/admin_apis/products/offers/');
    return response.data['data'];
    } catch (e) {
    if (axios.isAxiosError(e)) {
        const message = e.response?.data['data'];
    }
    throw new Error("Unexpected error occurred");
    }
}

export const updateOffers = async (formData) => {
  const response = await api.patch(`/admin_apis/products/offers/`, formData);
  return response;
};

export const createOffers = async (formData: {
    offer_title: string;
    offer_percentage: number;
    starts_date: string;
    ends_date: string;
    max_usage: number;
}) => {
  const data = new FormData();
  data.append("offer_title", formData.offer_title);
  data.append("offer_percentage", String(formData.offer_percentage));
  data.append("starts_date", formData.starts_date);
  data.append("ends_date", formData.ends_date);
  data.append("max_usage", String(formData.max_usage));
  const response = await api.post("/admin_apis/products/offers/", data);
  return response;
};

export const updateProductOffer = async (formData) => {
  const response = await api.patch(`/admin_apis/products/offer_products/`, formData);
  return response;
};

export const createProductOffer = async (formData: {
  product: string;
  offer: string;
}) => {
  const data = new FormData();
  data.append("product", formData.product);
  data.append("offer", formData.offer);
  const response = await api.post("/admin_apis/products/offer_products/", data);
  return response;
};