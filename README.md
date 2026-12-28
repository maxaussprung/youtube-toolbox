# Toolbox for YouTube

Click the toolbar icon to open it on YouTube. It has three tabs.

**Rate history**: swipe through your watch history, newest first. Videos you already
liked or disliked are skipped.

| Action  | Swipe | Key | What it does |
|---------|-------|-----|--------------|
| Like    | right | →   | Likes the video on YouTube |
| Dislike | left  | ←   | Dislikes the video on YouTube |
| Ignore  | down  | ↓   | No rating; the video won't come up again |
| Undo    |       | Z   | Brings the card back and removes the verdict |

**Random**: unwatched videos from anywhere in the back catalogue of your subscribed
channels. It leaves out videos you watched at least 70% of (adjustable in Settings) and
ones you rated or ignored here, plus Shorts and streams where possible. Limit the age
with "From the last … years" and "At least … old"; the two can be combined. The same
videos stay until you press Shuffle, even after a restart; a new age range applies from
the next Shuffle. "Recently shown" lists the last 200 videos it picked. The list of subscriptions is refreshed once a day.

**Settings**
- *Save ignored videos to YouTube* keeps them in a private playlist named
  "Toolbox: ignored videos". Any browser with this extension finds it by that name,
  so don't rename it. YouTube playlists hold up to 5,000 videos.
- *Watched videos* sets how much of a video counts as watched for Random.
- *Homepage* shows Random instead of the YouTube homepage.
- *Backup file* saves and restores your progress by hand.

## Install

First run `node build.mjs` (needs Node.js and `zip`). It writes both versions to `dist/`.

**Chrome** (also Edge, Brave): open `chrome://extensions`, turn on Developer mode,
click "Load unpacked" and choose `dist/chrome`.

**Firefox** (142+), temporary: open `about:debugging#/runtime/this-firefox`, click
"Load Temporary Add-on" and choose `dist/watch-swipe-firefox.zip`. It is removed when
Firefox restarts.

**Firefox, permanent**: sign in at https://addons.mozilla.org/developers/, choose
"Submit a New Add-on", then "On your own", and upload `dist/watch-swipe-firefox.zip`.
Download the signed `.xpi` and open it in Firefox.

## Good to know

- It uses YouTube's internal web endpoints, which are undocumented. If YouTube
  changes them, `src/youtube.js` is the only file that should need fixing.
- Playing a video on a card is a normal YouTube watch: it counts as a view and moves
  the video to the top of your history.
- There is no server. Data stays in your browser and your YouTube account.
