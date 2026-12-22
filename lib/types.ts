export type Profile = {
  id: string; name: string; phone: string; address: string; policy_text: string; timezone: string;
  max_days_ahead: number; cancel_limit_hours: number; allow_multiple: boolean;
  tagline: string; instagram: string; photo_url: string; privacy_text: string;
  theme?: string;
  deposit_cents?: number; deposit_minutes?: number;
};
export type Service = {
  id: string; name: string; description: string; price_cents: number; duration_minutes: number;
  prep_minutes: number; cleanup_minutes: number; margin_minutes: number; image_url: string;
  is_addon: boolean; allowed_weekdays: number[]; active: boolean; position: number;
};
export type Conflict = { a: string; b: string };
export type Appointment = {
  id: string; starts_at: string; ends_at: string; status: string; name: string; notes: string;
  total_cents: number; can_change: boolean; service_ids: string[]; services: string[];
  deposit?: { cents: number; due: string; claimed: boolean; pix_key: string; auto?: boolean; code?: string | null; qr?: string | null } | null;
};
