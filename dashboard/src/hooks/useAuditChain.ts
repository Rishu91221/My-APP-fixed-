import { useMutation, useQuery } from '@tanstack/react-query';
import { auditApi, type AuditQueryParams } from '@/services/auditApi';
import { useToast } from './useToast';
import { parseApiError } from '@/lib/errors';

export const AUDIT_QUERY_KEY = ['audit'] as const;

export function useAuditChain(params?: AuditQueryParams) {
  return useQuery({
    queryKey: [...AUDIT_QUERY_KEY, params ?? {}],
    queryFn: () => auditApi.list(params),
    refetchInterval: 20_000,
  });
}

export function useVerifyAuditChain() {
  const { pushToast } = useToast();

  return useMutation({
    mutationFn: () => auditApi.verifyChain(),
    onSuccess: (report) => {
      if (report.valid) {
        pushToast('success', 'Audit hash chain verified intact');
      } else {
        pushToast('warning', 'Audit hash chain reported a discrepancy');
      }
    },
    onError: (err) => {
      pushToast('error', parseApiError(err));
    },
  });
}
