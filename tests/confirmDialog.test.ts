import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GlobalConfirmDialog,
  requestConfirmDelete,
  useConfirmDialogStore,
} from '../src/components/ui/ConfirmDialog';

describe('GlobalConfirmDialog', () => {
  beforeEach(() => {
    useConfirmDialogStore.getState().closeConfirm();
  });

  it('não renderiza quando não há confirmação ativa', () => {
    const html = renderToStaticMarkup(React.createElement(GlobalConfirmDialog));
    expect(html).toBe('');
  });

  it('abre confirmação com título, mensagem e callback corretos', () => {
    const onConfirm = vi.fn();
    requestConfirmDelete({
      title: 'Excluir produto?',
      message: 'Deseja realmente excluir "Cadeira Tiffany"?',
      onConfirm,
    });

    const current = useConfirmDialogStore.getState().current;
    expect(current?.title).toBe('Excluir produto?');
    expect(current?.message).toBe('Deseja realmente excluir "Cadeira Tiffany"?');
    expect(current?.onConfirm).toBe(onConfirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('fecha ao cancelar sem executar a exclusão', () => {
    const onConfirm = vi.fn();
    requestConfirmDelete({
      message: 'Confirmar exclusão?',
      onConfirm,
    });

    expect(useConfirmDialogStore.getState().current).not.toBeNull();
    useConfirmDialogStore.getState().closeConfirm();
    expect(useConfirmDialogStore.getState().current).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
