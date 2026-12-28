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
| **Overview** | total messages, words, people, servers, voice time, streaks, where your messages went, top people and servers, "on this day", busiest hour, longest sitting, longest break |
| **Recap** | a year in review (or your whole history) as a ten-slide story: totals, your number one, home server, voice hours, rhythm, word of the year, top games, streaks |
| **Timeline** | per year and per month charts, a calendar of every day, a card for each year, how each year compares (messages, emoji use, late nights, new people, word of the year), your top five people year by year, biggest months, busiest days and hours, milestones |
| **A month** | click any month: a calendar of its days with messages and call time, per-day charts, top people and servers |
| **A day** | click any day: a 24-hour strip of messages and calls, messages and call minutes per hour, who you talked to, the calls, and everything you sent, hour by hour |
| **Habits** | hour-by-weekday heatmap, your chat "type", weekend effect, how you write |
| **People** | everyone you have ever DMed with message counts, first and last contact and call time; sort and filter; who held your top spot month by month; rising and drifted-apart lists |
| **A person** | messages over time, yearly rank, hours and weekdays, words and emoji you use with them, calls, recent trend, busiest day and hour, longest sitting, longest silence, first and longest message, and every message you sent them |
| **Servers** | every server and channel you posted in, plus servers where you only lurk |
| **Words & emoji** | vocabulary cloud, top words, emoji, server emoji, links, what you attach, mentions, counters |
| **Calls & voice** | total time, sessions, hours per month, year, weekday and hour, a calendar of every day in voice, who you call most, server voice time, longest sessions, and a full call log you can filter and sort |
| **Activity & account** | account age, friends, payments, what Discord logged (app opens, messages sent including deleted ones, reactions, devices, places), the games you launched most |
| **Search** | search every message with filters; shows how often you said it over time and to whom |

The year buttons at the top re-compute every screen for that year.

## Good to know

- A Discord package only contains **messages you sent**, not replies you received. Every count is about your side.
- Times are shown in this computer's time zone.
- Call and voice time comes from the activity log: each time you leave a call or voice channel, Discord records how long you were in it.
- Servers you have left are still named (the package's index keeps their names). Servers you only used for voice are shown by ID unless you ticked **Servers** when requesting your data.
- Most group chats have no name in the package, so they appear as "Group chat …1234".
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

## License

[MIT](LICENSE). The bundled copy of [Chart.js](https://www.chartjs.org/) in `vendor/` is also MIT licensed; its notice is at the top of that file.
