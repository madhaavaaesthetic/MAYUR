// Generated from the Supabase schema (project fhvizzdeyxtbstxqhted) via the Supabase MCP
// `generate_typescript_types`. Do not edit by hand — regenerate after every migration.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      appointment_links: {
        Row: {
          appointment_id: string
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          last_used_at: string | null
          token_hash: string
        }
        Insert: {
          appointment_id: string
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          last_used_at?: string | null
          token_hash: string
        }
        Update: {
          appointment_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          last_used_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_links_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_links_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_ref_counters: {
        Row: {
          branch_id: string
          next_value: number
          ref_date: string
        }
        Insert: {
          branch_id: string
          next_value?: number
          ref_date: string
        }
        Update: {
          branch_id?: string
          next_value?: number
          ref_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_ref_counters_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "appointment_ref_counters_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_ref_serials: {
        Row: {
          branch_id: string
          next_value: number
        }
        Insert: {
          branch_id: string
          next_value?: number
        }
        Update: {
          branch_id?: string
          next_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "appointment_ref_serials_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: true
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "appointment_ref_serials_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: true
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_services: {
        Row: {
          appointment_id: string
          duration_minutes: number
          service_id: string
        }
        Insert: {
          appointment_id: string
          duration_minutes: number
          service_id: string
        }
        Update: {
          appointment_id?: string
          duration_minutes?: number
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_services_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_services_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      appointment_status_history: {
        Row: {
          appointment_id: string
          at: string
          by_staff_id: string | null
          from_status: string | null
          id: number
          note: string | null
          to_status: string
        }
        Insert: {
          appointment_id: string
          at?: string
          by_staff_id?: string | null
          from_status?: string | null
          id?: never
          note?: string | null
          to_status: string
        }
        Update: {
          appointment_id?: string
          at?: string
          by_staff_id?: string | null
          from_status?: string | null
          id?: never
          note?: string | null
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointment_status_history_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_status_history_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointment_status_history_by_staff_id_fkey"
            columns: ["by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          approved_by: string | null
          assistant_staff_id: string | null
          booked_by: string | null
          branch_id: string
          business_id: string
          cancellation_reason: string | null
          cancelled_at: string | null
          checked_in_at: string | null
          completed_at: string | null
          created_at: string
          ends_at: string
          engaged_at: string | null
          equipment_id: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          needs_approval: boolean
          notes: string | null
          patient_id: string | null
          ref: string
          room_id: string | null
          source: string
          staff_id: string | null
          starts_at: string
          status: string
          type: string
          updated_at: string
        }
        Insert: {
          approved_by?: string | null
          assistant_staff_id?: string | null
          booked_by?: string | null
          branch_id: string
          business_id: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          checked_in_at?: string | null
          completed_at?: string | null
          created_at?: string
          ends_at: string
          engaged_at?: string | null
          equipment_id?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          needs_approval?: boolean
          notes?: string | null
          patient_id?: string | null
          ref?: string
          room_id?: string | null
          source?: string
          staff_id?: string | null
          starts_at: string
          status?: string
          type?: string
          updated_at?: string
        }
        Update: {
          approved_by?: string | null
          assistant_staff_id?: string | null
          booked_by?: string | null
          branch_id?: string
          business_id?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          checked_in_at?: string | null
          completed_at?: string | null
          created_at?: string
          ends_at?: string
          engaged_at?: string | null
          equipment_id?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          needs_approval?: boolean
          notes?: string | null
          patient_id?: string | null
          ref?: string
          room_id?: string | null
          source?: string
          staff_id?: string | null
          starts_at?: string
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_assistant_staff_id_fkey"
            columns: ["assistant_staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_booked_by_fkey"
            columns: ["booked_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "appointments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment_due"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_staff_id: string | null
          actor_user_id: string | null
          after: Json | null
          at: string
          before: Json | null
          branch_id: string | null
          business_id: string | null
          id: number
          row_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          actor_staff_id?: string | null
          actor_user_id?: string | null
          after?: Json | null
          at?: string
          before?: Json | null
          branch_id?: string | null
          business_id?: string | null
          id?: never
          row_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_staff_id?: string | null
          actor_user_id?: string | null
          after?: Json | null
          at?: string
          before?: Json | null
          branch_id?: string | null
          business_id?: string | null
          id?: never
          row_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      audit_observations: {
        Row: {
          area: string
          audit_id: string | null
          branch_id: string
          business_id: string
          closed_at: string | null
          completed_at: string | null
          completion_note: string | null
          corrective_action: string | null
          created_at: string
          id: string
          observation: string
          recorded_by: string
          responsible_id: string | null
          status: string
          target_date: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          area: string
          audit_id?: string | null
          branch_id: string
          business_id: string
          closed_at?: string | null
          completed_at?: string | null
          completion_note?: string | null
          corrective_action?: string | null
          created_at?: string
          id?: string
          observation: string
          recorded_by: string
          responsible_id?: string | null
          status?: string
          target_date?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          area?: string
          audit_id?: string | null
          branch_id?: string
          business_id?: string
          closed_at?: string | null
          completed_at?: string | null
          completion_note?: string | null
          corrective_action?: string | null
          created_at?: string
          id?: string
          observation?: string
          recorded_by?: string
          responsible_id?: string | null
          status?: string
          target_date?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_observations_audit_id_fkey"
            columns: ["audit_id"]
            isOneToOne: false
            referencedRelation: "audits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_observations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "audit_observations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_observations_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_observations_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_observations_responsible_id_fkey"
            columns: ["responsible_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_observations_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_templates: {
        Row: {
          business_id: string
          frequency: string
          id: string
          is_active: boolean
          kind: string
          questions: Json
          responsible: string
          title: string
        }
        Insert: {
          business_id: string
          frequency: string
          id?: string
          is_active?: boolean
          kind: string
          questions: Json
          responsible: string
          title: string
        }
        Update: {
          business_id?: string
          frequency?: string
          id?: string
          is_active?: boolean
          kind?: string
          questions?: Json
          responsible?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_templates_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      audits: {
        Row: {
          audit_date: string
          auditor_id: string
          branch_id: string
          business_id: string
          completed_at: string | null
          created_at: string
          id: string
          kind: string
          results: Json
          score_pct: number | null
          status: string
          template_id: string
        }
        Insert: {
          audit_date: string
          auditor_id: string
          branch_id: string
          business_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          kind: string
          results?: Json
          score_pct?: number | null
          status?: string
          template_id: string
        }
        Update: {
          audit_date?: string
          auditor_id?: string
          branch_id?: string
          business_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          kind?: string
          results?: Json
          score_pct?: number | null
          status?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audits_auditor_id_fkey"
            columns: ["auditor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audits_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "audits_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audits_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audits_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["template_id"]
          },
          {
            foreignKeyName: "audits_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "audit_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_waivers: {
        Row: {
          appointment_id: string
          branch_id: string
          business_id: string
          created_at: string
          reason: string
          waived_by: string
        }
        Insert: {
          appointment_id: string
          branch_id: string
          business_id: string
          created_at?: string
          reason: string
          waived_by: string
        }
        Update: {
          appointment_id?: string
          branch_id?: string
          business_id?: string
          created_at?: string
          reason?: string
          waived_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_waivers_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_waivers_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_waivers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "billing_waivers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_waivers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_waivers_waived_by_fkey"
            columns: ["waived_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      biomedical_waste_logs: {
        Row: {
          bags: number | null
          branch_id: string
          business_id: string
          category: string
          created_at: string
          handed_to: string | null
          id: string
          log_date: string
          manifest_no: string | null
          notes: string | null
          quantity_kg: number
          recorded_by: string
        }
        Insert: {
          bags?: number | null
          branch_id: string
          business_id: string
          category: string
          created_at?: string
          handed_to?: string | null
          id?: string
          log_date: string
          manifest_no?: string | null
          notes?: string | null
          quantity_kg: number
          recorded_by: string
        }
        Update: {
          bags?: number | null
          branch_id?: string
          business_id?: string
          category?: string
          created_at?: string
          handed_to?: string | null
          id?: string
          log_date?: string
          manifest_no?: string | null
          notes?: string | null
          quantity_kg?: number
          recorded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "biomedical_waste_logs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "biomedical_waste_logs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biomedical_waste_logs_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biomedical_waste_logs_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      body_parts: {
        Row: {
          business_id: string
          code: string
          id: string
          is_active: boolean
          name: string
          parent_id: string | null
          sort: number
        }
        Insert: {
          business_id: string
          code: string
          id?: string
          is_active?: boolean
          name: string
          parent_id?: string | null
          sort?: number
        }
        Update: {
          business_id?: string
          code?: string
          id?: string
          is_active?: boolean
          name?: string
          parent_id?: string | null
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "body_parts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "body_parts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "body_parts"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_emergency_contacts: {
        Row: {
          branch_id: string
          id: string
          kind: string
          label: string
          phone: string
          sort: number
        }
        Insert: {
          branch_id: string
          id?: string
          kind: string
          label: string
          phone: string
          sort?: number
        }
        Update: {
          branch_id?: string
          id?: string
          kind?: string
          label?: string
          phone?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "branch_emergency_contacts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "branch_emergency_contacts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: Json
          business_id: string
          code: string
          created_at: string
          email: string | null
          gst_state_code: string | null
          gstin: string | null
          id: string
          invoice_prefix: string
          is_active: boolean
          name: string
          phone: string | null
          timezone: string
          updated_at: string
        }
        Insert: {
          address?: Json
          business_id: string
          code: string
          created_at?: string
          email?: string | null
          gst_state_code?: string | null
          gstin?: string | null
          id?: string
          invoice_prefix: string
          is_active?: boolean
          name: string
          phone?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          address?: Json
          business_id?: string
          code?: string
          created_at?: string
          email?: string | null
          gst_state_code?: string | null
          gstin?: string | null
          id?: string
          invoice_prefix?: string
          is_active?: boolean
          name?: string
          phone?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      businesses: {
        Row: {
          created_at: string
          id: string
          legal_name: string | null
          logo_url: string | null
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          legal_name?: string | null
          logo_url?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          legal_name?: string | null
          logo_url?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      care_tasks: {
        Row: {
          appointment_id: string | null
          assigned_role: string | null
          assigned_staff_id: string | null
          branch_id: string
          business_id: string
          cancel_reason: string | null
          completed_at: string | null
          completed_by: string | null
          consultation_id: string | null
          created_at: string
          created_by: string | null
          details: Json
          due_at: string | null
          id: string
          instructions: string | null
          kind: string
          package_session_id: string | null
          patient_id: string | null
          prescription_id: string | null
          priority: string
          report: Json | null
          started_at: string | null
          started_by: string | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          appointment_id?: string | null
          assigned_role?: string | null
          assigned_staff_id?: string | null
          branch_id: string
          business_id: string
          cancel_reason?: string | null
          completed_at?: string | null
          completed_by?: string | null
          consultation_id?: string | null
          created_at?: string
          created_by?: string | null
          details?: Json
          due_at?: string | null
          id?: string
          instructions?: string | null
          kind: string
          package_session_id?: string | null
          patient_id?: string | null
          prescription_id?: string | null
          priority?: string
          report?: Json | null
          started_at?: string | null
          started_by?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          appointment_id?: string | null
          assigned_role?: string | null
          assigned_staff_id?: string | null
          branch_id?: string
          business_id?: string
          cancel_reason?: string | null
          completed_at?: string | null
          completed_by?: string | null
          consultation_id?: string | null
          created_at?: string
          created_by?: string | null
          details?: Json
          due_at?: string | null
          id?: string
          instructions?: string | null
          kind?: string
          package_session_id?: string | null
          patient_id?: string | null
          prescription_id?: string | null
          priority?: string
          report?: Json | null
          started_at?: string | null
          started_by?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "care_tasks_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_assigned_role_fkey"
            columns: ["assigned_role"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "care_tasks_assigned_staff_id_fkey"
            columns: ["assigned_staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "care_tasks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_consultation_id_fkey"
            columns: ["consultation_id"]
            isOneToOne: false
            referencedRelation: "consultations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_package_session_id_fkey"
            columns: ["package_session_id"]
            isOneToOne: false
            referencedRelation: "package_instance_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_prescription_id_fkey"
            columns: ["prescription_id"]
            isOneToOne: false
            referencedRelation: "prescriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "care_tasks_started_by_fkey"
            columns: ["started_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_run_items: {
        Row: {
          done: boolean
          done_at: string | null
          done_by: string | null
          note: string | null
          run_id: string
          template_id: string
        }
        Insert: {
          done?: boolean
          done_at?: string | null
          done_by?: string | null
          note?: string | null
          run_id: string
          template_id: string
        }
        Update: {
          done?: boolean
          done_at?: string | null
          done_by?: string | null
          note?: string | null
          run_id?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklist_run_items_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_run_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "checklist_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_run_items_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "checklist_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_runs: {
        Row: {
          branch_id: string
          business_id: string
          created_at: string
          id: string
          kind: string
          run_date: string
          signed_off_at: string | null
          signed_off_by: string | null
        }
        Insert: {
          branch_id: string
          business_id: string
          created_at?: string
          id?: string
          kind: string
          run_date: string
          signed_off_at?: string | null
          signed_off_by?: string | null
        }
        Update: {
          branch_id?: string
          business_id?: string
          created_at?: string
          id?: string
          kind?: string
          run_date?: string
          signed_off_at?: string | null
          signed_off_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "checklist_runs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "checklist_runs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_runs_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_runs_signed_off_by_fkey"
            columns: ["signed_off_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_templates: {
        Row: {
          business_id: string
          created_at: string
          id: string
          is_active: boolean
          kind: string
          label: string
          responsible: string
          sort: number
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          kind: string
          label: string
          responsible: string
          sort?: number
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          label?: string
          responsible?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "checklist_templates_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_entries: {
        Row: {
          amount_paise: number
          base_paise: number
          branch_id: string
          business_id: string
          created_at: string
          description: string
          earned_on: string
          id: string
          invoice_item_id: string | null
          payout_id: string | null
          profile_id: string
          rate_applied: number
          reversal_of: string | null
          source: string
          staff_id: string
          status: string
          treatment_record_id: string | null
        }
        Insert: {
          amount_paise: number
          base_paise: number
          branch_id: string
          business_id: string
          created_at?: string
          description: string
          earned_on: string
          id?: string
          invoice_item_id?: string | null
          payout_id?: string | null
          profile_id: string
          rate_applied: number
          reversal_of?: string | null
          source: string
          staff_id: string
          status?: string
          treatment_record_id?: string | null
        }
        Update: {
          amount_paise?: number
          base_paise?: number
          branch_id?: string
          business_id?: string
          created_at?: string
          description?: string
          earned_on?: string
          id?: string
          invoice_item_id?: string | null
          payout_id?: string | null
          profile_id?: string
          rate_applied?: number
          reversal_of?: string | null
          source?: string
          staff_id?: string
          status?: string
          treatment_record_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commission_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "commission_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_invoice_item_id_fkey"
            columns: ["invoice_item_id"]
            isOneToOne: false
            referencedRelation: "invoice_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "commission_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "commission_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_reversal_of_fkey"
            columns: ["reversal_of"]
            isOneToOne: false
            referencedRelation: "commission_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_entries_treatment_record_id_fkey"
            columns: ["treatment_record_id"]
            isOneToOne: false
            referencedRelation: "treatment_records"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_payouts: {
        Row: {
          amount_paise: number
          business_id: string
          entries: number
          id: string
          method: string
          notes: string | null
          paid_at: string
          paid_by: string | null
          period_to: string
          reference: string | null
          staff_id: string
        }
        Insert: {
          amount_paise: number
          business_id: string
          entries: number
          id?: string
          method: string
          notes?: string | null
          paid_at?: string
          paid_by?: string | null
          period_to: string
          reference?: string | null
          staff_id: string
        }
        Update: {
          amount_paise?: number
          business_id?: string
          entries?: number
          id?: string
          method?: string
          notes?: string | null
          paid_at?: string
          paid_by?: string | null
          period_to?: string
          reference?: string | null
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_payouts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payouts_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payouts_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_profiles: {
        Row: {
          base: string
          branch_ids: string[]
          business_id: string
          calc: string
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          id: string
          name: string
          notes: string | null
          rate: number
          ref_ids: string[]
          role_keys: string[]
          source: string
          staff_ids: string[]
          status: string
          tiers: Json
          updated_at: string
        }
        Insert: {
          base?: string
          branch_ids?: string[]
          business_id: string
          calc: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          name: string
          notes?: string | null
          rate: number
          ref_ids?: string[]
          role_keys?: string[]
          source: string
          staff_ids?: string[]
          status?: string
          tiers?: Json
          updated_at?: string
        }
        Update: {
          base?: string
          branch_ids?: string[]
          business_id?: string
          calc?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          name?: string
          notes?: string | null
          rate?: number
          ref_ids?: string[]
          role_keys?: string[]
          source?: string
          staff_ids?: string[]
          status?: string
          tiers?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_profiles_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_profiles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      complaints: {
        Row: {
          branch_id: string
          business_id: string
          category: string
          channel: string
          clinical_review: string | null
          closed_at: string | null
          closed_by: string | null
          complainant_name: string
          complainant_phone: string | null
          created_at: string
          description: string
          id: string
          investigation: string | null
          is_clinical: boolean
          patient_communication: string | null
          patient_id: string | null
          registered_by: string
          resolution: string | null
          reviewing_doctor_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          branch_id: string
          business_id: string
          category: string
          channel: string
          clinical_review?: string | null
          closed_at?: string | null
          closed_by?: string | null
          complainant_name: string
          complainant_phone?: string | null
          created_at?: string
          description: string
          id?: string
          investigation?: string | null
          is_clinical: boolean
          patient_communication?: string | null
          patient_id?: string | null
          registered_by: string
          resolution?: string | null
          reviewing_doctor_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          business_id?: string
          category?: string
          channel?: string
          clinical_review?: string | null
          closed_at?: string | null
          closed_by?: string | null
          complainant_name?: string
          complainant_phone?: string | null
          created_at?: string
          description?: string
          id?: string
          investigation?: string | null
          is_clinical?: boolean
          patient_communication?: string | null
          patient_id?: string | null
          registered_by?: string
          resolution?: string | null
          reviewing_doctor_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "complaints_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "complaints_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_registered_by_fkey"
            columns: ["registered_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_reviewing_doctor_id_fkey"
            columns: ["reviewing_doctor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_acceptances: {
        Row: {
          accepted_at: string
          appointment_id: string | null
          branch_id: string
          business_id: string
          captured_by: string | null
          consent_document_id: string
          evidence: Json
          id: string
          method: string
          patient_id: string
          signer_name: string
          signer_relation: string
        }
        Insert: {
          accepted_at?: string
          appointment_id?: string | null
          branch_id: string
          business_id: string
          captured_by?: string | null
          consent_document_id: string
          evidence?: Json
          id?: string
          method: string
          patient_id: string
          signer_name: string
          signer_relation?: string
        }
        Update: {
          accepted_at?: string
          appointment_id?: string | null
          branch_id?: string
          business_id?: string
          captured_by?: string | null
          consent_document_id?: string
          evidence?: Json
          id?: string
          method?: string
          patient_id?: string
          signer_name?: string
          signer_relation?: string
        }
        Relationships: [
          {
            foreignKeyName: "consent_acceptances_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_acceptances_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_acceptances_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "consent_acceptances_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_acceptances_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_acceptances_captured_by_fkey"
            columns: ["captured_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_acceptances_consent_document_id_fkey"
            columns: ["consent_document_id"]
            isOneToOne: false
            referencedRelation: "consent_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_acceptances_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_documents: {
        Row: {
          body: string
          business_id: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          lang: string
          published_at: string | null
          service_id: string | null
          status: string
          title: string
          updated_at: string
          version: number
        }
        Insert: {
          body: string
          business_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          lang?: string
          published_at?: string | null
          service_id?: string | null
          status?: string
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          body?: string
          business_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          lang?: string
          published_at?: string | null
          service_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "consent_documents_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_documents_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_otp_requests: {
        Row: {
          business_id: string
          consent_document_id: string
          created_at: string
          id: string
          patient_id: string
          phone_masked: string
          requested_by: string
          verification_id: string
        }
        Insert: {
          business_id: string
          consent_document_id: string
          created_at?: string
          id?: string
          patient_id: string
          phone_masked: string
          requested_by: string
          verification_id: string
        }
        Update: {
          business_id?: string
          consent_document_id?: string
          created_at?: string
          id?: string
          patient_id?: string
          phone_masked?: string
          requested_by?: string
          verification_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "consent_otp_requests_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_otp_requests_consent_document_id_fkey"
            columns: ["consent_document_id"]
            isOneToOne: false
            referencedRelation: "consent_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_otp_requests_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_otp_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      consultation_templates: {
        Row: {
          business_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          schema: Json
          sort: number
          specialty: string
          updated_at: string
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          schema: Json
          sort?: number
          specialty: string
          updated_at?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          schema?: Json
          sort?: number
          specialty?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "consultation_templates_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      consultations: {
        Row: {
          advice: string | null
          appointment_id: string | null
          branch_id: string
          business_id: string
          chief_complaint: string | null
          created_at: string
          created_by: string | null
          data: Json
          diagnosis: string[]
          doctor_id: string | null
          follow_up_date: string | null
          id: string
          patient_id: string
          sop: Json
          template_id: string | null
          updated_at: string
        }
        Insert: {
          advice?: string | null
          appointment_id?: string | null
          branch_id: string
          business_id: string
          chief_complaint?: string | null
          created_at?: string
          created_by?: string | null
          data?: Json
          diagnosis?: string[]
          doctor_id?: string | null
          follow_up_date?: string | null
          id?: string
          patient_id: string
          sop?: Json
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          advice?: string | null
          appointment_id?: string | null
          branch_id?: string
          business_id?: string
          chief_complaint?: string | null
          created_at?: string
          created_by?: string | null
          data?: Json
          diagnosis?: string[]
          doctor_id?: string | null
          follow_up_date?: string | null
          id?: string
          patient_id?: string
          sop?: Json
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "consultations_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultations_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "consultations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultations_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultations_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultations_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultations_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "consultation_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      consumption_recipes: {
        Row: {
          business_id: string
          items: Json
          service_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          business_id: string
          items: Json
          service_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          business_id?: string
          items?: Json
          service_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consumption_recipes_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consumption_recipes_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: true
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consumption_recipes_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_notes: {
        Row: {
          amount_paise: number
          branch_id: string
          business_id: string
          cgst_paise: number
          created_at: string
          created_by: string | null
          id: string
          igst_paise: number
          invoice_id: string
          note_date: string
          number: string
          patient_id: string
          reason: string
          round_off_paise: number
          sgst_paise: number
          taxable_paise: number
          to_due_paise: number
          to_wallet_paise: number
        }
        Insert: {
          amount_paise: number
          branch_id: string
          business_id: string
          cgst_paise: number
          created_at?: string
          created_by?: string | null
          id?: string
          igst_paise: number
          invoice_id: string
          note_date: string
          number: string
          patient_id: string
          reason: string
          round_off_paise?: number
          sgst_paise: number
          taxable_paise: number
          to_due_paise: number
          to_wallet_paise: number
        }
        Update: {
          amount_paise?: number
          branch_id?: string
          business_id?: string
          cgst_paise?: number
          created_at?: string
          created_by?: string | null
          id?: string
          igst_paise?: number
          invoice_id?: string
          note_date?: string
          number?: string
          patient_id?: string
          reason?: string
          round_off_paise?: number
          sgst_paise?: number
          taxable_paise?: number
          to_due_paise?: number
          to_wallet_paise?: number
        }
        Relationships: [
          {
            foreignKeyName: "credit_notes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "credit_notes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      data_requests: {
        Row: {
          id: string
          kind: string
          notes: string | null
          patient_id: string
          requested_at: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        Insert: {
          id?: string
          kind: string
          notes?: string | null
          patient_id: string
          requested_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          id?: string
          kind?: string
          notes?: string | null
          patient_id?: string
          requested_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "data_requests_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "data_requests_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      day_close_checks: {
        Row: {
          branch_id: string
          business_id: string
          cash_counted_paise: number
          cash_expected_paise: number
          cash_handed_to: string
          day: string
          difference_paise: number | null
          digital_verified: boolean
          discounts_refunds_reviewed: boolean
          discrepancy_note: string | null
          invoices_reviewed: boolean
          packages_reviewed: boolean
          pending_reviewed: boolean
          prepared_at: string
          prepared_by: string
          summary: Json
        }
        Insert: {
          branch_id: string
          business_id: string
          cash_counted_paise: number
          cash_expected_paise: number
          cash_handed_to: string
          day: string
          difference_paise?: number | null
          digital_verified: boolean
          discounts_refunds_reviewed: boolean
          discrepancy_note?: string | null
          invoices_reviewed: boolean
          packages_reviewed: boolean
          pending_reviewed: boolean
          prepared_at?: string
          prepared_by: string
          summary: Json
        }
        Update: {
          branch_id?: string
          business_id?: string
          cash_counted_paise?: number
          cash_expected_paise?: number
          cash_handed_to?: string
          day?: string
          difference_paise?: number | null
          digital_verified?: boolean
          discounts_refunds_reviewed?: boolean
          discrepancy_note?: string | null
          invoices_reviewed?: boolean
          packages_reviewed?: boolean
          pending_reviewed?: boolean
          prepared_at?: string
          prepared_by?: string
          summary?: Json
        }
        Relationships: [
          {
            foreignKeyName: "day_close_checks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "day_close_checks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_close_checks_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_close_checks_prepared_by_fkey"
            columns: ["prepared_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      day_closures: {
        Row: {
          branch_id: string
          closed_at: string
          closed_by: string | null
          day: string
          totals: Json
        }
        Insert: {
          branch_id: string
          closed_at?: string
          closed_by?: string | null
          day: string
          totals: Json
        }
        Update: {
          branch_id?: string
          closed_at?: string
          closed_by?: string | null
          day?: string
          totals?: Json
        }
        Relationships: [
          {
            foreignKeyName: "day_closures_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "day_closures_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "day_closures_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      desk_otp_requests: {
        Row: {
          attempts: number
          branch_id: string
          business_id: string
          created_at: string
          id: string
          phone: string
          requested_by: string
          status: string
          verification_id: string
          verified_at: string | null
        }
        Insert: {
          attempts?: number
          branch_id: string
          business_id: string
          created_at?: string
          id?: string
          phone: string
          requested_by: string
          status?: string
          verification_id: string
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          branch_id?: string
          business_id?: string
          created_at?: string
          id?: string
          phone?: string
          requested_by?: string
          status?: string
          verification_id?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "desk_otp_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "desk_otp_requests_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "desk_otp_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_caps: {
        Row: {
          business_id: string
          id: string
          max_percent: number
          ref_id: string | null
          scope: string
          updated_at: string
        }
        Insert: {
          business_id: string
          id?: string
          max_percent: number
          ref_id?: string | null
          scope: string
          updated_at?: string
        }
        Update: {
          business_id?: string
          id?: string
          max_percent?: number
          ref_id?: string | null
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "discount_caps_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      document_series: {
        Row: {
          branch_id: string
          fy: string
          kind: string
          next_no: number
        }
        Insert: {
          branch_id: string
          fy: string
          kind: string
          next_no?: number
        }
        Update: {
          branch_id?: string
          fy?: string
          kind?: string
          next_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_series_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "document_series_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      emi_installments: {
        Row: {
          amount_paise: number
          due_date: string
          id: string
          note: string | null
          paid_on: string | null
          plan_id: string
          reference: string | null
          reminded_stage: number
          seq: number
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount_paise: number
          due_date: string
          id?: string
          note?: string | null
          paid_on?: string | null
          plan_id: string
          reference?: string | null
          reminded_stage?: number
          seq: number
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount_paise?: number
          due_date?: string
          id?: string
          note?: string | null
          paid_on?: string | null
          plan_id?: string
          reference?: string | null
          reminded_stage?: number
          seq?: number
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "emi_installments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "emi_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emi_installments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      emi_plans: {
        Row: {
          branch_id: string
          business_id: string
          closed_reason: string | null
          created_at: string
          created_by: string | null
          down_payment_paise: number
          emi_paise: number
          financed_paise: number
          first_due_date: string
          id: string
          interest_pct: number
          invoice_id: string
          notes: string | null
          patient_id: string
          payment_id: string | null
          processing_fee_paise: number
          provider: string
          reference_no: string
          status: string
          tenure_months: number
          updated_at: string
        }
        Insert: {
          branch_id: string
          business_id: string
          closed_reason?: string | null
          created_at?: string
          created_by?: string | null
          down_payment_paise?: number
          emi_paise: number
          financed_paise: number
          first_due_date: string
          id?: string
          interest_pct?: number
          invoice_id: string
          notes?: string | null
          patient_id: string
          payment_id?: string | null
          processing_fee_paise?: number
          provider: string
          reference_no: string
          status?: string
          tenure_months: number
          updated_at?: string
        }
        Update: {
          branch_id?: string
          business_id?: string
          closed_reason?: string | null
          created_at?: string
          created_by?: string | null
          down_payment_paise?: number
          emi_paise?: number
          financed_paise?: number
          first_due_date?: string
          id?: string
          interest_pct?: number
          invoice_id?: string
          notes?: string | null
          patient_id?: string
          payment_id?: string | null
          processing_fee_paise?: number
          provider?: string
          reference_no?: string
          status?: string
          tenure_months?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "emi_plans_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "emi_plans_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emi_plans_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emi_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emi_plans_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emi_plans_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emi_plans_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      enquiries: {
        Row: {
          branch_id: string
          business_id: string
          closed_at: string | null
          consultation_id: string | null
          counsellor_id: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          interest: string
          lost_reason: string | null
          name: string
          next_follow_up: string | null
          notes: string | null
          patient_id: string | null
          phone: string | null
          service_ids: string[]
          source: string
          status: string
          updated_at: string
        }
        Insert: {
          branch_id: string
          business_id: string
          closed_at?: string | null
          consultation_id?: string | null
          counsellor_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          interest: string
          lost_reason?: string | null
          name: string
          next_follow_up?: string | null
          notes?: string | null
          patient_id?: string | null
          phone?: string | null
          service_ids?: string[]
          source: string
          status?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          business_id?: string
          closed_at?: string | null
          consultation_id?: string | null
          counsellor_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          interest?: string
          lost_reason?: string | null
          name?: string
          next_follow_up?: string | null
          notes?: string | null
          patient_id?: string | null
          phone?: string | null
          service_ids?: string[]
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enquiries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "enquiries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enquiries_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enquiries_consultation_id_fkey"
            columns: ["consultation_id"]
            isOneToOne: false
            referencedRelation: "consultations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enquiries_counsellor_id_fkey"
            columns: ["counsellor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enquiries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enquiries_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      enquiry_activities: {
        Row: {
          at: string
          by_staff_id: string | null
          enquiry_id: string
          id: string
          kind: string
          text: string
        }
        Insert: {
          at?: string
          by_staff_id?: string | null
          enquiry_id: string
          id?: string
          kind: string
          text: string
        }
        Update: {
          at?: string
          by_staff_id?: string | null
          enquiry_id?: string
          id?: string
          kind?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "enquiry_activities_by_staff_id_fkey"
            columns: ["by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enquiry_activities_enquiry_id_fkey"
            columns: ["enquiry_id"]
            isOneToOne: false
            referencedRelation: "enquiries"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment: {
        Row: {
          branch_id: string
          calibration_interval_days: number | null
          created_at: string
          id: string
          installed_on: string | null
          is_active: boolean
          kind: string | null
          last_calibration_on: string | null
          last_service_on: string | null
          manufacturer: string | null
          model: string | null
          name: string
          notes: string | null
          serial_no: string | null
          service_interval_days: number | null
          service_vendor: string | null
          status: string
          updated_at: string
        }
        Insert: {
          branch_id: string
          calibration_interval_days?: number | null
          created_at?: string
          id?: string
          installed_on?: string | null
          is_active?: boolean
          kind?: string | null
          last_calibration_on?: string | null
          last_service_on?: string | null
          manufacturer?: string | null
          model?: string | null
          name: string
          notes?: string | null
          serial_no?: string | null
          service_interval_days?: number | null
          service_vendor?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          calibration_interval_days?: number | null
          created_at?: string
          id?: string
          installed_on?: string | null
          is_active?: boolean
          kind?: string | null
          last_calibration_on?: string | null
          last_service_on?: string | null
          manufacturer?: string | null
          model?: string | null
          name?: string
          notes?: string | null
          serial_no?: string | null
          service_interval_days?: number | null
          service_vendor?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipment_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "equipment_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_daily_checks: {
        Row: {
          branch_id: string
          business_id: string
          check_date: string
          checked_at: string
          checked_by: string
          equipment_id: string
          id: string
          items: Json
          note: string | null
          ok: boolean
        }
        Insert: {
          branch_id: string
          business_id: string
          check_date: string
          checked_at?: string
          checked_by: string
          equipment_id: string
          id?: string
          items: Json
          note?: string | null
          ok: boolean
        }
        Update: {
          branch_id?: string
          business_id?: string
          check_date?: string
          checked_at?: string
          checked_by?: string
          equipment_id?: string
          id?: string
          items?: Json
          note?: string | null
          ok?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "equipment_daily_checks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "equipment_daily_checks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_daily_checks_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_daily_checks_checked_by_fkey"
            columns: ["checked_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_daily_checks_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_daily_checks_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment_due"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_events: {
        Row: {
          branch_id: string
          business_id: string
          cost_paise: number | null
          created_at: string
          detail: string
          equipment_id: string
          id: string
          kind: string
          performed_on: string
          recorded_by: string
          vendor: string | null
        }
        Insert: {
          branch_id: string
          business_id: string
          cost_paise?: number | null
          created_at?: string
          detail: string
          equipment_id: string
          id?: string
          kind: string
          performed_on: string
          recorded_by: string
          vendor?: string | null
        }
        Update: {
          branch_id?: string
          business_id?: string
          cost_paise?: number | null
          created_at?: string
          detail?: string
          equipment_id?: string
          id?: string
          kind?: string
          performed_on?: string
          recorded_by?: string
          vendor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "equipment_events_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "equipment_events_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_events_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_events_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_events_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment_due"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_events_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      grn_items: {
        Row: {
          batch_id: string
          batch_no: string
          cost_paise: number
          expiry: string | null
          free_qty: number
          grn_id: string
          gst_pct: number
          id: string
          mrp_paise: number | null
          po_item_id: string | null
          product_id: string
          qty: number
        }
        Insert: {
          batch_id: string
          batch_no: string
          cost_paise: number
          expiry?: string | null
          free_qty?: number
          grn_id: string
          gst_pct?: number
          id?: string
          mrp_paise?: number | null
          po_item_id?: string | null
          product_id: string
          qty: number
        }
        Update: {
          batch_id?: string
          batch_no?: string
          cost_paise?: number
          expiry?: string | null
          free_qty?: number
          grn_id?: string
          gst_pct?: number
          id?: string
          mrp_paise?: number | null
          po_item_id?: string | null
          product_id?: string
          qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "grn_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grn_items_grn_id_fkey"
            columns: ["grn_id"]
            isOneToOne: false
            referencedRelation: "grns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grn_items_po_item_id_fkey"
            columns: ["po_item_id"]
            isOneToOne: false
            referencedRelation: "po_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grn_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      grns: {
        Row: {
          branch_id: string
          business_id: string
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          number: string
          po_id: string | null
          total_paise: number
          vendor_id: string | null
          vendor_invoice_date: string | null
          vendor_invoice_no: string | null
          verification: Json | null
        }
        Insert: {
          branch_id: string
          business_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          number: string
          po_id?: string | null
          total_paise?: number
          vendor_id?: string | null
          vendor_invoice_date?: string | null
          vendor_invoice_no?: string | null
          verification?: Json | null
        }
        Update: {
          branch_id?: string
          business_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          number?: string
          po_id?: string | null
          total_paise?: number
          vendor_id?: string | null
          vendor_invoice_date?: string | null
          vendor_invoice_no?: string | null
          verification?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "grns_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "grns_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grns_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grns_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grns_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      holidays: {
        Row: {
          branch_id: string
          created_at: string
          date: string
          id: string
          label: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          date: string
          id?: string
          label: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          date?: string
          id?: string
          label?: string
        }
        Relationships: [
          {
            foreignKeyName: "holidays_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "holidays_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      incidents: {
        Row: {
          appointment_id: string | null
          branch_id: string
          business_id: string
          clinical_review: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          description: string
          doctor_informed: boolean
          equipment_id: string | null
          id: string
          immediate_action: string
          kind: string
          occurred_at: string
          patient_id: string | null
          preventive_action: string | null
          reported_by: string
          reviewed_by: string | null
          root_cause: string | null
          severity: string
          status: string
        }
        Insert: {
          appointment_id?: string | null
          branch_id: string
          business_id: string
          clinical_review?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          description: string
          doctor_informed?: boolean
          equipment_id?: string | null
          id?: string
          immediate_action: string
          kind: string
          occurred_at: string
          patient_id?: string | null
          preventive_action?: string | null
          reported_by: string
          reviewed_by?: string | null
          root_cause?: string | null
          severity: string
          status?: string
        }
        Update: {
          appointment_id?: string | null
          branch_id?: string
          business_id?: string
          clinical_review?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          description?: string
          doctor_informed?: boolean
          equipment_id?: string | null
          id?: string
          immediate_action?: string
          kind?: string
          occurred_at?: string
          patient_id?: string | null
          preventive_action?: string | null
          reported_by?: string
          reviewed_by?: string | null
          root_cause?: string | null
          severity?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "incidents_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "incidents_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment_due"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_series: {
        Row: {
          branch_id: string
          fy: string
          kind: string
          next_no: number
        }
        Insert: {
          branch_id: string
          fy: string
          kind: string
          next_no?: number
        }
        Update: {
          branch_id?: string
          fy?: string
          kind?: string
          next_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "inventory_series_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "inventory_series_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          cgst_paise: number
          description: string
          discount_label: string | null
          discount_paise: number
          gross_paise: number
          gst_mode: string
          gst_pct: number
          id: string
          igst_paise: number
          invoice_id: string
          kind: string
          performed_by: string | null
          qty: number
          rate_paise: number
          ref_id: string | null
          sac_code: string | null
          sgst_paise: number
          sort: number
          taxable: boolean
          taxable_paise: number
          total_paise: number
        }
        Insert: {
          cgst_paise: number
          description: string
          discount_label?: string | null
          discount_paise: number
          gross_paise: number
          gst_mode: string
          gst_pct: number
          id?: string
          igst_paise: number
          invoice_id: string
          kind: string
          performed_by?: string | null
          qty: number
          rate_paise: number
          ref_id?: string | null
          sac_code?: string | null
          sgst_paise: number
          sort: number
          taxable: boolean
          taxable_paise: number
          total_paise: number
        }
        Update: {
          cgst_paise?: number
          description?: string
          discount_label?: string | null
          discount_paise?: number
          gross_paise?: number
          gst_mode?: string
          gst_pct?: number
          id?: string
          igst_paise?: number
          invoice_id?: string
          kind?: string
          performed_by?: string | null
          qty?: number
          rate_paise?: number
          ref_id?: string | null
          sac_code?: string | null
          sgst_paise?: number
          sort?: number
          taxable?: boolean
          taxable_paise?: number
          total_paise?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_revisions: {
        Row: {
          branch_id: string
          business_id: string
          edited_at: string
          edited_by: string | null
          id: string
          invoice_id: string
          previous: Json
          reason: string
          revision: number
        }
        Insert: {
          branch_id: string
          business_id: string
          edited_at?: string
          edited_by?: string | null
          id?: string
          invoice_id: string
          previous: Json
          reason: string
          revision: number
        }
        Update: {
          branch_id?: string
          business_id?: string
          edited_at?: string
          edited_by?: string | null
          id?: string
          invoice_id?: string
          previous?: Json
          reason?: string
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_revisions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "invoice_revisions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_revisions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_revisions_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_revisions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount_paid_paise: number
          appointment_id: string | null
          balance_paise: number
          branch_id: string
          business_id: string
          cgst_paise: number
          created_at: string
          created_by: string | null
          credited_paise: number
          discount_paise: number
          gross_paise: number
          id: string
          igst_paise: number
          inter_state: boolean
          invoice_date: string
          notes: string | null
          number: string
          patient_id: string
          revenue_source: string
          round_off_paise: number
          salesperson_id: string | null
          sgst_paise: number
          status: string
          taxable_paise: number
          total_paise: number
          type: string
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount_paid_paise?: number
          appointment_id?: string | null
          balance_paise?: number | null
          branch_id: string
          business_id: string
          cgst_paise: number
          created_at?: string
          created_by?: string | null
          credited_paise?: number
          discount_paise: number
          gross_paise: number
          id?: string
          igst_paise: number
          inter_state?: boolean
          invoice_date: string
          notes?: string | null
          number: string
          patient_id: string
          revenue_source: string
          round_off_paise?: number
          salesperson_id?: string | null
          sgst_paise: number
          status?: string
          taxable_paise: number
          total_paise: number
          type?: string
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount_paid_paise?: number
          appointment_id?: string | null
          balance_paise?: number | null
          branch_id?: string
          business_id?: string
          cgst_paise?: number
          created_at?: string
          created_by?: string | null
          credited_paise?: number
          discount_paise?: number
          gross_paise?: number
          id?: string
          igst_paise?: number
          inter_state?: boolean
          invoice_date?: string
          notes?: string | null
          number?: string
          patient_id?: string
          revenue_source?: string
          round_off_paise?: number
          salesperson_id?: string | null
          sgst_paise?: number
          status?: string
          taxable_paise?: number
          total_paise?: number
          type?: string
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "invoices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_salesperson_id_fkey"
            columns: ["salesperson_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          business_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          from_date: string
          id: string
          is_emergency: boolean
          kind: string
          reason: string
          staff_id: string
          status: string
          to_date: string
        }
        Insert: {
          business_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          from_date: string
          id?: string
          is_emergency?: boolean
          kind: string
          reason: string
          staff_id: string
          status?: string
          to_date: string
        }
        Update: {
          business_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          from_date?: string
          id?: string
          is_emergency?: boolean
          kind?: string
          reason?: string
          staff_id?: string
          status?: string
          to_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_reads: {
        Row: {
          notification_id: string
          read_at: string
          staff_id: string
        }
        Insert: {
          notification_id: string
          read_at?: string
          staff_id: string
        }
        Update: {
          notification_id?: string
          read_at?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_reads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_reads_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          appointment_id: string | null
          body: string | null
          branch_id: string | null
          business_id: string
          created_at: string
          id: string
          kind: string
          link: string | null
          title: string
        }
        Insert: {
          appointment_id?: string | null
          body?: string | null
          branch_id?: string | null
          business_id: string
          created_at?: string
          id?: string
          kind: string
          link?: string | null
          title: string
        }
        Update: {
          appointment_id?: string | null
          body?: string | null
          branch_id?: string | null
          business_id?: string
          created_at?: string
          id?: string
          kind?: string
          link?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "notifications_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      package_adjustments: {
        Row: {
          at: string
          by_staff_id: string | null
          detail: Json
          id: number
          instance_id: string
          kind: string
        }
        Insert: {
          at?: string
          by_staff_id?: string | null
          detail?: Json
          id?: never
          instance_id: string
          kind: string
        }
        Update: {
          at?: string
          by_staff_id?: string | null
          detail?: Json
          id?: never
          instance_id?: string
          kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_adjustments_by_staff_id_fkey"
            columns: ["by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_adjustments_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "package_instances"
            referencedColumns: ["id"]
          },
        ]
      }
      package_branch_prices: {
        Row: {
          branch_id: string
          is_available: boolean
          package_id: string
          price_paise: number
          updated_at: string
        }
        Insert: {
          branch_id: string
          is_available?: boolean
          package_id: string
          price_paise: number
          updated_at?: string
        }
        Update: {
          branch_id?: string
          is_available?: boolean
          package_id?: string
          price_paise?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_branch_prices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "package_branch_prices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_branch_prices_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
        ]
      }
      package_instance_session_services: {
        Row: {
          service_id: string
          session_id: string
        }
        Insert: {
          service_id: string
          session_id: string
        }
        Update: {
          service_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_instance_session_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_instance_session_services_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "package_instance_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      package_instance_sessions: {
        Row: {
          appointment_id: string | null
          body_part_ids: string[]
          completed_at: string | null
          completed_by: string | null
          id: string
          instance_id: string
          name: string
          notes: string | null
          planned_date: string | null
          seq: number
          signoff: Json | null
          status: string
        }
        Insert: {
          appointment_id?: string | null
          body_part_ids?: string[]
          completed_at?: string | null
          completed_by?: string | null
          id?: string
          instance_id: string
          name: string
          notes?: string | null
          planned_date?: string | null
          seq: number
          signoff?: Json | null
          status?: string
        }
        Update: {
          appointment_id?: string | null
          body_part_ids?: string[]
          completed_at?: string | null
          completed_by?: string | null
          id?: string
          instance_id?: string
          name?: string
          notes?: string | null
          planned_date?: string | null
          seq?: number
          signoff?: Json | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_instance_sessions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_instance_sessions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_instance_sessions_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_instance_sessions_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "package_instances"
            referencedColumns: ["id"]
          },
        ]
      }
      package_instances: {
        Row: {
          branch_id: string
          business_id: string
          created_at: string
          id: string
          invoice_item_id: string | null
          name: string
          notes: string | null
          package_id: string
          patient_id: string
          price_paise: number
          sold_by: string | null
          start_date: string
          status: string
          total_sessions: number
          updated_at: string
          valid_till: string | null
        }
        Insert: {
          branch_id: string
          business_id: string
          created_at?: string
          id?: string
          invoice_item_id?: string | null
          name: string
          notes?: string | null
          package_id: string
          patient_id: string
          price_paise?: number
          sold_by?: string | null
          start_date: string
          status?: string
          total_sessions: number
          updated_at?: string
          valid_till?: string | null
        }
        Update: {
          branch_id?: string
          business_id?: string
          created_at?: string
          id?: string
          invoice_item_id?: string | null
          name?: string
          notes?: string | null
          package_id?: string
          patient_id?: string
          price_paise?: number
          sold_by?: string | null
          start_date?: string
          status?: string
          total_sessions?: number
          updated_at?: string
          valid_till?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "package_instances_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "package_instances_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_instances_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_instances_invoice_item_id_fkey"
            columns: ["invoice_item_id"]
            isOneToOne: true
            referencedRelation: "invoice_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_instances_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_instances_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_instances_sold_by_fkey"
            columns: ["sold_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      package_rooms: {
        Row: {
          package_id: string
          room_id: string
        }
        Insert: {
          package_id: string
          room_id: string
        }
        Update: {
          package_id?: string
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_rooms_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_rooms_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      package_session_template_services: {
        Row: {
          service_id: string
          template_id: string
        }
        Insert: {
          service_id: string
          template_id: string
        }
        Update: {
          service_id?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_session_template_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_session_template_services_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "package_session_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      package_session_templates: {
        Row: {
          gap_days: number
          id: string
          name: string
          package_id: string
          seq: number
        }
        Insert: {
          gap_days?: number
          id?: string
          name: string
          package_id: string
          seq: number
        }
        Update: {
          gap_days?: number
          id?: string
          name?: string
          package_id?: string
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "package_session_templates_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
        ]
      }
      packages: {
        Row: {
          business_id: string
          category_id: string
          code: string
          created_at: string
          description: string | null
          gst_rate: number
          id: string
          is_active: boolean
          kind: string
          name: string
          total_sessions: number
          updated_at: string
          validity_days: number | null
        }
        Insert: {
          business_id: string
          category_id: string
          code: string
          created_at?: string
          description?: string | null
          gst_rate?: number
          id?: string
          is_active?: boolean
          kind?: string
          name: string
          total_sessions: number
          updated_at?: string
          validity_days?: number | null
        }
        Update: {
          business_id?: string
          category_id?: string
          code?: string
          created_at?: string
          description?: string | null
          gst_rate?: number
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          total_sessions?: number
          updated_at?: string
          validity_days?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "packages_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packages_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "service_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_code_counters: {
        Row: {
          branch_id: string
          next_value: number
        }
        Insert: {
          branch_id: string
          next_value?: number
        }
        Update: {
          branch_id?: string
          next_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "patient_code_counters_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: true
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "patient_code_counters_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: true
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_branches: {
        Row: {
          added_at: string
          added_by: string | null
          branch_id: string
          patient_id: string
          source: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          branch_id: string
          patient_id: string
          source: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          branch_id?: string
          patient_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_branches_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_branches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_branches_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_family: {
        Row: {
          created_at: string
          is_guardian: boolean
          patient_id: string
          relation: string
          relative_patient_id: string
        }
        Insert: {
          created_at?: string
          is_guardian?: boolean
          patient_id: string
          relation: string
          relative_patient_id: string
        }
        Update: {
          created_at?: string
          is_guardian?: boolean
          patient_id?: string
          relation?: string
          relative_patient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_family_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_family_relative_patient_id_fkey"
            columns: ["relative_patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_feedback: {
        Row: {
          appointment_id: string | null
          branch_id: string
          business_id: string
          collected_by: string | null
          comments: string | null
          created_at: string
          hygiene_rating: number | null
          id: string
          patient_id: string
          rating: number
          review_requested_at: string | null
          review_requested_by: string | null
          source: string
          staff_rating: number | null
          wait_rating: number | null
          would_recommend: boolean | null
        }
        Insert: {
          appointment_id?: string | null
          branch_id: string
          business_id: string
          collected_by?: string | null
          comments?: string | null
          created_at?: string
          hygiene_rating?: number | null
          id?: string
          patient_id: string
          rating: number
          review_requested_at?: string | null
          review_requested_by?: string | null
          source?: string
          staff_rating?: number | null
          wait_rating?: number | null
          would_recommend?: boolean | null
        }
        Update: {
          appointment_id?: string | null
          branch_id?: string
          business_id?: string
          collected_by?: string | null
          comments?: string | null
          created_at?: string
          hygiene_rating?: number | null
          id?: string
          patient_id?: string
          rating?: number
          review_requested_at?: string | null
          review_requested_by?: string | null
          source?: string
          staff_rating?: number | null
          wait_rating?: number | null
          would_recommend?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "patient_feedback_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_feedback_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: true
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_feedback_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "patient_feedback_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_feedback_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_feedback_collected_by_fkey"
            columns: ["collected_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_feedback_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_feedback_review_requested_by_fkey"
            columns: ["review_requested_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_notifications: {
        Row: {
          body: string | null
          created_at: string
          email_attempts: number
          email_status: string | null
          emailed_at: string | null
          id: string
          link: string | null
          patient_id: string
          read_at: string | null
          title: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          email_attempts?: number
          email_status?: string | null
          emailed_at?: string | null
          id?: string
          link?: string | null
          patient_id: string
          read_at?: string | null
          title: string
        }
        Update: {
          body?: string | null
          created_at?: string
          email_attempts?: number
          email_status?: string | null
          emailed_at?: string | null
          id?: string
          link?: string | null
          patient_id?: string
          read_at?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "patient_notifications_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      patients: {
        Row: {
          address: Json
          alert_note: string | null
          assigned_doctor_id: string | null
          business_id: string
          code: string
          created_at: string
          created_by: string | null
          date_of_birth: string | null
          email: string | null
          full_name: string
          gender: string | null
          id: string
          is_active: boolean
          medical_history: Json | null
          medical_history_declared_at: string | null
          medical_history_declared_by: string | null
          medical_history_reviewed_at: string | null
          medical_history_reviewed_by: string | null
          notes: string | null
          phone: string | null
          phone_verified_at: string | null
          phone_verified_by: string | null
          portal_user_id: string | null
          profession: string | null
          referred_by: string | null
          registered_branch_id: string
          source: string | null
          tags: string[]
          updated_at: string
        }
        Insert: {
          address?: Json
          alert_note?: string | null
          assigned_doctor_id?: string | null
          business_id: string
          code?: string
          created_at?: string
          created_by?: string | null
          date_of_birth?: string | null
          email?: string | null
          full_name: string
          gender?: string | null
          id?: string
          is_active?: boolean
          medical_history?: Json | null
          medical_history_declared_at?: string | null
          medical_history_declared_by?: string | null
          medical_history_reviewed_at?: string | null
          medical_history_reviewed_by?: string | null
          notes?: string | null
          phone?: string | null
          phone_verified_at?: string | null
          phone_verified_by?: string | null
          portal_user_id?: string | null
          profession?: string | null
          referred_by?: string | null
          registered_branch_id: string
          source?: string | null
          tags?: string[]
          updated_at?: string
        }
        Update: {
          address?: Json
          alert_note?: string | null
          assigned_doctor_id?: string | null
          business_id?: string
          code?: string
          created_at?: string
          created_by?: string | null
          date_of_birth?: string | null
          email?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          is_active?: boolean
          medical_history?: Json | null
          medical_history_declared_at?: string | null
          medical_history_declared_by?: string | null
          medical_history_reviewed_at?: string | null
          medical_history_reviewed_by?: string | null
          notes?: string | null
          phone?: string | null
          phone_verified_at?: string | null
          phone_verified_by?: string | null
          portal_user_id?: string | null
          profession?: string | null
          referred_by?: string | null
          registered_branch_id?: string
          source?: string | null
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "patients_assigned_doctor_id_fkey"
            columns: ["assigned_doctor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patients_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patients_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patients_medical_history_declared_by_fkey"
            columns: ["medical_history_declared_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patients_medical_history_reviewed_by_fkey"
            columns: ["medical_history_reviewed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patients_registered_branch_id_fkey"
            columns: ["registered_branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "patients_registered_branch_id_fkey"
            columns: ["registered_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_links: {
        Row: {
          amount_paise: number
          appointment_id: string | null
          branch_id: string
          business_id: string
          created_at: string
          created_by: string | null
          id: string
          invoice_id: string | null
          paid_at: string | null
          patient_id: string
          payment_id: string | null
          reference_id: string
          rzp_link_id: string
          shop_order_id: string | null
          short_url: string
          status: string
        }
        Insert: {
          amount_paise: number
          appointment_id?: string | null
          branch_id: string
          business_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id?: string | null
          paid_at?: string | null
          patient_id: string
          payment_id?: string | null
          reference_id: string
          rzp_link_id: string
          shop_order_id?: string | null
          short_url: string
          status?: string
        }
        Update: {
          amount_paise?: number
          appointment_id?: string | null
          branch_id?: string
          business_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id?: string | null
          paid_at?: string | null
          patient_id?: string
          payment_id?: string | null
          reference_id?: string
          rzp_link_id?: string
          shop_order_id?: string | null
          short_url?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_links_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_links_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_links_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "payment_links_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_links_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_links_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_links_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_links_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_links_shop_order_fk"
            columns: ["shop_order_id"]
            isOneToOne: false
            referencedRelation: "shop_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_splits: {
        Row: {
          amount_paise: number
          id: string
          method: string
          payment_id: string
          remarks: string | null
          txn_ref: string | null
        }
        Insert: {
          amount_paise: number
          id?: string
          method: string
          payment_id: string
          remarks?: string | null
          txn_ref?: string | null
        }
        Update: {
          amount_paise?: number
          id?: string
          method?: string
          payment_id?: string
          remarks?: string | null
          txn_ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_splits_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_paise: number
          branch_id: string
          business_id: string
          created_at: string
          id: string
          invoice_id: string | null
          notes: string | null
          patient_id: string
          receipt_number: string
          received_at: string
          received_by: string | null
          reversal_reason: string | null
          reversed_at: string | null
          reversed_by: string | null
          status: string
        }
        Insert: {
          amount_paise: number
          branch_id: string
          business_id: string
          created_at?: string
          id?: string
          invoice_id?: string | null
          notes?: string | null
          patient_id: string
          receipt_number: string
          received_at?: string
          received_by?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          status?: string
        }
        Update: {
          amount_paise?: number
          branch_id?: string
          business_id?: string
          created_at?: string
          id?: string
          invoice_id?: string | null
          notes?: string | null
          patient_id?: string
          receipt_number?: string
          received_at?: string
          received_by?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "payments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_reversed_by_fkey"
            columns: ["reversed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_runs: {
        Row: {
          branch_id: string
          business_id: string
          created_at: string
          created_by: string | null
          finalized_at: string | null
          finalized_by: string | null
          id: string
          notes: string | null
          pay_date: string | null
          period_end: string
          period_start: string
          status: string
          updated_at: string
        }
        Insert: {
          branch_id: string
          business_id: string
          created_at?: string
          created_by?: string | null
          finalized_at?: string | null
          finalized_by?: string | null
          id?: string
          notes?: string | null
          pay_date?: string | null
          period_end: string
          period_start: string
          status?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          business_id?: string
          created_at?: string
          created_by?: string | null
          finalized_at?: string | null
          finalized_by?: string | null
          id?: string
          notes?: string | null
          pay_date?: string | null
          period_end?: string
          period_start?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_runs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "payroll_runs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_runs_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_runs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_runs_finalized_by_fkey"
            columns: ["finalized_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payslips: {
        Row: {
          additions: Json
          additions_paise: number
          attendance: Json
          branch_id: string
          business_id: string
          deductions: Json
          deductions_paise: number
          earned_paise: number
          employed_days: number
          id: string
          lop_days: number
          lop_suggested: number
          monthly_gross_paise: number
          net_paise: number
          notes: string | null
          paid_by: string | null
          paid_days: number
          paid_on: string | null
          pay_method: string | null
          pay_reference: string | null
          run_id: string
          salary_id: string | null
          staff_id: string
          status: string
          updated_at: string
        }
        Insert: {
          additions?: Json
          additions_paise?: number
          attendance?: Json
          branch_id: string
          business_id: string
          deductions?: Json
          deductions_paise?: number
          earned_paise: number
          employed_days: number
          id?: string
          lop_days?: number
          lop_suggested?: number
          monthly_gross_paise: number
          net_paise: number
          notes?: string | null
          paid_by?: string | null
          paid_days: number
          paid_on?: string | null
          pay_method?: string | null
          pay_reference?: string | null
          run_id: string
          salary_id?: string | null
          staff_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          additions?: Json
          additions_paise?: number
          attendance?: Json
          branch_id?: string
          business_id?: string
          deductions?: Json
          deductions_paise?: number
          earned_paise?: number
          employed_days?: number
          id?: string
          lop_days?: number
          lop_suggested?: number
          monthly_gross_paise?: number
          net_paise?: number
          notes?: string | null
          paid_by?: string | null
          paid_days?: number
          paid_on?: string | null
          pay_method?: string | null
          pay_reference?: string | null
          run_id?: string
          salary_id?: string | null
          staff_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payslips_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "payslips_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_salary_id_fkey"
            columns: ["salary_id"]
            isOneToOne: false
            referencedRelation: "staff_salaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      photo_exports: {
        Row: {
          anonymized: boolean
          business_id: string
          exported_at: string
          exported_by: string | null
          id: string
          photo_id: string
          purpose: string
          watermarked: boolean
        }
        Insert: {
          anonymized: boolean
          business_id: string
          exported_at?: string
          exported_by?: string | null
          id?: string
          photo_id: string
          purpose: string
          watermarked: boolean
        }
        Update: {
          anonymized?: boolean
          business_id?: string
          exported_at?: string
          exported_by?: string | null
          id?: string
          photo_id?: string
          purpose?: string
          watermarked?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "photo_exports_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photo_exports_exported_by_fkey"
            columns: ["exported_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photo_exports_photo_id_fkey"
            columns: ["photo_id"]
            isOneToOne: false
            referencedRelation: "photos"
            referencedColumns: ["id"]
          },
        ]
      }
      photos: {
        Row: {
          angle: string
          appointment_id: string | null
          body_part_id: string | null
          branch_id: string
          business_id: string
          caption: string | null
          consent_confirmed: boolean
          created_at: string
          created_by: string | null
          file_path: string
          height: number | null
          id: string
          is_active: boolean
          kind: string
          patient_id: string
          patient_visible: boolean
          taken_at: string
          width: number | null
        }
        Insert: {
          angle?: string
          appointment_id?: string | null
          body_part_id?: string | null
          branch_id: string
          business_id: string
          caption?: string | null
          consent_confirmed?: boolean
          created_at?: string
          created_by?: string | null
          file_path: string
          height?: number | null
          id?: string
          is_active?: boolean
          kind?: string
          patient_id: string
          patient_visible?: boolean
          taken_at?: string
          width?: number | null
        }
        Update: {
          angle?: string
          appointment_id?: string | null
          body_part_id?: string | null
          branch_id?: string
          business_id?: string
          caption?: string | null
          consent_confirmed?: boolean
          created_at?: string
          created_by?: string | null
          file_path?: string
          height?: number | null
          id?: string
          is_active?: boolean
          kind?: string
          patient_id?: string
          patient_visible?: boolean
          taken_at?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "photos_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photos_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photos_body_part_id_fkey"
            columns: ["body_part_id"]
            isOneToOne: false
            referencedRelation: "body_parts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photos_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "photos_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photos_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photos_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photos_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      po_items: {
        Row: {
          gst_pct: number
          id: string
          po_id: string
          product_id: string
          qty: number
          rate_paise: number
          received_qty: number
          revision: number
          sort: number
        }
        Insert: {
          gst_pct?: number
          id?: string
          po_id: string
          product_id: string
          qty: number
          rate_paise?: number
          received_qty?: number
          revision?: number
          sort: number
        }
        Update: {
          gst_pct?: number
          id?: string
          po_id?: string
          product_id?: string
          qty?: number
          rate_paise?: number
          received_qty?: number
          revision?: number
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "po_items_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_active_profile: {
        Row: {
          patient_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          patient_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          patient_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_active_profile_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_otp_requests: {
        Row: {
          attempts: number
          channel: string
          created_at: string
          id: string
          ip_hash: string | null
          patient_id: string | null
          phone: string
          status: string
          verification_id: string | null
          verified_at: string | null
        }
        Insert: {
          attempts?: number
          channel: string
          created_at?: string
          id?: string
          ip_hash?: string | null
          patient_id?: string | null
          phone: string
          status?: string
          verification_id?: string | null
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          channel?: string
          created_at?: string
          id?: string
          ip_hash?: string | null
          patient_id?: string | null
          phone?: string
          status?: string
          verification_id?: string | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "portal_otp_requests_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      prescriptions: {
        Row: {
          appointment_id: string | null
          branch_id: string
          business_id: string
          consultation_id: string | null
          created_at: string
          created_by: string | null
          dispensed_at: string | null
          dispensed_invoice_id: string | null
          doctor_id: string | null
          id: string
          items: Json
          notes: string | null
          patient_id: string
          patient_visible: boolean
          updated_at: string
        }
        Insert: {
          appointment_id?: string | null
          branch_id: string
          business_id: string
          consultation_id?: string | null
          created_at?: string
          created_by?: string | null
          dispensed_at?: string | null
          dispensed_invoice_id?: string | null
          doctor_id?: string | null
          id?: string
          items: Json
          notes?: string | null
          patient_id: string
          patient_visible?: boolean
          updated_at?: string
        }
        Update: {
          appointment_id?: string | null
          branch_id?: string
          business_id?: string
          consultation_id?: string | null
          created_at?: string
          created_by?: string | null
          dispensed_at?: string | null
          dispensed_invoice_id?: string | null
          doctor_id?: string | null
          id?: string
          items?: Json
          notes?: string | null
          patient_id?: string
          patient_visible?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prescriptions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "prescriptions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_consultation_id_fkey"
            columns: ["consultation_id"]
            isOneToOne: false
            referencedRelation: "consultations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_dispensed_invoice_id_fkey"
            columns: ["dispensed_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prescriptions_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      product_batches: {
        Row: {
          batch_no: string
          branch_id: string
          business_id: string
          cost_paise: number
          expiry: string | null
          id: string
          mrp_paise: number | null
          product_id: string
          qty_on_hand: number
          received_at: string
        }
        Insert: {
          batch_no?: string
          branch_id: string
          business_id: string
          cost_paise?: number
          expiry?: string | null
          id?: string
          mrp_paise?: number | null
          product_id: string
          qty_on_hand?: number
          received_at?: string
        }
        Update: {
          batch_no?: string
          branch_id?: string
          business_id?: string
          cost_paise?: number
          expiry?: string | null
          id?: string
          mrp_paise?: number | null
          product_id?: string
          qty_on_hand?: number
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_batches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "product_batches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_batches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_branch_settings: {
        Row: {
          branch_id: string
          product_id: string
          rack: string | null
          reorder_level: number
        }
        Insert: {
          branch_id: string
          product_id: string
          rack?: string | null
          reorder_level?: number
        }
        Update: {
          branch_id?: string
          product_id?: string
          rack?: string | null
          reorder_level?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_branch_settings_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "product_branch_settings_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_branch_settings_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_categories: {
        Row: {
          business_id: string
          id: string
          name: string
          sort: number
        }
        Insert: {
          business_id: string
          id?: string
          name: string
          sort?: number
        }
        Update: {
          business_id?: string
          id?: string
          name?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_categories_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          barcode: string | null
          batch_tracked: boolean
          business_id: string
          category_id: string | null
          cost_paise: number
          created_at: string
          default_reorder_level: number
          generic_name: string | null
          gst_pct: number
          hsn: string | null
          id: string
          is_active: boolean
          kind: string
          mrp_paise: number | null
          name: string
          pack_size: number
          purpose: string
          selling_price_paise: number
          sku: string | null
          storage_note: string | null
          strength: string | null
          unit: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          barcode?: string | null
          batch_tracked?: boolean
          business_id: string
          category_id?: string | null
          cost_paise?: number
          created_at?: string
          default_reorder_level?: number
          generic_name?: string | null
          gst_pct?: number
          hsn?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          mrp_paise?: number | null
          name: string
          pack_size?: number
          purpose?: string
          selling_price_paise?: number
          sku?: string | null
          storage_note?: string | null
          strength?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          barcode?: string | null
          batch_tracked?: boolean
          business_id?: string
          category_id?: string | null
          cost_paise?: number
          created_at?: string
          default_reorder_level?: number
          generic_name?: string | null
          gst_pct?: number
          hsn?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          mrp_paise?: number | null
          name?: string
          pack_size?: number
          purpose?: string
          selling_price_paise?: number
          sku?: string | null
          storage_note?: string | null
          strength?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      promos: {
        Row: {
          business_id: string
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          ends_on: string | null
          id: string
          is_active: boolean
          kind: string
          max_discount_paise: number | null
          min_order_paise: number
          per_patient_limit: number
          starts_on: string | null
          usage_limit: number | null
          value: number
        }
        Insert: {
          business_id: string
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          id?: string
          is_active?: boolean
          kind: string
          max_discount_paise?: number | null
          min_order_paise?: number
          per_patient_limit?: number
          starts_on?: string | null
          usage_limit?: number | null
          value: number
        }
        Update: {
          business_id?: string
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          max_discount_paise?: number | null
          min_order_paise?: number
          per_patient_limit?: number
          starts_on?: string | null
          usage_limit?: number | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "promos_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promos_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          business_id: string
          created_at: string
          created_by: string | null
          expected_date: string | null
          id: string
          notes: string | null
          number: string
          order_date: string
          revision: number
          status: string
          total_paise: number
          updated_at: string
          vendor_id: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id: string
          business_id: string
          created_at?: string
          created_by?: string | null
          expected_date?: string | null
          id?: string
          notes?: string | null
          number: string
          order_date: string
          revision?: number
          status?: string
          total_paise?: number
          updated_at?: string
          vendor_id: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string
          business_id?: string
          created_at?: string
          created_by?: string | null
          expected_date?: string | null
          id?: string
          notes?: string | null
          number?: string
          order_date?: string
          revision?: number
          status?: string
          total_paise?: number
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "purchase_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      quotation_series: {
        Row: {
          branch_id: string
          fy: string
          next_no: number
        }
        Insert: {
          branch_id: string
          fy: string
          next_no?: number
        }
        Update: {
          branch_id?: string
          fy?: string
          next_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotation_series_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "quotation_series_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      quotations: {
        Row: {
          branch_id: string
          business_id: string
          converted_invoice_id: string | null
          created_at: string
          created_by: string | null
          discount_paise: number
          enquiry_id: string | null
          gross_paise: number
          id: string
          items: Json
          notes: string | null
          number: string
          patient_id: string | null
          status: string
          title: string
          total_paise: number
          updated_at: string
          valid_till: string
          version: number
        }
        Insert: {
          branch_id: string
          business_id: string
          converted_invoice_id?: string | null
          created_at?: string
          created_by?: string | null
          discount_paise?: number
          enquiry_id?: string | null
          gross_paise?: number
          id?: string
          items: Json
          notes?: string | null
          number: string
          patient_id?: string | null
          status?: string
          title: string
          total_paise?: number
          updated_at?: string
          valid_till: string
          version?: number
        }
        Update: {
          branch_id?: string
          business_id?: string
          converted_invoice_id?: string | null
          created_at?: string
          created_by?: string | null
          discount_paise?: number
          enquiry_id?: string | null
          gross_paise?: number
          id?: string
          items?: Json
          notes?: string | null
          number?: string
          patient_id?: string | null
          status?: string
          title?: string
          total_paise?: number
          updated_at?: string
          valid_till?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "quotations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_converted_invoice_id_fkey"
            columns: ["converted_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_enquiry_id_fkey"
            columns: ["enquiry_id"]
            isOneToOne: false
            referencedRelation: "enquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      razorpay_events: {
        Row: {
          event: string
          event_id: string
          payload: Json
          processed_at: string | null
          received_at: string
          result: string | null
        }
        Insert: {
          event: string
          event_id: string
          payload: Json
          processed_at?: string | null
          received_at?: string
          result?: string | null
        }
        Update: {
          event?: string
          event_id?: string
          payload?: Json
          processed_at?: string | null
          received_at?: string
          result?: string | null
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          action: string
          module: string
          role_key: string
        }
        Insert: {
          action: string
          module: string
          role_key: string
        }
        Update: {
          action?: string
          module?: string
          role_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
        ]
      }
      roles: {
        Row: {
          description: string | null
          key: string
          label: string
          sort: number
        }
        Insert: {
          description?: string | null
          key: string
          label: string
          sort?: number
        }
        Update: {
          description?: string | null
          key?: string
          label?: string
          sort?: number
        }
        Relationships: []
      }
      rooms: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          space_type: string
          updated_at: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          space_type?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          space_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "rooms_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      rx_templates: {
        Row: {
          business_id: string
          created_at: string
          doctor_id: string | null
          id: string
          is_active: boolean
          items: Json
          name: string
          notes: string | null
          updated_at: string
        }
        Insert: {
          business_id: string
          created_at?: string
          doctor_id?: string | null
          id?: string
          is_active?: boolean
          items: Json
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          doctor_id?: string | null
          id?: string
          is_active?: boolean
          items?: Json
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rx_templates_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rx_templates_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      service_branch_prices: {
        Row: {
          branch_id: string
          is_available: boolean
          price_paise: number
          service_id: string
          updated_at: string
        }
        Insert: {
          branch_id: string
          is_available?: boolean
          price_paise: number
          service_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          is_available?: boolean
          price_paise?: number
          service_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_branch_prices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "service_branch_prices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_branch_prices_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      service_categories: {
        Row: {
          business_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort: number
          updated_at: string
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort?: number
          updated_at?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_categories_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      service_rooms: {
        Row: {
          room_id: string
          service_id: string
        }
        Insert: {
          room_id: string
          service_id: string
        }
        Update: {
          room_id?: string
          service_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_rooms_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_rooms_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          aftercare: string | null
          business_id: string
          category_id: string
          code: string
          created_at: string
          description: string | null
          duration_minutes: number
          equipment_kind: string | null
          gst_rate: number
          id: string
          is_active: boolean
          name: string
          portal_bookable: boolean
          preparation: string | null
          protocol: string | null
          requires_staff_role: string | null
          sac_code: string | null
          updated_at: string
        }
        Insert: {
          aftercare?: string | null
          business_id: string
          category_id: string
          code: string
          created_at?: string
          description?: string | null
          duration_minutes: number
          equipment_kind?: string | null
          gst_rate?: number
          id?: string
          is_active?: boolean
          name: string
          portal_bookable?: boolean
          preparation?: string | null
          protocol?: string | null
          requires_staff_role?: string | null
          sac_code?: string | null
          updated_at?: string
        }
        Update: {
          aftercare?: string | null
          business_id?: string
          category_id?: string
          code?: string
          created_at?: string
          description?: string | null
          duration_minutes?: number
          equipment_kind?: string | null
          gst_rate?: number
          id?: string
          is_active?: boolean
          name?: string
          portal_bookable?: boolean
          preparation?: string | null
          protocol?: string | null
          requires_staff_role?: string | null
          sac_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "service_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_requires_staff_role_fkey"
            columns: ["requires_staff_role"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
        ]
      }
      settings: {
        Row: {
          branch_id: string | null
          business_id: string
          id: string
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          branch_id?: string | null
          business_id: string
          id?: string
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          id?: string
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "settings_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "settings_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settings_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_change_requests: {
        Row: {
          business_id: string
          created_at: string
          current_shift: string
          decided_at: string | null
          decided_by: string | null
          id: string
          reason: string
          requested_shift: string
          staff_id: string
          status: string
          swap_with: string | null
          work_date: string
        }
        Insert: {
          business_id: string
          created_at?: string
          current_shift: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          reason: string
          requested_shift: string
          staff_id: string
          status?: string
          swap_with?: string | null
          work_date: string
        }
        Update: {
          business_id?: string
          created_at?: string
          current_shift?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          reason?: string
          requested_shift?: string
          staff_id?: string
          status?: string
          swap_with?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_change_requests_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_change_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_change_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_change_requests_swap_with_fkey"
            columns: ["swap_with"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_carts: {
        Row: {
          favorites: string[]
          items: Json
          patient_id: string
          updated_at: string
        }
        Insert: {
          favorites?: string[]
          items?: Json
          patient_id: string
          updated_at?: string
        }
        Update: {
          favorites?: string[]
          items?: Json
          patient_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_carts_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: true
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_items: {
        Row: {
          business_id: string
          category: string | null
          description: string | null
          image_path: string | null
          product_id: string
          sort: number
          title: string | null
          updated_at: string
          visible: boolean
        }
        Insert: {
          business_id: string
          category?: string | null
          description?: string | null
          image_path?: string | null
          product_id: string
          sort?: number
          title?: string | null
          updated_at?: string
          visible?: boolean
        }
        Update: {
          business_id?: string
          category?: string | null
          description?: string | null
          image_path?: string | null
          product_id?: string
          sort?: number
          title?: string | null
          updated_at?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "shop_items_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_notify_requests: {
        Row: {
          branch_id: string
          created_at: string
          notified_at: string | null
          patient_id: string
          product_id: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          notified_at?: string | null
          patient_id: string
          product_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          notified_at?: string | null
          patient_id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_notify_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "shop_notify_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_notify_requests_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_notify_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_order_items: {
        Row: {
          gst_pct: number
          id: string
          name: string
          order_id: string
          product_id: string
          qty: number
          rate_paise: number
          total_paise: number
        }
        Insert: {
          gst_pct: number
          id?: string
          name: string
          order_id: string
          product_id: string
          qty: number
          rate_paise: number
          total_paise: number
        }
        Update: {
          gst_pct?: number
          id?: string
          name?: string
          order_id?: string
          product_id?: string
          qty?: number
          rate_paise?: number
          total_paise?: number
        }
        Relationships: [
          {
            foreignKeyName: "shop_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "shop_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_order_series: {
        Row: {
          branch_id: string
          fy: string
          next_no: number
        }
        Insert: {
          branch_id: string
          fy: string
          next_no?: number
        }
        Update: {
          branch_id?: string
          fy?: string
          next_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "shop_order_series_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "shop_order_series_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_orders: {
        Row: {
          branch_id: string
          business_id: string
          cancel_reason: string | null
          collected_at: string | null
          created_at: string
          discount_paise: number
          handled_by: string | null
          id: string
          invoice_id: string | null
          notes: string | null
          number: string
          paid_at: string | null
          patient_id: string
          pay_mode: string
          placed_by_user: string | null
          promo_id: string | null
          ready_at: string | null
          status: string
          subtotal_paise: number
          total_paise: number
          updated_at: string
        }
        Insert: {
          branch_id: string
          business_id: string
          cancel_reason?: string | null
          collected_at?: string | null
          created_at?: string
          discount_paise?: number
          handled_by?: string | null
          id?: string
          invoice_id?: string | null
          notes?: string | null
          number: string
          paid_at?: string | null
          patient_id: string
          pay_mode: string
          placed_by_user?: string | null
          promo_id?: string | null
          ready_at?: string | null
          status?: string
          subtotal_paise: number
          total_paise: number
          updated_at?: string
        }
        Update: {
          branch_id?: string
          business_id?: string
          cancel_reason?: string | null
          collected_at?: string | null
          created_at?: string
          discount_paise?: number
          handled_by?: string | null
          id?: string
          invoice_id?: string | null
          notes?: string | null
          number?: string
          paid_at?: string | null
          patient_id?: string
          pay_mode?: string
          placed_by_user?: string | null
          promo_id?: string | null
          ready_at?: string | null
          status?: string
          subtotal_paise?: number
          total_paise?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "shop_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_promo_id_fkey"
            columns: ["promo_id"]
            isOneToOne: false
            referencedRelation: "promos"
            referencedColumns: ["id"]
          },
        ]
      }
      sop_acknowledgements: {
        Row: {
          acknowledged_at: string
          branch_id: string
          business_id: string
          designation: string
          employee_name: string
          id: string
          reporting_manager_id: string | null
          signature: Json
          sop_document_id: string
          staff_id: string
        }
        Insert: {
          acknowledged_at?: string
          branch_id: string
          business_id: string
          designation: string
          employee_name: string
          id?: string
          reporting_manager_id?: string | null
          signature: Json
          sop_document_id: string
          staff_id: string
        }
        Update: {
          acknowledged_at?: string
          branch_id?: string
          business_id?: string
          designation?: string
          employee_name?: string
          id?: string
          reporting_manager_id?: string | null
          signature?: Json
          sop_document_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sop_acknowledgements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "sop_acknowledgements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sop_acknowledgements_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sop_acknowledgements_reporting_manager_id_fkey"
            columns: ["reporting_manager_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sop_acknowledgements_sop_document_id_fkey"
            columns: ["sop_document_id"]
            isOneToOne: false
            referencedRelation: "sop_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sop_acknowledgements_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sop_documents: {
        Row: {
          approved_by: string | null
          business_id: string
          created_at: string
          effective_date: string
          file_path: string | null
          id: string
          prepared_by: string | null
          review_due: string | null
          reviewed_by: string | null
          role_keys: string[]
          status: string
          title: string
          version: string
        }
        Insert: {
          approved_by?: string | null
          business_id: string
          created_at?: string
          effective_date: string
          file_path?: string | null
          id?: string
          prepared_by?: string | null
          review_due?: string | null
          reviewed_by?: string | null
          role_keys: string[]
          status?: string
          title: string
          version: string
        }
        Update: {
          approved_by?: string | null
          business_id?: string
          created_at?: string
          effective_date?: string
          file_path?: string | null
          id?: string
          prepared_by?: string | null
          review_due?: string | null
          reviewed_by?: string | null
          role_keys?: string[]
          status?: string
          title?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "sop_documents_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_attendance: {
        Row: {
          branch_id: string
          break_minutes: number
          business_id: string
          check_in_at: string
          check_out_at: string | null
          created_at: string
          expected_at: string | null
          handover_note: string | null
          id: string
          late_minutes: number
          lunch_batch: number | null
          on_break_since: string | null
          staff_id: string
          work_date: string
        }
        Insert: {
          branch_id: string
          break_minutes?: number
          business_id: string
          check_in_at: string
          check_out_at?: string | null
          created_at?: string
          expected_at?: string | null
          handover_note?: string | null
          id?: string
          late_minutes?: number
          lunch_batch?: number | null
          on_break_since?: string | null
          staff_id: string
          work_date: string
        }
        Update: {
          branch_id?: string
          break_minutes?: number
          business_id?: string
          check_in_at?: string
          check_out_at?: string | null
          created_at?: string
          expected_at?: string | null
          handover_note?: string | null
          id?: string
          late_minutes?: number
          lunch_batch?: number | null
          on_break_since?: string | null
          staff_id?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_attendance_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "staff_attendance_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_attendance_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_attendance_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_branches: {
        Row: {
          branch_id: string
          staff_id: string
        }
        Insert: {
          branch_id: string
          staff_id: string
        }
        Update: {
          branch_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_branches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "staff_branches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_branches_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_checklists: {
        Row: {
          business_id: string
          completed_at: string | null
          created_at: string
          id: string
          items: Json
          kind: string
          staff_id: string
          started_by: string
        }
        Insert: {
          business_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          items: Json
          kind: string
          staff_id: string
          started_by: string
        }
        Update: {
          business_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          items?: Json
          kind?: string
          staff_id?: string
          started_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_checklists_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_checklists_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_checklists_started_by_fkey"
            columns: ["started_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_conduct_notes: {
        Row: {
          business_id: string
          created_at: string
          id: string
          kind: string
          note: string
          recorded_by: string
          staff_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          kind: string
          note: string
          recorded_by: string
          staff_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          kind?: string
          note?: string
          recorded_by?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_conduct_notes_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_conduct_notes_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_conduct_notes_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_issue_reports: {
        Row: {
          branch_id: string
          business_id: string
          created_at: string
          description: string
          equipment_id: string | null
          id: string
          kind: string
          product_id: string | null
          reported_by: string
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        Insert: {
          branch_id: string
          business_id: string
          created_at?: string
          description: string
          equipment_id?: string | null
          id?: string
          kind: string
          product_id?: string | null
          reported_by: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          branch_id?: string
          business_id?: string
          created_at?: string
          description?: string
          equipment_id?: string | null
          id?: string
          kind?: string
          product_id?: string | null
          reported_by?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_issue_reports_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "staff_issue_reports_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_issue_reports_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_issue_reports_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_issue_reports_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment_due"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_issue_reports_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_issue_reports_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_issue_reports_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_notifications: {
        Row: {
          body: string | null
          business_id: string
          created_at: string
          email_attempts: number
          email_status: string | null
          emailed_at: string | null
          id: string
          kind: string
          link: string | null
          read_at: string | null
          recipient_staff_id: string
          title: string
        }
        Insert: {
          body?: string | null
          business_id: string
          created_at?: string
          email_attempts?: number
          email_status?: string | null
          emailed_at?: string | null
          id?: string
          kind: string
          link?: string | null
          read_at?: string | null
          recipient_staff_id: string
          title: string
        }
        Update: {
          body?: string | null
          business_id?: string
          created_at?: string
          email_attempts?: number
          email_status?: string | null
          emailed_at?: string | null
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          recipient_staff_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_notifications_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_notifications_recipient_staff_id_fkey"
            columns: ["recipient_staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_off_days: {
        Row: {
          created_at: string
          date: string
          id: string
          reason: string | null
          staff_id: string
        }
        Insert: {
          created_at?: string
          date: string
          id?: string
          reason?: string | null
          staff_id: string
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          reason?: string | null
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_off_days_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_profiles: {
        Row: {
          business_id: string
          created_at: string
          email: string | null
          employment_status: string
          exit_effective_on: string | null
          exit_reason: string | null
          exit_recorded_at: string | null
          exit_recorded_by: string | null
          exit_remarks: string | null
          employee_code: string | null
          full_name: string
          home_branch_id: string
          id: string
          is_active: boolean
          joined_on: string | null
          left_on: string | null
          lunch_batch: number | null
          phone: string | null
          photo_url: string | null
          registration_no: string | null
          reports_to: string | null
          role_key: string
          shift_end: string | null
          shift_start: string | null
          specialization: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          business_id: string
          created_at?: string
          email?: string | null
          employment_status?: string
          exit_effective_on?: string | null
          exit_reason?: string | null
          exit_recorded_at?: string | null
          exit_recorded_by?: string | null
          exit_remarks?: string | null
          employee_code?: string | null
          full_name: string
          home_branch_id: string
          id?: string
          is_active?: boolean
          joined_on?: string | null
          left_on?: string | null
          lunch_batch?: number | null
          phone?: string | null
          photo_url?: string | null
          registration_no?: string | null
          reports_to?: string | null
          role_key: string
          shift_end?: string | null
          shift_start?: string | null
          specialization?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          business_id?: string
          created_at?: string
          email?: string | null
          employment_status?: string
          exit_effective_on?: string | null
          exit_reason?: string | null
          exit_recorded_at?: string | null
          exit_recorded_by?: string | null
          exit_remarks?: string | null
          employee_code?: string | null
          full_name?: string
          home_branch_id?: string
          id?: string
          is_active?: boolean
          joined_on?: string | null
          left_on?: string | null
          lunch_batch?: number | null
          phone?: string | null
          photo_url?: string | null
          registration_no?: string | null
          reports_to?: string | null
          role_key?: string
          shift_end?: string | null
          shift_start?: string | null
          specialization?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_profiles_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_profiles_home_branch_id_fkey"
            columns: ["home_branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "staff_profiles_home_branch_id_fkey"
            columns: ["home_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_profiles_reports_to_fkey"
            columns: ["reports_to"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_profiles_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
        ]
      }
      staff_salaries: {
        Row: {
          bank_account: string | null
          bank_ifsc: string | null
          bank_name: string | null
          business_id: string
          created_at: string
          created_by: string | null
          effective_from: string
          esi_paise: number
          id: string
          monthly_gross_paise: number
          notes: string | null
          pan: string | null
          pay_method: string
          pf_paise: number
          professional_tax_paise: number
          staff_id: string
          tds_paise: number
          uan: string | null
          upi_id: string | null
        }
        Insert: {
          bank_account?: string | null
          bank_ifsc?: string | null
          bank_name?: string | null
          business_id: string
          created_at?: string
          created_by?: string | null
          effective_from: string
          esi_paise?: number
          id?: string
          monthly_gross_paise: number
          notes?: string | null
          pan?: string | null
          pay_method?: string
          pf_paise?: number
          professional_tax_paise?: number
          staff_id: string
          tds_paise?: number
          uan?: string | null
          upi_id?: string | null
        }
        Update: {
          bank_account?: string | null
          bank_ifsc?: string | null
          bank_name?: string | null
          business_id?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          esi_paise?: number
          id?: string
          monthly_gross_paise?: number
          notes?: string | null
          pan?: string | null
          pay_method?: string
          pf_paise?: number
          professional_tax_paise?: number
          staff_id?: string
          tds_paise?: number
          uan?: string | null
          upi_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_salaries_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_salaries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_salaries_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_targets: {
        Row: {
          business_id: string
          id: string
          metric: string
          month: string
          set_by: string | null
          staff_id: string
          target_paise: number
          updated_at: string
        }
        Insert: {
          business_id: string
          id?: string
          metric?: string
          month: string
          set_by?: string | null
          staff_id: string
          target_paise: number
          updated_at?: string
        }
        Update: {
          business_id?: string
          id?: string
          metric?: string
          month?: string
          set_by?: string | null
          staff_id?: string
          target_paise?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_targets_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_targets_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_targets_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sterilisation_cycles: {
        Row: {
          branch_id: string
          business_id: string
          created_at: string
          cycle_no: string
          expires_on: string
          id: string
          indicator_ok: boolean
          load_description: string
          method: string
          notes: string | null
          recorded_by: string
          sterilised_at: string
        }
        Insert: {
          branch_id: string
          business_id: string
          created_at?: string
          cycle_no: string
          expires_on: string
          id?: string
          indicator_ok: boolean
          load_description: string
          method: string
          notes?: string | null
          recorded_by: string
          sterilised_at?: string
        }
        Update: {
          branch_id?: string
          business_id?: string
          created_at?: string
          cycle_no?: string
          expires_on?: string
          id?: string
          indicator_ok?: boolean
          load_description?: string
          method?: string
          notes?: string | null
          recorded_by?: string
          sterilised_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sterilisation_cycles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "sterilisation_cycles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sterilisation_cycles_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sterilisation_cycles_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_adjustment_items: {
        Row: {
          adjustment_id: string
          batch_id: string
          counted_qty: number | null
          id: string
          product_id: string
          qty_delta: number
          reason: string | null
          system_qty: number
        }
        Insert: {
          adjustment_id: string
          batch_id: string
          counted_qty?: number | null
          id?: string
          product_id: string
          qty_delta: number
          reason?: string | null
          system_qty: number
        }
        Update: {
          adjustment_id?: string
          batch_id?: string
          counted_qty?: number | null
          id?: string
          product_id?: string
          qty_delta?: number
          reason?: string | null
          system_qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustment_items_adjustment_id_fkey"
            columns: ["adjustment_id"]
            isOneToOne: false
            referencedRelation: "stock_adjustments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustment_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustment_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_adjustments: {
        Row: {
          branch_id: string
          business_id: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          number: string
          reason: string | null
        }
        Insert: {
          branch_id: string
          business_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          number: string
          reason?: string | null
        }
        Update: {
          branch_id?: string
          business_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          number?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "stock_adjustments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_issues: {
        Row: {
          branch_id: string
          business_id: string
          created_at: string
          id: string
          issued_by: string
          issued_to: string | null
          items: Json
          note: string | null
          number: string
          request_id: string | null
          room_id: string | null
        }
        Insert: {
          branch_id: string
          business_id: string
          created_at?: string
          id?: string
          issued_by: string
          issued_to?: string | null
          items: Json
          note?: string | null
          number: string
          request_id?: string | null
          room_id?: string | null
        }
        Update: {
          branch_id?: string
          business_id?: string
          created_at?: string
          id?: string
          issued_by?: string
          issued_to?: string | null
          items?: Json
          note?: string | null
          number?: string
          request_id?: string | null
          room_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_issues_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "stock_issues_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_issues_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_issues_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_issues_issued_to_fkey"
            columns: ["issued_to"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_issues_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "stock_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_issues_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_ledger: {
        Row: {
          batch_id: string
          branch_id: string
          business_id: string
          created_at: string
          created_by: string | null
          id: string
          movement: string
          note: string | null
          product_id: string
          qty: number
          ref_id: string | null
          ref_table: string | null
          unit_cost_paise: number | null
        }
        Insert: {
          batch_id: string
          branch_id: string
          business_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          movement: string
          note?: string | null
          product_id: string
          qty: number
          ref_id?: string | null
          ref_table?: string | null
          unit_cost_paise?: number | null
        }
        Update: {
          batch_id?: string
          branch_id?: string
          business_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          movement?: string
          note?: string | null
          product_id?: string
          qty?: number
          ref_id?: string | null
          ref_table?: string | null
          unit_cost_paise?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_ledger_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "stock_ledger_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_ledger_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_requests: {
        Row: {
          branch_id: string
          business_id: string
          created_at: string
          handled_at: string | null
          handled_by: string | null
          handled_note: string | null
          id: string
          items: Json
          notes: string | null
          po_id: string | null
          requested_by: string
          status: string
        }
        Insert: {
          branch_id: string
          business_id: string
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          handled_note?: string | null
          id?: string
          items: Json
          notes?: string | null
          po_id?: string | null
          requested_by: string
          status?: string
        }
        Update: {
          branch_id?: string
          business_id?: string
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          handled_note?: string | null
          id?: string
          items?: Json
          notes?: string | null
          po_id?: string | null
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "stock_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfer_items: {
        Row: {
          id: string
          product_id: string
          qty: number
          transfer_id: string
        }
        Insert: {
          id?: string
          product_id: string
          qty: number
          transfer_id: string
        }
        Update: {
          id?: string
          product_id?: string
          qty?: number
          transfer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfer_lines: {
        Row: {
          batch_id: string
          dest_batch_id: string | null
          discrepancy_note: string | null
          id: string
          product_id: string
          qty_dispatched: number
          qty_received: number | null
          transfer_id: string
        }
        Insert: {
          batch_id: string
          dest_batch_id?: string | null
          discrepancy_note?: string | null
          id?: string
          product_id: string
          qty_dispatched: number
          qty_received?: number | null
          transfer_id: string
        }
        Update: {
          batch_id?: string
          dest_batch_id?: string | null
          discrepancy_note?: string | null
          id?: string
          product_id?: string
          qty_dispatched?: number
          qty_received?: number | null
          transfer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfer_lines_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_lines_dest_batch_id_fkey"
            columns: ["dest_batch_id"]
            isOneToOne: false
            referencedRelation: "product_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_lines_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfers: {
        Row: {
          business_id: string
          dispatched_at: string | null
          dispatched_by: string | null
          from_branch_id: string
          id: string
          notes: string | null
          number: string
          received_at: string | null
          received_by: string | null
          requested_at: string
          requested_by: string | null
          status: string
          to_branch_id: string
        }
        Insert: {
          business_id: string
          dispatched_at?: string | null
          dispatched_by?: string | null
          from_branch_id: string
          id?: string
          notes?: string | null
          number: string
          received_at?: string | null
          received_by?: string | null
          requested_at?: string
          requested_by?: string | null
          status?: string
          to_branch_id: string
        }
        Update: {
          business_id?: string
          dispatched_at?: string | null
          dispatched_by?: string | null
          from_branch_id?: string
          id?: string
          notes?: string | null
          number?: string
          received_at?: string | null
          received_by?: string | null
          requested_at?: string
          requested_by?: string | null
          status?: string
          to_branch_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_dispatched_by_fkey"
            columns: ["dispatched_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_from_branch_id_fkey"
            columns: ["from_branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "stock_transfers_from_branch_id_fkey"
            columns: ["from_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_to_branch_id_fkey"
            columns: ["to_branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "stock_transfers_to_branch_id_fkey"
            columns: ["to_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      training_records: {
        Row: {
          business_id: string
          competency: string
          created_at: string
          equipment_kind: string | null
          id: string
          kind: string
          notes: string | null
          recorded_by: string
          staff_id: string
          title: string
          trained_on: string
          trainer: string
          valid_until: string | null
        }
        Insert: {
          business_id: string
          competency?: string
          created_at?: string
          equipment_kind?: string | null
          id?: string
          kind: string
          notes?: string | null
          recorded_by: string
          staff_id: string
          title: string
          trained_on: string
          trainer: string
          valid_until?: string | null
        }
        Update: {
          business_id?: string
          competency?: string
          created_at?: string
          equipment_kind?: string | null
          id?: string
          kind?: string
          notes?: string | null
          recorded_by?: string
          staff_id?: string
          title?: string
          trained_on?: string
          trainer?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_records_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_records_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_records_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      treatment_plan_items: {
        Row: {
          body_part_ids: string[]
          description: string
          id: string
          kind: string
          notes: string | null
          params: Json
          plan_id: string
          price_paise: number
          ref_id: string | null
          sessions: number
          sort: number
        }
        Insert: {
          body_part_ids?: string[]
          description: string
          id?: string
          kind?: string
          notes?: string | null
          params?: Json
          plan_id: string
          price_paise?: number
          ref_id?: string | null
          sessions?: number
          sort: number
        }
        Update: {
          body_part_ids?: string[]
          description?: string
          id?: string
          kind?: string
          notes?: string | null
          params?: Json
          plan_id?: string
          price_paise?: number
          ref_id?: string | null
          sessions?: number
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "treatment_plan_items_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "treatment_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      treatment_plans: {
        Row: {
          base_diagram: string
          branch_id: string
          business_id: string
          consultation_id: string | null
          created_at: string
          created_by: string | null
          doctor_id: string | null
          id: string
          markup: Json
          notes: string | null
          patient_id: string
          photo_id: string | null
          status: string
          title: string
          total_paise: number
          updated_at: string
        }
        Insert: {
          base_diagram?: string
          branch_id: string
          business_id: string
          consultation_id?: string | null
          created_at?: string
          created_by?: string | null
          doctor_id?: string | null
          id?: string
          markup?: Json
          notes?: string | null
          patient_id: string
          photo_id?: string | null
          status?: string
          title?: string
          total_paise?: number
          updated_at?: string
        }
        Update: {
          base_diagram?: string
          branch_id?: string
          business_id?: string
          consultation_id?: string | null
          created_at?: string
          created_by?: string | null
          doctor_id?: string | null
          id?: string
          markup?: Json
          notes?: string | null
          patient_id?: string
          photo_id?: string | null
          status?: string
          title?: string
          total_paise?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "treatment_plans_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "treatment_plans_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_plans_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_plans_consultation_id_fkey"
            columns: ["consultation_id"]
            isOneToOne: false
            referencedRelation: "consultations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_plans_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_plans_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_plans_photo_id_fkey"
            columns: ["photo_id"]
            isOneToOne: false
            referencedRelation: "photos"
            referencedColumns: ["id"]
          },
        ]
      }
      treatment_records: {
        Row: {
          aftercare: string
          appointment_id: string | null
          body_part_ids: string[]
          branch_id: string
          business_id: string
          care_task_id: string | null
          created_at: string
          equipment_id: string | null
          follow_up_date: string | null
          id: string
          instrument_pack: string | null
          no_follow_up_reason: string | null
          no_products: boolean
          observations: string
          package_session_id: string | null
          parameters: Json
          patient_id: string
          performed_at: string
          performed_by: string
          performer_name: string
          performer_role: string
          procedure_name: string
          products: Json
          safety: Json
          service_id: string | null
        }
        Insert: {
          aftercare: string
          appointment_id?: string | null
          body_part_ids?: string[]
          branch_id: string
          business_id: string
          care_task_id?: string | null
          created_at?: string
          equipment_id?: string | null
          follow_up_date?: string | null
          id?: string
          instrument_pack?: string | null
          no_follow_up_reason?: string | null
          no_products?: boolean
          observations: string
          package_session_id?: string | null
          parameters?: Json
          patient_id: string
          performed_at?: string
          performed_by: string
          performer_name: string
          performer_role: string
          procedure_name: string
          products?: Json
          safety: Json
          service_id?: string | null
        }
        Update: {
          aftercare?: string
          appointment_id?: string | null
          body_part_ids?: string[]
          branch_id?: string
          business_id?: string
          care_task_id?: string | null
          created_at?: string
          equipment_id?: string | null
          follow_up_date?: string | null
          id?: string
          instrument_pack?: string | null
          no_follow_up_reason?: string | null
          no_products?: boolean
          observations?: string
          package_session_id?: string | null
          parameters?: Json
          patient_id?: string
          performed_at?: string
          performed_by?: string
          performer_name?: string
          performer_role?: string
          procedure_name?: string
          products?: Json
          safety?: Json
          service_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "treatment_records_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_records_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "unbilled_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_records_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "treatment_records_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_records_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_records_care_task_id_fkey"
            columns: ["care_task_id"]
            isOneToOne: false
            referencedRelation: "care_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_records_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_records_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment_due"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_records_package_session_id_fkey"
            columns: ["package_session_id"]
            isOneToOne: false
            referencedRelation: "package_instance_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_records_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_records_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "treatment_records_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          address: string | null
          business_id: string
          contact_person: string | null
          created_at: string
          email: string | null
          gstin: string | null
          id: string
          is_active: boolean
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          business_id: string
          contact_person?: string | null
          created_at?: string
          email?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          business_id?: string
          contact_person?: string | null
          created_at?: string
          email?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendors_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_transactions: {
        Row: {
          amount_paise: number
          balance_after: number
          created_at: string
          created_by: string | null
          id: string
          invoice_id: string | null
          kind: string
          patient_id: string
          payment_id: string | null
          remarks: string | null
        }
        Insert: {
          amount_paise: number
          balance_after: number
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id?: string | null
          kind: string
          patient_id: string
          payment_id?: string | null
          remarks?: string | null
        }
        Update: {
          amount_paise?: number
          balance_after?: number
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id?: string | null
          kind?: string
          patient_id?: string
          payment_id?: string | null
          remarks?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["patient_id"]
          },
          {
            foreignKeyName: "wallet_transactions_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      wallets: {
        Row: {
          balance_paise: number
          business_id: string
          patient_id: string
          updated_at: string
        }
        Insert: {
          balance_paise?: number
          business_id: string
          patient_id: string
          updated_at?: string
        }
        Update: {
          balance_paise?: number
          business_id?: string
          patient_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallets_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallets_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: true
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      working_hour_breaks: {
        Row: {
          branch_id: string
          created_at: string
          ends_at: string
          id: string
          label: string
          starts_at: string
          weekday: number
        }
        Insert: {
          branch_id: string
          created_at?: string
          ends_at: string
          id?: string
          label?: string
          starts_at: string
          weekday: number
        }
        Update: {
          branch_id?: string
          created_at?: string
          ends_at?: string
          id?: string
          label?: string
          starts_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "working_hour_breaks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "working_hour_breaks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      working_hours: {
        Row: {
          branch_id: string
          closes_at: string | null
          is_closed: boolean
          opens_at: string | null
          updated_at: string
          weekday: number
        }
        Insert: {
          branch_id: string
          closes_at?: string | null
          is_closed?: boolean
          opens_at?: string | null
          updated_at?: string
          weekday: number
        }
        Update: {
          branch_id?: string
          closes_at?: string | null
          is_closed?: boolean
          opens_at?: string | null
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "working_hours_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "working_hours_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      audit_schedule: {
        Row: {
          branch_id: string | null
          frequency: string | null
          kind: string | null
          last_done: string | null
          next_due: string | null
          responsible: string | null
          template_id: string | null
          title: string | null
        }
        Relationships: []
      }
      equipment_due: {
        Row: {
          branch_id: string | null
          calibration_due_on: string | null
          id: string | null
          kind: string | null
          name: string | null
          service_due_on: string | null
          status: string | null
        }
        Insert: {
          branch_id?: string | null
          calibration_due_on?: never
          id?: string | null
          kind?: string | null
          name?: string | null
          service_due_on?: never
          status?: string | null
        }
        Update: {
          branch_id?: string | null
          calibration_due_on?: never
          id?: string | null
          kind?: string | null
          name?: string | null
          service_due_on?: never
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "equipment_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "equipment_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_alerts: {
        Row: {
          branch_id: string | null
          business_id: string | null
          expired_qty: number | null
          expires_30d: string | null
          expiring_qty: number | null
          low: boolean | null
          name: string | null
          next_expiry: string | null
          on_hand: number | null
          product_id: string | null
          reorder_level: number | null
          unit: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_batches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "product_batches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_batches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_levels: {
        Row: {
          branch_id: string | null
          business_id: string | null
          expired_qty: number | null
          expiring_qty: number | null
          next_expiry: string | null
          on_hand: number | null
          product_id: string | null
          value_paise: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_batches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "product_batches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_batches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      unbilled_visits: {
        Row: {
          branch_id: string | null
          business_id: string | null
          id: string | null
          patient_id: string | null
          starts_at: string | null
          type: string | null
          visit_date: string | null
        }
        Insert: {
          branch_id?: string | null
          business_id?: string | null
          id?: string | null
          patient_id?: string | null
          starts_at?: string | null
          type?: string | null
          visit_date?: never
        }
        Update: {
          branch_id?: string | null
          business_id?: string | null
          id?: string | null
          patient_id?: string | null
          starts_at?: string | null
          type?: string | null
          visit_date?: never
        }
        Relationships: [
          {
            foreignKeyName: "appointments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "audit_schedule"
            referencedColumns: ["branch_id"]
          },
          {
            foreignKeyName: "appointments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      acknowledge_sop: {
        Args: { p_branch: string; p_document: string; p_signature: Json }
        Returns: undefined
      }
      activate_package: {
        Args: { p_invoice_item: string; p_sessions: Json; p_start: string }
        Returns: string
      }
      adjust_stock: {
        Args: {
          p_branch: string
          p_items: Json
          p_kind: string
          p_reason: string
        }
        Returns: string
      }
      adjust_wallet: {
        Args: {
          p_amount_paise: number
          p_kind: string
          p_patient: string
          p_remarks: string
        }
        Returns: number
      }
      advance_complaint: {
        Args: { p_complaint: string; p_step: string; p_text: string }
        Returns: undefined
      }
      apply_razorpay_link_payment: {
        Args: {
          p_amount_paise: number
          p_method: string
          p_rzp_link_id: string
          p_rzp_payment_id: string
        }
        Returns: string
      }
      approve_purchase_order: { Args: { p_po: string }; Returns: undefined }
      archive_consent_document: {
        Args: { p_document: string }
        Returns: undefined
      }
      book_appointment: {
        Args: {
          p_branch_id: string
          p_ends_at: string
          p_guest_name: string
          p_guest_phone: string
          p_notes: string
          p_patient_id: string
          p_room_id: string
          p_services: Json
          p_source: string
          p_staff_id: string
          p_starts_at: string
          p_status: string
          p_type: string
        }
        Returns: string
      }
      cancel_care_task: {
        Args: { p_reason: string; p_task: string }
        Returns: undefined
      }
      cancel_stock_transfer: {
        Args: { p_transfer: string }
        Returns: undefined
      }
      check_in: { Args: { p_branch: string }; Returns: string }
      check_out: { Args: { p_handover: string }; Returns: undefined }
      claim_email_batch: { Args: { p_limit?: number }; Returns: Json }
      close_day: { Args: { p_branch: string; p_day: string }; Returns: Json }
      close_emi_plan: {
        Args: { p_plan: string; p_reason: string; p_status: string }
        Returns: undefined
      }
      complete_audit: {
        Args: { p_audit: string; p_results: Json }
        Returns: undefined
      }
      complete_care_task: {
        Args: { p_report: Json; p_task: string }
        Returns: undefined
      }
      complete_package_session: {
        Args: { p_note: string; p_session: string }
        Returns: undefined
      }
      create_appointment_link: {
        Args: { p_appointment: string }
        Returns: string
      }
      create_care_task: { Args: { p: Json }; Returns: string }
      create_credit_note: {
        Args: { p_invoice: string; p_reason: string; p_split: Json }
        Returns: string
      }
      create_invoice: {
        Args: { p_header: Json; p_items: Json }
        Returns: string
      }
      create_payroll_run: {
        Args: { p_branch: string; p_pay_date: string; p_start: string }
        Returns: string
      }
      daily_branch_report: {
        Args: { p_branch: string; p_day: string }
        Returns: Json
      }
      day_close_figures: {
        Args: { p_branch: string; p_day: string }
        Returns: Json
      }
      decide_leave: {
        Args: { p_note: string; p_request: string; p_status: string }
        Returns: undefined
      }
      decide_shift_change: {
        Args: { p_request: string; p_status: string }
        Returns: undefined
      }
      delete_payroll_run: { Args: { p_run: string }; Returns: undefined }
      delete_products: { Args: { p_ids: string[] }; Returns: Json }
      dispatch_stock_transfer: {
        Args: {
          p_from: string
          p_lines: Json
          p_notes: string
          p_to: string
          p_transfer: string
        }
        Returns: string
      }
      erase_patient: {
        Args: { p_patient: string; p_reason: string; p_request: string }
        Returns: Json
      }
      finalize_payroll_run: { Args: { p_run: string }; Returns: undefined }
      handle_stock_request: {
        Args: {
          p_note: string
          p_po: string
          p_request: string
          p_status: string
        }
        Returns: undefined
      }
      issue_stock: {
        Args: {
          p_branch: string
          p_issued_to: string
          p_items: Json
          p_note: string
          p_request: string
          p_room: string
        }
        Returns: string
      }
      link_session_appointment: {
        Args: { p_appointment: string; p_session: string }
        Returns: undefined
      }
      link_shop_order_invoice: {
        Args: { p_invoice: string; p_order: string }
        Returns: undefined
      }
      mark_email_result: {
        Args: { p_id: string; p_status: string; p_table: string }
        Returns: undefined
      }
      mark_prescription_dispensed: {
        Args: { p_invoice: string; p_rx: string }
        Returns: undefined
      }
      mark_review_requested: {
        Args: { p_feedback: string }
        Returns: undefined
      }
      my_pending_sop: { Args: never; Returns: string }
      my_workday: { Args: { p_branch: string | null; p_operator: boolean }; Returns: Json }
      claim_submission: { Args: { p_key: string; p_scope: string; p_fingerprint: string }; Returns: Json }
      finish_submission: { Args: { p_key: string; p_result: Json }; Returns: undefined }
      release_submission: { Args: { p_key: string }; Returns: undefined }
      portal_treatment_journey: { Args: never; Returns: Json }
      patient_data_export: { Args: { p_patient: string }; Returns: Json }
      leave_balances: {
        Args: { p_on?: string }
        Returns: {
          entitled: number
          pending: number
          remaining: number
          staff_id: string
          taken: number
          year_end: string
          year_start: string
        }[]
      }
      patient_phone_conflicts: {
        Args: { p_phones: string[] }
        Returns: {
          branch_name: string | null
          code: string | null
          full_name: string | null
          patient_id: string | null
          phone: string
          visible: boolean
        }[]
      }
      restore_product: { Args: { p_id: string }; Returns: undefined }
      set_batch_expiry: { Args: { p_batch: string; p_expiry: string }; Returns: undefined }
      staff_busy_elsewhere: {
        Args: { p_branch: string; p_from: string; p_staff: string; p_to: string }
        Returns: { ends_at: string; starts_at: string }[]
      }
      pay_payslips: {
        Args: {
          p_method: string
          p_paid_on: string
          p_reference: string
          p_run: string
          p_slip: string
        }
        Returns: number
      }
      portal_cancel_order: { Args: { p_order: string }; Returns: undefined }
      portal_check_promo: { Args: { p_code: string }; Returns: Json }
      portal_my_record: { Args: never; Returns: Json }
      portal_open_payment_link: { Args: { p_invoice: string }; Returns: string }
      portal_place_order: {
        Args: {
          p_branch: string
          p_notes: string
          p_pay_mode: string
          p_promo: string
        }
        Returns: string
      }
      portal_profiles: { Args: never; Returns: Json }
      portal_register_payment_link: {
        Args: {
          p_amount_paise: number
          p_invoice: string
          p_reference_id: string
          p_rzp_link_id: string
          p_short_url: string
        }
        Returns: string
      }
      portal_request: {
        Args: { p_kind: string; p_text: string }
        Returns: string
      }
      portal_rx_header: { Args: { p_prescription: string }; Returns: Json }
      portal_switch_profile: { Args: { p_patient: string }; Returns: undefined }
      prepare_day_close: {
        Args: { p: Json; p_branch: string; p_day: string }
        Returns: undefined
      }
      publish_consent_document: {
        Args: { p_document: string }
        Returns: undefined
      }
      reassign_care_task: {
        Args: { p_role: string; p_staff: string; p_task: string }
        Returns: undefined
      }
      recalculate_commissions: {
        Args: { p_from: string; p_to: string }
        Returns: number
      }
      receive_stock: {
        Args: {
          p_branch: string
          p_items: Json
          p_notes: string
          p_po: string
          p_vendor: string
          p_vendor_invoice_date: string
          p_vendor_invoice_no: string
        }
        Returns: string
      }
      receive_stock_transfer: {
        Args: { p_lines: Json; p_transfer: string }
        Returns: undefined
      }
      receive_stock_verified: {
        Args: {
          p_branch: string
          p_items: Json
          p_notes: string
          p_po: string
          p_vendor: string
          p_vendor_invoice_date: string
          p_vendor_invoice_no: string
          p_verification: Json
        }
        Returns: string
      }
      record_commission_payout: {
        Args: {
          p_method: string
          p_notes: string
          p_reference: string
          p_staff: string
          p_to: string
        }
        Returns: string
      }
      record_equipment_check: {
        Args: { p_equipment: string; p_items: Json; p_note: string }
        Returns: string
      }
      record_payment: {
        Args: {
          p_branch: string
          p_invoice: string
          p_notes?: string
          p_patient: string
          p_received_at?: string
          p_splits: Json
        }
        Returns: string
      }
      record_payment_with_emi: {
        Args: {
          p_branch: string
          p_emi: Json
          p_invoice: string
          p_notes?: string
          p_patient: string
          p_splits: Json
        }
        Returns: string
      }
      record_session_completion: {
        Args: {
          p_body_parts: string[]
          p_note: string
          p_session: string
          p_signed_off: boolean
        }
        Returns: undefined
      }
      record_treatment: { Args: { p: Json }; Returns: string }
      register_complaint: { Args: { p: Json }; Returns: string }
      register_payment_link: {
        Args: {
          p_amount_paise: number
          p_branch: string
          p_invoice: string
          p_patient: string
          p_reference_id: string
          p_rzp_link_id: string
          p_short_url: string
        }
        Returns: string
      }
      report_equipment_event: {
        Args: {
          p_cost: number
          p_detail: string
          p_equipment: string
          p_kind: string
          p_on: string
          p_vendor: string
        }
        Returns: string
      }
      report_incident: { Args: { p: Json }; Returns: string }
      report_issue: {
        Args: {
          p_branch: string
          p_description: string
          p_equipment: string
          p_kind: string
          p_product: string
        }
        Returns: string
      }
      request_leave: {
        Args: { p_from: string; p_kind: string; p_reason: string; p_to: string }
        Returns: string
      }
      request_shift_change: {
        Args: {
          p_current: string
          p_date: string
          p_reason: string
          p_requested: string
          p_swap: string
        }
        Returns: string
      }
      request_stock: {
        Args: { p_branch: string; p_items: Json; p_notes: string }
        Returns: string
      }
      request_stock_transfer: {
        Args: { p_from: string; p_items: Json; p_notes: string; p_to: string }
        Returns: string
      }
      reschedule_package_sessions: {
        Args: { p_changes: Json; p_instance: string; p_reason: string }
        Returns: undefined
      }
      resolve_data_request: {
        Args: { p_note: string; p_request: string; p_status: string }
        Returns: undefined
      }
      resolve_issue: {
        Args: { p_issue: string; p_resolution: string; p_status: string }
        Returns: undefined
      }
      reverse_payment: {
        Args: { p_payment: string; p_reason: string }
        Returns: undefined
      }
      save_consumption_recipe: {
        Args: { p_items: Json; p_service: string }
        Returns: undefined
      }
      save_purchase_order: {
        Args: {
          p_branch: string
          p_expected: string
          p_items: Json
          p_notes: string
          p_po: string
          p_vendor: string
        }
        Returns: string
      }
      save_quotation: {
        Args: { p: Json; p_new_version: boolean; p_quotation: string }
        Returns: string
      }
      set_package_status: {
        Args: { p_instance: string; p_reason: string; p_status: string }
        Returns: undefined
      }
      bump_otp_attempt: { Args: { p_nonce: string }; Returns: number }
      set_patient_branch_share: {
        Args: { p_branch: string; p_patient: string; p_shared: boolean }
        Returns: undefined
      }
      set_purchase_order_status: {
        Args: { p_po: string; p_status: string }
        Returns: undefined
      }
      set_quotation_status: {
        Args: { p_invoice: string; p_quotation: string; p_status: string }
        Returns: undefined
      }
      set_shop_order_status: {
        Args: { p_order: string; p_reason: string; p_status: string }
        Returns: undefined
      }
      set_staff_salary: { Args: { p: Json; p_staff: string }; Returns: string }
      sign_off_checklist: {
        Args: { p_branch: string; p_kind: string }
        Returns: undefined
      }
      start_audit: {
        Args: { p_branch: string; p_template: string }
        Returns: string
      }
      start_care_task: { Args: { p_task: string }; Returns: undefined }
      start_session_signoff: {
        Args: {
          p_phone_masked: string
          p_session: string
          p_verification_id: string
        }
        Returns: undefined
      }
      start_staff_checklist: {
        Args: { p_kind: string; p_staff: string }
        Returns: string
      }
      tick_checklist_item: {
        Args: {
          p_branch: string
          p_done: boolean
          p_kind: string
          p_note: string
          p_template: string
        }
        Returns: undefined
      }
      tick_staff_checklist: {
        Args: { p_checklist: string; p_done: boolean; p_index: number }
        Returns: undefined
      }
      toggle_break: { Args: { p_batch: number }; Returns: string }
      update_emi_installment: {
        Args: {
          p_installment: string
          p_note: string
          p_paid_on: string
          p_reference: string
          p_status: string
        }
        Returns: undefined
      }
      update_incident: {
        Args: {
          p_incident: string
          p_step: string
          p_text: string
          p_text2: string
        }
        Returns: undefined
      }
      update_invoice: {
        Args: {
          p_header: Json
          p_invoice: string
          p_items: Json
          p_reason: string
        }
        Returns: string
      }
      update_observation: {
        Args: {
          p_action: string
          p_note: string
          p_observation: string
          p_responsible: string
          p_step: string
          p_target: string
        }
        Returns: undefined
      }
      update_payslip: { Args: { p: Json; p_slip: string }; Returns: undefined }
      verify_email_dispatch_token: {
        Args: { p_token: string }
        Returns: boolean
      }
      void_invoice: {
        Args: { p_invoice: string; p_reason: string }
        Returns: undefined
      }
      waive_billing: {
        Args: { p_appointment: string; p_reason: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
