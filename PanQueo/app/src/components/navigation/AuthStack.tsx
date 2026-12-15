import type { ComponentType } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { useTheme } from '../../lib/theme/ThemeContext';

const Stack = createNativeStackNavigator();

export interface StackScreenConfig {
  name: string;
  component: ComponentType<any>;
}

export const createAuthStack = (
  screens: StackScreenConfig[],
  options: NativeStackNavigationOptions = {},
) => {
  return function AuthStackNavigator() {
    const { colors } = useTheme();
    return (
      <Stack.Navigator
        id={undefined}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.surface },
          animation: 'slide_from_right',
          ...options,
        }}
      >
        {screens.map(({ name, component }) => (
          <Stack.Screen key={name} name={name} component={component} />
        ))}
      </Stack.Navigator>
    );
  };
};
