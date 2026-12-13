import * as stylex from '@stylexjs/stylex';
import { error } from '@tauri-apps/plugin-log';

import arrowLeft from '../assets/icons/arrow-left.svg?react';
import chevronDown from '../assets/icons/chevron-down.svg?react';
import chevronUp from '../assets/icons/chevron-up.svg?react';
import clock from '../assets/icons/clock.svg?react';
import disc from '../assets/icons/disc.svg?react';
import edit from '../assets/icons/edit.svg?react';
import filter from '../assets/icons/filter.svg?react';
import folder from '../assets/icons/folder.svg?react';
import globe from '../assets/icons/globe.svg?react';
import list from '../assets/icons/list.svg?react';
import microphone from '../assets/icons/microphone.svg?react';
import moreHorizontal from '../assets/icons/more-horizontal.svg?react';
import musicalNotes from '../assets/icons/musical-notes.svg?react';
import pause from '../assets/icons/pause.svg?react';
import play from '../assets/icons/play.svg?react';
import playlist from '../assets/icons/playlist.svg?react';
import plus from '../assets/icons/plus.svg?react';
import repeatOne from '../assets/icons/repeat-one.svg?react';
import repeat from '../assets/icons/repeat.svg?react';
import search from '../assets/icons/search.svg?react';
import settings from '../assets/icons/settings.svg?react';
import shuffle from '../assets/icons/shuffle.svg?react';
import skipBack from '../assets/icons/skip-back.svg?react';
import skipForward from '../assets/icons/skip-forward.svg?react';
import sort from '../assets/icons/sort.svg?react';
import trash from '../assets/icons/trash.svg?react';
import volumeHigh from '../assets/icons/volume-high.svg?react';
import volumeLow from '../assets/icons/volume-low.svg?react';
import volumeMedium from '../assets/icons/volume-medium.svg?react';
import volumeMute from '../assets/icons/volume-mute.svg?react';
import volumeOff from '../assets/icons/volume-off.svg?react';

const icons: Record<
  string,
  React.FunctionComponent<React.SVGProps<SVGSVGElement>>
> = {
  arrowLeft,
  chevronDown,
  chevronUp,
  clock,
  disc,
  edit,
  filter,
  folder,
  globe,
  list,
  microphone,
  moreHorizontal,
  musicalNotes,
  pause,
  play,
  playlist,
  plus,
  repeat,
  repeatOne,
  search,
  settings,
  shuffle,
  skipBack,
  skipForward,
  sort,
  trash,
  volumeHigh,
  volumeLow,
  volumeMedium,
  volumeMute,
  volumeOff,
};

export type IconName = keyof typeof icons;
export type IconSize = keyof typeof stylesBySize;

type Props = {
  name: IconName;
  color?: string;
  size?: IconSize;
  xstyle?: stylex.CompiledStyles;
};

export default function Icon(props: Props) {
  const { name, size = 16 } = props;
  const IconImpl = icons[name];

  if (IconImpl === undefined) {
    error(`Icon "${name}" not found.`);
    return (
      <span
        style={{
          color: props.color,
        }}
        {...stylex.props(styles.icon, stylesBySize[size], props.xstyle)}
      >
        ?
      </span>
    );
  }

  return (
    <IconImpl
      style={{
        color: props.color,
      }}
      {...stylex.props(styles.icon, stylesBySize[size], props.xstyle)}
    />
  );
}

const styles = stylex.create({
  icon: {
    display: 'inline-block',
    textAlign: 'center',
    aspectRatio: '1',
    fill: 'currentColor',
    lineHeight: 1,
  },
});

const stylesBySize = stylex.create({
  12: {
    width: '12px',
  },
  16: {
    width: '16px',
  },
  20: {
    width: '20px',
  },
  24: {
    width: '24px',
  },
  28: {
    width: '28px',
  },
  36: {
    width: '36px',
  },
});
