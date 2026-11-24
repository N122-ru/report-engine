import type { FC } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';

export type IconSize = 'sm' | 'md' | 'lg' | 'xl';

const ICON_SIZES: Record<IconSize, string> = {
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
  lg: 'h-5 w-5',
  xl: 'h-8 w-8',
};

export interface IconProps extends Omit<LucideProps, 'className' | 'size'> {
  icon: LucideIcon;
  size?: IconSize;
  className?: string;
}

/** Renders a Lucide icon using the application's shared size scale. */
export const Icon: FC<IconProps> = ({ icon: IconComponent, size = 'md', className, ...props }) => (
  <IconComponent
    {...props}
    className={[ICON_SIZES[size], className].filter(Boolean).join(' ')}
  />
);
