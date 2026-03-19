# Performance Optimization - Next Steps

## Required Actions

### 1. Apply Database Migrations

Run the following migrations to add performance indexes and RPC functions:

```bash
# Navigate to your project directory
cd "c:\Users\raisy\Desktop\circuit-champ-hub-main - Copy - Copy - Copy - Copy"

# Apply the migrations (if using Supabase CLI)
supabase db push

# OR if using direct SQL execution, run these files in order:
# 1. supabase/migrations/20260205200000_add_performance_indexes.sql
# 2. supabase/migrations/20260205200100_add_rpc_functions.sql
```

### 2. Regenerate TypeScript Types

After applying migrations, regenerate Supabase types to fix TypeScript errors:

```bash
# Generate types from your Supabase database
npx supabase gen types typescript --project-id YOUR_PROJECT_ID > src/integrations/supabase/types.ts

# OR if using local development
npx supabase gen types typescript --local > src/integrations/supabase/types.ts
```

### 3. Test the Optimizations

Once migrations are applied and types regenerated:

1. **Start the development server**
   ```bash
   npm run dev
   ```

2. **Test bracket operations** (should be much faster now):
   - Generate a 16-team bracket → should complete in under 2 seconds
   - Update match results → should update in under 500ms
   - Delete matches → should complete in under 1 second

3. **Verify realtime updates** work correctly after the selective invalidation changes

## What Changed

### Database Layer (Major Performance Gains)
- ✅ **Added performance indexes** on commonly queried columns (category_id, division_id, round_number)
- ✅ **Created atomic RPC function** `update_match_result_atomic` that replaces 6+ sequential queries with 1 transaction
- ✅ **Optimized bulk operations** for faster bracket generation

### React Query Layer
- ✅ **Increased staleTime** from 10s to 30s for better caching
- ✅ **Selective query invalidation** - only invalidates specific category/division instead of all data
- ✅ **Disabled refetchOnWindowFocus** to prevent unnecessary refetches

### Component Layer
- ✅ **Consolidated 40+ invalidateQueries calls** into a single helper function
- ✅ **Added category/division aware invalidation** to only refetch relevant data

## Expected Performance Improvements

- **Bracket Generation**: 5-10+ seconds → **under 2 seconds** (70-80% faster)
- **Match Updates**: 2-3 seconds → **under 500ms** (75-85% faster)
- **Database Requests**: Reduced by **70-80%** overall
- **UI Responsiveness**: Immediate optimistic updates (perceived as instant)

## TypeScript Errors (Expected)

The current TypeScript errors are expected because:
1. The new RPC function `update_match_result_atomic` isn't in the generated types yet
2. The `brackets` and `bracket_drafts` tables aren't in the current type definitions

These will be resolved once you regenerate the types after applying migrations.
