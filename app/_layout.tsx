import { Stack, router, usePathname, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, Platform } from 'react-native';
import { useEffect, useRef } from 'react';
import {
  useFonts,
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  Poppins_800ExtraBold,
  Poppins_900Black,
} from '@expo-google-fonts/poppins';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../src/context/AuthContext';
import { NotificationsProvider } from '../src/context/NotificationsContext';
import { ChatProvider } from '../src/context/ChatContext';
import { DialogProvider } from '../src/context/DialogProvider';
import { ThemeProvider, useTheme } from '../src/context/ThemeProvider';
import { useAuth } from '../src/context/AuthContext';
import { setReturnTo } from '../src/navigation/returnTo';
import { SaludoNavidad } from '../src/components/SaludoNavidad';
import { muteAlertsFor } from '../src/services/dialog';

function ThemedStack() {
  const { theme } = useTheme();
  const { isAuthenticated, loading } = useAuth();
  const segments = useSegments();
  const pathname = usePathname();

  // Sin sesión, cualquier pantalla fuera de (auth) lleva al login y recuerda a
  // dónde iba (un enlace compartido, un aviso del navegador, shotra://…) para
  // abrirlo al entrar. Antes, un enlace directo sin sesión terminaba en
  // "No se pudo cargar la solicitud".
  // Al cerrar sesión no se recuerda la pantalla: el siguiente usuario no debe caer en ella.
  const hadSession = useRef(false);
  useEffect(() => {
    if (isAuthenticated) hadSession.current = true;
    if (loading || isAuthenticated) return;
    const inAuth = segments[0] === '(auth)';
    const atIndex = (segments as string[]).length === 0;
    if (inAuth || atIndex) return;
    if (!hadSession.current) setReturnTo(pathname);
    // La pantalla protegida ya empezó a cargar sin sesión: su error no se muestra
    muteAlertsFor(5000);
    router.replace('/(auth)/login');
  }, [loading, isAuthenticated, segments, pathname]);

  // En web, pintar el fondo del documento y quitar el outline azul por defecto de los inputs
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.body.style.backgroundColor = theme.background;
      const root = document.getElementById('root');
      if (root) root.style.backgroundColor = theme.background;

      // Se reescribe en cada cambio de tema: el texto autocompletado debe usar el color del tema activo.
      const STYLE_ID = 'shotra-web-overrides';
      let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
      if (!style) {
        style = document.createElement('style');
        style.id = STYLE_ID;
        document.head.appendChild(style);
      }
      style.textContent = `
          input, textarea, select, [contenteditable] {
            outline: none !important;
            box-shadow: none !important;
          }
          input:focus, textarea:focus, select:focus {
            outline: none !important;
          }
          /* Evitar el fondo blanco del autofill del navegador */
          input:-webkit-autofill,
          input:-webkit-autofill:hover,
          input:-webkit-autofill:focus,
          input:-webkit-autofill:active {
            -webkit-text-fill-color: ${theme.inputText} !important;
            -webkit-box-shadow: 0 0 0 1000px transparent inset !important;
            box-shadow: 0 0 0 1000px transparent inset !important;
            transition: background-color 9999s ease-in-out 0s !important;
            caret-color: ${theme.inputText} !important;
          }
        `;
    }
  }, [theme.background, theme.inputText]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={theme.key === 'graphite' ? 'dark' : 'light'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.background },
          animation: 'slide_from_right',
          animationDuration: 260,
        }}
      >
        <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
      </Stack>
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
    Poppins_900Black,
  });

  // Mantener la pantalla en negro hasta que Poppins este lista para evitar
  // el "flash" de la fuente del sistema.
  if (!fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: '#000000' }} />;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <DialogProvider>
          <AuthProvider>
            <NotificationsProvider>
              <ChatProvider>
                <ThemedStack />
                <SaludoNavidad />
              </ChatProvider>
            </NotificationsProvider>
          </AuthProvider>
        </DialogProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
