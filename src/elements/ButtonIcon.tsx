import * as stylex from '@stylexjs/stylex';
import type React from 'react';

import Icon, { type IconName, type IconSize } from '../components/Icon';

type Props = React.ComponentPropsWithRef<'button'> & {
  label: string;
  icon: IconName;
  iconSize?: IconSize;
  isActive?: boolean;
  xstyle?: stylex.CompiledStyles;
};

export default function ButtonIcon(props: Props) {
  const { label, onClick, icon, iconSize, isActive, ref, xstyle, ...rest } =
    props;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      {...rest}
      {...stylex.props(styles.button, isActive && styles.active, xstyle)}
    >
      <Icon name={icon} size={iconSize} {...stylex.props(styles.icon)} />
    </button>
  );
}

const styles = stylex.create({
  button: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '32px',
    minHeight: '32px',
    padding: 0,
    borderStyle: 'none',
    borderWidth: '0',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent)',
    },
    color: 'var(--md-sys-color-on-surface-variant)',
    textAlign: 'center',
    lineHeight: 1,
    cursor: 'pointer',
    transform: {
      default: 'scale(1)',
      ':active': 'scale(0.92)',
    },
    transitionProperty: 'border-radius, background-color, color, transform',
    transitionDuration: 'var(--motion-duration-spatial-fast)',
    transitionTimingFunction: 'var(--motion-spring-spatial-fast)',
  },
  active: {
    borderRadius: 'var(--radius-md)',
    backgroundColor: {
      default: 'var(--md-sys-color-primary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    color: 'var(--md-sys-color-on-primary-container)',
  },
  icon: {
    verticalAlign: 'middle',
  },
});
