import api from "@/services/api";

export interface UserJourneyActivityModel {
  id: string;
  page: string;
  activity_details: string;
  activity_time?: string;
}

export interface UserJourneyModel {
  id: string;
  user_ip: string;
  user_agent: string;
  visit_date: string;
  activities: UserJourneyActivityModel[];
}

export const JOURNEY_PAGES = [
  "home", "products", "product_details", "cart", "checkout", "about", "contact", "faqs",
] as const;

export const getUserJourneys = async (range: string): Promise<UserJourneyModel[]> => {
  const response = await api.get(`/admin_apis/journeys/userjourney/`, { params: { range } });
  return response.data["data"];
};