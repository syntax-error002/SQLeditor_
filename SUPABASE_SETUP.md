# Optional: cloud sync with Supabase

SQLeditor_ works fully without this. Set it up only if you want people to sign in and sync their saved queries across devices.

## 1. Add your keys

```bash
cp .env.example .env
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your Supabase project's API settings, then restart `npm run dev`. A **Sign in to sync** button appears in the toolbar. `.env` is git-ignored, so your keys stay out of the repo.

## 2. Create the user programs table

Cloud sync needs a `user_programs` table in your Supabase project. Follow these steps to create it:

1. Log in to your Supabase dashboard at https://app.supabase.com
2. Select your project
3. Go to the SQL Editor
4. Create a new query
5. Copy and paste the contents of the `create_user_programs_table.sql` file (also included below)
6. Run the query

```sql
-- Create the user_programs table
CREATE TABLE IF NOT EXISTS user_programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sql TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS user_programs_user_id_idx ON user_programs(user_id);

-- Set up Row Level Security (RLS)
ALTER TABLE user_programs ENABLE ROW LEVEL SECURITY;

-- Create policies
-- Policy to allow users to select only their own programs
CREATE POLICY "Users can view their own programs" 
  ON user_programs 
  FOR SELECT 
  USING (auth.uid() = user_id);

-- Policy to allow users to insert their own programs
CREATE POLICY "Users can insert their own programs" 
  ON user_programs 
  FOR INSERT 
  WITH CHECK (auth.uid() = user_id);

-- Policy to allow users to update only their own programs
CREATE POLICY "Users can update their own programs" 
  ON user_programs 
  FOR UPDATE 
  USING (auth.uid() = user_id);

-- Policy to allow users to delete only their own programs
CREATE POLICY "Users can delete their own programs" 
  ON user_programs 
  FOR DELETE 
  USING (auth.uid() = user_id);
```

## Troubleshooting

If you encounter errors about the table not existing:

1. Verify that you've run the SQL script above in your Supabase project
2. Check that your `.env` file contains the correct Supabase URL and anon key
3. Ensure that your Supabase project is on the same region as your application

Until the table is created, the application will fall back to using local storage for saving programs.