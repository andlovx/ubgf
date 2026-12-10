import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import type { SxProps, Theme } from '@mui/material/styles';
import { Link, type To } from 'react-router-dom';

/** A choice in a row: grey, and the one chosen bold on a lighter background. */
export const CHOICE = {
  color: 'text.secondary',
  minWidth: 0,
  px: 1.25,
  py: '3px',
  lineHeight: 1.5,
  borderRadius: '6px',
  fontWeight: 400,
  flexShrink: 0,
  '&.active': { color: 'text.primary', fontWeight: 600, bgcolor: 'rgba(255, 255, 255, 0.08)' },
};

/**
 * A row of choices at the top of a page, each a link, such as Arkiv's years:
 * the one chosen marked, one that cannot be chosen greyed, the row wrapping onto more lines when it does not fit.
 */
export function ChoiceRow({
  label,
  choices,
  sx,
}: {
  label: string;
  choices: {
    key: string;
    label: string;
    to: To;
    active: boolean;
    disabled?: boolean;
    onClick?: () => void;
  }[];
  sx?: SxProps<Theme>;
}) {
  return (
    <Box
      component="nav"
      aria-label={label}
      sx={[{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      {choices.map((choice) => (
        <Button
          key={choice.key}
          component={Link}
          to={choice.to}
          className={choice.active ? 'active' : undefined}
          disabled={choice.disabled}
          onClick={choice.onClick}
          sx={CHOICE}
        >
          {choice.label}
        </Button>
      ))}
    </Box>
  );
}
