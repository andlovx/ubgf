import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  ButtonWithTooltip,
  CreateLink,
  headingsPlugin,
  imagePlugin,
  InsertTable,
  InsertThematicBreak,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  ListsToggle,
  markdownShortcutPlugin,
  MDXEditor,
  quotePlugin,
  Separator,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  UndoRedo,
  type MDXEditorMethods,
} from '@mdxeditor/editor';
import '@mdxeditor/editor/style.css';
import AddPhotoAlternateOutlined from '@mui/icons-material/AddPhotoAlternateOutlined';
import Box from '@mui/material/Box';
import { useColorScheme } from '@mui/material/styles';
import { useMemo, type Ref } from 'react';
import { api } from '../api/ApiClient';
import { EDITOR_TEXTS } from '../text/editorTexts';

export type RichTextEditorMethods = MDXEditorMethods;

interface Props {
  /** The text when the editor is mounted. Later changes come from the editor, through `onChange`. */
  initialMarkdown: string;
  onChange: (markdown: string) => void;
  /** The text contains something the editor cannot show, such as HTML it does not know. */
  onUnsupported: () => void;
  /** The toolbar's image button was pressed. */
  onPickImage: () => void;
  ref?: Ref<RichTextEditorMethods>;
}

function translate(key: string, fallback: string, values?: Record<string, unknown>): string {
  return (EDITOR_TEXTS[key] ?? fallback).replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
    String(values?.[name] ?? ''),
  );
}

/**
 * The formatted editor for page text: what you type looks like the page, with
 * a toolbar for headings, lists, links, tables and images. It reads and writes
 * Markdown. PageEditor loads this file only when the editor is first shown,
 * because the editor library is large.
 */
export function RichTextEditor({ initialMarkdown, onChange, onUnsupported, onPickImage, ref }: Props) {
  const { mode, systemMode } = useColorScheme();
  const dark = (mode === 'system' ? systemMode : mode) === 'dark';

  const plugins = useMemo(
    () => [
      headingsPlugin({ allowedHeadingLevels: [1, 2, 3] }),
      listsPlugin(),
      quotePlugin(),
      thematicBreakPlugin(),
      linkPlugin(),
      linkDialogPlugin(),
      tablePlugin(),
      // Shows images, and uploads ones that are pasted or dropped into the text.
      imagePlugin({ imageUploadHandler: async (file) => (await api.uploadImage(file)).url }),
      // Typing Markdown, such as "## " or "- ", formats the text straight away.
      markdownShortcutPlugin(),
      toolbarPlugin({
        toolbarContents: () => (
          <>
            <UndoRedo />
            <Separator />
            <BlockTypeSelect />
            {/* No underline: Markdown has none, so it would be written as HTML. */}
            <BoldItalicUnderlineToggles options={['Bold', 'Italic']} />
            <Separator />
            <ListsToggle options={['bullet', 'number']} />
            <Separator />
            <CreateLink />
            <ButtonWithTooltip title="Infoga bild" onClick={onPickImage}>
              <AddPhotoAlternateOutlined fontSize="small" />
            </ButtonWithTooltip>
            <InsertTable />
            <InsertThematicBreak />
          </>
        ),
      }),
    ],
    [onPickImage],
  );

  return (
    <Box
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        bgcolor: 'background.paper',
        // Keep the toolbar below the site header while the text scrolls.
        '& .mdxeditor-toolbar': { top: { xs: 56, sm: 64 }, zIndex: 2, borderRadius: 1 },
        '& .mdxeditor-root-contenteditable > div': { minHeight: '22rem', padding: 2 },
      }}
    >
      <MDXEditor
        ref={ref}
        className={dark ? 'dark-theme' : undefined}
        // The page's own text styles, so the editor looks like the published page.
        contentEditableClassName="markdown"
        markdown={initialMarkdown}
        // The first report only says how the editor would rewrite the text as
        // loaded; ignoring it leaves a page that is merely opened unchanged.
        onChange={(markdown, initialNormalize) => {
          if (!initialNormalize) onChange(markdown);
        }}
        onError={onUnsupported}
        plugins={plugins}
        translation={translate}
        spellCheck
      />
    </Box>
  );
}
