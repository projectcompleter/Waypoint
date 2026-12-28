# Waypoint (SAT-timeline)

A milestone study tracker for macOS. It works offline and can sync through your own Google Drive.

## Install
1. Download [Waypoint.dmg](https://github.com/projectcompleter/SAT-timeline/releases/latest/download/Waypoint.dmg).
2. Open it and drag **Waypoint** to **Applications**.
3. Open Waypoint. macOS will block it the first time because it isn't registered with Apple.
4. Go to **System Settings > Privacy & Security**, scroll down and click **Open Anyway**.

## Sync with Google Drive
You need a Google Cloud project with the Drive API enabled, an OAuth client of type **Desktop app**, and your Google account listed as a test user.

1. Click **Sign in with Google** and choose the client's JSON file (asked once per Mac).
2. Approve access in your browser.

The plan is kept in a file called `Waypoint plan.json` in your Drive. While the project is in "Testing", Google ends the sign-in every 7 days; click **Sign in again**. Changes made meanwhile are kept.

If two Macs both change the plan before syncing, the newer one wins and the other is saved in `~/Library/Application Support/Waypoint/`.

Never commit the client JSON file to this repository.

## Develop
    npm install
    npm start
    npm test
