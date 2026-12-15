import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../../lib/theme/ThemeContext';

const Stack = createNativeStackNavigator();

export const createAuthStack = (screens, options = {}) => {
  return function AuthStackNavigator() {
    const { colors } = useTheme();
    return (
      <Stack.Navigator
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
