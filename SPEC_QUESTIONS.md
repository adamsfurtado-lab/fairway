# SPEC_QUESTIONS — Unresolved questions for the product owner

## M12 / Files

### trip-files storage bucket
The `trip-files` Supabase Storage bucket needs to be created manually in the
Supabase dashboard (Storage → New bucket).

Settings:
- Name: `trip-files`
- Public: **No** (private — signed URLs used for download)
- File size limit: suggest 50 MB per file

The upload API route (`/api/files/upload`) uses the service-role key
(`SUPABASE_SERVICE_ROLE_KEY`) to write directly to this bucket, bypassing RLS.
All reads are done through signed URLs generated server-side — files are never
exposed via a public URL.
