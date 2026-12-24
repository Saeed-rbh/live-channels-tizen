<p align="center"><img src="docs/images/logo.png" width="112" alt="Live Channels logo"></p>
<h1 align="center">Live Channels for Samsung Tizen</h1>
<p align="center">A remote-friendly IPTV player with a unified Persian and English channel guide.</p>

Live Channels is a Samsung TV web app with a categorized guide, search, favorites, viewing history, and a full-screen player. It uses Samsung AVPlay and a bundled HLS.js compatibility player for streams that fail in AVPlay.

**Tested on:** a 2022 Samsung Q82B with Tizen 6.5. The manifest requires Tizen 6.5 or newer. Other TV models have not been verified. This is a developer-sideloaded app, not a Samsung app-store release.

## Features

- On now, up next, and full-day schedules where current EPG listings are available.
- Football hub with listed programmes, local start times, channel choices, and clearly separate potential coverage.
- Full-screen timeline with three-hour windows, day navigation, and bounded channel pages.
- Dated channel health, unavailable-channel filtering, playback-based updates, remembered sources and playback engines, and manual retry/backup controls.
- Favorite ordering, hidden categories, optional resume, reduced motion, device-local M3U/provider imports, and settings backup/restore.
- One merged catalog with Persian and English filters, duplicate-feed removal, automatic backup selection, and 32 content categories.
- A Persian category within All Channels and a Football category including potential soccer broadcasters.
- All Channels, Persian, Sport, Favorites, and Last watched dashboard shortcuts.
- Continuous channel browsing, search, logos, and channel details.
- Favorites and the last 20 successfully played channels saved locally on the TV.
- Physical remote Play, Pause, Play/Pause, Stop, and Return support.
- Telewebion stream resolution and HLS.js fallback for compatible HLS feeds.

The bundled catalog is a snapshot, currently containing 3,766 entries. Counts and availability change when refreshed. Football membership means a channel may carry soccer; it is not a live match schedule or a promise of access to a competition.

## Preview

Interface previews rendered in desktop Chromium; channel artwork and playback availability vary.

![Dashboard](docs/images/dashboard.png)

![Channel guide](docs/images/guide.png)

![Now and next in channel details](docs/images/schedules.png)

## Install on your Samsung TV

You need a computer, your TV and computer on the same network, a Samsung developer account, and Tizen Studio with the Samsung TV extension and Samsung Certificate Extension. Follow Samsung's [TV device setup](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html) and [certificate creation guide](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/creating-certificates.html) for your model.

1. Install the TV SDK tools and Certificate Extension through Tizen Studio's Package Manager/Extension SDK manager.
2. On the TV, open **Apps**, enter **12345** to open Developer Mode, enable it, enter your **computer's local IP address**, and restart the TV. The exact input method can vary by remote/model.
3. Connect the TV in Tizen Studio's Device Manager, or use `sdb connect YOUR_TV_IP:26101`. Run `sdb devices` to check the connection and device name.
4. Create a **Samsung TV certificate profile** in Certificate Manager. Include your own TV's DUID in the distributor certificate. In Device Manager, use **Permit to install applications** when required by the SDK.
5. Clone this repository and build using your own certificate profile:

   ```sh
   git clone https://github.com/Saeed-rbh/live-channels-tizen.git
   cd live-channels-tizen
   bash scripts/build.sh YOUR_CERTIFICATE_PROFILE
   ```

6. Install and launch the signed widget:

   ```sh
   tizen install -n Live-Channels.wgt -t YOUR_DEVICE_NAME -- dist
   tizen run -p LiveChan01.LiveChannels -t YOUR_DEVICE_NAME
   ```

`YOUR_DEVICE_NAME` is the target shown by the SDK, not necessarily the TV's IP address. The application ID is `LiveChan01.LiveChannels`.

Put `sdb` and the Tizen CLI on your PATH. Typical locations under your Tizen Studio installation are `tools/sdb` and `tools/ide/bin/tizen`. Alternatively set `TIZEN_CLI` to the CLI's full path before running the build script:

```sh
export TIZEN_CLI="/path/to/tizen-studio/tools/ide/bin/tizen"
bash scripts/build.sh YOUR_CERTIFICATE_PROFILE
```

The shell build helper targets macOS/Linux. On Windows, use Tizen Studio to import `LiveChannels/` as an existing web project, select your Samsung certificate profile, then package and run on the connected TV. You can also run the equivalent CLI commands in a shell supported by your SDK.

**Why no ready-to-install widget?** Samsung developer installation uses signing profiles and TV DUID authorization. Build and sign for your own TV; this repository does not distribute the author's device-signed package or signing keys.

## Remote controls

| Control | Action |
|---|---|
| Arrow keys | Move between dashboard tiles, filters, categories, channels, and actions |
| OK/Enter | Open the focused item; select a channel to play |
| Play | Start the highlighted channel or resume playback |
| Play/Pause | Start the highlighted channel, then toggle pause/resume |
| Pause | Pause the current player, where supported by the stream |
| Stop | Stop playback and return to the guide |
| Return | Leave playback, step back through the guide, or return home |
| Search or Blue | Open the search screen and enter text with the TV keyboard |
| Channel up/down | Change channels within the current list during playback |
| Green / Yellow | Open the TV guide or Football from Home and the channel list |
| Red | Focus a pending reminder |

Search covers the whole visible library. Selecting a result starts playback. Return takes you to a list filtered by that search. During playback, OK or an arrow reveals the controls. Left and Right move through the available actions. How long a stream can stay paused depends on its live window.

## Standalone beIN playlist

The old `https://iptv-org.github.io/iptv/sources/bein.m3u` address returned 404 when checked. A replacement containing the four beIN feeds in this app is available here:

```text
https://raw.githubusercontent.com/Saeed-rbh/live-channels-tizen/main/playlists/bein.m3u
```

It includes beIN Sports 1 (an Arabic event relay checked on November 6, 2026), beIN Sports USA, beIN Sports Xtra, and one Spanish Xtra entry with alternative feeds. The explicitly requested numbered beIN channel is an Arabic exception to the Persian/English catalog filter. The underlying feeds delivered video segments during the November 6, 2026 network check; availability can change. This list does not provide every beIN subscription channel. After updating the app catalog, regenerate it with `node scripts/export-bein.cjs`.

## Refresh or customize the catalog

The TV loads the bundled catalog immediately; **Reset view does not download playlists**. Refresh the snapshot on your computer, rebuild, and reinstall to distribute new channel data.

Requires **Node.js 18+**, **Python 3.9+**, and **curl**. No npm packages are required for the build-time catalog scripts.

```sh
python3 scripts/fetch-catalog.py
node scripts/build-catalog.cjs
bash scripts/build.sh YOUR_CERTIFICATE_PROFILE
```

- Edit [scripts/playlist-sources.json](scripts/playlist-sources.json) to configure upstream playlists.
- Edit [LiveChannels/curated.js](LiveChannels/curated.js) for preferred channel feeds.
- Edit [scripts/classify-channel.cjs](scripts/classify-channel.cjs) for content classification rules.
- Edit [scripts/football-candidates.cjs](scripts/football-candidates.cjs) for potential soccer broadcasters.
- `fetch-catalog.py` caches metadata and playlists in `.cache/catalog/`, which is ignored by Git.
- `channel-health.json` stores the dated audit results used by `maintain-catalog.cjs` to prefer reachable feeds and consolidate clear aliases without merging regional or plus channels. Refresh this evidence when sources change.
- The player automatically tries alternative feeds after connection, playback, or sustained-buffering failures and remembers a successful source for seven days. Favorites, recent channels, and schedules retain their links when preferred feeds change.
- `build-catalog.cjs` writes `LiveChannels/catalog.js`. It keeps Persian/English entries using feed language metadata, channel metadata, and limited known-channel rules. Other or unidentified languages are excluded. Some retained feeds offer multiple languages.
- Classification is heuristic. General TV retains mixed-programming and unidentified channels. Clear duplicates are merged and their sources retained for automatic failover. Distinct regional names and plus channels remain separate.

## Programme schedules

The right-hand channel panel shows **On now**, **Up next**, programme times, and current-programme progress. **Today's schedule** opens the available daily lineup; use Up/Down to browse and Return to close it. Times follow the TV's local timezone. Football programmes receive a badge only when the programme title or guide categories identify soccer; a channel's membership in Football alone does not mark every programme as a football match.

The app loads `LiveChannels/schedules.json` from the widget, then checks the current index from this repository on GitHub. It refreshes online at most hourly while open, and updates now/next every minute. Expired programmes are never presented as current or upcoming. Missing data is explicitly labeled; a partial daily feed is shown as available listings, not a guaranteed complete schedule.

The **Refresh TV schedules** GitHub Actions workflow rebuilds the index every six hours and supports manual dispatch. Fork owners should change the raw GitHub URL in `LiveChannels/schedule.js` to their fork if they want independent updates. GitHub scheduling and upstream availability can delay refreshes.

To refresh locally:

```sh
python3 scripts/build-epg.py
```

Configure feeds in `scripts/epg-sources.json`. The initial checked index matches 246 catalog feeds, including 17 potential football broadcasters. Channel, country, and regional matching is deliberately conservative. The Persian guide tested was outdated and contributed no current programmes; IRIB and other unmapped channels therefore show unavailable listings rather than invented schedules. UK/US data is provided by the public [EPGShare feed directory](https://epgshare01.online/epgshare01/); the Persian source is [Persiana TV EPG](https://github.com/Samhouston010/persiana-tv-epg). Their data remains subject to upstream rights and terms. Schedule availability does not prove that a video stream is working.

## Development and tests

The app is plain HTML, CSS, and JavaScript. There is no frontend build step.

```sh
node tests/categories.cjs
node tests/football.cjs
node tests/player.cjs
node tests/schedule.cjs
node tests/experience.cjs
node tests/catalog.cjs
node tests/motion.cjs
node tests/performance.cjs
python3 tests/epg_test.py
python3 tests/audit_test.py
```

These tests cover representative genre classification, football candidates, playback fallback, cancellation, and pause/resume behavior. They do not prove that third-party streams are currently available or play on every TV.

A desktop HTTP server can preview the interface:

```sh
python3 -m http.server 8080 --directory LiveChannels
```

Open `http://localhost:8080`. Desktop browsers use the HTML video path, and their media support differs from Samsung's AVPlay. Tizen Studio/real-device testing remains necessary.

## Troubleshooting

- **TV not connected:** check Developer Mode, the Host PC IP, your TV's IP, and local network/firewall settings. Restarting the TV and reconnecting `sdb` may help.
- **Certificate/install error:** check the Samsung TV certificate profile, your TV's DUID, and installation permission. Updating an app signed by a different author may require uninstalling the old copy, which can erase its saved favorites/history.
- **Playlist loads but a channel fails:** a successful playlist download does not verify video delivery. Feeds may be offline, restricted by region, require unsupported headers/DRM, or use codecs unsupported by the TV.
- **IRIB/Telewebion:** the app resolves fresh CDN URLs and uses a compatibility player. Provider changes can still break access.
- **Persiana Sports 1–4:** the investigated public feeds were unavailable during testing. Their presence in an upstream list does not mean they work. Persiana Fight, Cinema, and Iranian are separate channels.
- **YouTube/Twitch/Dailymotion links:** website links are not direct HLS media and cannot play through this player's direct-stream path.
- **Older Samsung TV:** Tizen versions below 6.5 are outside the current manifest target.

## Sources, privacy, and licensing

The app connects directly to third-party playlist, logo, metadata, and streaming hosts. Favorites/history are stored in the TV's local storage. There is no app account or developer-operated streaming backend; providers may log requests according to their own policies.

Upstream projects include IPTV-org, Free-TV, FreecastHub, Apsattv, Persiana playlist/EPG, Mehrdad IPTV, IPTV Iran, RW1986 IPTV, Dearbulut IPTV, BuddyChewChew Tubi/Roku lists, Adeel Validated IPTV, World IPTV, and DhanyTV. See the [complete source URLs](scripts/playlist-sources.json). Channel/feed metadata comes from the [IPTV-org API](https://github.com/iptv-org/api).

This repository is a player and catalog, not a video hosting service. Use streams you are authorized to access. Channel names, logos, streams, and upstream data remain subject to their respective owners' rights and terms.

Original application code and logo: [MIT license](LICENSE). Bundled **HLS.js 1.6.13**: Apache-2.0; see [its license](LiveChannels/vendor/hls.LICENSE) and [upstream project](https://github.com/video-dev/hls.js).

## Version 1.13 library tools

Use **Football**, **TV guide**, or **Settings** from Home or the channel guide. The timeline shows only channels with listings in the selected three-hour window, with 16 channels per page and navigation from yesterday through the next six days. The EPG builder retains up to seven days of upstream data; many sources provide fewer days. Programme start times are not independently verified match kickoff times. Football listings are grouped by exact title and start time. Potential football coverage remains separate from schedule-backed listings.

Health labels expire after seven days. The bundled evidence is a network media audit, not TV playback verification; channel details identify the evidence and check time. Successful playback on this device updates its health. Failed sources followed by a successful backup mark a channel unstable; exhaustion marks it unavailable. Unavailable channels are hidden by default; change this in Settings. Checks occur through ordinary playback rather than thousands of background connections. Rebuild health metadata after an audit with `node scripts/build-health.cjs`; rebuilding the catalog also regenerates it.

The player remembers a successful source and playback engine for seven days. **Try backup** advances to another source; **Retry** starts again. Channel up/down switches through the current result list. The green remote button opens the timeline, yellow opens Football, and blue opens channel search. The red button focuses a pending reminder. Play/Pause and Return retain their existing behavior.

In Settings, reorder favorites, hide sidebar categories, choose whether to resume the last successful channel, or reduce motion. Hidden categories remain searchable in All Channels. Imports accept HTTP(S) M3U URLs, M3U files/pasted text, or a compatible provider's `get.php` M3U endpoint. Imported channels merge by exact stream URL or exact channel ID plus language, preserving regional distinctions. Limits: 12 imported sources, 5,000 imported entries, and 4 MB per playlist. Imports stay on the TV and can be refreshed or removed. File pickers/downloads depend on the TV browser; text/URL controls are also available. Some providers block browser requests or require unsupported headers/DRM; an account import does not guarantee compatibility.

Provider credentials are stored locally as part of the source URL and sent to the chosen provider, so use HTTPS where supported. Settings exports exclude source URLs and provider credentials. They retain favorite/recent channel IDs, preferences, and reminders. Re-import custom sources before restoring favorites that refer to them. Reminders alert five minutes before the listed programme **while the app is open**; they cannot wake a sleeping TV or send background notifications.

The Apple TV-inspired theme uses frosted dark surfaces, larger titles, rounded controls and distinct white remote focus. Static backdrop blur is limited to a few surfaces and has an opaque fallback; reduced motion disables transitions. Page entries use a short 220 ms fade and lift; player controls reveal in 180 ms and hide in 140 ms. Remote navigation can interrupt these animations immediately. Only opacity and transforms animate; app and system Reduced Motion preferences settle or skip them. The theme is locally implemented and still needs a physical-TV performance check.

For the optional Chromium UI regression, run the following command from the project root. It starts an isolated browser profile, serves local files through the Chromium debugging pipe, and blocks external page requests. It simulates Samsung playback and checks launch behavior when TV storage is unavailable.

```sh
node tests/browser-local.cjs
```

Set `CHROME_BIN` to the Chrome or Chromium executable if it is outside the standard macOS or Linux install paths. To test an unpacked widget, pass the directory containing its `index.html` as the first argument.

For a manually managed preview, use Node 22+ and a dedicated Chromium profile. This alternate test clears the preview origin's local storage.

```sh
python3 -m http.server 9807 --bind 127.0.0.1 --directory LiveChannels
# In another terminal, launch your Chromium with:
# --headless --remote-debugging-port=9223 --user-data-dir=/tmp/live-channels-smoke about:blank
node tests/browser-smoke.cjs
```

This exercises imports, classification, favorites, health filters, settings backups, football listings, reminders, remote Return, modal bounds, timeline paging and mocked playback. It captures 1920×1080, 960×540 and 375×700 layouts under ignored `.cache/browser-smoke/`. The implementation was also tested using Chromium 85, matching the Q82B browser generation.

## Version 1.13.1 navigation refinements

Home restores the circular artwork and names its shortcuts **Persian Hub** and **Sport Hub**. Search is pinned above the category list: one Left press from a channel reaches it, OK opens a dedicated search screen, Down moves from the query to results, and Return restores the entry focus. Search covers the whole available library, supports recent searches, and normalizes Persian/Arabic keyboard variants. A Search entry is also available on Home and through the blue remote button. Result playback returns to a channel list filtered by the same query.

The guide uses a day strip, separate three-hour time controls, **Jump to now**, and explicitly labeled channel-page controls. The day/time controls stay visible while browsing longer listings and preserve focus after updates. Player actions share one bottom glass bar in this order: Pause/Resume, Channels, Previous, Next, Favorite, Retry, Backup. Every player action has a labeled SVG icon.


Channel options are available below the favorite button in the channel details panel. From the list, press Right, then Down twice. Add/remove a favorite, move it up/down in favorite order, hide the channel, or select **Report broken stream**. Reports stay on the device and mark a channel unstable; successful playback clears the report. Hide choices preserve favorites and appear in settings backups. Hidden channels are excluded from browsing, Search, the guide, football listings and channel switching. Restore individual channels or all hidden choices under **Settings → Hidden channels**.

For faster repeat switches, the player reuses a compatibility rendition only after it has produced video, for at most five minutes in the running app. A failed cached rendition triggers a fresh master-playlist lookup. Sources that exhaust both playback engines move behind other candidates for five minutes; they remain available as fallbacks. The existing seven-day successful source/engine preference continues to apply. Source connection messages show backup progress. Actual switching times still depend on the provider and need a physical-TV check.


Performance maintenance (1.14.1): normalized search and category metadata are reused per channel, schedule sorting is reused per loaded guide entry, and unchanged channel lists keep their DOM/logo nodes. Catalogs merge again when imported sources change. Routine playback history/health writes coalesce for up to 150 ms and flush when the app is hidden or the page exits; explicit favorites, reports, settings and source changes save immediately. Overscan logos use browser-native lazy loading. The visual styles and animation definitions are unchanged. Local benchmarks measure search computation only, not physical-TV frame rate or stream startup time.


## Version 1.14.2

- Playback remembers the engine that recovered a stream. Pausing suspends connection and buffering timeouts. Resuming reactivates them. A failed cached Telewebion rendition triggers a fresh playlist lookup.
- Favorites and Last watched update when you return from playback. Removing the last favorite leaves the remote on a visible control. The player keeps its controls open while you navigate them.
- The guide prefers current listings over expired primary feeds and refreshes open views. Local guide windows account for daylight saving changes. Return from programme details restores the selected listing.
- Different pasted playlists can share a name. Supply the original playlist URL to resolve relative entries. Removing a source cancels a pending refresh and removes obsolete saved stream references.
- A failed favorite or preference save leaves the old selection in place. Settings restore rolls back changes if collection storage fails. Removing a reminder clears its on-screen alert.

The browser smoke test includes the regression cases in `tests/browser-regression.js`. It simulates AVPlay, source responses and storage failures. Check real stream decoding, channel changes and remote input on the target TV before distributing a build.

## Version 1.14.3

- Search the Persian catalog with Persian names and transliterations, including **شبکه سه**, **منوتو**, and **بی بی سی**. The search index uses provider metadata and the additional spellings in `scripts/persian-search.json`. These spellings help find channels and do not change the names shown by providers.
- Combine search terms across names, languages and categories in either order. For example, **football English** finds English-language football channels. Clear also resets the guide filter. Recent searches combine equivalent keyboard and case variants.
- The player keeps each stream’s own user agent for Samsung playback. A failed manual backup leaves skipped channels available. If playback fails while paused, Resume continues recovery. When the device reports it is offline, the player preserves the previous channel health and offers Retry on reconnect.
- Channel switching skips removed favorites. Imported sources retain their priority on refresh. Reused guide IDs keep distinct numbered channels separate. A changed source gets a fresh playback check. A URL supplied with pasted text resolves relative streams only. Use the URL alone for a refreshable playlist.
- The guide reads the bundled schedule once at startup, preserves valid listings when a provider drops out, and checks for overdue downloads when the app becomes visible. Successful network refreshes run hourly. Failed downloads retry after five minutes while the app is open.

## Version 1.14.5

- Arrow keys resume from the last focused Home or guide control after focus is lost.
- Up stops at the top toolbar. Down returns to the tile used to enter it.

## Version 1.14.4

- Back from a programme opened in **Today's schedule** returns to that listing. A guide refresh preserves the selected programme even if earlier listings change. When the programme disappears, focus moves to Close.
- When the TV denies access to storage or a read fails, the app displays a temporary session notice and keeps changes in memory. Reopen the app when storage is available to return to the saved library.
- A restore checks the backup before writing. If playlists are missing, you can cancel, import those playlists, or explicitly restore the matching channels. Last watched keeps at most 20 entries.
- An offline playback failure skips extra player and playlist retries. A manual Retry is available after reconnecting.
- M3U imports can use `tvg-name` for an empty display name and `#EXTGRP` for a missing category. Explicit channel titles and `group-title` take priority.
