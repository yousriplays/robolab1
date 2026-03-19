import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { User } from "@supabase/supabase-js";

interface AdminRoleState {
  user: User | null;
  isAdmin: boolean;
  loading: boolean;
  error: string | null;
}

export function useAdminRole(): AdminRoleState {
  // In local mode, we bypass Supabase auth and grant admin access automatically
  return {
    user: { id: 'local-admin', email: 'admin@local.test', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: new Date().toISOString() } as User,
    isAdmin: true,
    loading: false,
    error: null,
  };
}
