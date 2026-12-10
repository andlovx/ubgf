import AddPhotoAlternateOutlined from '@mui/icons-material/AddPhotoAlternateOutlined';
import CodeOutlined from '@mui/icons-material/CodeOutlined';
import EditNoteOutlined from '@mui/icons-material/EditNoteOutlined';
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
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/ApiClient';
import type { UploadedImage, Visibility } from '../api/types';
import { ImageDialog } from './ImageDialog';
import { Loading } from './Loading';
import { MarkdownContent } from './MarkdownContent';
import { Page } from './Page';
import type { RichTextEditorMethods } from './RichTextEditor';
import { useSession } from './session';

const VISIBILITY_LABELS: Record<Visibility, string> = {
  public: 'Offentlig: alla',
  users: 'Inloggade: endast inloggade användare',
  admins: 'Administratörer: utkast, endast administratörer',
};

// Loaded on first use: the editor library is large and only editors need it.
const RichTextEditor = lazy(() =>
  import('./RichTextEditor').then((module) => ({ default: module.RichTextEditor })),
);

/** How the page text is edited: formatted, or as the Markdown source. */
type EditorMode = 'rich' | 'markdown';
const MODE_STORAGE_KEY = 'ubgf.editor';

function savedMode(): EditorMode {
  try {
    return localStorage.getItem(MODE_STORAGE_KEY) === 'markdown' ? 'markdown' : 'rich';
  } catch {
    return 'rich';
  }
}

/**
 * Whether the text has a `div` around part of it, such as Arkiv's news list. The
 * formatted editor shows such text without complaint but writes it back changed
 * (the first heading inside the `div` joins it and stops being a heading), so such
 * text is only edited as Markdown.
 */
function hasBlockHtml(markdown: string): boolean {
  return /^\s*<div[\s>]/m.test(markdown);
}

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
  const [redirect, setRedirect] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickingImage, setPickingImage] = useState(false);
  const markdownInput = useRef<HTMLTextAreaElement>(null);
  const richEditor = useRef<RichTextEditorMethods>(null);
  const [mode, setMode] = useState<EditorMode>(savedMode);
  const [notice, setNotice] = useState<string | null>(null);

  function chooseMode(next: EditorMode) {
    if (next === 'rich' && hasBlockHtml(markdown)) {
      showSource();
      return;
    }
    setMode(next);
    setNotice(null);
    // The preview belongs to the Markdown mode; the formatted editor is its own preview.
    if (next === 'rich') setPreview(null);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // The choice then only lasts until the page is reloaded.
    }
  }

  // The formatted editor gave up on the text. Show the source instead, without
  // remembering that as the user's preference.
  const showSource = useCallback(() => {
    setMode('markdown');
    setNotice(
      'Texten innehåller något som redigeraren inte kan visa, till exempel HTML eller ett diagram. Den visas därför som Markdown.',
    );
  }, []);
  const pickImage = useCallback(() => setPickingImage(true), []);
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
        setRedirect(page.redirect ?? '');
        if (savedMode() === 'rich' && hasBlockHtml(page.markdown)) showSource();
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
  }, [slug, showSource]);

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
      await api.savePage(targetSlug, { title, visibility, markdown, redirect: redirect.trim() });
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
    if (mode === 'rich') {
      const name = image.name.replace(/\.[a-z]+$/, '').replaceAll('-', ' ');
      richEditor.current?.insertMarkdown(`![${name}](${image.url})`);
      return;
    }
    const input = markdownInput.current;
    const start = input?.selectionStart ?? markdown.length;
    const end = input?.selectionEnd ?? markdown.length;
    const before = markdown.slice(0, start);
    const after = markdown.slice(end);
    // The file name makes a starting point for the description; the editor should improve it.
    const description = image.name.replace(/\.[a-z]+$/, '').replaceAll('-', ' ');
    // Blank lines around it, without adding to the ones already there.
    const lead =
      before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const trail = after.startsWith('\n\n')
      ? ''
      : after === '' || after.startsWith('\n')
        ? '\n'
        : '\n\n';
    setMarkdown(`${before}${lead}![${description}](${image.url})${trail}${after}`);
  }

  /** Opens the preview, or closes it when it is open. The effect below fills it. */
  function togglePreview() {
    setPreview(preview === null ? '' : null);
  }

  // While the preview is open it follows the text: at once when it opens, then
  // shortly after each pause in typing, so the server is not asked per keystroke.
  const previewOpen = preview !== null;
  const previewedMarkdown = useRef<string | null>(null);
  useEffect(() => {
    if (!previewOpen) {
      previewedMarkdown.current = null;
      return;
    }
    if (previewedMarkdown.current === markdown) return;
    let cancelled = false;
    const delay = previewedMarkdown.current === null ? 0 : 400;
    const timer = setTimeout(() => {
      api.preview(markdown).then(
        ({ html }) => {
          if (cancelled) return;
          previewedMarkdown.current = markdown;
          // Leaves the preview closed if it was closed while the server answered.
          setPreview((current) => (current === null ? null : html));
          setError(null);
        },
        (err: unknown) => {
          if (!cancelled) setError((err as Error).message);
        },
      );
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [markdown, previewOpen]);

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
            // minmax(0, …) lets wide content, such as the editor toolbar, scroll
            // inside its column instead of widening the page.
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr)',
              lg: preview === null ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))',
            },
          }}
        >
          <Stack component="form" spacing={2} onSubmit={save}>
            {!slug && (
              <TextField
                label="Adressnamn (slug)"
                placeholder="om-oss"
                helperText="Små bokstäver (a–z), siffror och enkla bindestreck. En undersida skrivs som mapp/sida."
                value={newSlug}
                onChange={(event) => setNewSlug(event.target.value)}
                slotProps={{
                  htmlInput: { pattern: '[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)?' },
                }}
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
              label="Vidarekoppla till (valfritt)"
              placeholder="https://www.youtube.com/@ubgf"
              helperText="En adress på en annan webbplats. Länkarna till sidan leder då direkt dit, och besökare som öppnar sidan skickas vidare. Lämna tomt för en vanlig sida."
              type="url"
              value={redirect}
              onChange={(event) => setRedirect(event.target.value)}
              slotProps={{ htmlInput: { pattern: 'https?://.+' } }}
            />
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography variant="subtitle2" color="text.secondary">
                Text
              </Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                color="primary"
                value={mode}
                onChange={(_event, next: EditorMode | null) => {
                  if (next) chooseMode(next);
                }}
                aria-label="Redigeringsläge"
              >
                <ToggleButton value="rich">
                  <EditNoteOutlined fontSize="small" sx={{ mr: 0.75 }} />
                  Redigerare
                </ToggleButton>
                <ToggleButton value="markdown">
                  <CodeOutlined fontSize="small" sx={{ mr: 0.75 }} />
                  Markdown
                </ToggleButton>
              </ToggleButtonGroup>
            </Stack>
            {notice && (
              <Alert severity="info" onClose={() => setNotice(null)}>
                {notice}
              </Alert>
            )}

            {/* Both modes edit the same `markdown` state, so switching keeps the text. */}
            {mode === 'rich' ? (
              <Suspense fallback={<Loading />}>
                <RichTextEditor
                  ref={richEditor}
                  initialMarkdown={markdown}
                  onChange={setMarkdown}
                  onUnsupported={showSource}
                  onPickImage={pickImage}
                />
              </Suspense>
            ) : (
              <TextField
                label="Markdown"
                value={markdown}
                onChange={(event) => setMarkdown(event.target.value)}
                multiline
                minRows={16}
                maxRows={40}
                inputRef={markdownInput}
                slotProps={{
                  htmlInput: {
                    spellCheck: true,
                    style: { fontFamily: MONOSPACE, fontSize: '0.95rem' },
                  },
                }}
              />
            )}

            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <Button type="submit" variant="contained" disabled={busy}>
                Spara
              </Button>
              {/* The formatted editor already shows the result and has its own image button. */}
              {mode === 'markdown' && (
                <>
                  <Button
                    variant={preview === null ? 'outlined' : 'contained'}
                    onClick={togglePreview}
                    disabled={busy}
                    aria-pressed={preview !== null}
                  >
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
                </>
              )}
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
              <MarkdownContent html={preview} />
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
