# CheatShield AI

CheatShield AI is a Next.js 15 and Supabase proctoring platform. Current routes are `/` (role-aware workspace), `/staff/login`, `/recruiter/dashboard`, `/admin/analytics`, `/proctor/dashboard`, `/proctor/monitor/[examId]`, and `/exam/[id]`.

## Set up Supabase

1. In a new project, run [`supabase/migrations/001_phase1_schema.sql`](supabase/migrations/001_phase1_schema.sql) once in **SQL Editor → New query**.
2. If you already ran migration 001, run [`supabase/migrations/002_exact_result_release.sql`](supabase/migrations/002_exact_result_release.sql) as a separate query. It keeps approval from extending the original 24-hour result deadline.
3. Run [`supabase/migrations/003_realtime_video_signals.sql`](supabase/migrations/003_realtime_video_signals.sql) to add private WebRTC signaling.
4. Run [`supabase/migrations/004_owner_analytics.sql`](supabase/migrations/004_owner_analytics.sql) to enable owner-only storage usage aggregation.
5. Run [`supabase/migrations/005_exam_proctor_assignments.sql`](supabase/migrations/005_exam_proctor_assignments.sql) to enable exam-scoped proctor access and permissions.
6. Run [`supabase/migrations/006_staff_access_audit.sql`](supabase/migrations/006_staff_access_audit.sql) to store owner-visible staff invitation and role-change history.
7. Fill `.env.local` with the Project URL, anon/publishable key, and server-only secret/service-role key. Set `OWNER_SETUP_EMAIL` to the email you will use for the first owner account. Set `SUPABASE_STORAGE_QUOTA_BYTES` to the storage capacity shown for your current Supabase plan to enable the owner dashboard’s capacity percentage. The `PIN_PEPPER` has been generated locally; do not rotate it after issuing PINs because existing hashes depend on it.
8. In **Authentication → Providers**, enable email/password for staff and **Anonymous sign-ins** for candidates. In the Auth URL configuration, allow your local and deployed `/auth/callback` URLs so password recovery and staff invitation links can return to the app.
9. Open `/staff/login` and select **Set up workspace** to create the first owner with the exact `OWNER_SETUP_EMAIL` address. If Supabase email confirmation is on, confirm the email and sign in again to complete setup. This first-owner option closes after an owner account exists. The owner dashboard can invite additional recruiters and proctors by email or assign roles to existing accounts.
10. Run `npm.cmd run dev`, sign in at `/staff/login`, create an assessment, publish it, generate candidate credentials, then assign existing proctor accounts to each exam. Give each candidate the exam link, candidate ID, shared email, and one-time PIN.

Keep `.env.local` private. Never use the service-role secret in client code.

## Implemented

- Staff email/password sign-in and role checks.
- First-owner setup restricted by `OWNER_SETUP_EMAIL`, staff password recovery, owner-sent recruiter/proctor invitations, staff role changes and access removal, and a 30-event owner audit feed for staff access actions.
- Exam creation with private answer keys, publish/close controls, and batch candidate PIN generation. PINs are hashed and shown once.
- Candidate PIN exchange, one-time candidate session binding, camera/microphone permission, consented compressed baseline capture, question loading, private answer persistence, countdown, and submit RPC.
- Browser-side MediaPipe face count, iris-position gaze estimates, transformation-matrix head-pose angles, 1.8-second off-screen dwell detection, Web Audio level-based speech activity heuristic, tab visibility signals, compressed violation snapshots, and telemetry writes.
- Browser-side YOLOv11n ONNX cellphone detection in a Web Worker. The model is downloaded from the configured public model URL on first use and inference runs locally in the candidate browser.
- Proctor Supabase Realtime alert feed, signed private evidence links, recruiter result approval, and a shared client-side face tracker that draws live face boxes and iris-direction vectors on each feed canvas.
- Role-scoped monitoring overview that lists the owner’s, recruiter’s, or proctor’s accessible exams with active candidate counts and direct links to each monitor.
- Peer-to-peer WebRTC candidate video with Supabase Realtime signaling. Direct connections use STUN only, so restrictive networks may prevent a connection.
- Owner analytics suite with 20 live measures, session/violation/latency charts, recent activity, and private object-storage usage.
- Owner headline analytics loaded from Supabase.
- Spring-animated session cards and slide-in live alerts, with pulsing scan frames around connected camera feeds and reduced-motion support.

## Still to complete before production

- Gaze and head-pose estimates depend on camera position and lighting and should be reviewed as evidence, not treated as proof. Microphone monitoring measures sustained audio level as a voice-activity heuristic; it does not transcribe or classify speech.
- Storage usage is read from Supabase object metadata. Configure the server-only `SUPABASE_STORAGE_QUOTA_BYTES` value to match your current plan so the dashboard can calculate used percentage and remaining capacity.
- CDN access is needed at runtime for MediaPipe WASM/model assets.
- The YOLOv11 ONNX model is fetched from Hugging Face at runtime. Set `NEXT_PUBLIC_YOLO11_MODEL_URL` to a compatible YOLO11 ONNX export if you host or use a different model. The configured mirror may have separate licensing terms; review the model’s license and suitability before production use.

Run `npm.cmd run typecheck` and `npm.cmd run lint` to check the app.

## Deploy to Vercel

1. Push the repository to GitHub and import it into Vercel as a Next.js project.
2. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PIN_PEPPER`, and `OWNER_SETUP_EMAIL` in the Vercel project’s environment variables for each deployment environment you use. Optionally add `NEXT_PUBLIC_YOLO11_MODEL_URL` to override the default model URL and `SUPABASE_STORAGE_QUOTA_BYTES` to configure storage capacity reporting. Keep the service-role key, PIN pepper, owner setup email, and quota setting server-only.
3. Confirm migrations 001 through 006 have been run against the Supabase project. Enable email/password and anonymous auth providers, then allowlist the deployment’s `/auth/callback` URL in Supabase Auth settings.
4. Deploy with the default Next.js build command. Check `/api/health`; it returns only generic configuration/database status and never includes credentials.
5. Test staff login, candidate PIN login, baseline capture, exam submission, assigned proctor access, and result release in a non-production exam before inviting candidates.

Use the same `PIN_PEPPER` across deployments after credentials have been issued. Changing it invalidates existing candidate PIN hashes.
