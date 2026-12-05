import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Popover from '@mui/material/Popover';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { api } from '../api/ApiClient';
import type { DiagramPlayer, DiagramSettings, PlayerRow, RatingDiagram } from '../api/types';
import { DiagramPalette } from '../diagram/DiagramPalette';
import { TrashIcon } from './TrashIcon';

// The chart library is large; only this tab and pages with charts need it.
const ChartBlock = lazy(() =>
  import('./ChartBlock').then((module) => ({ default: module.ChartBlock })),
);

type ListKey = 'under1600' | 'over1600';

const LISTS: { key: ListKey; title: string; fits: (rating: number) => boolean }[] = [
  { key: 'under1600', title: 'Under 1600', fits: (rating) => rating < 1600 },
  { key: 'over1600', title: 'Över 1600', fits: (rating) => rating >= 1600 },
];

/** How many active players not in a diagram are proposed under it. */
const SUGGESTIONS = 5;

/** The diagrams computed for a set of players, keyed by full name. */
interface Preview {
  periods: string[];
  lines: Map<string, { label: string; ratings: (number | null)[] }>;
}

/**
 * Under Admin → Diagram: which players the two rating diagrams on the page
 * Diagram show, in which colours, and from which year. Each change is shown
 * at once in a preview computed by the server; "Spara och räkna om" stores the
 * settings and rebuilds the pages. The colours come from a palette the two
 * diagrams share (DiagramPalette).
 */
export function DiagramAdmin() {
  const [settings, setSettings] = useState<DiagramSettings | null>(null);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [preview, setPreview] = useState<Record<ListKey, Preview> | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState<{ anchor: HTMLElement; name: string } | null>(null);
  const [dragged, setDragged] = useState<{ list: ListKey; index: number } | null>(null);

  useEffect(() => {
    Promise.all([api.diagram(), api.players()]).then(
      ([diagram, list]) => {
        setSettings(diagram);
        setPlayers(list);
      },
      (err: unknown) => setStatus({ ok: false, text: (err as Error).message }),
    );
  }, []);

  // The preview depends on the year and the players, not on the colours: those are drawn here.
  const shape = settings
    ? JSON.stringify([
        settings.startYear,
        settings.under1600.map((p) => p.name),
        settings.over1600.map((p) => p.name),
      ])
    : '';
  useEffect(() => {
    if (!settings) return;
    const sent = settings;
    const timer = setTimeout(() => {
      api.previewDiagram(sent).then(
        (result) => {
          const lines = (diagram: RatingDiagram, list: DiagramPlayer[]): Preview => ({
            periods: diagram.periods,
            lines: new Map(
              list.map((player, i) => [
                player.name,
                { label: diagram.players[i]!.name, ratings: diagram.players[i]!.ratings },
              ]),
            ),
          });
          setPreview({
            under1600: lines(result.under1600, sent.under1600),
            over1600: lines(result.over1600, sent.over1600),
          });
        },
        (err: unknown) => setStatus({ ok: false, text: (err as Error).message }),
      );
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` stands for what the preview reads.
  }, [shape]);

  const byName = useMemo(() => new Map(players.map((player) => [player.name, player])), [players]);

  if (!settings) {
    return status ? <Alert severity="error">{status.text}</Alert> : null;
  }

  const setList = (key: ListKey, list: DiagramPlayer[]) =>
    setSettings({ ...settings, [key]: list });

  /** A player has one colour, in both diagrams. */
  const setColor = (name: string, hex: string) => {
    const color = DiagramPalette.rgb(hex);
    const paint = (list: DiagramPlayer[]) =>
      list.map((player) => (player.name === name ? { ...player, color } : player));
    setSettings({
      ...settings,
      under1600: paint(settings.under1600),
      over1600: paint(settings.over1600),
    });
  };

  const add = (key: ListKey, name: string) =>
    setList(key, [...settings[key], { name, color: DiagramPalette.colorFor(settings, name) }]);

  const move = (key: ListKey, from: number, to: number) => {
    const list = [...settings[key]];
    const [player] = list.splice(from, 1);
    list.splice(to, 0, player!);
    setList(key, list);
  };

  async function save() {
    if (!settings) return;
    setSaving(true);
    try {
      const { status: rebuilt } = await api.saveDiagram(settings);
      setStatus(
        rebuilt.ok
          ? { ok: true, text: 'Sparat. Diagrammen är omräknade.' }
          : { ok: false, text: rebuilt.errors.join(' ') },
      );
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  /** The chart block's data for one diagram, in the colours chosen here. */
  const chart = (key: ListKey): string | null => {
    const shown = preview?.[key];
    if (!shown || shown.periods.length === 0) return null;
    const series = settings[key]
      .map((player) => {
        const line = shown.lines.get(player.name);
        return line
          ? { label: line.label, color: DiagramPalette.hex(player.color), data: line.ratings }
          : undefined;
      })
      .filter((line) => line !== undefined);
    if (series.length === 0) return null;
    return JSON.stringify({ type: 'line', labels: shown.periods, series });
  };

  const used = picker ? DiagramPalette.usedByOthers(settings, picker.name) : new Set<string>();
  const current = picker
    ? [...settings.under1600, ...settings.over1600].find((p) => p.name === picker.name)
    : undefined;
  const currentHex = current ? DiagramPalette.hex(current.color) : '';

  return (
    <Stack spacing={3}>
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
        >
          <Box>
            <Typography variant="h2" sx={{ mb: 1 }}>
              Ratingdiagram
            </Typography>
            <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
              <Typography color="text.secondary">
                Visas på sidan{' '}
                <Link component={RouterLink} to="/p/rankinglista/diagram">
                  Diagram
                </Link>
                . Från år:
              </Typography>
              <TextField
                size="small"
                type="number"
                value={settings.startYear}
                onChange={(event) =>
                  setSettings({ ...settings, startYear: Number(event.target.value) })
                }
                slotProps={{ htmlInput: { 'aria-label': 'Från år', min: 2000, max: 2100 } }}
                sx={{ width: 110 }}
              />
            </Stack>
          </Box>
          <Button variant="contained" loading={saving} onClick={() => void save()}>
            Spara och räkna om
          </Button>
        </Stack>
        {status && (
          <Alert severity={status.ok ? 'success' : 'error'} sx={{ mt: 2 }}>
            {status.text}
          </Alert>
        )}
      </Paper>

      {LISTS.map(({ key, title, fits }) => {
        const list = settings[key];
        const shown = new Set(list.map((player) => player.name));
        // Proposed: active players in the diagram's range who are in neither diagram.
        const inEither = new Set(
          [...settings.under1600, ...settings.over1600].map((player) => player.name),
        );
        const suggestions = players
          .filter((player) => player.active && !inEither.has(player.name) && fits(player.rating))
          .sort((a, b) => b.rating - a.rating)
          .slice(0, SUGGESTIONS);
        const options = players
          .filter((player) => !shown.has(player.name))
          .sort((a, b) => Number(b.active) - Number(a.active) || b.rating - a.rating);
        const data = chart(key);
        return (
          <Paper key={key} variant="outlined" sx={{ p: 3 }}>
            <Stack direction={{ xs: 'column', lg: 'row' }} spacing={4}>
              <Box sx={{ width: { lg: 480 }, flexShrink: 0 }}>
                <Typography variant="h3" sx={{ mb: 2 }}>
                  {title}
                </Typography>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 4rem 7.5rem 2.5rem',
                    alignItems: 'center',
                    columnGap: 1.5,
                  }}
                >
                  {['Spelare', 'Rating', 'Färg', ''].map((heading, i) => (
                    <Typography
                      key={i}
                      variant="overline"
                      color="text.secondary"
                      sx={{ lineHeight: 2, borderBottom: 1, borderColor: 'divider' }}
                    >
                      {heading}
                    </Typography>
                  ))}
                  {list.map((player, index) => {
                    const hex = DiagramPalette.hex(player.color);
                    const row = byName.get(player.name);
                    const cell = {
                      py: 0.75,
                      borderBottom: 1,
                      borderColor: 'divider',
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      opacity: dragged?.list === key && dragged.index === index ? 0.4 : 1,
                    };
                    // The row is four cells of the grid; dragging any of them moves the player.
                    const drag = {
                      draggable: true,
                      onDragStart: () => setDragged({ list: key, index }),
                      onDragEnter: () => {
                        if (dragged?.list === key && dragged.index !== index) {
                          move(key, dragged.index, index);
                          setDragged({ list: key, index });
                        }
                      },
                      onDragOver: (event: React.DragEvent) => event.preventDefault(),
                      onDragEnd: () => setDragged(null),
                    };
                    return [
                      <Box key={`${player.name}-name`} {...drag} sx={{ ...cell, cursor: 'grab' }}>
                        <DragIndicatorIcon
                          fontSize="small"
                          sx={{ color: 'text.secondary', mr: 0.5 }}
                        />
                        {player.name}
                      </Box>,
                      <Box key={`${player.name}-rating`} {...drag} sx={cell}>
                        <Typography color="text.secondary">
                          {row ? Math.floor(row.rating) : ''}
                        </Typography>
                      </Box>,
                      <Box key={`${player.name}-color`} {...drag} sx={cell}>
                        <ButtonBase
                          aria-label={`Välj färg för ${player.name}`}
                          title="Välj färg"
                          onClick={(event) =>
                            setPicker({ anchor: event.currentTarget, name: player.name })
                          }
                          sx={{
                            width: 34,
                            height: 28,
                            borderRadius: 1,
                            bgcolor: hex,
                            border: 1,
                            borderColor: 'divider',
                          }}
                        />
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{ ml: 1, fontFamily: 'monospace' }}
                        >
                          {hex}
                        </Typography>
                      </Box>,
                      <Box key={`${player.name}-remove`} {...drag} sx={cell}>
                        <IconButton
                          color="error"
                          size="small"
                          aria-label={`Ta bort ${player.name} ur diagrammet`}
                          title="Ta bort ur diagrammet"
                          onClick={() =>
                            setList(
                              key,
                              list.filter((_p, i) => i !== index),
                            )
                          }
                        >
                          <TrashIcon fontSize="small" />
                        </IconButton>
                      </Box>,
                    ];
                  })}
                </Box>
                <Autocomplete
                  // A new key empties the field after each choice.
                  key={list.length}
                  options={options}
                  getOptionLabel={(player) => player.name}
                  renderOption={({ key: optionKey, ...props }, player) => (
                    <li key={optionKey} {...props}>
                      <Box sx={{ flex: 1 }}>{player.name}</Box>
                      <Typography variant="body2" color="text.secondary">
                        {Math.floor(player.rating)}
                        {player.active ? '' : ' · inaktiv'}
                      </Typography>
                    </li>
                  )}
                  onChange={(_event, player) => player && add(key, player.name)}
                  renderInput={(params) => (
                    <TextField {...params} size="small" placeholder="Lägg till spelare …" />
                  )}
                  sx={{ mt: 2 }}
                />
                {suggestions.length > 0 && (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    Förslag:{' '}
                    {suggestions.map((player, i) => (
                      <span key={player.name}>
                        {i > 0 && ', '}
                        <Link
                          component="button"
                          type="button"
                          onClick={() => add(key, player.name)}
                        >
                          {player.name}
                        </Link>{' '}
                        {Math.floor(player.rating)}
                      </span>
                    ))}
                  </Typography>
                )}
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="overline" color="text.secondary">
                  Förhandsvisning
                </Typography>
                {data ? (
                  <Suspense fallback={null}>
                    <ChartBlock source={data} />
                  </Suspense>
                ) : (
                  <Typography color="text.secondary" sx={{ mt: 1 }}>
                    {preview ? 'Inga spelare i diagrammet.' : 'Räknar …'}
                  </Typography>
                )}
              </Box>
            </Stack>
          </Paper>
        );
      })}

      <Popover
        open={picker !== null}
        anchorEl={picker?.anchor}
        onClose={() => setPicker(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        {picker && (
          <Box sx={{ p: 2.5 }}>
            <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
              Färg för {picker.name}
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(5, 40px)', gap: 1.25 }}>
              {DiagramPalette.COLORS.map((color) => (
                <ButtonBase
                  key={color.hex}
                  aria-label={color.name}
                  title={used.has(color.hex) ? `${color.name}, används redan` : color.name}
                  onClick={() => {
                    setColor(picker.name, color.hex);
                    setPicker(null);
                  }}
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: 1.5,
                    bgcolor: color.hex,
                    outline: color.hex === currentHex ? 2 : 0,
                    outlineColor: 'text.primary',
                    outlineOffset: 3,
                  }}
                >
                  {used.has(color.hex) && (
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        bgcolor: 'background.default',
                      }}
                    />
                  )}
                </ButtonBase>
              ))}
            </Box>
            <Typography variant="body2" sx={{ mt: 2 }}>
              {DiagramPalette.nameOf(currentHex)} · {currentHex}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Prick: används redan, i något av diagrammen.
            </Typography>
          </Box>
        )}
      </Popover>
    </Stack>
  );
}
