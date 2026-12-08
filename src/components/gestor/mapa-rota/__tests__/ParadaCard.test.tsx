/**
 * Tests for ParadaCard.tsx
 * Card de exibição de uma parada
 */

import { render, fireEvent } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import React from 'react';
import { Image } from 'react-native';

import { ParadaCard } from '../ParadaCard';

import type { Parada } from '../types';

// Mock dependencies
// `expo-linking` é mockado no `jest.setup.js`, com as quatro funções devolvendo
// Promise como na API real. O mock local que ficava aqui devolvia `undefined` e
// quebrava quem trata a rejeição do `openURL`.

jest.mock('@/utils/styles', () => {
  const theme = {
    colors: {
      primary: '#284093',
      success: '#10b981',
      warning: '#f7a02a',
      info: '#3b82f6',
      error: '#ef4444',
      white: '#ffffff',
      gray400: '#9ca3af',
      gray500: '#6b7280',
      gray700: '#374151',
      gray900: '#111827',
    },
    spacing: { xs: 4, sm: 8, md: 12, lg: 16 },
    typography: { fontSize: { xs: 12, sm: 14, base: 16 } },
    borderRadius: { md: 10 },
  };

  return {
    useUnistyles: () => ({ theme }),
    StyleSheet: {
      create: (fn: (t: typeof theme) => Record<string, unknown>) => fn(theme),
    },
  };
});

// Mock styles
jest.mock('../styles', () => ({
  styles: {
    paradaCard: {},
    paradaCardSelected: {},
    paradaHeader: {},
    paradaNumero: {},
    paradaNumeroText: {},
    paradaHeaderInfo: {},
    paradaHeaderTop: {},
    paradaEndereco: {},
    paradaTags: {},
    tipoTag: {},
    tipoTagEntrega: {},
    tipoTagRetirada: {},
    tipoTagText: {},
    statusTag: {},
    statusTagConcluida: {},
    statusTagPendente: {},
    statusTagEmAndamento: {},
    statusTagText: {},
    paradaDetalhes: {},
    paradaMetaGrid: {},
    paradaMetaItem: {},
    paradaMetaItemFull: {},
    paradaMetaLabel: {},
    paradaMetaValue: {},
    paradaTelefoneLink: {},
    paradaTelefoneLinkText: {},
    paradaFotoContainer: {},
    paradaFoto: {},
    paradaFotoOverlay: {},
    paradaFotoOverlayIcon: {},
    paradaFotoPlaceholder: {},
    paradaFotoPlaceholderText: {},
    statusTagPulada: {},
    skipReasonContainer: {},
    skipReasonText: {},
  },
}));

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

describe('ParadaCard', () => {
  const mockParada: Parada = {
    id: 'parada-1',
    ordem: 1,
    endereco: 'Rua das Flores, 123',
    tipo: 'entrega',
    status: 'pendente',
    latitude: -23.56,
    longitude: -46.64,
    destinatario: 'João Silva',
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
    it('deve renderizar o card com informações básicas', () => {
      const { getByText } = render(<ParadaCard {...defaultProps} />);

      expect(getByText('Rua das Flores, 123')).toBeTruthy();
      expect(getByText('1')).toBeTruthy(); // ordem
      expect(getByText('Entrega')).toBeTruthy();
      expect(getByText('Pendente')).toBeTruthy();
    });

    it('deve renderizar detalhes do destinatário', () => {
      const { getByText } = render(<ParadaCard {...defaultProps} />);

      expect(getByText('João Silva')).toBeTruthy();
    });

    it('deve renderizar telefone', () => {
      const { getByText } = render(<ParadaCard {...defaultProps} />);

      expect(getByText('(11) 99999-8888')).toBeTruthy();
    });

    it('deve renderizar observações', () => {
      const { getByText } = render(<ParadaCard {...defaultProps} />);

      expect(getByText('Deixar na portaria')).toBeTruthy();
    });

    it('deve exibir tag Retirada para paradas de retirada', () => {
      const paradaRetirada = { ...mockParada, tipo: 'retirada' as const };
      const { getByText } = render(
        <ParadaCard {...defaultProps} parada={paradaRetirada} />,
      );

      expect(getByText('Retirada')).toBeTruthy();
    });

    it('deve exibir status "Concluída" para paradas concluídas', () => {
      const paradaConcluida = { ...mockParada, status: 'concluida' };
      const { getByText } = render(
        <ParadaCard {...defaultProps} parada={paradaConcluida} />,
      );

      // O rótulo é acentuado; o valor 'concluida' (sem acento) é o do banco.
      expect(getByText('Concluída')).toBeTruthy();
    });

    it('deve exibir status "Em andamento" para paradas em andamento', () => {
      const paradaEmAndamento = { ...mockParada, status: 'em_andamento' };
      const { getByText } = render(
        <ParadaCard {...defaultProps} parada={paradaEmAndamento} />,
      );

      expect(getByText('Em andamento')).toBeTruthy();
    });

    it('status fora da lista não some: "status_novo" aparece como "status novo"', () => {
      const paradaNova = { ...mockParada, status: 'status_novo' };
      const { getByText } = render(
        <ParadaCard {...defaultProps} parada={paradaNova} />,
      );

      expect(getByText('status novo')).toBeTruthy();
    });
  });

  describe('Interações com telefone', () => {
    it('deve abrir ligação ao clicar no telefone', () => {
      const { getByText } = render(<ParadaCard {...defaultProps} />);

      fireEvent.press(getByText('(11) 99999-8888'));

      expect(Linking.openURL).toHaveBeenCalledWith('tel:11999998888');
    });

    it('B-GES-4: WhatsApp com DDD 55 (RS) recebe o código do país', () => {
      const { getByTestId } = render(
        <ParadaCard
          {...defaultProps}
          parada={{ ...defaultProps.parada, telefone: '(55) 99999-8888' }}
        />,
      );

      fireEvent.press(getByTestId('parada-whatsapp'));

      expect(Linking.openURL).toHaveBeenCalledWith(
        'https://wa.me/5555999998888',
      );
    });
  });

  describe('Card Selecionado', () => {
    it('deve aplicar estilo selecionado quando selected=true', () => {
      const { getByText } = render(
        <ParadaCard {...defaultProps} selected={true} />,
      );

      expect(getByText('Rua das Flores, 123')).toBeTruthy();
    });
  });

  describe('Callback onPress', () => {
    it('deve chamar onPress ao clicar no card', () => {
      const onPress = jest.fn();
      const { getByText } = render(
        <ParadaCard {...defaultProps} onPress={onPress} />,
      );

      fireEvent.press(getByText('Rua das Flores, 123'));

      expect(onPress).toHaveBeenCalledWith('parada-1');
    });
  });

  describe('Foto da entrega', () => {
    it('deve exibir foto quando useSignedUrl retorna url assinada', () => {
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
      const { queryByTestId } = render(
        <ParadaCard {...defaultProps} parada={paradaComFoto} />,
      );

      expect(queryByTestId('icon-expand-outline')).toBeTruthy();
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
      const { UNSAFE_getByType } = render(
        <ParadaCard {...defaultProps} parada={paradaComFoto} />,
      );

      const img = UNSAFE_getByType(Image);
      expect(img.props.source).toEqual({ uri: signedUrl });
    });

    it('deve chamar onImagePress com a url assinada ao clicar na foto', () => {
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
      const { getByTestId } = render(
        <ParadaCard
          {...defaultProps}
          parada={paradaComFoto}
          onImagePress={onImagePress}
        />,
      );

      const icon = getByTestId('icon-expand-outline');
      let target: any = icon;
      while (target && !target.props?.onPress) {
        target = target.parent;
      }

      expect(target?.props?.onPress).toBeDefined();
      fireEvent.press(target);

      expect(onImagePress).toHaveBeenCalledWith(signedUrl);
    });

    it('deve exibir placeholder quando concluída e hook retorna url null', () => {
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
      const { getByText, getByTestId } = render(
        <ParadaCard {...defaultProps} parada={paradaSemFoto} />,
      );

      expect(getByText('Sem foto registrada')).toBeTruthy();
      expect(getByTestId('icon-camera-outline')).toBeTruthy();
    });

    it('deve exibir placeholder quando concluída e hook retorna url null (path inválido)', () => {
      mockUseSignedUrl.mockReturnValue({
        url: null,
        loading: false,
        error: true,
      });
      const paradaComFoto = {
        ...mockParada,
        status: 'concluida',
        foto_url: 'u/r/broken.jpg',
      };
      const { getByText, getByTestId } = render(
        <ParadaCard {...defaultProps} parada={paradaComFoto} />,
      );

      expect(getByText('Sem foto registrada')).toBeTruthy();
      expect(getByTestId('icon-camera-outline')).toBeTruthy();
    });

    // Legacy: passthrough URL — hook returns the URL as-is (simulated)
    it('deve exibir foto quando foto_url é URL legada (passthrough)', () => {
      const legacyUrl = 'https://example.com/foto.jpg';
      mockUseSignedUrl.mockReturnValue({
        url: legacyUrl,
        loading: false,
        error: false,
      });
      const paradaComFoto = {
        ...mockParada,
        status: 'concluida',
        foto_url: legacyUrl,
      };
      const { queryByTestId } = render(
        <ParadaCard {...defaultProps} parada={paradaComFoto} />,
      );

      expect(queryByTestId('icon-expand-outline')).toBeTruthy();
    });

    it('deve chamar onImagePress com url legada ao clicar na foto (passthrough)', () => {
      const legacyUrl = 'https://example.com/foto.jpg';
      mockUseSignedUrl.mockReturnValue({
        url: legacyUrl,
        loading: false,
        error: false,
      });
      const onImagePress = jest.fn();
      const paradaComFoto = {
        ...mockParada,
        status: 'concluida',
        foto_url: legacyUrl,
      };
      const { getByTestId } = render(
        <ParadaCard
          {...defaultProps}
          parada={paradaComFoto}
          onImagePress={onImagePress}
        />,
      );

      const icon = getByTestId('icon-expand-outline');
      let target: any = icon;
      while (target && !target.props?.onPress) {
        target = target.parent;
      }

      expect(target?.props?.onPress).toBeDefined();
      fireEvent.press(target);

      expect(onImagePress).toHaveBeenCalledWith(legacyUrl);
    });

    it('deve mostrar placeholder enquanto signed URL resolve (loading=true)', () => {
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
        <ParadaCard {...defaultProps} parada={paradaComFoto} />,
      );

      expect(getByText('Sem foto registrada')).toBeTruthy();
      expect(UNSAFE_queryByType(Image)).toBeNull();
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
      const { UNSAFE_getByType, getByText, rerender } = render(
        <ParadaCard {...defaultProps} parada={paradaComFoto} />,
      );

      fireEvent(UNSAFE_getByType(Image), 'error');
      expect(getByText('Sem foto registrada')).toBeTruthy();

      mockUseSignedUrl.mockReturnValue({
        url: signedUrl2,
        loading: false,
        error: false,
      });
      rerender(
        <ParadaCard
          {...defaultProps}
          parada={{ ...paradaComFoto, foto_url: 'u/r/p2.jpg' }}
        />,
      );

      expect(UNSAFE_getByType(Image).props.source).toEqual({
        uri: signedUrl2,
      });
    });
  });

  describe('Parada sem detalhes extras', () => {
    it('deve renderizar sem seção de detalhes quando não há extras', () => {
      const paradaMinima: Parada = {
        id: 'parada-2',
        ordem: 2,
        endereco: 'Rua Simples, 456',
        tipo: 'entrega',
        status: 'pendente',
        latitude: -23.55,
        longitude: -46.63,
      };

      const { getByText, queryByText } = render(
        <ParadaCard {...defaultProps} parada={paradaMinima} />,
      );

      expect(getByText('Rua Simples, 456')).toBeTruthy();
      expect(queryByText('Destinatario')).toBeNull();
      expect(queryByText('Telefone')).toBeNull();
      expect(queryByText('Observacoes')).toBeNull();
    });
  });

  // Celular e tablet: o card ganha as mesmas ações do ParadaCardCompact do
  // desktop, pela mesma regra (`podeAlterarParada`).
  describe('Editar e remover', () => {
    it('parada pendente em rota pendente mostra e dispara editar/remover', () => {
      const onEdit = jest.fn();
      const onRemove = jest.fn();
      const { getByLabelText } = render(
        <ParadaCard
          {...defaultProps}
          rotaStatus="pendente"
          onEdit={onEdit}
          onRemove={onRemove}
        />,
      );

      fireEvent.press(getByLabelText('Editar parada'));
      fireEvent.press(getByLabelText('Remover parada'));

      expect(onEdit).toHaveBeenCalledWith(mockParada);
      expect(onRemove).toHaveBeenCalledWith(mockParada);
    });

    it('parada concluída não mostra editar/remover', () => {
      const { queryByLabelText } = render(
        <ParadaCard
          {...defaultProps}
          parada={{ ...mockParada, status: 'concluida' }}
          rotaStatus="em_andamento"
          onEdit={jest.fn()}
          onRemove={jest.fn()}
        />,
      );

      expect(queryByLabelText('Editar parada')).toBeNull();
      expect(queryByLabelText('Remover parada')).toBeNull();
    });

    it('rota cancelada não mostra editar/remover', () => {
      const { queryByLabelText } = render(
        <ParadaCard
          {...defaultProps}
          rotaStatus="cancelada"
          onEdit={jest.fn()}
          onRemove={jest.fn()}
        />,
      );

      expect(queryByLabelText('Editar parada')).toBeNull();
      expect(queryByLabelText('Remover parada')).toBeNull();
    });

    it('a rota mudar de situação re-renderiza o card (memo)', () => {
      const props = {
        ...defaultProps,
        onEdit: jest.fn(),
        onRemove: jest.fn(),
      };
      const { queryByLabelText, rerender } = render(
        <ParadaCard {...props} rotaStatus="pendente" />,
      );
      expect(queryByLabelText('Editar parada')).toBeTruthy();

      rerender(<ParadaCard {...props} rotaStatus="cancelada" />);

      expect(queryByLabelText('Editar parada')).toBeNull();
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

    it('parada pulada mostra a observação do gestor e, junto do motivo, o texto do motorista', () => {
      const { getByText } = render(
        <ParadaCard {...defaultProps} parada={pulada} />,
      );
      expect(getByText('Portão azul')).toBeTruthy();
      expect(getByText('Cliente ausente')).toBeTruthy();
      expect(getByText('Motorista: Ficou para amanhã')).toBeTruthy();
    });

    it('re-renderiza quando só o observacao_pulo muda', () => {
      const { getByText, rerender } = render(
        <ParadaCard
          {...defaultProps}
          parada={{ ...pulada, observacao_pulo: 'Primeiro' }}
        />,
      );
      expect(getByText('Motorista: Primeiro')).toBeTruthy();
      rerender(
        <ParadaCard
          {...defaultProps}
          parada={{ ...pulada, observacao_pulo: 'Segundo' }}
        />,
      );
      expect(getByText('Motorista: Segundo')).toBeTruthy();
    });

    // O comparador do memo tem de cobrir todo campo exibido: a parada editada
    // pelo gestor (ou o pulo do motorista) chega pelo realtime com o mesmo id
    // e status, e o card ficaria com o texto antigo.
    it.each([
      [
        'motivo_skip',
        { motivo_skip: 'endereco_incorreto' as const },
        'Endereço incorreto',
      ],
      ['observacoes', { observacoes: 'Portão verde' }, 'Portão verde'],
      ['endereco', { endereco: 'Rua Nova, 99' }, 'Rua Nova, 99'],
      ['destinatario', { destinatario: 'Maria Nova' }, 'Maria Nova'],
      ['telefone', { telefone: '83911112222' }, /1111/],
    ])('re-renderiza quando só o %s muda', (_campo, mudanca, esperado) => {
      const { getByText, rerender } = render(
        <ParadaCard {...defaultProps} parada={pulada} />,
      );
      rerender(
        <ParadaCard {...defaultProps} parada={{ ...pulada, ...mudanca }} />,
      );
      expect(getByText(esperado)).toBeTruthy();
    });

    it('parada pulada sem observacao_pulo mostra só o motivo', () => {
      const { getByText, queryByText } = render(
        <ParadaCard
          {...defaultProps}
          parada={{ ...pulada, observacao_pulo: null }}
        />,
      );
      expect(getByText('Cliente ausente')).toBeTruthy();
      expect(queryByText(/^Motorista:/)).toBeNull();
    });
  });
});
