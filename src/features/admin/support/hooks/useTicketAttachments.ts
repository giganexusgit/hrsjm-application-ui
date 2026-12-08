import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiErrorMessage } from '../../../../core/api/client';
import { supportService } from '../services/support.service';
import type { TicketDocumentItem } from '../services/support.documents.types';

export function useTicketAttachments(ticketId: string, _description?: string, ticketDocuments?: any[]) {
  const [documents, setDocuments] = useState<TicketDocumentItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadedOnceRef = useRef(false);

  const fetchAttachments = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (mode === 'initial') {
        setInitialLoading(true);
      } else {
        setRefreshing(true);
      }
      try {
        const data = await supportService.listAttachments(ticketId);
        let docs = Array.isArray(data?.items) ? data.items.filter(doc => !doc.is_archived) : [];
        if (docs.length === 0 && Array.isArray(ticketDocuments) && ticketDocuments.length > 0) {
          docs = ticketDocuments.filter(doc => doc && !doc.is_archived);
        }
        setDocuments(docs);
        setError(null);
      } catch (err) {
        if (Array.isArray(ticketDocuments) && ticketDocuments.length > 0) {
          setDocuments(ticketDocuments.filter(doc => doc && !doc.is_archived));
          setError(null);
        } else {
          setDocuments([]);
          setError(getApiErrorMessage(err));
        }
      } finally {
        setInitialLoading(false);
        setRefreshing(false);
      }
    },
    [ticketId, ticketDocuments],
  );

  useEffect(() => {
    if (!ticketId) return;
    fetchAttachments('initial');
  }, [ticketId, fetchAttachments]);

  const refresh = useCallback(async () => {
    await fetchAttachments('refresh');
  }, [fetchAttachments]);

  return {
    documents,
    initialLoading,
    refreshing,
    error,
    refresh,
    retry: () => fetchAttachments('initial'),
  };
}

