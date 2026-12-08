/**
 * Tests for ParadaCardCompact.tsx
 * Card compacto de parada
 */

import { render, fireEvent } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import React from 'react';
import { Image, StyleSheet } from 'react-native';

import { contraste } from '@/test-utils/contraste';

import { ParadaCardCompact } from '../ParadaCardCompact';

import type { Parada } from '../types';

// Mock dependencies
// `expo-linking` é mockado no `jest.setup.js`, com as quatro funções devolvendo
// Promise como na API real. O mock local que ficava aqui devolvia `undefined` e
// quebrava quem trata a rejeição do `openURL`.

jest.mock('@/utils/styles', () => {
  const theme = {
    colors: {
      primary: '#284093',
      secondary: '#f7a02a',
      success: '#10b981',
      warning: '#f7a02a',
      info: '#3b82f6',
      error: '#ef4444',
      white: '#ffffff',
      gray50: '#f9fafb',
      gray100: '#f3f4f6',
      gray200: '#e5e7eb',
      gray400: '#9ca3af',
      gray500: '#6b7280',
      gray600: '#4b5563',
      gray700: '#374151',
      gray900: '#111827',
      infoBg: '#dbeafe',
      warningBg: '#fef3c7',
      warningText: '#b45309',
      onWarning: '#111827',
      infoText: '#1d4ed8',
      successDark: '#047857',
      errorText: '#b91c1c',
    },
    spacing: { xs: 4, sm: 8, md: 12, lg: 16 },
    typography: {
      fontSize: { xs: 12, sm: 14, base: 16 },
      fontSansSemiBold: 'System-SemiBold',
    },
    borderRadius: { sm: 8, md: 10, full: 9999 },
    components: {
      badge: {
        size: {
          small: { paddingHorizontal: 6, paddingVertical: 2 },
          medium: { paddingHorizontal: 10, paddingVertical: 4 },
        },
      },
    },
  };

  return {
    useUnistyles: () => ({ theme }),
    StyleSheet: {
      create: (fn: (t: typeof theme) => Record<string, unknown>) => fn(theme),
    },
  };
});

// Mock Ionicons
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => {
    const { Text } = require('react-native');
    return <Text testID={`icon-${name}`}>{name}</Text>;
  },
}));

// Mock useSignedUrl — default: url null (no photo)
const mockUseSignedUrl = jest.fn(() => ({
  url: null as string | null,
  loading: false,
  error: false,
}));

jest.mock('@/hooks/storage/useSignedUrl', () => ({
  useSignedUrl: (...args: unknown[]) => mockUseSignedUrl(...args),
}));

describe('ParadaCardCompact', () => {
  const mockParada: Parada = {
    id: 'parada-1',
    ordem: 1,
    endereco: 'Rua das Flores, 123, Centro, São Paulo - SP',
    tipo: 'entrega',
    status: 'pendente',
    latitude: -23.56,
    longitude: -46.64,
    destinatario: 'Joao Silva',
    telefone: '(11) 99999-8888',
    observacoes: 'Deixar na portaria',
  };

  const defaultProps = {
    parada: mockParada,
    index: 0,
    onImagePress: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // Default: hook returns null (no signed url)
    mockUseSignedUrl.mockReturnValue({
      url: null,
      loading: false,
      error: false,
    });
  });

  describe('Renderização', () => {
    it('deve renderizar o card compacto com informações básicas', () => {
      const { getByText, getByTestId, queryByText } = render(
        <ParadaCardCompact {...defaultProps} />,
      );

      expect(getByText('1')).toBeTruthy(); // ordem
      expect(getByTestId('icon-cube')).toBeTruthy();
      expect(getByText('Pendente')).toBeTruthy();
      expect(queryByText('Pend')).toBeNull();
    });

    it('o badge de status fica centralizado na linha, não no topo', () => {
      const { getByTestId } = render(<ParadaCardCompact {...defaultProps} />);

      const estilo = StyleSheet.flatten(
        getByTestId('parada-status-badge').props.style,
      );
      expect(estilo.alignSelf).toBe('center');
    });

    it('pendente: texto do selo em warningText e número da ordem em onWarning', () => {
      const { getByText } = render(<ParadaCardCompact {...defaultProps} />);

      expect(StyleSheet.flatten(getByText('Pendente').props.style).color).toBe(
        '#b45309',
      );
      expect(StyleSheet.flatten(getByText('1').props.style).color).toBe(
        '#111827',
      );
    });

    it.each(['pendente', 'em_andamento', 'concluida', 'pulada'] as const)(
      '%s: o número da ordem passa de 4,5:1 sobre o círculo',
      (statusDaParada) => {
        const { getByText } = render(
          <ParadaCardCompact
            {...defaultProps}
            parada={{ ...mockParada, status: statusDaParada }}
          />,
        );

        const numero = getByText('1');
        const circulo = StyleSheet.flatten(numero.parent?.parent?.props.style);
        const corDoNumero = StyleSheet.flatten(numero.props.style).color;
        expect(
          contraste(corDoNumero as string, circulo.backgroundColor as string),
        ).toBeGreaterThanOrEqual(4.5);
      },
    );

    it('em andamento: texto do selo em infoText', () => {
      const { getByText } = render(
        <ParadaCardCompact
          {...defaultProps}
          parada={{ ...mockParada, status: 'em_andamento' }}
        />,
      );

      expect(
        StyleSheet.flatten(getByText('Em andamento').props.style).color,
      ).toBe('#1d4ed8');
    });

    it('deve truncar endereço longo', () => {
      const { getByText } = render(<ParadaCardCompact {...defaultProps} />);

      // Endereço truncado em 45 caracteres + ...
      expect(getByText(/Rua das Flores/)).toBeTruthy();
    });

    it('deve exibir destinatário', () => {
      const { getByText } = render(<ParadaCardCompact {...defaultProps} />);

      fireEvent.press(getByText(/Rua das Flores/));
      expect(getByText('Joao Silva')).toBeTruthy();
    });

    it('deve exibir telefone', () => {
      const { getByText } = render(<ParadaCardCompact {...defaultProps} />);

      fireEvent.press(getByText(/Rua das Flores/));
      expect(getByText('(11) 99999-8888')).toBeTruthy();
    });

    it('deve exibir tag RETIRADA para paradas de retirada', () => {
      const paradaRetirada = { ...mockParada, tipo: 'retirada' as const };
      const { getByTestId } = render(
        <ParadaCardCompact {...defaultProps} parada={paradaRetirada} />,
      );

      expect(getByTestId('icon-swap-horizontal')).toBeTruthy();
    });

    it('deve exibir status Concluída para paradas concluídas', () => {
      const onEdit = jest.fn();
      const onRemove = jest.fn();
      const paradaConcluida = { ...mockParada, status: 'concluida' };

      const { getByText, queryByText } = render(
        <ParadaCardCompact
          {...defaultProps}
          parada={paradaConcluida}
          rotaStatus="em_andamento"
          onEdit={onEdit}
          onRemove={onRemove}
        />,
      );

      expect(getByText('Concluída')).toBeTruthy();
      expect(queryByText('OK')).toBeNull();

      // Expandir
      fireEvent.press(getByText(/Rua das Flores/));

      // Nao deve ter botoes de edicao
      expect(queryByText('Editar')).toBeNull();
      expect(queryByText('Remover')).toBeNull();
    });

    it('deve exibir status "Em andamento" para paradas em andamento', () => {
      const paradaEmAndamento = { ...mockParada, status: 'em_andamento' };
      const { getByText, queryByText } = render(
        <ParadaCardCompact {...defaultProps} parada={paradaEmAndamento} />,
      );

      expect(getByText('Em andamento')).toBeTruthy();
      expect(queryByText('Em rota')).toBeNull();
    });
  });

  describe('Expansão do card', () => {
    it('deve expandir ao clicar no card', () => {
      const onPress = jest.fn();
      const { getByText, queryByText } = render(
        <ParadaCardCompact {...defaultProps} onPress={onPress} />,
      );

      // Inicialmente nao deve mostrar observacoes
      expect(queryByText('Deixar na portaria')).toBeNull();

      // Clicar para expandir
      fireEvent.press(getByText(/Rua das Flores/));

      // Agora deve mostrar observacoes
      expect(getByText('Deixar na portaria')).toBeTruthy();
      expect(onPress).toHaveBeenCalledWith('parada-1');
    });

    it('deve mostrar endereço completo quando expandido', () => {
      const { getByText, getAllByText } = render(
        <ParadaCardCompact {...defaultProps} />,
      );

      // Expandir
      fireEvent.press(getByText(/Rua das Flores/));

      // Deve mostrar endereco completo (pode aparecer mais de uma vez)
      expect(getAllByText(/Rua das Flores/).length).toBeGreaterThan(0);
    });
  });

  describe('Interações com telefone', () => {
    it('deve abrir ligação ao clicar no telefone', () => {
      const { getByText } = render(<ParadaCardCompact {...defaultProps} />);

      // Expandir primeiro
      fireEvent.press(getByText(/Rua das Flores/));

      // Clicar em Ligar
      fireEvent.press(getByText('Ligar'));

      expect(Linking.openURL).toHaveBeenCalledWith('tel:11999998888');
    });

    it('B-GES-4: WhatsApp com DDD 55 (RS) recebe o código do país', () => {
      const { getByText } = render(
        <ParadaCardCompact
          {...defaultProps}
          parada={{ ...defaultProps.parada, telefone: '(55) 99999-8888' }}
        />,
      );
      fireEvent.press(getByText(/Rua das Flores/));

      fireEvent.press(getByText('WhatsApp'));

      expect(Linking.openURL).toHaveBeenCalledWith(
        'https://wa.me/5555999998888',
      );
    });
  });

  describe('Ações de edição', () => {
    it('deve exibir botão Editar para paradas pendentes em rotas editáveis', () => {
      const onEdit = jest.fn();
      const { getByText } = render(
        <ParadaCardCompact
          {...defaultProps}
          rotaStatus="pendente"
          onEdit={onEdit}
        />,
      );

      // Expandir
      fireEvent.press(getByText(/Rua das Flores/));

      // Deve ter botao Editar
      expect(getByText('Editar')).toBeTruthy();

      fireEvent.press(getByText('Editar'));
      expect(onEdit).toHaveBeenCalledWith(mockParada);
    });

    it('deve exibir botão Remover para paradas pendentes', () => {
      const onRemove = jest.fn();
      const { getByText } = render(
        <ParadaCardCompact
          {...defaultProps}
          rotaStatus="pendente"
          onRemove={onRemove}
        />,
      );

      // Expandir
      fireEvent.press(getByText(/Rua das Flores/));

      // Deve ter botao Remover
      expect(getByText('Remover')).toBeTruthy();

      fireEvent.press(getByText('Remover'));
      expect(onRemove).toHaveBeenCalledWith(mockParada);
    });

    it('não deve exibir ações de edição para paradas concluídas', () => {
      const onEdit = jest.fn();
      const onRemove = jest.fn();
      const paradaConcluida = { ...mockParada, status: 'concluida' };

      const { getByText, queryByText } = render(
        <ParadaCardCompact
          {...defaultProps}
          parada={paradaConcluida}
          rotaStatus="em_andamento"
          onEdit={onEdit}
          onRemove={onRemove}
        />,
      );

      // Expandir
      fireEvent.press(getByText(/Rua das Flores/));

      // Não deve ter botões de edição
      expect(queryByText('Editar')).toBeNull();
      expect(queryByText('Remover')).toBeNull();
    });
  });

  describe('Parada feita ou rota fechada: sem Editar/Remover (G4)', () => {
    it.each([
      ['pulada', 'em_andamento'],
      ['em_andamento', 'em_andamento'],
      ['pendente', 'concluida'],
      ['pendente', 'cancelada'],
      ['pendente', 'nao_executada'],
    ])('parada %s em rota %s: os botões não aparecem', (paradaStatus, rota) => {
      const { getByText, queryByText } = render(
        <ParadaCardCompact
          {...defaultProps}
          parada={{ ...mockParada, status: paradaStatus }}
          rotaStatus={rota}
          onEdit={jest.fn()}
          onRemove={jest.fn()}
        />,
      );

      fireEvent.press(getByText(/Rua das Flores/));

      expect(queryByText('Editar')).toBeNull();
      expect(queryByText('Remover')).toBeNull();
    });

    it('o motorista conclui a parada com o card aberto: os botões somem no mesmo card', () => {
      const props = {
        ...defaultProps,
        rotaStatus: 'em_andamento',
        onEdit: jest.fn(),
        onRemove: jest.fn(),
      };
      const { getByText, queryByText, rerender } = render(
        <ParadaCardCompact {...props} />,
      );
      fireEvent.press(getByText(/Rua das Flores/));
      expect(getByText('Remover')).toBeTruthy();

      rerender(
        <ParadaCardCompact
          {...props}
          parada={{ ...mockParada, status: 'concluida' }}
        />,
      );

      expect(queryByText('Editar')).toBeNull();
      expect(queryByText('Remover')).toBeNull();
    });

    it('edição feita em outra aba (destinatário) aparece no card sem remontar', () => {
      const { getByText, queryByText, rerender } = render(
        <ParadaCardCompact {...defaultProps} rotaStatus="pendente" />,
      );
      fireEvent.press(getByText(/Rua das Flores/));

      rerender(
        <ParadaCardCompact
          {...defaultProps}
          rotaStatus="pendente"
          parada={{ ...mockParada, destinatario: 'Destinatário Novo' }}
        />,
      );

      expect(queryByText(/Destinatário Novo/)).toBeTruthy();
    });
  });

  describe('Foto da entrega', () => {
    it('deve exibir thumbnail quando useSignedUrl retorna url assinada', () => {
      mockUseSignedUrl.mockReturnValue({
        url: 'https://signed.supabase.co/foto.jpg',
        loading: false,
        error: false,
      });
      const paradaComFoto = {
        ...mockParada,
        status: 'concluida',
        foto_url: 'u/r/p.jpg',
      };
      const { getByText } = render(
        <ParadaCardCompact {...defaultProps} parada={paradaComFoto} />,
      );

      fireEvent.press(getByText(/Rua das Flores/));
      expect(getByText('Ver foto')).toBeTruthy();
    });

    it('deve renderizar Image com a uri assinada retornada pelo hook', () => {
      const signedUrl = 'https://signed.supabase.co/foto.jpg';
      mockUseSignedUrl.mockReturnValue({
        url: signedUrl,
        loading: false,
        error: false,
      });
      const paradaComFoto = {
        ...mockParada,
        status: 'concluida',
        foto_url: 'u/r/p.jpg',
      };
      const { getByText, UNSAFE_getByType } = render(
        <ParadaCardCompact {...defaultProps} parada={paradaComFoto} />,
      );

      // Expandir para mostrar foto
      fireEvent.press(getByText(/Rua das Flores/));

      const img = UNSAFE_getByType(Image);
      expect(img.props.source).toEqual({ uri: signedUrl });
    });

    it('deve chamar onImagePress com a url assinada ao clicar em Ver foto', () => {
      const signedUrl = 'https://signed.supabase.co/foto.jpg';
      mockUseSignedUrl.mockReturnValue({
        url: signedUrl,
        loading: false,
        error: false,
      });
      const onImagePress = jest.fn();
      const paradaComFoto = {
        ...mockParada,
        status: 'concluida',
        foto_url: 'u/r/p.jpg',
      };
      const { getByText } = render(
        <ParadaCardCompact
          {...defaultProps}
          parada={paradaComFoto}
          onImagePress={onImagePress}
        />,
      );

      // Expandir
      fireEvent.press(getByText(/Rua das Flores/));

      // Clicar em Ver foto
      fireEvent.press(getByText('Ver foto'));

      expect(onImagePress).toHaveBeenCalledWith(signedUrl);
    });

    it('deve chamar onImagePress com a url assinada ao clicar na thumbnail', () => {
      const signedUrl = 'https://signed.supabase.co/foto.jpg';
      mockUseSignedUrl.mockReturnValue({
        url: signedUrl,
        loading: false,
        error: false,
      });
      const onImagePress = jest.fn();
      const paradaComFoto = {
        ...mockParada,
        status: 'concluida',
        foto_url: 'u/r/p.jpg',
      };
      const { getByText, UNSAFE_getByType } = render(
        <ParadaCardCompact
          {...defaultProps}
          parada={paradaComFoto}
          onImagePress={onImagePress}
        />,
      );

      // Expandir
      fireEvent.press(getByText(/Rua das Flores/));

      // Clicar na imagem thumbnail
      fireEvent.press(UNSAFE_getByType(Image));

      expect(onImagePress).toHaveBeenCalledWith(signedUrl);
    });

    it('deve exibir indicador de foto ausente quando hook retorna url null', () => {
      mockUseSignedUrl.mockReturnValue({
        url: null,
        loading: false,
        error: false,
      });
      const paradaSemFoto = {
        ...mockParada,
        status: 'concluida',
        foto_url: null,
      };
      const { getByText } = render(
        <ParadaCardCompact {...defaultProps} parada={paradaSemFoto} />,
      );

      fireEvent.press(getByText(/Rua das Flores/));
      expect(getByText('Sem foto registrada')).toBeTruthy();
    });

    it('deve exibir placeholder quando loading=true (foto ainda resolvendo)', () => {
      // Pin intentional behavior: during signed URL resolution, show placeholder
      mockUseSignedUrl.mockReturnValue({
        url: null,
        loading: true,
        error: false,
      });
      const paradaComFoto = {
        ...mockParada,
        status: 'concluida',
        foto_url: 'u/r/p.jpg',
      };
      const { getByText, UNSAFE_queryByType } = render(
        <ParadaCardCompact {...defaultProps} parada={paradaComFoto} />,
      );

      // Expandir
      fireEvent.press(getByText(/Rua das Flores/));

      // While loading, no photo image should be shown
      expect(UNSAFE_queryByType(Image)).toBeNull();
      // And placeholder should appear since concluida + no url yet
      expect(getByText('Sem foto registrada')).toBeTruthy();
    });

    it('deve limpar imageError e voltar a exibir a foto quando fotoUrl muda', () => {
      const signedUrl1 = 'https://signed.supabase.co/foto-1.jpg';
      const signedUrl2 = 'https://signed.supabase.co/foto-2.jpg';
      mockUseSignedUrl.mockReturnValue({
        url: signedUrl1,
        loading: false,
        error: false,
      });
      const paradaComFoto = {
        ...mockParada,
        status: 'concluida',
        foto_url: 'u/r/p1.jpg',
      };
      const { getByText, UNSAFE_getByType, rerender } = render(
        <ParadaCardCompact {...defaultProps} parada={paradaComFoto} />,
      );

      fireEvent.press(getByText(/Rua das Flores/));
      fireEvent(UNSAFE_getByType(Image), 'error');
      expect(getByText('Sem foto registrada')).toBeTruthy();

      mockUseSignedUrl.mockReturnValue({
        url: signedUrl2,
        loading: false,
        error: false,
      });
      rerender(
        <ParadaCardCompact
          {...defaultProps}
          parada={{ ...paradaComFoto, foto_url: 'u/r/p2.jpg' }}
        />,
      );

      expect(UNSAFE_getByType(Image).props.source).toEqual({
        uri: signedUrl2,
      });
    });
  });

  describe('Card Selecionado', () => {
    it('deve aceitar prop selected', () => {
      const { getByText } = render(
        <ParadaCardCompact {...defaultProps} selected={true} />,
      );

      expect(getByText('1')).toBeTruthy();
    });
  });

  describe('Parada sem detalhes extras', () => {
    it('deve renderizar sem problemas quando não há extras', () => {
      const paradaMinima: Parada = {
        id: 'parada-2',
        ordem: 2,
        endereco: 'Rua Simples',
        tipo: 'entrega',
        status: 'pendente',
        latitude: -23.55,
        longitude: -46.63,
      };

      const { getByText } = render(
        <ParadaCardCompact {...defaultProps} parada={paradaMinima} />,
      );

      expect(getByText('Rua Simples')).toBeTruthy();
      // Não deve mostrar telefone ou destinatário
    });
  });

  describe('Observação do pulo (Migration 73)', () => {
    const pulada: Parada = {
      ...mockParada,
      status: 'pulada',
      motivo_skip: 'cliente_ausente',
      observacoes: 'Portão azul',
      observacao_pulo: 'Ficou para amanhã',
    };

    it('parada pulada mostra a observação do gestor e o texto do motorista', () => {
      const { getByText } = render(
        <ParadaCardCompact {...defaultProps} parada={pulada} />,
      );
      fireEvent.press(getByText(/Rua das Flores/));
      expect(getByText('Portão azul')).toBeTruthy();
      expect(getByText('Motorista: Ficou para amanhã')).toBeTruthy();
    });

    it('parada pulada sem observacao_pulo não mostra linha do motorista', () => {
      const { getByText, queryByText } = render(
        <ParadaCardCompact
          {...defaultProps}
          parada={{ ...pulada, observacao_pulo: null }}
        />,
      );
      fireEvent.press(getByText(/Rua das Flores/));
      expect(queryByText(/^Motorista:/)).toBeNull();
    });

    it('ParadaCardCompact re-renderiza quando observacao_pulo muda', () => {
      const { getByText, queryByText, rerender } = render(
        <ParadaCardCompact
          {...defaultProps}
          parada={{ ...pulada, observacao_pulo: null }}
        />,
      );
      fireEvent.press(getByText(/Rua das Flores/));
      expect(queryByText(/^Motorista:/)).toBeNull();

      rerender(<ParadaCardCompact {...defaultProps} parada={pulada} />);

      expect(queryByText('Motorista: Ficou para amanhã')).toBeTruthy();
    });
  });
});
