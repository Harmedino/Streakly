# iPhone Overview and Planner reminders

## Dark Overview

These captures use Chromium mobile emulation with isolated sample data and simulated Home Screen safe-area insets of 47 px at the top and 34 px at the bottom. The baseline is the previous GitHub default-branch build. The top of the emulated image has no iOS clock or system icons.

| Viewport | Before | After |
| --- | --- | --- |
| 390 × 844 | [Before](before-390.png) | [After](after-390.png) |
| 320 × 680 stress test | [Before](before-320.png) | [After](after-320.png) |

At both widths, the header ended above the welcome card. The dock and the space reserved for it were each 99 px, including the simulation’s 34 px bottom inset. The footer scrolled clear of the dock. All five tabs shared the same icon and label baselines and 52 px tap height. **Jot a thought** and **New activity** stayed in one row, each with a 44 px tap height. Both actions and the **Create** menu opened.

## Local scheduler verification

With isolated MongoDB data, a controlled clock, and a test transport, the scheduler generated one signed, encrypted request for the original reminder and one for the moved reminder at its new time. It generated no request at the old time, for either cancelled test task, or on repeat polls. The cancelled cases covered a missing reminder value and a stored null value. Chromium also displayed a captured reminder and its click handler routed to the correct Planner card.

## Production readiness

The Vercel site forwards same-origin API calls to Express. Express needs an always-running process, MongoDB and outbound access to Apple Web Push endpoints. The Express host needs the matching `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` pair and a valid `VAPID_SUBJECT`. Store those values on the Express host. Keep the private key out of the client, screenshots, and logs.

After deploying this revision, check `/api/health` on the production app origin. `data.plannerPushReady: true` means Express accepted the key pair and initialized the scheduler and its MongoDB indexes. It does not confirm connectivity to Apple or acceptance of a notification by an iPhone. The cloud environment could not reach the public production origin, so production readiness was unverified.

## Physical iPhone test

1. Use a dedicated test account on iOS 16.4 or later. Turn Focus off. In Safari, add the HTTPS app to the Home Screen and open it from its icon. Check the welcome card, both welcome actions, the Create tab, and the end of the Overview.
2. Open **Settings → Your reminders**, then tap **Enable background notifications** and allow notifications when iOS asks. Refresh notification status and confirm it reports the device enabled. If you deny permission on a separate test pass, verify the denied message appears in Settings.
3. In Planner, create a uniquely named test task. Set the start time 2–3 minutes ahead and set **Task reminder** to **At start**. Wait for the app’s **Saved** indicator. Return to the Home Screen and lock the phone. Leave the app in the background.
4. Record the scheduled time and delivery time. Confirm one Streakly alert arrives while locked. Tap it and confirm it focuses the right Planner task. The notification body is generic for lock-screen privacy. Confirm there is no repeat over the next two minutes.
5. Schedule two more test tasks with the same original reminder time. Move one to at least three minutes after the original time. Set the other’s reminder to **No reminder**. Save both before the original time, wait for **Saved**, and lock the phone again. Expect silence at the original time, one alert at the new time that opens the moved task, and no alert for the cancelled task.
6. Once the Focus-off run passes, go to **iPhone Settings → Focus → Do Not Disturb → Apps**, choose **Allow Notifications From**, and add **Streakly**. Turn on Do Not Disturb, then repeat the locked-phone delivery, tap, reschedule and cancellation checks with new test tasks. Record the two runs separately, including iOS version, alert count, sound and the task opened. A push already accepted by the provider can’t be recalled.

The physical-device delivery, duplicate, notification tap, and move/cancel checks remain unverified.
