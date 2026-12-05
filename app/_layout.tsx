import '@/lib/zodSemEval';
import {
  NunitoSans_300Light,
  NunitoSans_400Regular,
  NunitoSans_500Medium,
  NunitoSans_600SemiBold,
  NunitoSans_700Bold,
  NunitoSans_800ExtraBold,
} from '@expo-google-fonts/nunito-sans';
import { Viga_400Regular } from '@expo-google-fonts/viga';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect } from 'react';
import { Platform, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';

import { Sidebar } from '@/components/gestor/dashboard/_components/desktop/Sidebar';
import { NotificationDataProvider } from '@/context/NotificationDataContext';
import { NotificationModalProvider } from '@/context/NotificationModalContext';
import { useNavegacaoDeSaida } from '@/hooks/auth/useNavegacaoDeSaida';
import { useAuth } from '@/hooks/useAuth';
import { useGeracaoDaConta } from '@/hooks/useGeracaoDaConta';
import { useManterPushTokenAtualizado } from '@/hooks/useManterPushTokenAtualizado';
import { useResponsive } from '@/hooks/useResponsive';
import { UnidadeAtivaProvider } from '@/hooks/useUnidadeAtiva';
import { useUser } from '@/hooks/useUser';
import { logger } from '@/lib/logger';
import { setupNotificationResponseHandler } from '@/lib/notificationHandlers';
import { initializeNotifications } from '@/lib/notifications';
import { setupOfflineSync } from '@/lib/offline';
import {
  applyThemePreferences,
  getThemePreferences,
  type ThemeContrastPreference,
  type ThemeDensityPreference,
  type ThemePreference,
} from '@/lib/themePreference';
import { configureLogBox } from '@/utils/configureLogBox';
import { migrateNavigationPreferences } from '@/utils/navigationPreferencesMigration';
// NOTA: Unistyles é configurado automaticamente em @/utils/styles (linha 312)
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

// Objeto simples, não do StyleSheet do Unistyles: no web o Unistyles entrega o
// estilo como classe, e o View de dentro do GestureHandlerRootView (de
// node_modules, fora do plugin) a ignorava — a raiz ficava com altura 0 e a
// tela de login saía cortada (visto no dist servido).
const ESTILO_RAIZ_DE_GESTOS = { flex: 1 } as const;

// Configurar LogBox para ignorar warnings de desenvolvimento conhecidos
configureLogBox();

// Prevenir auto-hide do splash screen enquanto fontes carregam
void SplashScreen.preventAutoHideAsync();

/**
 * Wrapper condicional que renderiza Sidebar apenas para gestor em desktop
 * nas rotas específicas (/gestor, /perfil, /unidade)
 */
function ConditionalLayout({ children }: { children: React.ReactNode }) {
  const { userData } = useUser();
  const { isDesktop } = useResponsive();
  const pathname = usePathname();

  // Rotas onde o Sidebar deve aparecer para gestores
  // REMOVIDO /gestor pois gestor/_layout.tsx já renderiza sua própria Sidebar
  const gestorRoutes = ['/perfil', '/unidade'];

  // Mostrar Sidebar se:
  // 1. Usuário é gestor
  // 2. Está em desktop (width >= 1024px)
  // 3. Está em uma das rotas específicas (exceto /gestor que tem seu próprio layout)
  const showSidebar =
    userData?.papel === 'gestor' &&
    isDesktop &&
    gestorRoutes.some((route) => pathname.startsWith(route));

  // Casca sempre igual, Sidebar como irmão condicional (N-3): trocar a casca
  // (fragmento ↔ View) mudava o tipo do pai da pilha, e o React remontava a
  // pilha inteira ao entrar e sair de /perfil e /unidade no desktop.
  return (
    <View style={showSidebar ? styles.desktopLayout : styles.casca}>
      {showSidebar ? <Sidebar userData={userData} /> : null}
      <View style={styles.content}>{children}</View>
    </View>
  );
}

// Check for E2E environment using multiple detection methods
// NOTE: This is intentionally NOT evaluated at module level
// because in CI, the module loads before the browser navigates to the e2e URL
function detectE2EEnvironment(): boolean {
  if (typeof window === 'undefined') return false;

  // Method 1: Check for Playwright-injected window flag
  if (window.__PLAYWRIGHT_E2E__ === true) return true;

  // Method 2: Check for localStorage flag (set by global-setup)
  try {
    if (localStorage.getItem('e2e_mode') === 'true') return true;
  } catch {
    // localStorage may not be available
  }

  // Method 3: Check navigator.webdriver (Playwright/Selenium sets this)
  if (navigator.webdriver === true) return true;

  // Method 4: Check for headless browser patterns in userAgent (case-insensitive)
  // Note: navigator.userAgent may be undefined in React Native on Android
  const ua = navigator.userAgent?.toLowerCase() || '';
  if (ua.includes('headlesschrome') || ua.includes('headless')) return true;

  // Method 5: Check URL param for E2E (most reliable in CI)
  try {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('e2e') === 'true') return true;
  } catch {
    // URL parsing may fail in some environments
  }

  return false;
}

export default function RootLayout() {
  const { theme } = useUnistyles();
  // Chave da pilha: na troca direta de conta (A→B), nada do que A abriu
  // continua montado sob B (ver useGeracaoDaConta). A conta vem da sessão — o
  // mesmo sinal da dona da saída —, não do perfil, que chega depois (N-2).
  const { user, usuarioOfflineId = null } = useAuth();
  const geracaoDaConta = useGeracaoDaConta(user?.id ?? usuarioOfflineId);

  // A conta saiu: um só replace para o login, depois de os modais fecharem
  // (R-NUC-1, pendência 33). Logout e layouts protegidos não navegam.
  useNavegacaoDeSaida();

  // Reenvia o registro do aparelho (push) ao abrir e ao voltar ao app.
  useManterPushTokenAtualizado();

  // Check E2E at render time - this is intentionally evaluated during render
  // because in CI, the module loads before the browser navigates to ?e2e=true
  const isE2EEnvironment = detectE2EEnvironment();

  // Track font loading timeout for CI environments
  // In E2E, skip waiting for fonts entirely to allow tests to proceed
  const [fontTimeout, setFontTimeout] = React.useState(isE2EEnvironment);

  // Carregar fontes customizadas
  const [fontsLoaded, fontError] = useFonts({
    // Nunito Sans (todos os pesos)
    'Nunito Sans': NunitoSans_400Regular,
    'NunitoSans-Light': NunitoSans_300Light,
    'NunitoSans-Regular': NunitoSans_400Regular,
    'NunitoSans-Medium': NunitoSans_500Medium,
    'NunitoSans-SemiBold': NunitoSans_600SemiBold,
    'NunitoSans-Bold': NunitoSans_700Bold,
    'NunitoSans-ExtraBold': NunitoSans_800ExtraBold,

    // Viga (display font)
    Viga: Viga_400Regular,
  });

  // Font loading timeout for web (prevents app from being stuck in CI)
  // Clear timeout when fonts load successfully
  const fontTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  useEffect(() => {
    // Skip timeout setup in E2E (render condition handles this)
    if (isE2EEnvironment) {
      // In E2E, immediately set fontTimeout to true so splash screen hides
      if (!fontTimeout) setFontTimeout(true);
      return;
    }

    if (Platform.OS === 'web' && !fontsLoaded && !fontError) {
      // 3 second timeout - fonts are preloaded in HTML, so should load fast
      fontTimeoutRef.current = setTimeout(() => {
        logger.warn(
          'Font loading timeout (3000ms) - proceeding without custom fonts',
        );
        setFontTimeout(true);
      }, 3000);

      return () => {
        if (fontTimeoutRef.current) {
          clearTimeout(fontTimeoutRef.current);
        }
      };
    }
    // Clear timeout if fonts loaded successfully
    if (fontsLoaded && fontTimeoutRef.current) {
      clearTimeout(fontTimeoutRef.current);
      fontTimeoutRef.current = null;
    }
  }, [fontsLoaded, fontError, isE2EEnvironment, fontTimeout]);

  // Esconder splash screen quando fontes carregarem
  useEffect(() => {
    if (fontsLoaded || fontError || fontTimeout) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError, fontTimeout]);

  // Inicializar notificações e sync offline (apenas mobile)
  useEffect(() => {
    if (Platform.OS !== 'web') {
      // Inicializar sistema de notificações locais.
      // `initializeNotifications` não trata o próprio erro (`src/lib/notifications.ts`):
      // ela aguarda os canais do Android e a permissão. Falhar aqui em silêncio
      // significa motorista sem push — ou seja, sem aviso de rota nova.
      initializeNotifications().catch((erro) => {
        logger.warn('[_layout] Falha ao inicializar as notificações', erro);
      });

      // Configurar sync automático quando conexão mudar
      const unsubscribeOffline = setupOfflineSync();

      // Configurar handler de clique em notificações (deep linking)
      const unsubscribeNotifications = setupNotificationResponseHandler();

      return () => {
        unsubscribeOffline();
        unsubscribeNotifications?.remove();
      };
    }
  }, []);

  // Migrar preferências de navegação para o sistema unificado
  useEffect(() => {
    void migrateNavigationPreferences();
  }, []);

  // Meta tags são injetadas pelo build script (tools/scripts/inject-meta-tags.js)
  // NÃO manipular meta tags via JS runtime - causa duplicação e inconsistência

  // Mostrar null enquanto fontes não carregam (splash screen continua visível)
  // Apply stored theme preferences or query param overrides
  useEffect(() => {
    const applyPreference = async () => {
      const stored = await getThemePreferences();

      let themeParam: ThemePreference | null = null;
      let densityParam: ThemeDensityPreference | null = null;
      let contrastParam: ThemeContrastPreference | null = null;

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const themeOverride = params.get('theme');
        const densityOverride = params.get('density');
        const contrastOverride = params.get('contrast');

        if (themeOverride === 'light' || themeOverride === 'dark') {
          themeParam = themeOverride;
        }
        if (densityOverride === 'compact' || densityOverride === 'regular') {
          densityParam = densityOverride;
        }
        if (contrastOverride === 'high' || contrastOverride === 'normal') {
          contrastParam = contrastOverride;
        }
      }

      if (themeParam || densityParam || contrastParam) {
        applyThemePreferences({
          mode: themeParam ?? stored?.mode ?? 'light',
          density: densityParam ?? stored?.density ?? 'regular',
          contrast: contrastParam ?? stored?.contrast ?? 'normal',
        });
        return;
      }

      if (stored) {
        applyThemePreferences(stored);
      }
    };

    // Sem try/catch dentro: `getThemePreferences` é aguardado e pode rejeitar,
    // e aí o tema salvo nunca é aplicado — a pessoa abre o app no tema errado.
    applyPreference().catch((erro) => {
      logger.warn('[_layout] Falha ao aplicar as preferências de tema', erro);
    });
  }, []);

  // NOTE: Per Expo Router best practices, we do NOT return null while fonts load.
  // This pattern "breaks navigation hydration" and causes issues on web (static rendering).
  // See: https://github.com/expo/expo/issues/37391
  // Since React Native 0.72+ (SDK 49), fonts swap automatically when loaded.
  // The SplashScreen is kept visible until fonts are ready (see useEffect above).

  // Log font error but continue rendering (fonts will use fallback)
  if (fontError) {
    logger.error('Erro ao carregar fontes', fontError);
  }

  return (
    // Um único root view do Gesture Handler para o app inteiro: no RNGH 3 todo
    // detector exige um acima (em __DEV__ lança erro, no release o gesto não é
    // reconhecido), e a Nova Entrega e a vitrine não tinham nenhum.
    <GestureHandlerRootView style={ESTILO_RAIZ_DE_GESTOS}>
      <SafeAreaProvider>
        {/* Loja ativa: um estado só para o app inteiro (a troca vale em todas
          as telas). Acima do layout, cuja Sidebar e telas leem a loja. */}
        <UnidadeAtivaProvider>
          <NotificationDataProvider>
            <NotificationModalProvider>
              <ConditionalLayout>
                <Stack
                  key={geracaoDaConta}
                  screenOptions={{
                    headerStyle: {
                      backgroundColor: theme.colors.primary,
                    },
                    headerTintColor: theme.colors.white,
                    headerTitleStyle: {
                      fontFamily: theme.typography.fontDisplay,
                      fontSize: theme.typography.lg,
                    },
                    headerShown: false,
                  }}
                >
                  <Stack.Screen
                    name="index"
                    options={{
                      title: 'Rota Mestre - Início',
                    }}
                  />
                  <Stack.Screen
                    name="auth"
                    options={{
                      title: 'Rota Mestre - Autenticação',
                    }}
                  />
                  <Stack.Screen
                    name="gestor"
                    options={{
                      title: 'Rota Mestre - Painel do Gestor',
                    }}
                  />
                  <Stack.Screen
                    name="motorista"
                    options={{
                      title: 'Rota Mestre - Motorista',
                    }}
                  />
                  <Stack.Screen
                    name="onboarding"
                    options={{
                      title: 'Rota Mestre - Configuração Inicial',
                    }}
                  />
                </Stack>
              </ConditionalLayout>
              <Toast
                config={{
                  success: ({ text1, text2 }) =>
                    renderToast(theme.colors.success, text1, text2),
                  error: ({ text1, text2 }) =>
                    renderToast(theme.colors.error, text1, text2),
                  info: ({ text1, text2 }) =>
                    renderToast(theme.colors.primary, text1, text2),
                  warning: ({ text1, text2 }) =>
                    renderToast(theme.colors.secondary, text1, text2),
                }}
              />
            </NotificationModalProvider>
          </NotificationDataProvider>
        </UnidadeAtivaProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function renderToast(
  backgroundColor: string,
  title?: string,
  message?: string,
) {
  return (
    <View style={[styles.toastContainer, { backgroundColor }]}>
      {title ? <Text style={styles.toastTitle}>{title}</Text> : null}
      {message ? <Text style={styles.toastMessage}>{message}</Text> : null}
    </View>
  );
}

// Estilos para o layout desktop com Sidebar
const styles = StyleSheet.create((theme: Theme) => ({
  casca: {
    flex: 1,
  },
  desktopLayout: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: theme.colors.gray50,
  },
  content: {
    flex: 1,
  },
  toastContainer: {
    padding: theme.spacing.lg,
    borderRadius: theme.borderRadius.lg,
    marginHorizontal: theme.spacing['3xl'],
    minWidth: 300,
    ...theme.shadows.md,
  },
  toastTitle: {
    fontFamily: theme.typography.fontSansBold,
    fontSize: theme.typography.fontSize.lg,
    color: theme.colors.white,
  },
  toastMessage: {
    marginTop: theme.spacing.xs,
    fontFamily: theme.typography.fontSans,
    fontSize: theme.typography.fontSize.sm,
    color: theme.colors.white,
  },
}));
