# Tests to do by hand

Things that need a real phone, a real account or a real microphone.
Tick one by changing `[ ]` to `[x]`. If something fails, write what happened under it.

Preview: https://d-core-git-claude-orbit-doom1950.vercel.app (asks for your Vercel login)

**The preview has no AI keys and no accounts.** Tests 3, 10, 12, 14, 29 and everything from 30 on need the live site.
On the preview you can do 1, 2, 4 to 9, 11, 13 and 26 to 28.

## Waiting on you

Saved for when you say you are free. No rush; nothing here blocks the building work.

- [ ] A. Add the free AI keys in Vercel for Preview only (steps in `AI-TESTS.md`).
- [ ] B. Ask the 20 questions in `AI-TESTS.md` and note any wrong answers.
- [ ] C. Trademark check for "Leander": IP India and WIPO, classes 9 and 42. Look at the "Leander Script" font mark and the Kansas company Leander LLC (class 10) too.
- [ ] P. Make the GitHub repo private, and put a contact email in Vercel as `NEXT_PUBLIC_CONTACT_EMAIL` first: the privacy page points to GitHub without it.
- [ ] D. Decide to go live. Just before that, Deepsi runs `supabase/schema.sql` again in Supabase, once.
- [ ] E. Google calendar: in Google Cloud Console make a project, turn on the Calendar, Gmail and Drive APIs, set the consent screen to External with test users, and create a "Web application" client with `https://doom-core.vercel.app` as its JavaScript origin. Put its client ID in Vercel as `NEXT_PUBLIC_GOOGLE_CLIENT_ID` for Production.
- [ ] F. The numbered tests below.

### Before selling subscriptions

- [ ] G. Make an Anthropic API account, add credit, and set a monthly spend limit there as a second safety net. Put the key in Vercel as `ANTHROPIC_API_KEY`.
- [ ] G2. Make an OpenAI API account the same way, with its own spend limit. Put the key in Vercel as `OPENAI_API_KEY`. Optional: without it, Prism and the better pictures stay hidden.
- [ ] H. Put `SUPABASE_SERVICE_ROLE_KEY` in Vercel. Plans stay off without it.
- [ ] I. Move Vercel from Hobby to Pro. Hobby does not allow commercial use.
- [ ] J. Empty `ALLOWED_EMAILS` in Vercel on launch day, or customers can't sign in.
- [ ] K. Open a payment account (Razorpay or similar) in the owner's name and finish its identity check. Ask them whether an individual can take subscriptions. Then the checkout gets built.
- [ ] L. Ask a CA about tax registration, and write refund and terms pages.
- [ ] M. Run the questions in `AI-TESTS.md` on all six models, then check the real cost in the Anthropic and OpenAI consoles against what Leander counted.
- [ ] N. Supabase, Authentication: keep "Confirm email" on, keep anonymous sign-ins off, and set passwords to at least 10 characters.
- [ ] Q. Bot check, free, in this order so nobody is locked out: (1) in Cloudflare open Turnstile, add a widget for `doom-core.vercel.app`; (2) put its site key in Vercel as `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and deploy again; (3) only when the box shows on the sign-in page, paste the secret key in Supabase, Authentication, Attack Protection, and turn CAPTCHA on.
- [ ] R. Become owner: after step D, run this in the Supabase SQL editor with your sign-in email: `insert into public.owners select id from auth.users where email = 'YOUR EMAIL';` Then Settings, Memory & Learning shows "Open the owner page".
- [ ] S. Notion, free: in Notion's integration settings make a public integration that can only read content. Redirect address: `https://doom-core.vercel.app/api/apps/back`. Put its ID and secret in Vercel as `NOTION_CLIENT_ID` and `NOTION_CLIENT_SECRET`.
- [ ] T. Slack, free: at api.slack.com/apps make an app with the same redirect address and the user scopes `search:read.public` and `search:read.private`. Put its ID and secret in Vercel as `SLACK_CLIENT_ID` and `SLACK_CLIENT_SECRET`. It works in your own workspace. For everyone else, Slack's rules ask for a listing in their Marketplace first.
- [ ] U. Check the Family and Team prices in the table `plans` (my suggestions: Family 2,499 for up to 5 people, Team 1,299 a person from 3 people). To try one before payments exist, run in the SQL editor: `insert into public.plan_groups (payer, plan, seats, until) select id, 'family', 5, now() + interval '30 days' from auth.users where email = 'YOUR EMAIL';`
- [ ] O. Turn on two-step sign-in for GitHub, Vercel, Supabase, Anthropic, OpenAI and the email behind them. Whoever gets into one of these gets into Leander.

## 1. Orbit, on a phone (about 5 minutes)

- [ ] 1. Tap "Add a reminder", type "Call mom in 10 minutes", tap Add. A planet appears near the logo.
- [ ] 2. Drag that planet to an outer ring. The ring lights up and the time in the list changes.
- [ ] 3. Drag a planet into the logo. A chat opens and Leander gives a real answer.
- [ ] 4. In chat, type "remind me to pay rent tomorrow at 5pm". It says done, and the planet is on Home.
- [ ] 5. Tap a planet. Its row opens with Start now, In 3 hours, Tomorrow, Next week and Remove.
- [ ] 6. Tap the circle beside a reminder, then tap Undo. It comes back.
- [ ] 7. Close the page and open it again. Your reminders are still there.
- [ ] 8. Add one for 2 minutes from now, allow notifications, and keep Leander open. It alerts you once.

## 2. Logo and look (2 minutes)

- [ ] 9. Drag the blue light in the logo and let go. It swings back and the page does not scroll.
- [ ] 10. Ask a question in chat. The light circles the logo while Leander thinks.
- [ ] 11. Switch between dark and light. Everything is easy to read in both.

## 3. Voice (3 minutes, needs a microphone)

- [ ] 12. Tap Voice and talk. It hears you and answers.
- [ ] 13. Open Pilot, turn on "Hey Leander", then say it. It wakes up.
- [ ] 14. In normal voice, not live, say "remind me to drink water in 20 minutes". The planet appears.

## 4. Account (after the new version is live)

- [ ] 15. Sign in with Google. Your old chats are all there.
- [ ] 16. Pin a chat. It shows on Home as a hollow planet.
- [ ] 17. Sign out. Your reminders are gone from the screen. Sign in and they return.

## 5. Two devices and closed-app alerts (after going live and running `supabase/schema.sql` again in Supabase)

- [ ] 18. Add a reminder on the phone, then open Leander on a computer. It is there too.
- [ ] 19. Finish it on the computer, then reload the phone. It is gone.
- [ ] 20. In Chrome on Android, sign in, add a reminder for 3 minutes from now and allow notifications. The reply says it will alert you even if Leander is closed.
- [ ] 21. Close Leander fully and lock the phone. The alert arrives within about a minute of the time, once.
- [ ] 22. Tap the alert. Leander opens.
- [ ] 23. iPhone only: first use Share, then Add to Home Screen, and open it from there. Then repeat 20 to 22.

## 6. Apps (after they are renamed)

- [ ] 24. Install the Android app. The name and logo are right, and it opens.
- [ ] 25. Install the Windows app. The name and logo are right, and it opens.

## 7. Day brief (2 minutes)

- [ ] 26. With a reminder due today, open Leander for the first time that day. Home says what is late, what is due and what to start with.
- [ ] 27. Tap "Got it" and reload. The brief stays away until the next day.
- [ ] 28. In chat, type "brief me". The list matches Home and comes back at once.
- [ ] 29. Tap "Plan my day" on the brief. The plan uses your real reminders.

## 8. Better answers (after going live, 5 minutes)

- [ ] 30. Ask "Who is the CEO of Tata Motors?", then "how old is he?". The second answer is about the same person and shows its sources.
- [ ] 31. Attach a PDF and ask about it. Then ask a second question about the same file. It still knows the file.
- [ ] 32. Ask for something long, like a full one-page website. It finishes instead of stopping halfway.
- [ ] 33. Ask an accounting question you know the answer to. Check the numbers are right.
- [ ] 34. Ask for today's gold price. The facts carry source numbers, or it says it could not check.

## 9. Android app alerts (after going live, with a newly built APK)

- [ ] 35. Open the app and allow notifications. Say "remind me to drink water in 3 minutes". It says it will alert you even if Leander is closed.
- [ ] 36. Swipe the app away and lock the phone. It rings on time, once. Tap the alert and the app opens.
- [ ] 37. Turn on airplane mode, then repeat 35 with a reminder added just before. It still rings.
- [ ] 38. Set one for 10 minutes, restart the phone and unlock it. It still rings.
- [ ] 39. Finish a reminder before its time. It never rings.

## 10. Calendar in the brief (after `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set in Vercel and the site is live)

- [ ] 40. Tap "Add calendar" on the brief. Google asks for calendar access only, and today's events appear.
- [ ] 41. Tap "Plan my day". The plan works around those events.

## 11. Repeats and exam mode (after going live, 10 minutes)

On the preview you can already do 42, 43 and 46.

- [ ] 42. Add "gym every Monday at 7am". It shows the repeat sign and the right day. Tick it: it moves to the next Monday. Undo brings it back.
- [ ] 43. In chat, say "remind me daily at 9pm to take medicine". It says "Every day" and the right time.
- [ ] 44. Set a daily one for 3 minutes from now, close Leander and wait. It rings. Leave it unticked: it rings again the next day.
- [ ] 45. Make a reminder on the computer while the Android app is closed. Within about 30 to 60 minutes the phone knows it and rings on time. Finish one on the computer: the phone stays quiet.
- [ ] 46. Tap "Prepare for an exam", add a real exam and your topics. The plan and the daily study time look sensible.
- [ ] 47. Take a quiz. The questions fit the topic and the marked answers are right. Get some wrong: the topic is back the next day.
- [ ] 48. Open the same exam on another device. Your progress is there.

## 12. The new apps (with newly built files)

- [ ] 49. Install the APK over the old app. It updates, says Leander and shows the L logo.
- [ ] 50. Install the Windows app. It says Leander. Uninstall the old DOOM app in Windows Settings if it is still listed.

## 13. Models and plans (needs AI keys)

- [ ] 51. Ask the same hard question with each model. Zenith shows "Checking the answer...", and Halo is clearly better than Spark.
- [ ] 52. With plans on, the percentage used goes up after replies and stays after a reload and on another device.
- [ ] 53. On Free, tapping Lumen, Halo or Zenith opens the plans and does not pick the model.
- [ ] 54. Studio, Jobs: give it a real Excel file with a wrong total. It finds the mistake, and the file you get back opens in Excel.
- [ ] 55. Start a job, close Leander, come back after a few minutes. The result is there.
- [ ] 56. Ask for a change on a finished job. It keeps what it made before.
- [ ] 57. Give Jobs a small public GitHub project and ask for a fix with tests run.
- [ ] 58. Delete a job. It is gone from the list, and from Managed Agents, Sessions in the Anthropic console.
- [ ] 59. Put a long PDF in a project and ask about something near its end. The answer uses that page.
- [ ] 60. On a paid plan, make a picture with a few words of text in it. The words are spelled right.
- [ ] 61. Pick Prism and ask a code question, then "what is audit risk?". The first reply says Prism, the second says Lumen.
- [ ] 62. With plans on, run one Verify, one exam quiz and one Pilot task. All work, and your plan's use goes up a little.
- [ ] 63. Make a new account with an email. Before you tap the link in the inbox, Leander does not answer.
- [ ] 64. Settings, Status shows every line as before, and the Windows and Android apps still chat, talk and sign in.
- [ ] 65. Open the owner page on your phone. The numbers look right and your own row says Owner.
- [ ] 66. Block a test account. It gets "This account has been paused" in chat. Unblock it and it works again.
- [ ] 67. After step Q, sign in on the website, the Windows app and the Android app. The "are you human" box passes each time.
- [ ] 68. Give a job one file of 10 to 20 MB. It arrives whole and the job can use it.
- [ ] 69. Give a job a private GitHub project: tick Private, make the key with the link, paste it. The job can read the project.
- [ ] 70. On the website with alerts allowed, start a job and close Leander. "Your job is done" arrives, and a tap opens the job.
- [ ] 71. Add a photo and type "remove the background". You get the changed photo with the same face. Check what it cost in the OpenAI console: 60,000 millionths of a dollar (about 6 rupees) is set aside for each.
- [ ] 72. Add a photo and ask "what is this?". Leander answers in chat and does not change the photo.
- [ ] 73. Tools, Connect Notion: choose two pages, then ask "What does my Notion say about ...?". Leander answers from them, and can't find a page you did not choose.
- [ ] 74. Tools, Connect Slack: ask "What was decided in Slack about ...?". The answer matches the channel. Nothing from direct messages appears.
- [ ] 75. Press Disconnect for each. Leander is gone from Notion's and Slack's own list of connected apps.
- [ ] 76. Family plan (step U): invite a second account with the link. It joins, both see the shared use go up, and the payer sees only its email and percentage.
- [ ] 77. Remove that person, then open the old link again. It says the invite does not work any more.
