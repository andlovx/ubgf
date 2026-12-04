import SvgIcon, { type SvgIconProps } from '@mui/material/SvgIcon';

/**
 * The icon for removing something: a dustbin with a lid, a handle and a cross
 * on it. It is drawn here because MUI has no dustbin with a cross. Like
 * MUI's icons it takes its colour from the text around it and its size from
 * `fontSize`.
 */
export function TrashIcon(props: SvgIconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M4 6H20M9 6V4H15V6M6 6L7 20H17L18 6M9.8 10.5L14.2 15.5M14.2 10.5L9.8 15.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}
