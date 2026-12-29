import { fireEvent, render } from '@testing-library/react-native';

import { Alert } from '../Alert';

describe('Alert accessibility', () => {
  it('action button has accessibilityLabel matching actionLabel', () => {
    const { getByLabelText } = render(
      <Alert
        message="Test"
        actionLabel="Confirmar"
        onAction={() => {}}
        onClose={() => {}}
      />,
    );
    expect(getByLabelText('Confirmar')).toBeTruthy();
  });

  it('close button has accessibilityLabel "Fechar alerta"', () => {
    const { getByLabelText } = render(
      <Alert message="Test" onClose={() => {}} />,
    );
    expect(getByLabelText('Fechar alerta')).toBeTruthy();
  });

  // O "×" do canto direito ficava sob o botão flutuante da Início.
  it('com closeLabel, dispensa por texto e sem o "×"', () => {
    const onClose = jest.fn();
    const { getByText, queryByLabelText } = render(
      <Alert message="Test" closeLabel="Agora não" onClose={onClose} />,
    );

    expect(queryByLabelText('Fechar alerta')).toBeNull();
    fireEvent.press(getByText('Agora não'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
