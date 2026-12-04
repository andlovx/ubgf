import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useState, type FormEvent } from 'react';
import { api } from '../api/ApiClient';
import type { Player } from '../api/types';

/** A number typed in a field, or undefined when the field is empty or not a number. */
function numberOf(text: string): number | undefined {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(value) ? value : undefined;
}

/**
 * Adds a player, or changes one. `player` holds the values to start from;
 * `original` is the name of the player being changed, undefined for a new one.
 */
export function PlayerDialog({
  player,
  original,
  onSaved,
  onClose,
}: {
  player: Partial<Player>;
  original?: string;
  onSaved: (player: Player) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(player.name ?? '');
  const [alias, setAlias] = useState(player.alias ?? '');
  const [sbgf, setSbgf] = useState(player.sbgf === undefined ? '' : String(player.sbgf));
  const [startRating, setStartRating] = useState(String(player.startRating ?? 1500));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    // A form inside another form's page must not submit that one too.
    event.stopPropagation();
    const rating = numberOf(startRating);
    if (rating === undefined) {
      setError('Startratingen måste vara ett tal');
      return;
    }
    const input: Player = { name: name.trim(), startRating: rating };
    if (alias.trim()) input.alias = alias.trim();
    const number = numberOf(sbgf);
    if (number !== undefined) input.sbgf = number;
    if (player.profile) input.profile = player.profile;
    setSaving(true);
    setError(null);
    try {
      onSaved((await api.savePlayer(original, input)).player);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <form onSubmit={save}>
        <DialogTitle>{original === undefined ? 'Lägg till spelare' : 'Ändra spelare'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Namn"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              autoFocus
            />
            <TextField
              label="Alias"
              value={alias}
              onChange={(event) => setAlias(event.target.value)}
              helperText="Kortnamnet som visas i tabellerna. Lämna tomt för att visa hela namnet."
            />
            <TextField
              label="SBGF-nummer"
              value={sbgf}
              onChange={(event) => setSbgf(event.target.value)}
              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            />
            <TextField
              label="Startrating"
              value={startRating}
              onChange={(event) => setStartRating(event.target.value)}
              required
              helperText="1500 för en ny spelare. En ändring räknar om alla spelarens matcher."
              slotProps={{ htmlInput: { inputMode: 'decimal' } }}
            />
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Avbryt</Button>
          <Button type="submit" variant="contained" loading={saving}>
            Spara
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
