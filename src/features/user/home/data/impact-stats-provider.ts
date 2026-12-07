import { apiClient } from '../../../../core/api/client';
import type { ImpactStats } from '../types/home.types';

const EMPTY_IMPACT_STATS: ImpactStats = {
  members: 0,
  complaintsHandled: 0,
  casesResolved: 0,
};

export const getImpactStats = (): ImpactStats => ({ ...EMPTY_IMPACT_STATS });

export const fetchImpactStats = async (): Promise<ImpactStats> => {
  try {
    const res = await apiClient.get<any>('/auth/me/impact');
    const data = (res as any)?.data ?? res ?? {};
    return {
      members: Number(data.members ?? data.totalMembers ?? data.activeMembers ?? 0),
      complaintsHandled: Number(
        data.complaintsHandled ??
          data.complaintsSubmitted ??
          data.totalComplaints ??
          0,
      ),
      casesResolved: Number(
        data.casesResolved ??
          data.resolvedCases ??
          data.resolvedComplaints ??
          data.complaintsResolved ??
          0,
      ),
    };
  } catch {
    return { ...EMPTY_IMPACT_STATS };
  }
};
