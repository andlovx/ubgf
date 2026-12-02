import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import type { Theme } from '@mui/material/styles';
import type { SystemStyleObject } from '@mui/system';

/**
 * Login buttons for Google and Facebook, drawn as their branding guidelines
 * ask, so they look like the buttons people know from other sites:
 *
 * - Google: https://developers.google.com/identity/branding-guidelines — a
 *   light or dark button with a grey outline, the full-colour "G" (never a
 *   single colour), and the text in Roboto Medium.
 * - Facebook: https://developers.facebook.com/docs/facebook-login/userexperience —
 *   Facebook blue (#1877F2) with the white "f" logo before the text.
 *
 * The colours here are the guidelines', not the site theme's, on purpose.
 */
export type Provider = 'google' | 'facebook';

const LABELS: Record<Provider, string> = {
  google: 'Fortsätt med Google',
  facebook: 'Fortsätt med Facebook',
};

/** Google's standard "G", in its four colours. */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/** Facebook's "f" logo: a white circle with the f cut out, showing the blue behind it. */
function FacebookLogo() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        fill="#FFFFFF"
        d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
      />
    </svg>
  );
}

const COMMON: SystemStyleObject<Theme> = {
  width: '100%',
  minHeight: 44,
  gap: 1.5,
  px: 2,
  borderRadius: 999,
  fontSize: 15,
  fontWeight: 500,
  lineHeight: '20px',
  transition: 'background-color 120ms, box-shadow 120ms',
  '&.Mui-focusVisible': { outline: '2px solid', outlineOffset: 2, outlineColor: 'primary.main' },
};

const STYLES: Record<Provider, (theme: Theme) => SystemStyleObject<Theme>> = {
  google: (theme) => ({
    ...COMMON,
    fontFamily: "Roboto, 'Helvetica Neue', Arial, sans-serif",
    color: '#1F1F1F',
    bgcolor: '#FFFFFF',
    border: '1px solid #747775',
    '&:hover': { bgcolor: '#F7F8F8', boxShadow: '0 1px 2px rgb(60 64 67 / 0.3)' },
    ...theme.applyStyles('dark', {
      color: '#E3E3E3',
      backgroundColor: '#131314',
      borderColor: '#8E918F',
      '&:hover': { backgroundColor: '#1E1F20' },
    }),
  }),
  facebook: () => ({
    ...COMMON,
    color: '#FFFFFF',
    bgcolor: '#1877F2',
    border: '1px solid #1877F2',
    '&:hover': { bgcolor: '#166FE5', borderColor: '#166FE5' },
  }),
};

interface Props {
  provider: Provider;
  /**
   * Set on the Bli medlem page: the visitor applies for membership, with this
   * message to the board (which may be empty), instead of logging in.
   */
  signupNote?: string;
}

/** A button that starts the login with `provider`. A full page navigation: the flow leaves the app. */
export function ProviderButton({ provider, signupNote }: Props) {
  const query =
    signupNote === undefined ? '' : `?${new URLSearchParams({ signup: '1', note: signupNote })}`;
  return (
    <ButtonBase component="a" href={`/auth/${provider}${query}`} sx={STYLES[provider]}>
      <Box component="span" sx={{ display: 'inline-flex', flexShrink: 0 }}>
        {provider === 'google' ? <GoogleLogo /> : <FacebookLogo />}
      </Box>
      {LABELS[provider]}
    </ButtonBase>
  );
}
