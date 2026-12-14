import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useLocation, useNavigate } from '@tanstack/react-router';
import type React from 'react';
import { useCallback, useRef, useState } from 'react';
import Keybinding from 'react-keybinding-component';

import LibraryAPI from '../api/LibraryAPI';
import useLibraryStore from '../lib/store';
import useUIStore from '../lib/ui-store';
import { isCtrlKey } from '../lib/utils-events';
import Icon from './Icon';

export default function Search() {
  const search = useLibraryStore((state) => state.search);
  const openQuickSearch = useUIStore((state) => state.openQuickSearch);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const { t } = useLingui();
  const location = useLocation();
  const navigate = useNavigate();

  const hasQuery = search.length > 0;

  const onClear = useCallback(() => {
    LibraryAPI.search('');
    if (location.pathname === '/search') {
      void navigate({ to: '/search', search: { q: '' }, replace: true });
    }
  }, [location.pathname, navigate]);

  const onChange = useCallback<React.ChangeEventHandler<HTMLInputElement>>(
    (event) => {
      const value = event.currentTarget.value;
      LibraryAPI.search(value);
      if (location.pathname === '/search') {
        void navigate({ to: '/search', search: { q: value }, replace: true });
      }
    },
    [location.pathname, navigate],
  );

  const onFocus = useCallback<React.FocusEventHandler<HTMLInputElement>>(
    (e) => {
      setIsFocused(true);
      e.currentTarget.select();
    },
    [],
  );

  const onBlur = useCallback(() => {
    setIsFocused(false);
  }, []);

  const onKeyDown = useCallback<React.KeyboardEventHandler<HTMLInputElement>>(
    (event) => {
      if (event.key === 'Enter') {
        const trimmed = search.trim();
        if (trimmed.length > 0) {
          void navigate({ to: '/search', search: { q: search } });
        }
      } else if (event.key === 'Escape') {
        onClear();
        event.currentTarget.blur();
      }
    },
    [navigate, onClear, search],
  );

  // ctrl/cmd+f or ctrl/cmd+k shortcut
  const onKey = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    if (isCtrlKey(e) && (key === 'f' || key === 'k')) {
      e.preventDefault();
      inputRef.current?.select();
    }
  };

  return (
    <div {...stylex.props(styles.wrapper)}>
      <div
        {...stylex.props(
          styles.container,
          (isFocused || hasQuery) && styles.containerFocused,
        )}
      >
        <span {...stylex.props(styles.leadingIcon)} aria-hidden="true">
          <Icon name="search" size={16} />
        </span>
        <input
          type="text"
          placeholder={t`Search songs, artists or albums`}
          value={search}
          onChange={onChange}
          onFocus={onFocus}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          onMouseUp={(e) => e.preventDefault()}
          spellCheck={false}
          ref={inputRef}
          aria-label={t`Search library`}
          {...stylex.props(styles.input)}
        />
        {!hasQuery && (
          <button
            type="button"
            onClick={openQuickSearch}
            title={t`Quick search curtain (/)`}
            aria-label={t`Quick search curtain`}
            {...stylex.props(styles.slashBtn)}
          >
            /
          </button>
        )}
        {hasQuery && (
          <button
            type="button"
            {...stylex.props(styles.clear)}
            onClick={onClear}
            title={t`Clear search`}
            aria-label={t`Clear search`}
          >
            &times;
          </button>
        )}
        <Keybinding preventInputConflict onKey={onKey} />
      </div>
    </div>
  );
}

const styles = stylex.create({
  wrapper: {
    position: 'relative',
    width: '100%',
    maxWidth: '420px',
  },
  container: {
    position: 'relative',
    width: '100%',
    height: '34px',
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    paddingInlineStart: '12px',
    paddingInlineEnd: '8px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container)',
      ':hover': 'var(--md-sys-color-surface-container-high)',
      ':focus-within': 'var(--md-sys-color-surface-container-high)',
    },
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 32%, transparent)',
    transitionProperty: 'background-color, border-color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  containerFocused: {
    borderColor: 'var(--md-sys-color-primary)',
  },
  leadingIcon: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    color: 'var(--md-sys-color-on-surface-variant)',
    pointerEvents: 'none',
  },
  input: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    outlineStyle: 'none',
  },
  slashBtn: {
    flexShrink: 0,
    minWidth: '22px',
    height: '22px',
    paddingInline: '6px',
    borderRadius: 'var(--radius-sm)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container-highest)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 700,
    cursor: 'pointer',
  },
  clear: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '22px',
    height: '22px',
    flexShrink: 0,
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container-highest)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    padding: 0,
    fontSize: '16px',
    lineHeight: 1,
  },
});
