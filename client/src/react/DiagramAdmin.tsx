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
import type { DiagramPlayer, DiagramSettings, PlayerRow } from '../api/types';
import { DiagramPalette } from '../diagram/DiagramPalette';
import { TrashIcon } from './TrashIcon';

// The chart library is large; only this tab and pages with charts need it.
const ChartBlock = lazy(() =>
  import('./ChartBlock').then((module) => ({ default: module.ChartBlock })),
);

/** How many active players not in the diagram are proposed under the list. */
const SUGGESTIONS = 5;

/** The diagram computed for a set of players, keyed by full name. */
interface Preview {
  periods: string[];
  lines: Map<string, { label: string; ratings: (number | null)[] }>;
}

/**
 * Under Admin → Diagram: which players the rating diagram on the page Diagram
 * shows, in which order and colours, and from which year. Each change is shown
 * at once in a preview computed by the server; "Spara och räkna om" stores the
 * settings and rebuilds the pages. The colours come from a palette
 * (DiagramPalette), one per player.
 */
export function DiagramAdmin() {
  const [settings, setSettings] = useState<DiagramSettings | null>(null);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState<{ anchor: HTMLElement; name: string } | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);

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
    ? JSON.stringify([settings.startYear, settings.players.map((p) => p.name)])
    : '';
  useEffect(() => {
    if (!settings) return;
    const sent = settings;
    const timer = setTimeout(() => {
      api.previewDiagram(sent).then(
        ({ diagram }) =>
          setPreview({
            periods: diagram.periods,
            lines: new Map(
              sent.players.map((player, i) => [
                player.name,
                { label: diagram.players[i]!.name, ratings: diagram.players[i]!.ratings },
              ]),
            ),
          }),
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

  const list = settings.players;
  const setList = (players: DiagramPlayer[]) => setSettings({ ...settings, players });

  const setColor = (name: string, hex: string) => {
    const color = DiagramPalette.rgb(hex);
    setList(list.map((player) => (player.name === name ? { ...player, color } : player)));
  };

  const add = (name: string) =>
    setList([...list, { name, color: DiagramPalette.colorFor(settings, name) }]);

  const move = (from: number, to: number) => {
    const moved = [...list];
    const [player] = moved.splice(from, 1);
    moved.splice(to, 0, player!);
    setList(moved);
  };

  async function save() {
    if (!settings) return;
    setSaving(true);
    try {
      const { status: rebuilt } = await api.saveDiagram(settings);
      setStatus(
        rebuilt.ok
          ? { ok: true, text: 'Sparat. Diagrammet är omräknat.' }
          : { ok: false, text: rebuilt.errors.join(' ') },
      );
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  /** The chart block's data for the diagram, in the colours chosen here. */
  const series = preview
    ? list
        .map((player) => {
          const line = preview.lines.get(player.name);
          return line
            ? { label: line.label, color: DiagramPalette.hex(player.color), data: line.ratings }
            : undefined;
        })
        .filter((line) => line !== undefined)
    : [];
  const data =
    preview && preview.periods.length > 0 && series.length > 0
      ? JSON.stringify({
          type: 'line',
          height: 520,
          yStep: 100,
          labels: preview.periods,
          series,
        })
      : null;

  const used = picker ? DiagramPalette.usedByOthers(settings, picker.name) : new Set<string>();
  const current = picker ? list.find((p) => p.name === picker.name) : undefined;
  const currentHex = current ? DiagramPalette.hex(current.color) : '';

  // Proposed: the active players with the highest rating who are not in the diagram.
  const shown = new Set(list.map((player) => player.name));
  const suggestions = players
    .filter((player) => player.active && !shown.has(player.name))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, SUGGESTIONS);
  const options = players
    .filter((player) => !shown.has(player.name))
    .sort((a, b) => Number(b.active) - Number(a.active) || b.rating - a.rating);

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

      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack direction={{ xs: 'column', lg: 'row' }} spacing={4}>
          <Box sx={{ width: { lg: 480 }, flexShrink: 0 }}>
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
                  opacity: dragged === index ? 0.4 : 1,
                };
                // The row is four cells of the grid; dragging any of them moves the player.
                const drag = {
                  draggable: true,
                  onDragStart: () => setDragged(index),
                  onDragEnter: () => {
                    if (dragged !== null && dragged !== index) {
                      move(dragged, index);
                      setDragged(index);
                    }
                  },
                  onDragOver: (event: React.DragEvent) => event.preventDefault(),
                  onDragEnd: () => setDragged(null),
                };
                return [
                  <Box key={`${player.name}-name`} {...drag} sx={{ ...cell, cursor: 'grab' }}>
                    <DragIndicatorIcon fontSize="small" sx={{ color: 'text.secondary', mr: 0.5 }} />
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
                      onClick={() => setList(list.filter((_p, i) => i !== index))}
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
              onChange={(_event, player) => player && add(player.name)}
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
                    <Link component="button" type="button" onClick={() => add(player.name)}>
                      {player.name}
                    </Link>{' '}
                    {Math.floor(player.rating)}
                  </span>
                ))}
              </Typography>
            )}
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            {/* Same line height as the list's headings, so the two stand level. */}
            <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 2 }}>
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
              Prick: en annan spelare har färgen.
            </Typography>
          </Box>
        )}
      </Popover>
    </Stack>
  );
}
