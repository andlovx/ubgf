# Tools

Scripts for maintaining the site, run by hand or from cron. They are not part of the server or the client. Each tool has its own directory with a README.

| directory | what it does |
| --- | --- |
| [import/](import/) | `npm run import:ubgf` imports the menu pages of the old site, http://ubgf.se/, as Markdown pages and images. |
| [password/](password/) | `npm run password:set -- <email>` sets or removes a user's password, for the first login on a new installation or a root user's forgotten password. |
| [certificate/](certificate/) | `renew-certificate.sh` obtains and renews the web server's TLS certificate from Let's Encrypt. Run daily from cron. |

TypeScript tools are type-checked by `tools/tsconfig.json` (`npm run typecheck`) and linted with the rest of the repository.
