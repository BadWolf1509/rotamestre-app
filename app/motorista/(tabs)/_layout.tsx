/**
 * Tab Layout para Motorista
 * Bottom Tab Navigation com 4 tabs principais
 */
import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ColorValue,
  Platform,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NotificationBell } from '@/components/NotificationBell';
import { useDrawerMenu } from '@/context/DrawerMenuContext';
import { NavegacaoTelaCheiaContext } from '@/context/NavegacaoTelaCheiaContext';
import { getParadasAFazer } from '@/context/route-status/calculations';
import { useRouteStatus } from '@/context/RouteStatusContext';
import { logger } from '@/lib/logger';
import { useUnistyles } from '@/utils/styles';

// Parte fixa da altura da tab bar: paddingTop 8 + item 4 + 4 + ícone 28
// (a caixa do react-navigation) + margem do rótulo 2 + folga 4 para os
// descendentes (no moto g15, em 2.0, o "p" de Mapa encostava na barra do
// sistema sem ela). A linha do rótulo soma por cima, na escala da fonte do
// sistema (até o teto).
const ALTURA_FIXA_TAB_BAR = 50;
const ESCALA_MAX_ROTULO = 1.3;

type IconName = keyof typeof Ionicons.glyphMap;

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const { openDrawer } = useDrawerMenu();
  const routeStatus = useRouteStatus();
  const { theme } = useUnistyles();
  const [telaCheia, setTelaCheia] = useState(false);
  const valorTelaCheia = useMemo(() => ({ setTelaCheia }), []);

  // Debug: Log insets para verificar se estão corretos
  useEffect(() => {
    if (__DEV__ && Platform.OS === 'android') {
      logger.debug('Safe area insets', insets);
    }
  }, [insets]);

  // Selo da aba Paradas: a parada atual (em_andamento) também é a fazer. Só
  // com as pendentes, o número sumia ao iniciar uma rota de uma parada.
  const paradasAFazer = getParadasAFazer(routeStatus?.paradas ?? []).length;

  // Função para renderizar ícone com suporte a outline/filled
  const renderTabIcon = (
    name: IconName,
    nameOutline: IconName,
    color: ColorValue,
    focused: boolean,
  ) => (
    // ColorValue (RN 0.88) inclui number e null, que o Ionicons não aceita;
    // a barra de abas sempre entrega string.
    <Ionicons
      name={focused ? name : nameOutline}
      size={24}
      color={typeof color === 'string' ? color : undefined}
    />
  );

  // Rótulo próprio: o Label padrão só repassa `allowFontScaling`. Com altura
  // fixa e sem teto de escala, o rótulo ficava cortado atrás da barra de
  // navegação do Android (já em 1.0, e mais com a fonte do sistema em 2.0).
  const linhaRotulo = Math.round(theme.typography.xs * 1.4);
  const alturaTabBar =
    ALTURA_FIXA_TAB_BAR +
    Math.ceil(linhaRotulo * Math.min(fontScale, ESCALA_MAX_ROTULO));
  const renderTabLabel = ({
    color,
    children,
  }: {
    color: ColorValue;
    children: string;
  }) => (
    <Text
      numberOfLines={1}
      maxFontSizeMultiplier={ESCALA_MAX_ROTULO}
      style={{
        color,
        textAlign: 'center',
        fontSize: theme.typography.xs,
        lineHeight: linhaRotulo,
        fontFamily: theme.typography.fontSansSemiBold,
        marginTop: 2,
      }}
    >
      {children}
    </Text>
  );

  return (
    <NavegacaoTelaCheiaContext.Provider value={valorTelaCheia}>
      <Tabs
        screenOptions={{
          headerShown: !telaCheia,
          // Celular deitado: a barra do sistema fica na lateral e, com o app de
          // borda a borda, cobria o começo dos textos e o botão "Concluir". O
          // cabeçalho e a barra de abas já descontam o inset; o conteúdo, não.
          sceneStyle: {
            paddingLeft: insets.left,
            paddingRight: insets.right,
            backgroundColor: theme.colors.gray50,
          },
          tabBarActiveTintColor: theme.colors.primary,
          tabBarInactiveTintColor: theme.colors.gray400,
          tabBarStyle: telaCheia
            ? { display: 'none' }
            : {
                height: alturaTabBar + insets.bottom,
                paddingBottom: insets.bottom,
                paddingTop: 8,
                backgroundColor: theme.colors.white,
                borderTopWidth: 1,
                borderTopColor: theme.colors.gray200,
                ...Platform.select({
                  ios: {
                    shadowColor: theme.colors.black,
                    shadowOffset: { width: 0, height: -2 },
                    shadowOpacity: 0.1,
                    shadowRadius: 4,
                  },
                  android: {
                    elevation: 8,
                  },
                }),
              },
          tabBarLabel: renderTabLabel,
          tabBarItemStyle: {
            paddingVertical: 4,
          },
          headerStyle: {
            backgroundColor: theme.colors.primary,
          },
          headerTintColor: theme.colors.white,
          headerTitleStyle: {
            fontFamily: theme.typography.fontSansBold,
            fontSize: theme.typography.lg,
          },
          headerLeft: () => (
            <Pressable
              onPress={openDrawer}
              style={{ paddingHorizontal: 16, paddingVertical: 8 }}
              hitSlop={8}
              testID="menu-button"
              accessibilityLabel="menu"
            >
              <Ionicons name="menu" size={24} color={theme.colors.white} />
            </Pressable>
          ),
          headerRight: () => (
            <View style={{ paddingRight: 8, paddingVertical: 4 }}>
              <NotificationBell variant="mobile" />
            </View>
          ),
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Início',
            headerTitle: 'Início',
            tabBarAccessibilityLabel: 'tab-inicio',
            tabBarIcon: ({ color, focused }) =>
              renderTabIcon('home', 'home-outline', color, focused),
          }}
        />

        <Tabs.Screen
          name="paradas"
          options={{
            title: 'Paradas',
            headerTitle: 'Paradas',
            tabBarAccessibilityLabel: 'tab-paradas',
            tabBarIcon: ({ color, focused }) =>
              renderTabIcon('list', 'list-outline', color, focused),
            tabBarBadge: paradasAFazer > 0 ? paradasAFazer : undefined,
            // O selo tem caixa fixa (18 dp): com a fonte do sistema em 2.0 o
            // dígito crescia e encobria o ícone. Sem escala, o dígito (xs)
            // continua cabendo na caixa. O rótulo é nosso e tem o teto 1.3.
            tabBarAllowFontScaling: false,
            tabBarBadgeStyle: {
              backgroundColor: theme.colors.secondaryDark, // contraste 4.5:1 com texto branco
              color: theme.colors.white,
              fontSize: theme.typography.xs,
              fontFamily: theme.typography.fontSansBold,
              minWidth: 18,
              height: 18,
              borderRadius: 9,
            },
          }}
        />

        <Tabs.Screen
          name="mapa"
          options={{
            title: 'Mapa',
            headerTitle: 'Mapa',
            tabBarAccessibilityLabel: 'tab-mapa',
            tabBarIcon: ({ color, focused }) =>
              renderTabIcon('map', 'map-outline', color, focused),
          }}
        />

        <Tabs.Screen
          name="historico"
          options={{
            title: 'Histórico',
            headerTitle: 'Histórico',
            tabBarAccessibilityLabel: 'tab-historico',
            tabBarIcon: ({ color, focused }) =>
              renderTabIcon('time', 'time-outline', color, focused),
          }}
        />
      </Tabs>
    </NavegacaoTelaCheiaContext.Provider>
  );
}
