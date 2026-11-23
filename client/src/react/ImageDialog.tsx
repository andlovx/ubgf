import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import UploadFile from '@mui/icons-material/UploadFile';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { useEffect, useState, type ChangeEvent } from 'react';
import { api } from '../api/ApiClient';
import type { UploadedImage } from '../api/types';

/** The formats the server accepts, and its size limit (ImageStore on the server). */
const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp';
const MAX_BYTES = 10 * 1024 * 1024;

interface Props {
  onClose: () => void;
  /** Called with the image to put into the page: one just uploaded, or one picked from the list. */
  onInsert: (image: UploadedImage) => void;
}

/** Uploads a new image or picks an earlier one. Mount it only while it is open. */
export function ImageDialog({ onClose, onInsert }: Props) {
  const [images, setImages] = useState<UploadedImage[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.images().then(setImages, (err: unknown) => setError((err as Error).message));
  }, []);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // so choosing the same file again fires a change
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError('Filen är för stor. Största tillåtna storlek är 10 MB.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onInsert(await api.uploadImage(file));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove(image: UploadedImage) {
    try {
      await api.deleteImage(image.name);
      setImages((current) => current?.filter((other) => other.name !== image.name) ?? null);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>Infoga bild</DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Button component="label" variant="contained" startIcon={<UploadFile />} disabled={busy}>
          {busy ? 'Laddar upp…' : 'Ladda upp ny bild'}
          <input type="file" hidden accept={ACCEPT} onChange={(event) => void upload(event)} />
        </Button>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          PNG, JPEG, GIF eller WebP, högst 10 MB. Uppladdade bilder är offentliga.
        </Typography>

        {images && images.length > 0 && (
          <>
            <Typography variant="overline" color="text.secondary" sx={{ display: 'block', mt: 3 }}>
              Eller välj en tidigare uppladdad bild
            </Typography>
            <Box
              sx={{
                display: 'grid',
                gap: 1.5,
                gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
              }}
            >
              {images.map((image) => (
                <Box
                  key={image.name}
                  sx={{
                    position: 'relative',
                    overflow: 'hidden',
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                  }}
                >
                  <ButtonBase
                    onClick={() => onInsert(image)}
                    title={`Infoga ${image.name}`}
                    sx={{ display: 'block', width: '100%', textAlign: 'left' }}
                  >
                    <Box
                      component="img"
                      src={image.url}
                      alt=""
                      loading="lazy"
                      sx={{ display: 'block', width: '100%', height: 110, objectFit: 'cover' }}
                    />
                    <Typography variant="caption" noWrap sx={{ display: 'block', px: 1, py: 0.5 }}>
                      {image.name}
                    </Typography>
                  </ButtonBase>
                  <IconButton
                    size="small"
                    aria-label={`Ta bort ${image.name}`}
                    title="Ta bort bilden"
                    onClick={() => void remove(image)}
                    sx={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      color: 'error.main',
                      bgcolor: 'background.paper',
                      '&:hover': { bgcolor: 'background.paper' },
                    }}
                  >
                    <DeleteOutlined fontSize="small" />
                  </IconButton>
                </Box>
              ))}
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Stäng</Button>
      </DialogActions>
    </Dialog>
  );
}
