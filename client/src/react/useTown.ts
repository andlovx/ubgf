import { useLocation } from 'react-router-dom';
import { Menu } from '../menu/Menu';
import { useSession } from './session';

/**
 * Whether the page shown stands in the town: the home page, and every page the
 * header links to, in the main menu, in the rows under it and among a main menu
 * page's views. They end with the
 * silhouette of Uppsala, and have the snow when it is turned on.
 */
export function useTown(): boolean {
  const { pages, settings } = useSession();
  const { pathname } = useLocation();
  if (pathname === '/') return true;
  const path = decodeURI(pathname);
  const menu = new Menu(pages, settings);
  // A main menu page's views too (Ranking's Diagram, Poängjakten's Historik and the seasons
  // it links to), which the header lists under it.
  if (menu.section(path)) return true;
  return [...menu.main, ...menu.other].some((link) => !link.external && link.to === path);
}
