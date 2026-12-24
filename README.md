# CheatShield AI

CheatShield AI is a Next.js 15 and Supabase proctoring platform starter. Current routes are `/` (workspace), `/staff/login`, `/admin/analytics`, `/proctor/monitor/[examId]`, and `/exam/[id]`.

## Set up Supabase

1. In a new project, run [`supabase/migrations/001_phase1_schema.sql`](supabase/migrations/001_phase1_schema.sql) once in **SQL Editor → New query**.
2. If you already ran migration 001, run [`supabase/migrations/002_exact_result_release.sql`](supabase/migrations/002_exact_result_release.sql) as a separate query. It keeps approval from extending the original 24-hour result deadline.
3. Fill `.env.local` with the Project URL, anon/publishable key, and server-only secret/service-role key. The `PIN_PEPPER` has already been generated locally; don’t rotate it after issuing PINs because existing hashes depend on it.
4. In **Authentication → Providers**, enable email/password for staff and **Anonymous sign-ins** for candidates.
5. Create a staff user in Supabase Auth. Promote the first owner in SQL Editor with `update public.users set role = 'owner' where email = 'you@example.com';`.
6. Run `npm.cmd run dev`, sign in at `/staff/login`, create an assessment, publish it, and generate candidate credentials. Give each candidate the exam link, candidate ID, shared email, and one-time PIN.

Keep `.env.local` private. Never use the service-role secret in client code.

## Implemented

- Staff email/password sign-in and role checks.
- Exam creation with private answer keys, publish/close controls, and batch candidate PIN generation. PINs are hashed and shown once.
- Candidate PIN exchange, one-time candidate session binding, camera/microphone permission, consented compressed baseline capture, question loading, private answer persistence, countdown, and submit RPC.
- Browser-side MediaPipe face count/head-position signals, Web Audio level-based speech activity heuristic, tab visibility signals, compressed violation snapshots, and telemetry writes.
- Proctor Supabase Realtime alert feed, signed private evidence links, and recruiter result approval.
- Owner headline analytics loaded from Supabase.

## Still to complete before production

- The proctor video cards still use demo content; peer-to-peer live video streaming and signaling aren’t implemented.
- Device detection (YOLO), robust gaze/pose analysis, and a real speech classifier aren’t implemented. Browser signals can be wrong and need human review.
- The rest of the 20 analytics views, actual Supabase storage quota metrics, richer multi-question exam editor, role provisioning UI, and polished candidate result-release countdown remain.
- CDN access is needed at runtime for MediaPipe WASM/model assets.

Run `npm.cmd run typecheck` and `npm.cmd run lint` to check the app.
