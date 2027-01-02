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

1. Open [Create an app](https://developers.facebook.com/apps/creation/) (or **My Apps** and **Create app**). Meta goes through five screens; click **Next** after each:
   - **App details:** the app's name ("UBGF") and a contact email address.
   - **Use cases:** choose **Authenticate and request data from users with Facebook Login**. A use case cannot be removed later, so choose only this one.
   - **Business:** the site needs no business portfolio. Choose **I don't want to connect a business portfolio yet.**
   - **Requirements:** information only, such as that some permissions need App Review. The ones the site uses do not; see step 2.
   - **Overview:** check it, and click **Go to dashboard**.
2. In the dashboard, click **Use cases** in the menu on the left (or its pencil icon), then the Facebook Login use case, to see its permissions. `public_profile` is there from the start. If **email** is not listed as added, click **Add** next to it. Without `email` Facebook does not tell the site the visitor's address, and nobody can log in. Neither permission needs App Review.
3. Open **Facebook Login** and its **Settings** (under **Products** in the menu on the left, or within the use case). Under **Client OAuth Settings**, add the Facebook callback address from the table above to **Valid OAuth Redirect URIs** and save. Meta requires Strict Mode, so the address must match exactly, and **Enforce HTTPS** is on, so it must be the `https://` one.
4. Open **App settings > Basic**. The **App ID** and the **App secret** are there (click **Show** for the secret). Copy them into `.env`, and restart the site:

   ```sh
   FACEBOOK_CLIENT_ID=123456789012345
   FACEBOOK_CLIENT_SECRET=0123456789abcdef0123456789abcdef
   ```

5. Until now the app is in **development mode**, where only people with a role on the app (you, and others you add under **App roles**) can log in. Try the login yourself first. To let every member log in, publish it: **Publish > Go live**, then the **Go live** button at the bottom right. Meta asks for some details under **App settings > Basic** first. Its documentation marks the **Display name**, **Contact email**, **Terms of Service URL**, **App icon**, **Category** and **App purpose** as needed for live mode, and the dashboard may also ask for a **Privacy policy URL** and a **User data deletion** URL or instructions. Business verification is not required to go live for an app that only uses `public_profile` and `email`.

For trying it on your own computer, add the local callback too (`http://localhost:5173/auth/facebook/callback`) under **Valid OAuth Redirect URIs**; Meta's documentation does not promise that local addresses are accepted without it.

Official guides: [Create an app](https://developers.facebook.com/docs/development/create-an-app/), [Facebook Login use case](https://developers.facebook.com/docs/development/create-an-app/facebook-login-use-case), [Login security](https://developers.facebook.com/docs/facebook-login/security/) (redirect addresses, Strict Mode), [App modes](https://developers.facebook.com/docs/development/build-and-test/app-modes) and [Publishing](https://developers.facebook.com/docs/development/release/).

## Trying it on your own computer

In development the browser talks to the Vite server, so that is the address the providers must send visitors back to:

```sh
PUBLIC_URL=http://localhost:5173
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
SUPER_USERS="Your Name <the address of your Google account>"
```

Register `http://localhost:5173/auth/google/callback` as a redirect URI at Google, start the site with `npm run dev`, and log in at <http://localhost:5173/login>. Google allows plain `http` for `localhost` only. At Facebook, list the local address as well (see the Facebook section); if its **Enforce HTTPS** setting refuses it, test Facebook login on the real `https://` address instead.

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

**Changing the email address.** Members change their own name and address under "Mitt konto". Every way of logging in matches on the address, so a new address needs the current password, and a member without a password must create one first. Otherwise a member could change to an address their Google or Facebook account does not have and be locked out; with a password they can always log in with the new address. An address that is taken, or belongs to a root user, is refused. Root users' name and address come from `SUPER_USERS` and cannot be changed in the site.

**How it is stored.** The site never stores the password itself, not even encrypted: encryption can be undone by whoever holds the key. It stores a one-way hash made with scrypt, a function that is deliberately slow and needs a lot of memory, with a random salt per password. A hash cannot be turned back into the password, so someone who steals the database, or a backup of it, cannot read anyone's password; they can only guess, one slow scrypt computation per guess and per user. The hash never leaves the server: the API only says whether a user has a password.

**Guessing is slowed down** (`server/src/LoginThrottle.ts`):

- Every password check is answered after a pause of one second, right or wrong.
- After five wrong passwords for an account within 15 minutes, the account is locked for 30 seconds, then 60, 120 and so on, up to 15 minutes. While it is locked even the right password is refused, with a message saying how long to wait. Logging in with Google or Facebook still works.
- An IP address is locked the same way after 20 wrong passwords, for any accounts. That stops one computer from trying a few guesses at many accounts.
- Only one check per account can be in progress at a time, so sending many guesses at once gives no head start.

So a script can try at most about one password per second for an account, and after five failures far fewer. The cost is that anyone who knows a member's email address can lock that member out of password login for up to 15 minutes at a time by guessing wrong on purpose.

**The same answer for everything that fails.** A wrong password, an unknown email address and an account without a password all get "Fel e-postadress eller lösenord" after the same time, so the login cannot be used to find out which addresses have accounts.

The lock state is kept in memory: a restart of the server clears it. The address used for the IP lock is the visitor's real one only when the web server in front passes it on and the site trusts it; see `deployment.md`.

## Applying for membership

Besides being added by an administrator, a visitor can apply for membership on the Bli medlem page (`/registrera`, linked from the login page). They can apply in either of two ways:

- With Google or Facebook. The provider confirms the address, and the name comes from the provider.
- With a name, an email address and a password of their own.

They can also write a message to the board, such as who they are.

An application is a user with the status "pending". It cannot log in: a login attempt says the application is waiting, but only to someone who has proved it is theirs (the right password, or the provider's confirmation). Administrators see waiting applications at the top of the Admin page, and a number on the Admin link in the header says how many there are. Nobody is told by email, neither the administrators nor the applicant. Approving makes the applicant an ordinary user; rejecting deletes the application, and the person may apply again.

**Recognise the applicant before approving.** An application with a password proves nothing about the email address: anyone can type someone else's. An application through Google or Facebook does prove it. The page says so to administrators.

**Google or Facebook only applies when asked to.** A visitor who is not a member and clicks "Fortsätt med Google" on the login page by mistake applies for nothing; only the buttons on the Bli medlem page apply. The server notes in the visitor's session that they came from there (`?signup=1` on `/auth/google`), and decides when the provider sends them back.

**The form is open to anyone, so it is limited** (`server/src/Signups.ts`):

- Three applications per IP address and hour, whether or not they are accepted.
- At most 50 applications waiting at a time; beyond that, new ones are refused until administrators have dealt with some.
- Each application is answered after the same pause as a login.
- An application for an address that already has an account, an application, or belongs to a root user is answered exactly like a new one, and nothing changes. The form therefore cannot be used to find out who is a member. A member who applies by mistake gets a thank-you and can simply log in.

Applications can be turned off under Admin ("Ta emot ansökningar om medlemskap"); the Bli medlem page then says so and the login page drops its link.

## Where this is in the code

`server/src/Auth.ts` sets up both providers with Passport (`passport-google-oauth20` and `passport-facebook`), builds the callback addresses from `PUBLIC_URL`, and decides in `login` whether a proven email address may log in. `server/src/Config.ts` reads the four variables; a provider is enabled when both of its values are present.

Password login is `POST /auth/password` in `Auth.ts`. `server/src/Passwords.ts` checks passwords through the throttle and sets them, `server/src/PasswordHasher.ts` makes and checks the hashes, and `server/src/LoginThrottle.ts` does the slowing down. A user changes their own password with `PUT /api/me/password`; an administrator uses `PUT` and `DELETE /api/users/:id/password`.

Applications: `Signups.ts` takes them and applies the limits; `Auth.ts` decides what a returning Google or Facebook visitor leads to (`verify`); the API routes are `POST /api/signup`, and for administrators `GET /api/applications`, `POST /api/applications/:id/approve` and `DELETE /api/applications/:id`. The pages are `react/Signup.tsx` and `react/Applications.tsx`.
