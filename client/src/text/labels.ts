import type { Role, Visibility } from '../api/types';

// Swedish display names for values the API uses as English keywords.

export const VISIBILITY_NAMES: Record<Visibility, string> = {
  public: 'offentlig',
  users: 'inloggade',
  admins: 'administratörer',
};

export const ROLE_NAMES: Record<Role, string> = {
  user: 'användare',
  admin: 'administratör',
  root: 'huvudadministratör',
};
