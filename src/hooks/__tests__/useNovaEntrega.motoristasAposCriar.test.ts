/**
 * Criar uma rota relê os motoristas.
 *
 * A Nova Rota continua montada depois de criar: sem reler, o cartão do
 * motorista que acabou de receber a rota seguia com "0 rotas pendentes" ao
 * montar a próxima (visto nas duas lojas de teste em 27/12/2026).
 */
import { act, renderHook } from '@testing-library/react-native';

import { useNovaEntrega } from '../useNovaEntrega';

const mockAtualizar = jest.fn().mockResolvedValue(undefined);
const mockRecarregar = jest.fn().mockResolvedValue(undefined);
// Identidades estáveis, como as do hook real: array novo a cada render refaz os
// efeitos da tela sem parar.
const mockSelecao = {
  motoristas: [],
  motoristaSelecionado: '',
  setMotoristaSelecionado: jest.fn(),
  isLoading: false,
  reload: mockRecarregar,
  atualizarEmSilencio: mockAtualizar,
};
const mockUsuario = { userData: { id: 'user-1' } };
const mockUnidade = { unidadeAtiva: null, unidadeAtivaData: null };
let mockAoCriar: (rotaId: string) => void = () => {};

jest.mock('@/hooks/nova-entrega', () => ({
  ...jest.requireActual('@/hooks/nova-entrega'),
  useMotoristaSelection: () => mockSelecao,
  useRouteCreation: ({ onSuccess }: { onSuccess: (id: string) => void }) => {
    mockAoCriar = onSuccess;
    return { gerarRota: jest.fn() };
  },
}));
jest.mock('@/hooks/useUnidadeAtiva', () => ({
  useUnidadeAtiva: () => mockUnidade,
}));
jest.mock('@/hooks/useUser', () => ({
  useUser: () => mockUsuario,
}));

it('ao criar a rota, atualiza os motoristas sem esvaziar a tela', () => {
  renderHook(() => useNovaEntrega());
  expect(mockAtualizar).not.toHaveBeenCalled();

  act(() => mockAoCriar('rota-1'));

  expect(mockAtualizar).toHaveBeenCalledTimes(1);
  expect(mockRecarregar).not.toHaveBeenCalled();
});
