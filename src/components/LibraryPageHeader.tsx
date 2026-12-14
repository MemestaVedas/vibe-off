import { Menu } from '@base-ui/react/menu';
import { useLingui } from '@lingui/react/macro';
import * as stylex from '@stylexjs/stylex';
import type React from 'react';

import Icon from './Icon';

export type FilterMenuOption = {
  id: string;
  label: string;
  active: boolean;
  onSelect: () => void;
};

export type SortMenuOption = {
  id: string;
  label: string;
  active: boolean;
  onSelect: () => void;
};

type Props = {
  title: string;
  count: number;
  actions?: React.ReactNode;
  filterOptions?: FilterMenuOption[];
  hasActiveFilter?: boolean;
  filterText?: string;
  onFilterTextChange?: (value: string) => void;
  filterPlaceholder?: string;
  sortLabel?: string;
  sortOptions?: SortMenuOption[];
  sortOrder?: 'asc' | 'desc';
  onToggleSortOrder?: () => void;
  compactTop?: boolean;
};

export default function LibraryPageHeader({
  title,
  count,
  actions,
  filterOptions,
  hasActiveFilter = false,
  filterText,
  onFilterTextChange,
  filterPlaceholder,
  sortLabel,
  sortOptions,
  sortOrder,
  onToggleSortOrder,
  compactTop = false,
}: Props) {
  const { t } = useLingui();
  const showControls =
    (filterOptions != null && filterOptions.length > 0) ||
    onFilterTextChange != null ||
    (sortOptions != null && sortOptions.length > 0);

  return (
    <header
      {...stylex.props(styles.header, compactTop && styles.headerCompact)}
    >
      <div {...stylex.props(styles.titleRow)}>
        <div {...stylex.props(styles.titleGroup)}>
          <h1 {...stylex.props(styles.title)}>{title}</h1>
          <span {...stylex.props(styles.count)}>{count}</span>
        </div>
        {actions != null && (
          <div {...stylex.props(styles.actions)}>{actions}</div>
        )}
      </div>

      {showControls && (
        <div {...stylex.props(styles.controlsRow)}>
          <div {...stylex.props(styles.leftControls)}>
            {(filterOptions != null || onFilterTextChange != null) && (
              <Menu.Root>
                <Menu.Trigger
                  {...stylex.props(
                    styles.pillButton,
                    (hasActiveFilter ||
                      (filterText != null && filterText.trim().length > 0)) &&
                      styles.pillButtonActive,
                  )}
                >
                  <Icon name="filter" size={16} />
                  <span>{t`Filter`}</span>
                  <Icon name="chevronDown" size={12} />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner
                    side="bottom"
                    align="start"
                    sideOffset={6}
                    {...stylex.props(styles.positioner)}
                  >
                    <Menu.Popup {...stylex.props(styles.popup)}>
                      {onFilterTextChange != null && (
                        <div {...stylex.props(styles.filterSearchWrap)}>
                          <Icon name="search" size={16} />
                          <input
                            type="text"
                            value={filterText ?? ''}
                            onChange={(e) =>
                              onFilterTextChange(e.currentTarget.value)
                            }
                            placeholder={filterPlaceholder ?? t`Filter...`}
                            aria-label={filterPlaceholder ?? t`Filter`}
                            onKeyDown={(e) => e.stopPropagation()}
                            {...stylex.props(styles.filterSearchInput)}
                          />
                          {filterText != null && filterText.length > 0 && (
                            <button
                              type="button"
                              onClick={() => onFilterTextChange('')}
                              aria-label={t`Clear filter`}
                              {...stylex.props(styles.filterClearBtn)}
                            >
                              &times;
                            </button>
                          )}
                        </div>
                      )}
                      {filterOptions?.map((option) => (
                        <Menu.Item
                          key={option.id}
                          onClick={option.onSelect}
                          {...stylex.props(
                            styles.menuItem,
                            option.active && styles.menuItemActive,
                          )}
                        >
                          <span {...stylex.props(styles.menuItemLabel)}>
                            {option.label}
                          </span>
                          {option.active && (
                            <span
                              {...stylex.props(styles.activeDot)}
                              aria-hidden="true"
                            />
                          )}
                        </Menu.Item>
                      ))}
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            )}

            {onFilterTextChange != null &&
              filterText != null &&
              filterText.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => onFilterTextChange('')}
                  {...stylex.props(styles.activeFilterTag)}
                  title={t`Clear filter`}
                >
                  <span>“{filterText.trim()}”</span>
                  <span aria-hidden="true">&times;</span>
                </button>
              )}
          </div>

          {sortOptions != null && sortOptions.length > 0 && (
            <Menu.Root>
              <Menu.Trigger {...stylex.props(styles.pillButton)}>
                <Icon name="sort" size={16} />
                <span>{sortLabel ?? t`Sort`}</span>
                <Icon name="chevronDown" size={12} />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner
                  side="bottom"
                  align="end"
                  sideOffset={6}
                  {...stylex.props(styles.positioner)}
                >
                  <Menu.Popup {...stylex.props(styles.popup)}>
                    {sortOptions.map((option) => (
                      <Menu.Item
                        key={option.id}
                        onClick={option.onSelect}
                        {...stylex.props(
                          styles.menuItem,
                          option.active && styles.menuItemActive,
                        )}
                      >
                        <span {...stylex.props(styles.menuItemLabel)}>
                          {option.label}
                        </span>
                        {option.active && (
                          <span
                            {...stylex.props(styles.activeDot)}
                            aria-hidden="true"
                          />
                        )}
                      </Menu.Item>
                    ))}
                    {onToggleSortOrder != null && (
                      <>
                        <Menu.Separator {...stylex.props(styles.separator)} />
                        <Menu.Item
                          onClick={onToggleSortOrder}
                          {...stylex.props(styles.menuItem)}
                        >
                          <span {...stylex.props(styles.menuItemLabel)}>
                            {sortOrder === 'desc'
                              ? t`Order: Descending`
                              : t`Order: Ascending`}
                          </span>
                        </Menu.Item>
                      </>
                    )}
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          )}
        </div>
      )}
    </header>
  );
}

const styles = stylex.create({
  header: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: '14px',
    paddingTop: '56px',
    paddingBottom: '14px',
    paddingInline: '24px',
    flexShrink: 0,
  },
  headerCompact: {
    paddingTop: '52px',
    paddingBottom: '12px',
    paddingInline: '18px',
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '16px',
  },
  titleGroup: {
    display: 'flex',
    alignItems: 'baseline',
    columnGap: '12px',
    minWidth: 0,
  },
  title: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-headline-large-size)',
    lineHeight: 'var(--md-sys-typescale-headline-large-line-height)',
    fontWeight: 780,
    fontVariationSettings: '"wdth" 108, "ROND" 50, "opsz" 36',
    color: 'var(--md-sys-color-on-surface)',
    letterSpacing: '-0.02em',
  },
  count: {
    fontFamily: 'var(--font-display)',
    fontSize: 'var(--md-sys-typescale-title-large-size)',
    lineHeight: 'var(--md-sys-typescale-title-large-line-height)',
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--md-sys-color-on-surface-variant)',
    opacity: 0.78,
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    flexShrink: 0,
  },
  controlsRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '12px',
  },
  leftControls: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '8px',
    minWidth: 0,
  },
  pillButton: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '8px',
    height: '34px',
    paddingInline: '14px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 42%, transparent)',
    backgroundColor: {
      default: 'var(--md-sys-color-surface-container-high)',
      ':hover': 'var(--md-sys-color-surface-container-highest)',
    },
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-large-size)',
    lineHeight: 'var(--md-sys-typescale-label-large-line-height)',
    fontWeight: 600,
    cursor: 'pointer',
    outlineOffset: '2px',
    outlineWidth: {
      default: '0px',
      ':focus-visible': '2px',
    },
    outlineStyle: {
      default: 'none',
      ':focus-visible': 'solid',
    },
    outlineColor: {
      default: 'transparent',
      ':focus-visible': 'var(--md-sys-color-primary)',
    },
    transitionProperty: 'background-color, border-color, color',
    transitionDuration: 'var(--motion-duration-effects-fast)',
  },
  pillButtonActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-primary-container)',
      ':hover': 'var(--md-sys-color-primary-container)',
    },
    borderColor: 'var(--md-sys-color-primary)',
    color: 'var(--md-sys-color-on-primary-container)',
  },
  activeFilterTag: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: '6px',
    height: '30px',
    paddingInline: '10px',
    borderRadius: 'var(--radius-pill)',
    borderWidth: 0,
    backgroundColor: {
      default: 'var(--md-sys-color-secondary-container)',
      ':hover': 'var(--md-sys-color-surface-container-highest)',
    },
    color: 'var(--md-sys-color-on-secondary-container)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-label-medium-size)',
    fontWeight: 600,
    cursor: 'pointer',
  },
  positioner: {
    zIndex: 50,
  },
  popup: {
    minWidth: '210px',
    maxWidth: '280px',
    paddingBlock: '6px',
    paddingInline: '6px',
    borderRadius: 'var(--radius-lg)',
    backgroundColor: 'var(--surface-glass-high)',
    backdropFilter: 'blur(var(--surface-blur))',
    boxShadow: 'var(--elevation-2), inset 0 1px 0 var(--surface-sheen)',
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 45%, transparent)',
    display: 'flex',
    flexDirection: 'column',
    rowGap: '2px',
  },
  filterSearchWrap: {
    display: 'flex',
    alignItems: 'center',
    columnGap: '6px',
    paddingInline: '10px',
    height: '34px',
    marginBottom: '4px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: 'var(--md-sys-color-surface-container-lowest)',
    color: 'var(--md-sys-color-on-surface-variant)',
  },
  filterSearchInput: {
    flexGrow: 1,
    minWidth: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-on-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    outlineStyle: 'none',
  },
  filterClearBtn: {
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: 'var(--md-sys-color-on-surface-variant)',
    cursor: 'pointer',
    fontSize: '16px',
    lineHeight: 1,
    padding: 0,
  },
  menuItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: '10px',
    paddingBlock: '8px',
    paddingInline: '12px',
    borderRadius: 'var(--radius-md)',
    color: 'var(--md-sys-color-on-surface)',
    backgroundColor: {
      default: 'transparent',
      ':hover':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 9%, transparent)',
      '[data-highlighted]':
        'color-mix(in srgb, var(--md-sys-color-on-surface) 9%, transparent)',
    },
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--md-sys-typescale-body-medium-size)',
    fontWeight: 500,
    cursor: 'pointer',
    outlineStyle: 'none',
  },
  menuItemActive: {
    backgroundColor: {
      default: 'var(--md-sys-color-secondary-container)',
      ':hover': 'var(--md-sys-color-secondary-container)',
      '[data-highlighted]': 'var(--md-sys-color-secondary-container)',
    },
    color: 'var(--md-sys-color-on-secondary-container)',
    fontWeight: 620,
  },
  menuItemLabel: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  activeDot: {
    width: '7px',
    height: '7px',
    borderRadius: 'var(--radius-pill)',
    backgroundColor: 'var(--md-sys-color-primary)',
    flexShrink: 0,
  },
  separator: {
    height: '1px',
    marginBlock: '4px',
    marginInline: '6px',
    backgroundColor:
      'color-mix(in srgb, var(--md-sys-color-outline-variant) 45%, transparent)',
  },
});
