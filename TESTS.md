# Tests to do by hand

Things that need a real phone, a real account or a real microphone.
Tick one by changing `[ ]` to `[x]`. If something fails, write what happened under it.

Preview: https://d-core-git-claude-orbit-doom1950.vercel.app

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
