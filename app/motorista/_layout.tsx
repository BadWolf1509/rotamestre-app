import { Ionicons } from '@expo/vector-icons';
import { Stack, Slot, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { PerfilIndisponivelScreen } from '@/components/auth/PerfilIndisponivelScreen';
import { AuthLoadingScreen } from '@/components/AuthLoadingScreen';
import { TransmissaoDePosicao } from '@/components/motorista/TransmissaoDePosicao';
import { DrawerMenuProvider, useDrawerMenu } from '@/context/DrawerMenuContext';
import { RouteStatusProvider } from '@/context/RouteStatusContext';
import { useLembreteDiario } from '@/hooks/motorista/useLembreteDiario';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useResponsive } from '@/hooks/useResponsive';
import { useTelaDeitada } from '@/hooks/useTelaDeitada';
import { useUnistyles } from '@/utils/styles';

/**
 * Tela em que a pilha do motorista nasce quando não há tela-alvo: as abas.
 * Explícita para não depender da ordem das rotas (ver a âncora do gestor,
 * N-1). `initialRouteName` é obsoleto no expo-router 58.
 */
export const unstable_settings = { anchor: '(tabs)' };

export default function MotoristaLayout() {
  const {
    isReady,
    isAuthorized,
    perfilIndisponivel,
    tentando,
    tentarNovamente,
  } = useRequireAuth({ role: 'motorista' });
  const { isDesktop } = useResponsive();
  // Lembrete diário "Bom dia!": só do motorista autorizado neste layout.
  useLembreteDiario(isReady && isAuthorized ? 'motorista' : null);

  // Aguardar verificação de autenticação
  if (!isReady) {
    return <AuthLoadingScreen />;
  }

  // Sem perfil para decidir (busca falhou, nenhum perfil conhecido): sem
  // redirect — ver useRequireAuth.
  if (perfilIndisponivel) {
    return (
      <PerfilIndisponivelScreen
        motivo={perfilIndisponivel}
        tentando={tentando}
        onTentarNovamente={tentarNovamente}
      />
    );
  }

  // Se não autorizado, retorna null (redirect já aconteceu)
  if (!isAuthorized) {
    return null;
  }

  if (isDesktop) {
    return (
      <View style={{ flex: 1 }}>
        <RouteStatusProvider>
          <DrawerMenuProvider>
            <TransmissaoDePosicao />
            <Slot />
          </DrawerMenuProvider>
        </RouteStatusProvider>
      </View>
    );
  }

  // Mobile: Stack com Tabs + telas secundárias
  return (
    <View style={{ flex: 1 }}>
      <RouteStatusProvider>
        <DrawerMenuProvider>
          {/* Uma transmissão de posição para todas as abas */}
          <TransmissaoDePosicao />
          <MobileNavigation />
        </DrawerMenuProvider>
      </RouteStatusProvider>
    </View>
  );
}

/**
 * Navegação Mobile com Bottom Tabs como tela principal
 * Stack Navigator para telas secundárias (resumo, perfil, mapa-rota)
 */
function MobileNavigation() {
  const { theme } = useUnistyles();
  const { openDrawer: _openDrawer } = useDrawerMenu();
  const router = useRouter();
  // Só nas telas daqui: as abas e o perfil descontam a barra nos layouts deles.
  const { conteudoSemBarraLateral } = useTelaDeitada();

  // Helper para voltar com fallback para home do motorista
  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      // Fallback: navegar para home do motorista
      router.replace('/motorista/(tabs)');
    }
  };

  const renderBackButton = () => (
    <Pressable
      onPress={handleGoBack}
      style={{ paddingHorizontal: 12, paddingVertical: 4 }}
      hitSlop={8}
    >
      <Ionicons name="chevron-back" size={22} color={theme.colors.white} />
    </Pressable>
  );

  return (
    <Stack
      screenOptions={{
        headerStyle: {
          backgroundColor: theme.colors.primary,
        },
        headerTintColor: theme.colors.white,
        headerTitleStyle: {
          fontFamily: theme.typography.fontSansBold,
        },
        animation: 'slide_from_right',
      }}
    >
      {/* Tabs como tela principal - header gerenciado pelo TabLayout */}
      <Stack.Screen
        name="(tabs)"
        options={{
          headerShown: false,
        }}
      />

      {/* Telas de Stack (fora das tabs) */}
      <Stack.Screen
        name="resumo"
        options={{
          title: 'Resumo da Rota',
          headerLeft: () => renderBackButton(),
          contentStyle: conteudoSemBarraLateral,
        }}
      />

      <Stack.Screen
        name="perfil"
        options={{
          headerShown: false,
        }}
      />

      <Stack.Screen
        name="sos"
        options={{
          title: 'SOS / Emergência',
          headerLeft: () => renderBackButton(),
          contentStyle: conteudoSemBarraLateral,
        }}
      />

      <Stack.Screen
        name="desempenho"
        options={{
          title: 'Meu Desempenho',
          headerLeft: () => renderBackButton(),
          contentStyle: conteudoSemBarraLateral,
        }}
      />

      <Stack.Screen
        name="ajuda"
        options={{
          title: 'Ajuda',
          headerLeft: () => renderBackButton(),
          contentStyle: conteudoSemBarraLateral,
        }}
      />

      {/*
        Nota: Telas de tabs (_screens/) são acessadas via (tabs)/.
        O mapa-rota do motorista é a tab Mapa, não uma tela separada.
      */}
    </Stack>
  );
}
