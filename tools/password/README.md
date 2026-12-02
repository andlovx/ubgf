# Setting a password from the command line

Users normally set their own password under "Mitt konto", and administrators can set one for the users they manage under Admin. This tool is for the cases those cannot cover:

- **The first login** on a new installation without Google or Facebook: give a root user from `SUPER_USERS` a password, then log in with it.
- **A forgotten password** of a root user, whom nobody can manage in the admin area.

```sh
npm run password:set -- anna@example.com            # asks for the password twice, without showing it
npm run password:set -- anna@example.com --remove   # removes the password
echo 'the password' | npm run password:set -- anna@example.com   # from a script
```

Run it on the server, in the repository, as the user that owns the database (`sudo -u ubgf npm run password:set -- …` with the setup in `docs/deployment.md`). It reads `.env` like the server does, so it uses the same database. The server does not need to be stopped.

The address must belong to a user that has been added under Admin, or be listed in `SUPER_USERS`. The same rules apply as in the web pages: at least 10 characters, and not the email address itself.

Piping the password in makes it visible in the shell history; prefer the prompt.
