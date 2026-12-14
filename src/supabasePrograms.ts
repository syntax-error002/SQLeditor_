import { getSupabase } from './supabase';
import type { SavedProgram } from './storage';

// Declare global window property for tracking error logging
declare global {
  interface Window {
    tableErrorLogged?: boolean;
    otherSupabaseErrorLogged?: boolean;
    supabaseTableAlertShown?: boolean;
    otherSupabaseErrorAlertShown?: boolean;
  }
}

// Define the Supabase table name for user programs
const PROGRAMS_TABLE = 'user_programs';

// Type for program data in Supabase
export type SupabaseProgram = {
  id: string;
  user_id: string;
  name: string;
  sql: string;
  created_at: string;
  updated_at: string;
};

// Convert Supabase program to local SavedProgram format
export function toSavedProgram(program: SupabaseProgram): SavedProgram {
  return {
    id: program.id,
    name: program.name,
    sql: program.sql,
    updatedAt: new Date(program.updated_at).getTime(),
  };
}

// Fetch all programs for the current user
export async function fetchUserPrograms(): Promise<SavedProgram[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  try {
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) {
      return [];
    }

    // Check if the table exists by making a small query
    const { error: tableCheckError } = await supabase
      .from(PROGRAMS_TABLE)
      .select('id')
      .limit(1);

    // If table doesn't exist, return empty array instead of throwing error
    if (tableCheckError && tableCheckError.code === '42P01') { // PostgreSQL code for undefined_table
      // Only log the error once per session using a flag
      if (!window.tableErrorLogged) {
        console.error(`Table ${PROGRAMS_TABLE} does not exist:`, tableCheckError);
        window.tableErrorLogged = true;
      }
      return [];
    }

    const { data, error } = await supabase
      .from(PROGRAMS_TABLE)
      .select('*')
      .eq('user_id', session.session.user.id)
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Error fetching programs:', error);
      return [];
    }

    return data ? (data as SupabaseProgram[]).map(toSavedProgram) : [];
  } catch (error) {
    console.error('Unexpected error fetching programs:', error);
    return [];
  }
}

// Get a specific program by ID
export async function fetchProgramById(id: string): Promise<SavedProgram | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  try {
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) {
      return null;
    }

    // Check if the table exists by making a small query
    const { error: tableCheckError } = await supabase
      .from(PROGRAMS_TABLE)
      .select('id')
      .limit(1);

    // If table doesn't exist, show a user-friendly error and return null
    if (tableCheckError) {
      // Check for table not found error (42P01) or other common errors
      if (tableCheckError.code === '42P01' || tableCheckError.message?.includes('does not exist')) {
        // Only log the error once per session
        if (!window.tableErrorLogged) {
          console.error(`Table ${PROGRAMS_TABLE} does not exist:`, tableCheckError);
          window.tableErrorLogged = true;
        }
        // We don't show an alert here since fetchProgramById is often called silently
      } else {
        // Only log non-table errors once
        if (!window.otherSupabaseErrorLogged) {
          console.error(`Error accessing Supabase table:`, tableCheckError);
          window.otherSupabaseErrorLogged = true;
        }
      }
      return null;
    }

    const { data, error } = await supabase
      .from(PROGRAMS_TABLE)
      .select('*')
      .eq('id', id)
      .eq('user_id', session.session.user.id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') { // No rows returned
        return null;
      }
      console.error('Error fetching program:', error);
      return null;
    }

    return data ? toSavedProgram(data as SupabaseProgram) : null;
  } catch (error) {
    console.error('Unexpected error fetching program:', error);
    return null;
  }
}

// Create a new program or update an existing one
export async function saveUserProgram(program: Omit<SavedProgram, 'id' | 'updatedAt'> & { id?: string }): Promise<SavedProgram | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  try {
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) {
      console.error('User not authenticated');
      return null;
    }

    // Check if the table exists by making a small query
    const { error: tableCheckError } = await supabase
      .from(PROGRAMS_TABLE)
      .select('id')
      .limit(1);

    // If table doesn't exist, show a user-friendly error and return null
if (tableCheckError) {
  // Check for table not found error (42P01) or other common errors
  if (tableCheckError.code === '42P01' || tableCheckError.message?.includes('does not exist')) {
    // Only log the error once per session
    if (!window.tableErrorLogged) {
      console.error(`Table ${PROGRAMS_TABLE} does not exist. Please create it in the Supabase dashboard:`, tableCheckError);
      console.error(`SQL to create table: CREATE TABLE ${PROGRAMS_TABLE} (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES auth.users(id), name TEXT NOT NULL, sql TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());`);
      window.tableErrorLogged = true;
    }
    
    // Only show alert if user is authenticated and alert hasn't been shown yet
    if (session.session && !window.supabaseTableAlertShown) {
      console.warn(`The Supabase table '${PROGRAMS_TABLE}' does not exist. Programs will be saved locally until the table is created.\n\nPlease see the SUPABASE_SETUP.md file for instructions on how to create the table.`);
      window.supabaseTableAlertShown = true;
    }
  } else {
    // Only log non-table errors once
    if (!window.otherSupabaseErrorLogged) {
      console.error(`Error accessing Supabase table:`, tableCheckError);
      window.otherSupabaseErrorLogged = true;
    }
    
    // Only show alert for authenticated users and for non-table-existence errors
    // and only once per session
    if (session.session && !window.otherSupabaseErrorAlertShown) {
      console.warn(`Error connecting to Supabase: ${tableCheckError.message || 'Unknown error'}. Programs will be saved locally.`);
      window.otherSupabaseErrorAlertShown = true;
    }
  }
  return null;
}

    const userId = session.session.user.id;
    const now = new Date().toISOString();

    if (program.id) {
      // Update existing program
      const { data, error } = await supabase
        .from(PROGRAMS_TABLE)
        .update({
          name: program.name,
          sql: program.sql,
          updated_at: now,
        })
        .eq('id', program.id)
        .eq('user_id', userId)
        .select()
        .single();

      if (error) {
        console.error('Error updating program:', error);
        return null;
      }

      return data ? toSavedProgram(data as SupabaseProgram) : null;
    } else {
      // Create new program
      const { data, error } = await supabase
        .from(PROGRAMS_TABLE)
        .insert({
          user_id: userId,
          name: program.name,
          sql: program.sql,
          created_at: now,
          updated_at: now,
        })
        .select()
        .single();

      if (error) {
        console.error('Error creating program:', error);
        return null;
      }

      return data ? toSavedProgram(data as SupabaseProgram) : null;
    }
  } catch (error) {
    console.error('Unexpected error saving program:', error);
    return null;
  }
}

// Delete a program
export async function deleteUserProgram(id: string): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  try {
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) {
      console.error('User not authenticated');
      return false;
    }

    // Check if the table exists by making a small query
    const { error: tableCheckError } = await supabase
      .from(PROGRAMS_TABLE)
      .select('id')
      .limit(1);

    // If table doesn't exist, show a user-friendly error and return false
    if (tableCheckError) {
      // Check for table not found error (42P01) or other common errors
      if (tableCheckError.code === '42P01' || tableCheckError.message?.includes('does not exist')) {
        // Only log the error once per session
        if (!window.tableErrorLogged) {
          console.error(`Table ${PROGRAMS_TABLE} does not exist:`, tableCheckError);
          window.tableErrorLogged = true;
        }
        // We don't show an alert here since we'll fall back to local storage
      } else {
        // Only log non-table errors once
        if (!window.otherSupabaseErrorLogged) {
          console.error(`Error accessing Supabase table:`, tableCheckError);
          window.otherSupabaseErrorLogged = true;
        }
      }
      return false;
    }

    const { error } = await supabase
      .from(PROGRAMS_TABLE)
      .delete()
      .eq('id', id)
      .eq('user_id', session.session.user.id);

    if (error) {
      console.error('Error deleting program:', error);
      return false;
    }

    return true;
  } catch (error) {
    console.error('Unexpected error deleting program:', error);
    return false;
  }
}