import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useLocation, useNavigate } from '@tanstack/react-router';
import type React from 'react';
import { useCallback, useRef } from 'react';
import Keybinding from 'react-keybinding-component';

import LibraryAPI from '../api/LibraryAPI';
import useLibraryStore from '../lib/store';
import { isCtrlKey } from '../lib/utils-events';
import Icon from './Icon';

export default function Search() {
  const search = useLibraryStore((state) => state.search);
  const inputRef = useRef<HTMLInputElement>(null);
  const { t } = useLingui();
  const location = useLocation();
  const navigate = useNavigate();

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
    (e) => e.currentTarget.select(),
    [],
  );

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

  // ctrl/cmd+f shortcut
  const onKey = (e: KeyboardEvent) => {
    if (isCtrlKey(e) && e.key.toLowerCase() === 'f') {
      if (inputRef.current) {
        inputRef.current.select();
      }
    }
  };

  return (
    <div {...stylex.props(styles.container)}>
      <span {...stylex.props(styles.leadingIcon)} aria-hidden="true">
        <Icon name="search" size={16} />
      </span>
      <input
        type="text"
        placeholder={t`Search songs, artists or albums`}
        value={search}
        onChange={onChange}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onMouseUp={(e) => e.preventDefault()}
        spellCheck={false}
        ref={inputRef}
        aria-label={t`Search library`}
        {...stylex.props(styles.input)}
      />
      {search.length > 0 && (
        <button
          type="button"
          {...stylex.props(styles.clear)}
          onClick={onClear}
          aria-label={t`Clear search`}
        >
          &times;
        </button>
      )}
      <Keybinding preventInputConflict onKey={onKey} />
    </div>
  );
}

const styles = stylex.create({
  container: {
    position: 'relative',
    width: '100%',
    maxWidth: '420px',
    height: '32px',
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    paddingInlineStart: '12px',
    paddingInlineEnd: '6px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container-high)',
      ':focus-within': 'var(--md-sys-color-surface-container-highest)',
    },
    outlineWidth: {
      default: '0px',
      ':focus-within': '2px',
    },
    outlineStyle: {
      default: 'none',
      ':focus-within': 'solid',
    },
    outlineColor: {
      default: 'transparent',
      ':focus-within': 'var(--md-sys-color-primary)',
    },
    transitionProperty: 'background-color',
    transitionDuration: 'var(--md-sys-motion-duration-hover)',
    transitionTimingFunction: 'var(--md-sys-motion-easing-standard)',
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
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    lineHeight: 'var(--md-sys-typescale-body-medium-line-height)',
    outlineStyle: 'none',
  },
  clear: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '24px',
    height: '24px',
    flexShrink: 0,
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'transparent',
      ':hover': 'var(--md-sys-color-surface-container)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    padding: 0,
    fontSize: '16px',
    lineHeight: 1,
  },
});
