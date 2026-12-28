export interface Ticket {
  id: string;
  citizen_id?: string | null;
  latitude: number;
  longitude: number;
  category: string;
  severity: string;
  description?: string | null;
  status: string;
  is_spam?: boolean;
  is_duplicate?: boolean;
  duplicate_of_id?: string | null;
  priority_score: number;
  priority_reason?: string | null;
  assigned_officer_id?: string | null;
  verification_status?: string | null;
  verification_reason?: string | null;
  original_media_url?: string | null;
  closure_media_url?: string | null;
  voice_note_url?: string | null;
  created_at: string;
  updated_at?: string | null;
  assigned_officer?: string;
  // True when this ticket was processed in fallback mode (no Gemini
  // key, or all AI calls failed). Frontend surfaces a banner so the
  // user knows the categorization is heuristic, not LLM-driven.
  ai_degraded?: boolean;
  // ISO 8601 deadline derived from per-category SLA at creation time.
  // Surfaced on internal dashboards so officers can prioritise tickets
  // approaching breach. Nullable for legacy rows pre-Phase-4 SLA work.
  expected_resolution_at?: string | null;
  // Set once the ticket passed its deadline and was escalated.
  escalated_at?: string | null;
  // The reporter's answer to "is it really fixed?"; null while unanswered.
  resident_verdict?: 'fixed' | 'not_fixed' | null;
  reopened_count?: number;
  support_count?: number;
  processing_state?: string;
}

/** What anyone may see of a report. */
export interface PublicTicket {
  id: string;
  category: string;
  severity: string;
  description?: string | null;
  status: string;
  latitude: number;
  longitude: number;
  created_at?: string | null;
  expected_resolution_at?: string | null;
  support_count?: number;
}

export interface Ward {
  id: string;
  name: string;
  /** null when there are too few reports to score. */
  uhs_score: number | null;
}

export interface CityPulse {
  wards: { name: string; uhs_score: number | null }[];
  critical_wards: number;
  trending_categories: { category: string; count: number }[];
  pulse_alerts: string[];
}

export interface Officer {
  id: string;
  name: string;
  department: string;
  department_id?: string | null;
  role: 'officer' | 'dept_head' | 'admin' | 'super_admin';
  is_active: boolean;
  created_at?: string | null;
}

export interface AuditEntry {
  id: number;
  user_id?: string | null;
  action: string;
  target_table: string;
  record_id?: string | null;
  details?: Record<string, unknown> | null;
  created_at?: string | null;
}