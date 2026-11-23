import Container from '@mui/material/Container';
import type { ReactNode } from 'react';

/** The centred column every view sits in: a reading width, or `wide` for tools. */
export function Page({ wide, children }: { wide?: boolean; children: ReactNode }) {
  return (
    <Container maxWidth={false} sx={{ maxWidth: wide ? 1152 : 776, py: { xs: 3, md: 5 } }}>
      {children}
    </Container>
  );
}
