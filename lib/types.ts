export type Profile = {
  id: string; name: string; phone: string; address: string; policy_text: string; timezone: string;
  max_days_ahead: number; cancel_limit_hours: number; allow_multiple: boolean;
};
export type Service = {
  id: string; name: string; description: string; price_cents: number; duration_minutes: number;
  prep_minutes: number; cleanup_minutes: number; margin_minutes: number; image_url: string;
  is_addon: boolean; allowed_weekdays: number[]; active: boolean; position: number;
};
export type Appointment = {
  id: string; starts_at: string; ends_at: string; status: string; name: string; notes: string;
  total_cents: number; can_change: boolean; service_ids: string[]; services: string[];
};
