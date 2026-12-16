import type { StyleProp, ViewStyle } from 'react-native';
import type { LucideIcon, LucideProps } from 'lucide-react-native';
import { useTheme } from '../../lib/theme/ThemeContext';

export type { LucideIcon, LucideProps } from 'lucide-react-native';

export interface IconProps extends Omit<LucideProps, 'color' | 'size'> {
  icon: LucideIcon;
  size?: number;
  color?: string;
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Wrapper tematizado sobre lucide-react-native para paridad visual con la web.
 */
export const Icon = ({
  icon: IconComponent,
  size = 20,
  color,
  strokeWidth = 1.9,
  ...rest
}: IconProps) => {
  const { colors } = useTheme();
  return (
    <IconComponent
      size={size}
      color={color ?? colors.onSurface}
      strokeWidth={strokeWidth}
      {...rest}
    />
  );
};
