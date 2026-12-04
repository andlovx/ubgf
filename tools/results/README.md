# Results tools

Two commands for the players and tournaments behind the ranking, Poängjakten and the tournament pages. `docs/results.md` describes how the results work.

## Import from the earlier results program

```sh
npm run results:import -- ~/Dropbox/UBGF/UBGF-Turneringsresultat
```

Copies the data of the club's earlier results program into the site's results directory (`RESULTS_DIR`, by default `content/results/`): `players.edn`, every tournament under `tournaments/` and the settings, converted from EDN to JSON. It reads the same files that program reads, so the templates directory and files such as `*.edn.old` are left out.

It can be run again, for example after more tournaments have been entered the old way. A file that already exists is left alone, so changes made on the site are kept; `--force` replaces them. `--dry-run` shows what would be written.

Names are trimmed, a tournament's file name is written in a–z (`nyårsrullen` becomes `nyarsrullen`), a season's last date is moved into its month (the old file has `06-31`), and players' email addresses are not copied.

Run `npm run results:rebuild` afterwards.

## Räkna om allt

```sh
npm run results:rebuild
```

Computes everything from the players and tournaments again and writes the pages, the same as the "Räkna om allt" button under Admin → Turneringar. It prints how many pages changed; none when the pages were already up to date. When the files hold an error it says what, writes nothing and exits with status 1.

On the production host, run it as the user the server runs as, so the files keep their owner:

```sh
sudo -u ubgf npm run results:rebuild
```
