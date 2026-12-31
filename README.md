# Study Room

A study website for YouTube lectures with courses, study tracking and student accounts. It works on phones and computers and can be installed like an app.

## Features

**Students**
- Sign up with a full name, username and passcode; switch between several accounts on one device
- Enroll in courses, filtered by category
- Add your own YouTube videos and playlists after the admin approves access
- Resume lectures, previous/next, 10-second skip, speed, zoom and auto-play next
- Profile photo (add, change or remove)
- Leaderboard (today, 7 days, 30 days, all time): 1 point per minute studied; logged-in users see each other's first name, photo and study time
- Time spent: today, 7 days, 30 days, all time and date-wise history; CSV download of own data
- Study time, day streak, XP level, daily goal and weekly chart
- 25/5 focus timer
- Light and dark themes
- Change passcode (the old passcode is required)

**Plans** (the admin activates them after checking the UPI payment; 30 days each)

| | Free | Plus ₹49 | Pro ₹99 |
| --- | --- | --- | --- |
| AI questions a day | 5 (admin can change) | 20 | 50 |
| Own playlists | After admin approval | Yes | Yes |
| PDF report and certificates | No | No | Yes |

Admins always have Pro.

**Ask AI**
- Study reward: 2 extra questions per full hour studied that day, up to 10
- Grace: extra questions the admin gives a user, used after the daily ones
- The admin can set a custom daily limit for one user
- Needs `GEMINI_API_KEY` in Vercel; `GEMINI_MODEL` is optional

**Admin** (Dashboard, Users, Playlists, Courses, App)
- Time spent per student: today, 7 days, 30 days, all time, and inactive students
- Reset, block, remove, make admin, plans, AI limit and grace
- Playlist requests, access and user-added playlists
- Courses and categories: add, edit, reorder, hide, delete
- Announcement, Free AI limit, payment info, CSV report and activity log

**Sign in and reset**
- Sign up needs 2 security questions; correct answers reset the password without the admin
- 5 wrong tries lock the reset for 1 hour
- If the answers are forgotten, the user sends a request; the admin confirms the person, approves it and passes on a temporary password
- Users can change their name in Settings; the admin can change anyone's name

**Telegram bot** (contact admin and premium orders)
1. In Telegram open **@BotFather**, send `/newbot` and copy the token.
2. In Vercel add `TELEGRAM_BOT_TOKEN` and redeploy.
3. In the app open the admin **Settings** tab and tap **Connect Telegram**.
4. Send `/start` to your bot. It replies with your chat ID.
5. Add that number as `TELEGRAM_CHAT_ID` in Vercel and redeploy.

Keep the token out of GitHub. Check your bank before approving a payment.

**Certificates**
- For admin courses, with every lecture marked done and at least 80% watched
- Anyone can check one at `your-site/?verify=ID`
- Watch progress is reported by the browser, so a technical user could fake it

## Project structure

| Path | Purpose |
| --- | --- |
| `index.html` | The whole front end |
| `api/_db.js` | Database setup and login check |
| `api/sync.js` | Saves and loads progress |
| `api/signup.js` | New accounts |
| `api/password.js` | Passcode change |
| `api/avatar.js` | Profile photo |
| `api/leaderboard.js` | Leaderboard |
| `api/account.js` | Password reset, contact admin, premium orders |
| `api/telegram.js` | Telegram Approve and Reject buttons |
| `api/cert.js` | Certificates and checking them |
| `api/admin.js` | Admin actions |
| `api/chat.js` | Ask AI |
| `api/public.js` | Courses, announcement and sign-up status |
| `courses.json` | Optional courses defined in a file |
| `manifest.webmanifest`, `sw.js`, `icon-*.png` | App installation |
| `package.json` | Server dependency |
| `schema.sql` | Notes only; tables are created automatically |

## Deploy

1. Upload all files to a private GitHub repository, keeping the `api` folder.
2. In Vercel, import the repository and deploy.
3. In the project's **Storage** tab, add a Neon Postgres database and connect it.
4. Check that `DATABASE_URL` is in **Settings → Environment Variables**, then redeploy.

## Make yourself admin

Create your account in the app, then run this in the Neon SQL Editor with your username:

```sql
UPDATE st_users SET admin = true WHERE name = 'your_username';
```

Log in again or open the **Profile** tab to see the admin panel.

## Add courses

Use the admin panel: enter a course name, then paste one playlist link, or video links one per line.

New videos in a list of links reach enrolled students automatically. For new videos inside a playlist, students tap **Update** on the course card.

Lectures from video links follow the line order. Playlist lectures follow the YouTube order. A hidden course leaves the course list, but students already enrolled keep it.

## Install the app

- **Android (Chrome):** tap **⋮ → Add to Home screen → Install**
- **iPhone (Safari):** tap **Share → Add to Home Screen**
- **Computer (Chrome or Edge):** use the install icon in the address bar

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Error 500 | Check `DATABASE_URL`, redeploy, then read the Vercel logs |
| Error 404 | Check that the files are inside `api/` |
| Player configuration error | Open the hosted `https://` link, not the file |
| "Confirm you're not a bot" | Sign in to YouTube and turn off any VPN |
| Admin panel missing | Run the admin SQL above, then open **Profile** |

## Limits

- Playlist approval cannot verify the contents of a YouTube playlist, so a technical user could save extra videos to their own account.
- YouTube may show ads; the app does not block them.
- Videos and database sync need internet.
- Sign-up is limited to 100 accounts.
- There is no limit on repeated login attempts, so use long passcodes.
- Saved accounts can be opened by anyone using the device. Log out on shared devices.

Use only lectures you are allowed to share.

## Planner and study tools
- Planner tab: daily tasks, calendar, habits, goals, exam targets, focus timer (timer time is not on the leaderboard).
- Home, Study tools: Study Coach, Practice, Ask a file, My notes, Syllabus, Analytics, Attendance, Rank estimate, Help.
- Player: notes and bookmarks with time, lecture search, progress bar, course length and daily plan, theater, fullscreen, keyboard shortcuts.
- My courses: All / In progress / Not started / Completed, sort by name or recently studied.
- Profile, Settings: categories, reminders (only while the app is open), theme, backup and restore (study time is not restored).

## Own Gemini API key
Each user adds a key in Profile, Settings, AI configuration. It stays in that browser, goes straight to Google and is never sent to this server.
Study Coach, Practice and Ask a file need it. Ask AI uses it when present, so plan question limits do not apply to that user.
Google AI Studio keys are for people 18 or older.

## Optional settings
- `YOUTUBE_API_KEY` (Vercel environment variable, YouTube Data API v3): shows full course length before lectures are played.
- NEET rank estimate: admin panel, Settings, NEET rank data. One `marks,rank` pair per line, from a real past result.

Upload `extra.js` and `api/tools.js` along with the other files. New database tables are created automatically.
