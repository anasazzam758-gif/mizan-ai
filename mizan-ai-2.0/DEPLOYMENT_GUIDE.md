# Deployment Guide (Vercel + Neon + Google OAuth)

1. Extract `mizan-ai-2.0.zip` and copy your `.env.local` into the folder.
2. Run locally:
   ```bash
   npm install
   npm run db:init
   npm run test
   npm run build
   ```
3. Push to GitHub (`git add . && git commit -m "feat: Mizan AI 2.0" && git push`).
4. In **Vercel** -> Settings -> Environment Variables, add `DATABASE_URL`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (no quotes).
5. In **Google Cloud Console** -> Clients -> Authorized redirect URIs, ensure:
   `https://<your-vercel-domain>/api/auth/google/callback` is saved.
6. Redeploy on Vercel and verify live chat + Google Sign-In.
