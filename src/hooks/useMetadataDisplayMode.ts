import { useQuery } from '@tanstack/react-query';

import type { MetadataDisplayMode } from '../generated/typings';
import { configQuery } from '../lib/queries';

export default function useMetadataDisplayMode(): MetadataDisplayMode {
  const { data: config } = useQuery(configQuery);
  return config?.metadata_display_mode ?? 'original_romaji';
}
