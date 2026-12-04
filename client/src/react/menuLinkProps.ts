import { NavLink } from 'react-router-dom';
import type { MenuLink } from '../menu/Menu';

/**
 * What makes an MUI component (a button, a list item, a link) lead where a
 * menu link leads. A page of the site is a router link, which marks the
 * current page with the `active` class. A link to another site, such as
 * Youtube and Facebook, is an ordinary link that opens in a new tab, without
 * telling that site where the visitor came from.
 */
export function menuLinkProps(link: MenuLink) {
  return link.external
    ? { component: 'a', href: link.to, target: '_blank', rel: 'noopener noreferrer' }
    : { component: NavLink, to: link.to };
}
