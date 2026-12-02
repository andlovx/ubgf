# Logging in

Members log in with their Google or Facebook account, or with their email address and a password stored on the site. Either way it is the same account: the email address is what identifies it. This document explains how both work, how to register the site with Google and Facebook to get the credentials it needs, and how to try it out.

## What is stored about a user

One row per account in the `users` table: the name, the email address, the role, when the account was added and last logged in, and the address of the profile picture from Google or Facebook. For a password, only a one-way hash of it (see below). Nothing from Google or Facebook is kept beyond that: no token and no password.

## How login works

1. The visitor clicks "Fortsätt med Google" (or Facebook) and is sent to the provider.
2. They log in there and agree to share their name, email address and picture with the site.
3. The provider sends them back to the site's callback address with proof of who they are.
4. The site looks up the email address among its users. If it is there, the visitor is logged in.

Things that follow from this:

- **The provider only proves an email address.** Who may log in is decided by the site: the address must be listed in `SUPER_USERS` or belong to a user that an administrator has added under Admin. Anyone else is sent back with "Inloggningen misslyckades".
- **The address must match.** A user who was added as `anna@example.org` must log in with a Google or Facebook account that has exactly that address. The same person can use either provider and gets the same account.
- **The site never sees a password,** and it stores nothing from the provider except the picture address and the time of the login.
- With Google, only an address that Google reports as verified is accepted. With Facebook, the visitor must allow the site to see their email address; declining it makes the login fail.

## What the site needs from each provider

Each provider gives you two values, which go into `.env`:

| provider | the provider calls them | `.env` variables |
| --- | --- | --- |
| Google | Client ID and Client secret | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Facebook | App ID and App secret | `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` |

The ID is public: it is visible in the address bar during login. The secret is a password for the site itself. Keep it in `.env` only, never in the repository, and replace it at the provider if it leaks.

A provider appears on the login page when both of its values are set. You can use one provider or both. The server must be restarted after `.env` changes.

In return, each provider needs to know the site's **callback address**, which is `PUBLIC_URL` followed by a fixed path:

| provider | callback address |
| --- | --- |
| Google | `<PUBLIC_URL>/auth/google/callback` |
| Facebook | `<PUBLIC_URL>/auth/facebook/callback` |

With `PUBLIC_URL=https://ubgf.example.org` the Google one is `https://ubgf.example.org/auth/google/callback`. The provider compares it character by character, so `http` instead of `https`, a `www.` too many or a trailing slash all cause an error.

The steps below describe the providers' consoles at the time of writing. Both rearrange their menus now and then; the official guides linked in each section are the reference when something has moved.

## Google

You need a Google account. It does not have to be the one you log in to the site with, but use one the club controls, since whoever owns the project owns the login.

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create a project, for example "UBGF".
2. Go to **Google Auth Platform** (search for it in the console's search field). The first time, it asks you to register the application:
   - **App name:** what visitors see on Google's consent page, for example "UBGF".
   - **User support email:** an address visitors can contact.
   - **Audience:** choose **External**, so that any Google account can be used. ("Internal" is only for organisations with Google Workspace.)
   - **Contact information:** an address Google can reach you at.
3. Under **Audience**, check the publishing status. In **Testing**, only the Google accounts you list as test users can log in. Choose **Publish app** to put it **In production**, so that every member can. The site only asks for name, email address and picture, which Google does not require a review for.
4. Under **Clients**, choose **Create client**:
   - **Application type:** Web application.
   - **Name:** anything, for example "UBGF website".
   - **Authorized redirect URIs:** the Google callback address from the table above. Add `http://localhost:5173/auth/google/callback` as well if you want to test on your own computer.
   - Leave "Authorized JavaScript origins" empty; the site does not use it.
5. Google shows the **Client ID** and the **Client secret**. Copy them into `.env`:

   ```sh
   GOOGLE_CLIENT_ID=1234567890-abcdefg.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-...
   ```

   The secret is shown in full only when the client is created. If you lose it, create a new secret for the client and replace the old one.

Changes at Google can take from a few minutes to a few hours to take effect.

Official guide: [Manage OAuth Clients](https://support.google.com/cloud/answer/15549257).

## Facebook

You need a Facebook account, registered as a developer at [Meta for Developers](https://developers.facebook.com/) (free; it asks you to confirm your account).

1. At Meta for Developers, open **My Apps** and choose **Create app**.
2. Give the app a name ("UBGF") and a contact email address.
3. As use case, choose **Authenticate and request data from users with Facebook Login**.
4. In the app's dashboard, open that use case to customise it:
   - Under **Permissions**, add **email**. `public_profile` is there from the start. Without `email` Facebook does not tell the site the visitor's address, and nobody can log in.
   - Under **Settings**, add the Facebook callback address from the table above to **Valid OAuth Redirect URIs**.
5. Open **App settings > Basic**. The **App ID** and the **App secret** are there (click "Show" for the secret). Copy them into `.env`:

   ```sh
   FACEBOOK_CLIENT_ID=123456789012345
   FACEBOOK_CLIENT_SECRET=0123456789abcdef0123456789abcdef
   ```

6. Publish the app. A new app is in **development mode**, where only people with a role on the app (you, and others you add under **App roles**) can log in. To let every member log in it must be switched to **live**. Meta asks for some details first, under App settings > Basic: at least a link to a privacy policy, and usually an app icon and a category. Depending on Meta's current rules it may also ask you to verify your identity or business.

In development mode Facebook accepts `http://localhost` callback addresses without them being listed, so testing on your own computer needs no extra setting.

Official guides: [Facebook Login use case](https://developers.facebook.com/docs/development/create-an-app/facebook-login-use-case) and [Create an app](https://developers.facebook.com/documentation/facebook-login/create-an-app).

## Trying it on your own computer

In development the browser talks to the Vite server, so that is the address the providers must send visitors back to:

```sh
PUBLIC_URL=http://localhost:5173
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
SUPER_USERS="Your Name <the address of your Google account>"
```

Register `http://localhost:5173/auth/google/callback` as a redirect URI at Google, start the site with `npm run dev`, and log in at <http://localhost:5173/login>. Both providers allow plain `http` for `localhost` only.

It is common to make separate credentials for development and production (a second client at Google, a second app at Facebook), so that testing never involves the real secret.

To work on the site without any provider, set `DEV_LOGIN=1` instead: the login page then lets you log in as any existing user by typing their email address. It only works when `NODE_ENV` is not `production`.

## When it does not work

| what you see | cause |
| --- | --- |
| No Google or Facebook button on the login page | The ID or the secret for that provider is missing in `.env`, or the server was not restarted. The server log says "No OAuth provider is configured" when neither is set. |
| Google: "Error 400: redirect_uri_mismatch" | The callback address is not among the client's authorized redirect URIs, or `PUBLIC_URL` is not the address the browser uses. |
| Google: "Access blocked" or "has not completed the Google verification process" | The app is in Testing and the account is not a listed test user. Publish the app, or add the account. |
| Facebook: "URL blocked" or "Can't load URL" | The callback address is not among the Valid OAuth Redirect URIs. |
| Facebook: "App not active" or "This app is not available" | The app is in development mode and the person has no role on it. Switch the app to live. |
| Back on the site with "Inloggningen misslyckades" | The provider worked, but the site refused the login: the email address is not a user of the site, the Google address is not verified, or the visitor did not share their email address with Facebook. |
| Logged in at the provider, back on the site, still logged out | Not a provider problem. In production this is the web server in front of the site; see the troubleshooting table in `deployment.md`. |

## Login with a password

A password is a complement to Google and Facebook, for members without either account or who prefer not to use them. The login page always offers it; an account without a password simply cannot use it.

**Setting a password.**

- A logged-in member creates or changes their own under "Mitt konto" (click your name in the header). Changing it requires the current password, so a session left open on a shared computer cannot be used to take over the account.
- An administrator can set or remove the password of a user they manage, in the user dialog under Admin. The list marks users who have one with a key. The member should change it to one of their own afterwards.
- On the server, `npm run password:set -- <email>` sets one from the command line (see `tools/password/README.md`). That is how a new installation without Google or Facebook gets its first login, and how a root user who has forgotten their password gets a new one.

A password must be at least 10 characters, and not the email address. There are no other rules: length is what makes a password hard to guess, and a sentence of a few words is easy to remember.

**How it is stored.** The site never stores the password itself, not even encrypted: encryption can be undone by whoever holds the key. It stores a one-way hash made with scrypt, a function that is deliberately slow and needs a lot of memory, with a random salt per password. A hash cannot be turned back into the password, so someone who steals the database, or a backup of it, cannot read anyone's password; they can only guess, one slow scrypt computation per guess and per user. The hash never leaves the server: the API only says whether a user has a password.

**Guessing is slowed down** (`server/src/LoginThrottle.ts`):

- Every password check is answered after a pause of one second, right or wrong.
- After five wrong passwords for an account within 15 minutes, the account is locked for 30 seconds, then 60, 120 and so on, up to 15 minutes. While it is locked even the right password is refused, with a message saying how long to wait. Logging in with Google or Facebook still works.
- An IP address is locked the same way after 20 wrong passwords, for any accounts. That stops one computer from trying a few guesses at many accounts.
- Only one check per account can be in progress at a time, so sending many guesses at once gives no head start.

So a script can try at most about one password per second for an account, and after five failures far fewer. The cost is that anyone who knows a member's email address can lock that member out of password login for up to 15 minutes at a time by guessing wrong on purpose.

**The same answer for everything that fails.** A wrong password, an unknown email address and an account without a password all get "Fel e-postadress eller lösenord" after the same time, so the login cannot be used to find out which addresses have accounts.

The lock state is kept in memory: a restart of the server clears it. The address used for the IP lock is the visitor's real one only when the web server in front passes it on and the site trusts it; see `deployment.md`.

## Where this is in the code

`server/src/Auth.ts` sets up both providers with Passport (`passport-google-oauth20` and `passport-facebook`), builds the callback addresses from `PUBLIC_URL`, and decides in `login` whether a proven email address may log in. `server/src/Config.ts` reads the four variables; a provider is enabled when both of its values are present.

Password login is `POST /auth/password` in `Auth.ts`. `server/src/Passwords.ts` checks passwords through the throttle and sets them, `server/src/PasswordHasher.ts` makes and checks the hashes, and `server/src/LoginThrottle.ts` does the slowing down. A user changes their own password with `PUT /api/me/password`; an administrator uses `PUT` and `DELETE /api/users/:id/password`.
