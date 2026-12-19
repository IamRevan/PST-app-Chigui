import { NavigationContainer } from '@react-navigation/native';
import type { Theme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../auth/AuthContext';
import { createBottomTabs } from '../components/navigation/BottomTabs';
import { createAuthStack } from '../components/navigation/AuthStack';
import { Loading } from '../components/ui';

import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen';
import { DashboardScreen } from '../screens/dashboard/DashboardScreen';
import { InventoryScreen } from '../screens/inventory/InventoryScreen';
import { OrdersScreen } from '../screens/orders/OrdersScreen';
import { ClientsScreen } from '../screens/clients/ClientsScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { RecipesScreen } from '../screens/recipes/RecipesScreen';
import { NuevaRecetaScreen } from '../screens/recipes/NuevaRecetaScreen';
import { HistorialProductoScreen } from '../screens/inventory/HistorialProductoScreen';
import { NotificacionesScreen } from '../screens/notifications/NotificacionesScreen';
// Phase B screens
import { NuevoPedidoScreen } from '../screens/orders/NuevoPedidoScreen';
import { DetallePedidoScreen } from '../screens/orders/DetallePedidoScreen';
import { AgendaProduccionScreen } from '../screens/orders/AgendaProduccionScreen';
import { AlertasVencimientoScreen } from '../screens/inventory/AlertasVencimientoScreen';
import { HistorialClienteScreen } from '../screens/clients/HistorialClienteScreen';
import { DetalleProductoScreen } from '../screens/inventory/DetalleProductoScreen';
import { ConfiguracionScreen } from '../screens/profile/ConfiguracionScreen';
import { SeguridadScreen } from '../screens/profile/SeguridadScreen';
import { UsuariosScreen } from '../screens/profile/UsuariosScreen';
import { AcercaDeScreen } from '../screens/profile/AcercaDeScreen';
import { ReportesScreen } from '../screens/dashboard/ReportesScreen';
import { ListaComprasScreen } from '../screens/inventory/ListaComprasScreen';
import { PedidoExitosoScreen } from '../screens/success/PedidoExitosoScreen';
import { LoteExitosoScreen } from '../screens/success/LoteExitosoScreen';

const RootStack = createNativeStackNavigator();
const MainNativeStack = createNativeStackNavigator();
const Tabs = createBottomTabs([
  { name: 'Dashboard', component: DashboardScreen },
  { name: 'Inventario', component: InventoryScreen },
  { name: 'Pedidos', component: OrdersScreen },
  { name: 'Clientes', component: ClientsScreen },
  { name: 'Perfil', component: ProfileScreen },
]);

const AuthStackComponent = createAuthStack([
  { name: 'Login', component: LoginScreen },
  { name: 'Register', component: RegisterScreen },
  { name: 'ResetPassword', component: ResetPasswordScreen },
]);

const MainStack = () => (
  <MainNativeStack.Navigator id={undefined} screenOptions={{ headerShown: false }}>
    <MainNativeStack.Screen name="Tabs" component={Tabs} />
    <MainNativeStack.Screen name="Recipes" component={RecipesScreen} />
    <MainNativeStack.Screen name="NuevaReceta" component={NuevaRecetaScreen} />
    <MainNativeStack.Screen name="HistorialProducto" component={HistorialProductoScreen} />
    <MainNativeStack.Screen name="Notificaciones" component={NotificacionesScreen} />
    <MainNativeStack.Screen name="NuevoPedido" component={NuevoPedidoScreen} />
    <MainNativeStack.Screen name="DetallePedido" component={DetallePedidoScreen} />
    <MainNativeStack.Screen name="AgendaProduccion" component={AgendaProduccionScreen} />
    <MainNativeStack.Screen name="AlertasVencimiento" component={AlertasVencimientoScreen} />
    <MainNativeStack.Screen name="HistorialCliente" component={HistorialClienteScreen} />
    <MainNativeStack.Screen name="DetalleProducto" component={DetalleProductoScreen} />
    <MainNativeStack.Screen name="Configuracion" component={ConfiguracionScreen} />
    <MainNativeStack.Screen name="Seguridad" component={SeguridadScreen} />
    <MainNativeStack.Screen name="Usuarios" component={UsuariosScreen} />
    <MainNativeStack.Screen name="AcercaDe" component={AcercaDeScreen} />
    <MainNativeStack.Screen name="Reportes" component={ReportesScreen} />
    <MainNativeStack.Screen name="ListaCompras" component={ListaComprasScreen} />
    <MainNativeStack.Screen name="PedidoExitoso" component={PedidoExitosoScreen} />
    <MainNativeStack.Screen name="LoteExitoso" component={LoteExitosoScreen} />
  </MainNativeStack.Navigator>
);

export interface AppNavigatorProps {
  theme?: Theme;
}

export const AppNavigator = ({ theme }: AppNavigatorProps) => {
  const { isAuthenticated, loading } = useAuth();

  if (loading) return <Loading />;

  return (
    <NavigationContainer theme={theme}>
      <RootStack.Navigator id={undefined} screenOptions={{ headerShown: false }}>
        {isAuthenticated ? (
          <RootStack.Screen name="Main" component={MainStack} />
        ) : (
          <RootStack.Screen name="Auth" component={AuthStackComponent} />
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
};
