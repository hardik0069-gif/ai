# CheatShield AI

Enterprise-grade, zero-cost AI proctoring and interview integrity platform built with **Next.js 15 (App Router, TypeScript)**, **Tailwind CSS + Shadcn UI + React Bits**, **Framer Motion**, and **Supabase Free Tier**.

## Architecture (3 Role-Based Dashboards)
- **Candidate Dashboard (`/exam/[id]`)** — Shared email alias + 6-digit numeric PIN auth, pre-flight hardware diagnostics & baseline selfie, and isolated private exam viewport with client-side Edge AI monitoring.
- **Proctor / Recruiter Dashboard (`/proctor/monitor/[examId]`)** — Multi-card live video monitoring grid (`1x1`, `2x2`, `3x3`), real-time WebSocket alert feed, candidate integrity audit player, and 2-stage approval gate.
- **Owner / Super Admin Dashboard (`/admin/analytics`)** — Global telemetry metrics, Batch Credential PIN Engine, and 20-feature analytics suite.

## Phase 1 Setup
1. Copy environment template:
   ```bash
   cp .env.local.example .env.local
   ```
2. Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and generate `PIN_PEPPER`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Run `supabase/migrations/001_phase1_schema.sql` in your Supabase SQL Editor.
4. Enable **Anonymous sign-ins** in Supabase Authentication settings (used for PIN-authenticated candidate sessions).
5. Start development server:
   ```bash
   npm run dev
   ```
