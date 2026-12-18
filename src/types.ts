export type Lang = "kk" | "ru";

export type UserRole =
  | "republic_admin"
  | "oblast_admin"
  | "city_admin"
  | "clinic_leadership"
  | "clinic_admin"
  | "pharmacist"
  | "doctor";

export type CancelReason =
  | "adverse_effect"
  | "inefficacy"
  | "regimen_change"
  | "removed_d_register"
  | "transferred_clinic";

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  oblast_id: number | null;
  city_id: number | null;
  clinic_id: number | null;
  specialty: string | null;
  is_active: number;
  oblast_name_kk?: string;
  city_name_kk?: string;
  clinic_name_kk?: string;
  clinic_code?: string;
  canManage?: boolean;
  created_at?: string;
}

export interface Clinic {
  id: number;
  city_id: number;
  oblast_id: number;
  code: string;
  name_kk: string;
  name_ru: string;
  is_pilot: number;
}

export interface DrugReservationSummary {
  clinic_id: number;
  clinic_code: string;
  clinic_name_kk: string;
  clinic_name_ru: string;
  drug_id: number;
  mnn: string;
  description: string;
  packing: string;
  unit_type: string;
  category: "drug" | "vaccine" | "medical_device" | "consumable";
  storage_temp: string;
  unit_price_kzt: number;
  total_stock: number;
  reserved_packs: number;
  free_reserve: number;
  reserve_deficit: number;
  planned_annual: number;
  planned_supp: number;
  planned_total: number;
  consumed_planned: number;
  consumed_unplanned: number;
  active_patients: number;
  unplanned_patients: number;
  affected_planned_patients: number;
  suggested_supp_packs: number;
  suggested_supp_cost_kzt: number;
  availability_status?: "in_stock" | "low" | "out";
  trade_breakdown?: Array<{ trade_name: string; manufacturer: string; packs: number }>;
}

export interface StockBatch {
  id: number;
  clinic_id: number;
  drug_id: number;
  batch_number: string;
  packs: number;
  unit_price_kzt: number;
  expiry_date: string;
  mnn: string;
  description: string;
  packing: string;
  unit_type: string;
  category: "drug" | "vaccine" | "medical_device" | "consumable";
  storage_temp: string;
  attributes_json: string;
  clinic_code: string;
  clinic_name_kk: string;
  clinic_name_ru: string;
  days_left: number;
  alert_level: "red" | "amber" | "green";
  total_value_kzt: number;
  drug_total_stock: number;
  drug_reserved_packs: number;
  drug_free_reserve: number;
}

export interface RegimenEvent {
  id: number;
  clinic_id: number;
  patient_code: string;
  drug_id: number;
  doctor_name: string;
  event_type: "cancel" | "dose_reduce" | "dose_increase" | "islo_cancelled";
  cancel_reason: string;
  freed_packs: number;
  note: string;
  reallocation_status: "open" | "reallocated_local" | "reallocated_interclinic" | "dismissed";
  suggested_target: string;
  created_at: string;
  mnn?: string;
  description?: string;
  unit_type?: string;
  clinic_name_kk?: string;
  clinic_code?: string;
}

export interface RedistributionRequest {
  id: number;
  from_clinic_id: number;
  to_clinic_id: number;
  from_clinic_code: string;
  from_clinic_name_kk: string;
  from_clinic_name_ru: string;
  to_clinic_code: string;
  to_clinic_name_kk: string;
  to_clinic_name_ru: string;
  drug_id: number;
  mnn: string;
  description: string;
  unit_type: string;
  packs: number;
  unit_price_kzt: number;
  estimated_savings_kzt: number;
  reason: string;
  status: "pending" | "approved" | "completed" | "rejected";
  created_at: string;
}

export interface RedistributionSuggestion {
  from_clinic_id: number;
  from_clinic_code: string;
  from_clinic_name_kk: string;
  to_clinic_id: number;
  to_clinic_code: string;
  to_clinic_name_kk: string;
  drug_id: number;
  mnn: string;
  description: string;
  batch_id: number | null;
  days_left: number;
  suggested_packs: number;
  estimated_savings_kzt: number;
  reason: string;
}
