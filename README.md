# Waypoint

A milestone study tracker that runs in any browser: iPhone, Mac, Windows. It works offline and syncs through Google Drive. Sign-in needs only a public client ID, never a client secret.

## Set up once (about 10 minutes)

### 1. Put the app on the web
Google sign-in and iPhones need a real https address. GitHub Pages is free for public repositories.
1. Upload the contents of this folder to the repository (**Add file > Upload files**).
2. In the repository, open **Settings > Pages**. Under **Source** choose **Deploy from a branch**, pick the branch you uploaded to and the folder **/docs**, then **Save**.
3. After a minute or two the app is at `https://projectcompleter.github.io/Waypoint/`.

The old Mac version is kept on the `mac-app` branch.

### 2. Google Cloud
Use the **same project** as before, so the app can still open the plan already in your Drive.
1. **APIs & Services > Library**: enable **Google Drive API** and **Google Picker API**.
2. **Google Auth Platform > Clients > Create client**, type **Web application**. A "Desktop app" client ID will not work in a browser.
   - Authorized JavaScript origins: `https://projectcompleter.github.io`
   - Authorized redirect URIs: `https://projectcompleter.github.io/Waypoint/` (the final slash matters)
   - To try it on your own computer too, add the origin `http://localhost:8080` and redirect `http://localhost:8080/`
3. **Google Auth Platform > Branding**. Google keeps "Publish app" grayed out until these are saved. Leave the logo and terms of service empty.
   - Application home page: `https://projectcompleter.github.io/Waypoint/`
   - Application privacy policy link: `https://projectcompleter.github.io/Waypoint/privacy.html`
   - Authorized domain: `projectcompleter.github.io`
4. **Google Auth Platform > Audience > Publish app**. While it says "Testing", only listed test users can sign in and approval ends every 7 days.

### 3. Paste the client ID
Put it in `docs/config.js` and commit. Do not add the client secret anywhere.

## Use it
- **Sync:** click **Sign in with Google**.
- **Share with parents:** click **Synced**, enter each parent's Google account email, click **Share**. Google emails them a link. They open it, click **Continue with Google** and choose `Waypoint plan.json` once. On their other devices they just open the app and sign in.
- **iPhone:** open the address in Safari, then **Share > Add to Home Screen**. The Home Screen app asks for sign-in once more, because iPhones store it separately from Safari.
- **Mac or Windows as an app:** Safari **File > Add to Dock**, or the install button in the Chrome or Edge address bar.
- **Stop sharing:** in Google Drive, right-click `Waypoint plan.json` > **Share**.

Everyone the plan is shared with can see and edit **every goal** in it.

## How sync behaves
- Changes upload about 2 seconds after you make them. Other open devices check every minute and whenever the app is brought to the front.
- If two people change different things at once, both changes are kept. If they change the same item, the newer one wins.
- Google sign-in lasts an hour. The app renews it with a brief hop to Google and back when nobody is typing. If Google wants you to confirm, the button says **Sign in again**. Nothing is lost meanwhile.
- Google Drive keeps earlier versions: right-click the file > **File information > Manage versions**.

## If something goes wrong
- `redirect_uri_mismatch`: the redirect URI in Google Cloud isn't exactly the app's address, or the client is a "Desktop app" one.
- `access_denied` or "has not completed verification": step 2.4 isn't done.
- "API has not been used in project": step 2.1 isn't done.

## Develop
    npm start    # http://localhost:8080/  (no install needed)
    npm test

- `docs/app.js`, `docs/index.html`: the interface
- `docs/cloud.js`: saving, Google sign-in, Drive, sharing
- `docs/sync.js`: rules for combining two copies of a plan
- `docs/sw.js`: offline support
