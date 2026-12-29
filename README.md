# Tranquilo

**Department Event Management, Shareable Registration Links, QR Code Tickets & Live Check-In.**

Built with **Next.js (App Router, TypeScript, Tailwind CSS)**, **Firebase (Auth & Firestore)**, and ready for **Vercel** hosting.

---

## Features

- **Host Department Events**: Executives can create, edit, and delete events with dates, times, venues, capacity, categories, and color themes.
- **Shareable Registration Links**: Every event gets a public URL (`/e/[slug]`) anyone can open to register.
- **Confirmation Email + QR Code Ticket**: Registration generates a unique ticket code (`TRQ-XXXX-XXXX`) and QR code pass via `/api/send-ticket` (supports **Resend** or **SMTP / Gmail**). Attendees can also download or print their QR ticket directly.
- **QR Code Check-In Scanner**: Executives and assigned **Volunteers** scan QR tickets with their device camera (or enter ticket codes manually) at `/checkin` with instant status feedback (*Checked In*, *Already Checked In*, *Wrong Event*, or *Invalid Ticket*).
- **Volunteer Access Control**: Executives can add or remove volunteer emails per event from the Event Management page (`/dashboard/events/[id]`).
- **Account & Ticket Hub**: Users can sign in with Email/Password or Google Sign-In to browse events and view their registered QR passes at `/tickets`.
- **Attendance Roster & CSV Export**: Track live registration counts, turnout percentages, manual check-ins, and export attendee lists to CSV.
- **Preview Mode Fallback**: Runs cleanly with local sample data until you add your Firebase `.env.local` keys.

---

## 1. Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

---

## 2. Connect Your Firebase Project (No Billing Needed)

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a new project (Spark free plan — no billing required).
2. Enable **Authentication**:
   - Turn on **Email/Password**.
   - Turn on **Google** sign-in (add your Vercel domain under *Authorized domains* after deploying).
3. Enable **Cloud Firestore** (start in production mode).
4. Deploy the included security rules and indexes:
   ```bash
   npx firebase-tools login
   npx firebase-tools use --add   # select your new project
   npx firebase-tools deploy --only firestore:rules,firestore:indexes
   ```
   *(Or copy the contents of `firestore.rules` directly into Firebase Console → Firestore → Rules.)*
5. Register a **Web App** in Firebase Project Settings, copy the config values, and paste them into `.env.local` (and Vercel Environment Variables):
   - `NEXT_PUBLIC_FIREBASE_API_KEY`
   - `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
   - `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
   - `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
   - `NEXT_PUBLIC_FIREBASE_APP_ID`

---

## 3. Enable Confirmation Email Delivery

Choose **one** option in `.env.local` / Vercel Environment Variables:

### Option A: Resend (Recommended for Vercel)
```env
RESEND_API_KEY=re_xxxxxxxxx
EMAIL_FROM=Tranquilo Events <onboarding@resend.dev>
```

### Option B: SMTP (e.g. Gmail App Password)
```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
EMAIL_FROM=Tranquilo Events <your-email@gmail.com>
```

If neither is configured yet, registration still works smoothly — the QR ticket is shown immediately with download & print buttons.

---

## 4. Deploy to Vercel

1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com/new).
3. Add all variables from `.env.example` in **Project Settings → Environment Variables** (set `NEXT_PUBLIC_APP_URL` to your `https://<your-app>.vercel.app` URL).
4. Deploy!
5. Add your Vercel domain to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works in production.
