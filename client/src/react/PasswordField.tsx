import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import TextField, { type TextFieldProps } from '@mui/material/TextField';
import { useState } from 'react';

/**
 * A text field for a password, with a button that shows the password in clear
 * text or hides it again. It starts hidden every time it is shown.
 */
export function PasswordField(props: Omit<TextFieldProps, 'type'>) {
  const [visible, setVisible] = useState(false);
  const label = visible ? 'Dölj lösenordet' : 'Visa lösenordet';

  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      slotProps={{
        ...props.slotProps,
        htmlInput: {
          ...(props.slotProps?.htmlInput as object | undefined),
          // No spelling or autocorrect suggestions for a password shown in clear text.
          autoCapitalize: 'off',
          autoCorrect: 'off',
          spellCheck: false,
        },
        input: {
          ...(props.slotProps?.input as object | undefined),
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                edge="end"
                aria-label={label}
                title={label}
                aria-pressed={visible}
                onClick={() => setVisible(!visible)}
                // Keeps the focus, and the cursor, in the field when the button is clicked.
                onMouseDown={(event) => event.preventDefault()}
                disabled={props.disabled}
              >
                {/* The icon shows the current state: crossed out while the password is hidden. */}
                {visible ? <Visibility /> : <VisibilityOff />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
