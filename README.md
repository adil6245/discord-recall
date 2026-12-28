# Recall

Explore your Discord data package: every year, every person, every server, every call.
Everything runs in your browser on this computer. Nothing is uploaded anywhere, and the app makes no network requests.

## Use it

1. Double-click **`index.html`**. It opens in your browser (Chrome or Edge recommended).
2. Drop your Discord **`package.zip`** on the page, or click **Choose .zip file**. There is no need to extract it.
   If you already extracted it, use **Choose extracted folder** instead.
3. No package yet? Click **Explore with demo data** to look around with made-up data.

Loading takes a few seconds for most packages. The activity log is the slow part for very heavy accounts; you can skip it and open straight away.

### Getting your package

In Discord: **User Settings → Data & Privacy → Request all of my data**. Tick **Messages**, **Account**, **Servers** and **Activity**
(Activity is what makes call and voice time possible). Discord emails a download link, usually within a few days.

## What you get

| Screen | What is on it |
|---|---|
| **Overview** | total messages, words, people, servers, voice time, streaks, where your messages went, top people and servers, "on this day" |
| **Timeline** | per year and per month charts, a calendar of every day, a card for each year, your top five people year by year, biggest months, busiest days, milestones |
| **Habits** | hour-by-weekday heatmap, your chat "type", weekend effect, how you write |
| **People** | everyone you have ever DMed with message counts, first and last contact and call time; sort, filter, rising and drifted-apart lists |
| **A person** | messages over time, yearly rank, hours and weekdays, words and emoji you use with them, calls, recent trend, first and longest message, and every message you sent them |
| **Servers** | every server and channel you posted in, plus servers where you only lurk |
| **Words & emoji** | vocabulary cloud, top words, emoji, server emoji, links, mentions, counters |
| **Calls & voice** | total time, sessions, who you call most, server voice time, when you are in voice, longest sessions |
| **Activity & account** | account age, friends, payments, what Discord logged (app opens, reactions, devices, places and more) |
| **Search** | search every message with filters; shows how often you said it over time and to whom |

The year buttons at the top re-compute every screen for that year.

## Good to know

- A Discord package only contains **messages you sent**, not replies you received. Every count is about your side.
- Times are shown in this computer's time zone.
- Call and voice time comes from join and leave events in the activity log. A session is only counted when the log has both ends (or a leave event that states its own length).
- Attachment links in old messages may have expired on Discord's side.
- Nothing is saved between visits: close the tab and the data is gone from the browser. Drop the zip again next time.

## For developers

No build step and no dependencies to install. Plain script files plus a local copy of Chart.js (`vendor/`).
See `CHECKPOINTS.md` for how the code is organised.

```
node tools/dev.js smoke                 # parse the built-in demo package and print a summary
node tools/dev.js zip <package.zip>     # run a real zip through the app's own zip reader and parser
node tools/dev.js folder <folder>       # same for an extracted folder
node tools/dev.js export <dir>          # write the demo package to disk as real files
node --experimental-websocket tools/filetest.js <chrome-or-edge.exe> <package.zip>
                                        # open index.html from disk in a headless browser and load the zip
```
