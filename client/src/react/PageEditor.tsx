import AddPhotoAlternateOutlined from '@mui/icons-material/AddPhotoAlternateOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/ApiClient';
import type { UploadedImage, Visibility } from '../api/types';
import { ImageDialog } from './ImageDialog';
import { Loading } from './Loading';
import { Page } from './Page';
import { useSession } from './session';

const VISIBILITY_LABELS: Record<Visibility, string> = {
  public: 'Offentlig: alla',
  users: 'Inloggade: endast inloggade användare',
  admins: 'Administratörer: utkast, endast administratörer',
};

const MONOSPACE = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** Edits the page `slug`, or creates a new page when no slug is given. */
export function PageEditor({ slug }: { slug?: string }) {
  const { settings, refresh } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [newSlug, setNewSlug] = useState(searchParams.get('slug') ?? '');
  const [title, setTitle] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('admins');
  const [markdown, setMarkdown] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickingImage, setPickingImage] = useState(false);
  const markdownInput = useRef<HTMLTextAreaElement>(null);
  const [loading, setLoading] = useState(slug !== undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (slug === undefined) return;
    let cancelled = false;
    api.pageSource(slug).then(
      (page) => {
        if (cancelled) return;
        setTitle(page.title);
        setVisibility(page.visibility);
        setMarkdown(page.markdown);
        setLoading(false);
      },
      (err: unknown) => {
        if (cancelled) return;
        setError((err as Error).message);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const targetSlug = slug ?? newSlug.trim();
  const pagePath = targetSlug === settings.home_page ? '/' : `/p/${targetSlug}`;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await api.savePage(targetSlug, { title, visibility, markdown });
      await refresh();
      navigate(pagePath);
    });
  }

  function remove() {
    setConfirmDelete(false);
    if (!slug) return;
    void run(async () => {
      await api.deletePage(slug);
      await refresh();
      navigate('/');
    });
  }

  /** Puts the image's Markdown where the cursor is in the text, on a line of its own. */
  function insertImage(image: UploadedImage) {
    setPickingImage(false);
    const input = markdownInput.current;
    const start = input?.selectionStart ?? markdown.length;
    const end = input?.selectionEnd ?? markdown.length;
    const before = markdown.slice(0, start);
    const after = markdown.slice(end);
    // The file name makes a starting point for the description; the editor should improve it.
    const description = image.name.replace(/\.[a-z]+$/, '').replaceAll('-', ' ');
    // Blank lines around it, without adding to the ones already there.
    const lead = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const trail = after.startsWith('\n\n') ? '' : after === '' || after.startsWith('\n') ? '\n' : '\n\n';
    setMarkdown(`${before}${lead}![${description}](${image.url})${trail}${after}`);
  }

  function showPreview() {
    void run(async () => setPreview((await api.preview(markdown)).html));
  }

  if (loading) return <Loading />;

  return (
    <Page wide={preview !== null}>
      <Stack spacing={2}>
        <Typography variant="h1" sx={{ overflowWrap: 'anywhere' }}>
          {slug ? `Redigera ”${slug}”` : 'Ny sida'}
        </Typography>
        {error && <Alert severity="error">{error}</Alert>}

        {/* Wide screens show the preview beside the form. */}
        <Box
          sx={{
            display: 'grid',
            gap: 3,
            alignItems: 'start',
            gridTemplateColumns: { lg: preview === null ? '1fr' : 'repeat(2, minmax(0, 1fr))' },
          }}
        >
          <Stack component="form" spacing={2} onSubmit={save}>
            {!slug && (
              <TextField
                label="Adressnamn (slug)"
                placeholder="om-oss"
                helperText="Små bokstäver (a–z), siffror och enkla bindestreck"
                value={newSlug}
                onChange={(event) => setNewSlug(event.target.value)}
                slotProps={{ htmlInput: { pattern: '[a-z0-9]+(-[a-z0-9]+)*' } }}
                required
              />
            )}
            <TextField
              label="Titel"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
            />
            <TextField
              select
              label="Synlighet"
              value={visibility}
              onChange={(event) => setVisibility(event.target.value as Visibility)}
            >
              {Object.entries(VISIBILITY_LABELS).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Markdown"
              value={markdown}
              onChange={(event) => setMarkdown(event.target.value)}
              multiline
              minRows={16}
              maxRows={40}
              inputRef={markdownInput}
              slotProps={{
                htmlInput: { spellCheck: true, style: { fontFamily: MONOSPACE, fontSize: '0.95rem' } },
              }}
            />

            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <Button type="submit" variant="contained" disabled={busy}>
                Spara
              </Button>
              <Button variant="outlined" onClick={showPreview} disabled={busy}>
                Förhandsgranska
              </Button>
              <Button
                variant="outlined"
                startIcon={<AddPhotoAlternateOutlined />}
                onClick={() => setPickingImage(true)}
                disabled={busy}
              >
                Infoga bild
              </Button>
              <Button onClick={() => navigate(slug ? pagePath : '/')} disabled={busy}>
                Avbryt
              </Button>
              {slug && (
                <Button
                  color="error"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy}
                  sx={{ ml: { sm: 'auto' } }}
                >
                  Ta bort
                </Button>
              )}
            </Stack>
          </Stack>

          {preview !== null && (
            <Paper
              component="section"
              variant="outlined"
              sx={{ minWidth: 0, p: 3, position: { lg: 'sticky' }, top: { lg: 88 } }}
            >
              <Typography variant="overline" color="text.secondary">
                Förhandsgranskning
              </Typography>
              <div className="markdown" dangerouslySetInnerHTML={{ __html: preview }} />
            </Paper>
          )}
        </Box>
      </Stack>

      {pickingImage && (
        <ImageDialog onClose={() => setPickingImage(false)} onInsert={insertImage} />
      )}

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <DialogTitle>Ta bort sidan ”{title}”?</DialogTitle>
        <DialogContent>
          <DialogContentText>Det går inte att ångra.</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)}>Avbryt</Button>
          <Button color="error" variant="contained" onClick={remove}>
            Ta bort
          </Button>
        </DialogActions>
      </Dialog>
    </Page>
  );
}
