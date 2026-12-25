// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import RepoTable from './RepoTable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    await i18n.changeLanguage('fr');
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

describe('RepoTable without any configured repository', () => {
  it('shows the notice alone when stale, never an empty table', () => {
    act(() => {
      root.render(<RepoTable repos={[]} statuses={[]} sites={[]} stale now={new Date()} />);
    });
    expect(container.querySelector('table')).toBeNull();
    expect(container.textContent).toBe('État des dépôts indisponible : GitHub n’a pas répondu.');
  });

  it('shows nothing otherwise', () => {
    act(() => {
      root.render(<RepoTable repos={[]} statuses={[]} sites={[]} now={new Date()} />);
    });
    expect(container.innerHTML).toBe('');
  });
});
