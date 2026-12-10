import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lootApi, type LootListParams } from '@/services/lootApi';
import { useToast } from './useToast';
import { parseApiError } from '@/lib/errors';

export const LOOT_QUERY_KEY = ['loot'] as const;

export function useLootArtifacts(params?: LootListParams) {
  return useQuery({
    queryKey: [...LOOT_QUERY_KEY, params ?? {}],
    queryFn: () => lootApi.list(params),
    refetchInterval: 20_000,
  });
}

export function useDecryptLoot() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: (artifactId: string) => lootApi.decrypt(artifactId),
    onSuccess: (_data, artifactId) => {
      void qc.invalidateQueries({ queryKey: LOOT_QUERY_KEY });
      pushToast('success', `Decrypted artifact ${artifactId.slice(0, 10)}`);
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}
