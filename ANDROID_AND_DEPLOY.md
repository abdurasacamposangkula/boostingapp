# PROBOOSTPH — Deployment & Android APK Guide

This repository hosts both the **PROBOOSTPH web dashboard + Express/PostgreSQL backend** and the **Capacitor Android APK build pipeline**.

## 1. Environment Variables
Set these on your backend server host:
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` (automatically configured on Cloud SQL)
- `ADMIN_EMAIL` (optional email promoted to `admin` role on sign-in)
- `UPSTREAM_PROVIDER_KEY` (optional key referenced by upstream SMM provider configs)

## 2. Database Schema
Push the PostgreSQL Drizzle schema with:
```bash
npm run db:push
```

## 3. Web Deployment
- Run `npm run build` to build the React + TypeScript frontend into `dist/`.
- Start the full-stack server with `npm start` (`tsx server.ts`), serving both `/api/*` and the built SPA on port `3000`.
- For split static hosting (Vercel via `vercel.json`), set `VITE_API_BASE_URL` to your deployed backend URL.

## 4. Android APK (Capacitor + GitHub Actions)
1. Push this repository to GitHub.
2. In GitHub **Settings → Secrets and variables → Actions**, add:
   - `VITE_API_BASE_URL` = your live HTTPS backend URL (e.g., `https://api.proboostph.shop`).
3. Run the **Build PROBOOSTPH Android APK** workflow from the **Actions** tab (or push to `main`).
4. Download the compiled `proboostph-debug-apk` artifact and install it on your Android device.

Both the website and Android APK connect directly to the exact same PostgreSQL backend, authentication system, wallet ledger, and `/api/v2` reseller endpoint.
