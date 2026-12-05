import { useLocation } from 'react-router-dom';
import { Menu } from '../menu/Menu';
import { useSession } from './session';

/**
 * Whether the page shown stands in the town: the home page, and the pages the
 * footer links to. They have the silhouette of Uppsala above the footer, with
 * the links in its castle, and the snow when it is turned on.
 */
export function useTown(): boolean {
  const { pages, settings } = useSession();
  const { pathname } = useLocation();
  if (pathname === '/') return true;
  const path = decodeURI(pathname);
  return new Menu(pages, settings).other.some((link) => !link.external && link.to === path);
}
