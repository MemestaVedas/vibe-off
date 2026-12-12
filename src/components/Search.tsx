import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import { useLocation, useNavigate } from '@tanstack/react-router';
import type React from 'react';
import { useCallback, useRef, useState } from 'react';
import Keybinding from 'react-keybinding-component';

import LibraryAPI from '../api/LibraryAPI';
import useLibraryStore from '../lib/store';
import { isCtrlKey } from '../lib/utils-events';
import Icon from './Icon';

export default function Search() {
  const search = useLibraryStore((state) => state.search);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const { t } = useLingui();
  const location = useLocation();
  const navigate = useNavigate();

  const hasQuery = search.length > 0;
  const isEnergized = isFocused || hasQuery;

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
        aria-hidden="true"
        {...stylex.props(
          styles.energyHalo,
          isEnergized && styles.energyHaloActive,
        )}
      />
      <div
        {...stylex.props(
          styles.container,
          isEnergized && styles.containerEnergized,
        )}
      >
        <span
          {...stylex.props(
            styles.leadingIcon,
            isEnergized && styles.leadingIconActive,
          )}
          aria-hidden="true"
        >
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
        {!isEnergized && (
          <kbd aria-hidden="true" {...stylex.props(styles.shortcutHint)}>
            Ctrl K
          </kbd>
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

const energyBreathe = stylex.keyframes({
  '0%': { opacity: 0.68, transform: 'scale(0.995)' },
  '50%': { opacity: 1, transform: 'scale(1.01)' },
  '100%': { opacity: 0.68, transform: 'scale(0.995)' },
});

const styles = stylex.create({
  wrapper: {
    position: 'relative',
    width: '100%',
    maxWidth: '420px',
  },
  energyHalo: {
    position: 'absolute',
    inset: '-2px',
    borderRadius: 'var(--radius-pill)',
    backgroundImage:
      'linear-gradient(112deg, var(--md-sys-color-energy-start) 0%, var(--md-sys-color-energy-intersection) 24%, var(--md-sys-color-energy-end) 48%, transparent 78%)',
    filter: 'blur(8px)',
    opacity: 0,
    pointerEvents: 'none',
    zIndex: 0,
    transitionProperty: 'opacity',
    transitionDuration: 'var(--motion-duration-effects-default)',
    transitionTimingFunction: 'var(--motion-spring-effects-default)',
  },
  energyHaloActive: {
    opacity: 0.85,
    animationName: {
      default: energyBreathe,
      '@media (prefers-reduced-motion: reduce)': 'none',
    },
    animationDuration: '3.2s',
    animationTimingFunction: 'ease-in-out',
    animationIterationCount: 'infinite',
  },
  container: {
    position: 'relative',
    zIndex: 1,
    width: '100%',
    height: '32px',
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    paddingInlineStart: '12px',
    paddingInlineEnd: '8px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: {
      default: 'var(--surface-glass-bg)',
      ':hover': 'var(--surface-glass-high)',
      ':focus-within': 'var(--surface-glass-high)',
    },
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'inset 0 1px 0 var(--surface-sheen)',
    transitionProperty: 'background-color, box-shadow',
    transitionDuration: 'var(--motion-duration-effects-default)',
    transitionTimingFunction: 'var(--motion-spring-effects-default)',
  },
  containerEnergized: {
    boxShadow:
      'inset 1.5px 0 0 var(--md-sys-color-energy-start), inset 0 1px 0 var(--md-sys-color-energy-intersection), 0 0 14px var(--md-sys-color-energy-wash)',
  },
  leadingIcon: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    color: 'var(--md-sys-color-on-surface-variant)',
    pointerEvents: 'none',
    transitionProperty: 'color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  leadingIconActive: {
    color: 'var(--md-sys-color-energy-start)',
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
  shortcutHint: {
    flexShrink: 0,
    paddingBlock: '2px',
    paddingInline: '6px',
    borderRadius: 'var(--radius-sm)',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent)',
    color: 'var(--md-sys-color-on-surface-variant)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    lineHeight: 'var(--md-sys-typescale-label-medium-line-height)',
    pointerEvents: 'none',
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
