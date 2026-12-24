# Study Room

A study website for YouTube lectures with courses, study tracking and student accounts. It works on phones and computers and can be installed like an app.

## Features

**Students**
- Sign up with a full name, username and passcode; switch between several accounts on one device
- Enroll in courses, or add your own YouTube videos and playlists
- Resume lectures, previous/next, 10-second skip, speed, zoom and auto-play next
- Study time, day streak, XP level, daily goal and weekly chart
- 25/5 focus timer
- Light and dark themes
- Change passcode (the old passcode is required)

**Admin**
- Add, edit and delete courses
- Search students and view their progress
- Block, unblock, remove or reset a passcode
- Open or close sign-up
- Post an announcement
- Download a CSV report

## Project structure

| Path | Purpose |
| --- | --- |
| `index.html` | The whole front end |
| `api/_db.js` | Database setup and login check |
| `api/sync.js` | Saves and loads progress |
| `api/signup.js` | New accounts |
| `api/password.js` | Passcode change |
| `api/admin.js` | Admin actions |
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

New videos in a list of links reach enrolled students automatically. For new videos inside a playlist, students add the playlist link again under **Add your own**, using the same course name.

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

- YouTube may show ads; the app does not block them.
- Videos and database sync need internet.
- Sign-up is limited to 100 accounts.
- There is no limit on repeated login attempts, so use long passcodes.
- Saved accounts can be opened by anyone using the device. Log out on shared devices.

Use only lectures you are allowed to share.
