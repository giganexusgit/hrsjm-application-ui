import React, { useEffect, useState } from 'react';
import { apiClient } from '../../../../core/api/client';
import { API_ENDPOINTS } from '../../../../core/api/endpoints';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { BorderRadius, PageSkeleton, Spacing } from '../../../../core';
import { MembershipApplicationItem } from '../types/membershipApplications.types';
import {
  DocumentItemData,
  MembershipDocumentViewerModal,
} from './MembershipDocumentViewerModal';
import { resolveUploadedFileUri } from '../services/uploadedDocumentsCache';

interface MembershipDocumentsTabProps {
  application: MembershipApplicationItem;
  onViewDocument?: (doc: DocumentItemData) => void;
}

export const MembershipDocumentsTab: React.FC<MembershipDocumentsTabProps> = ({
  application,
  onViewDocument,
}) => {
  const [selectedDoc, setSelectedDoc] = useState<DocumentItemData | null>(null);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [asyncDocs, setAsyncDocs] = useState<DocumentItemData[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);

  const isSeeker =
    application.accountType === 'seeker' ||
    (application.applicationId || '').startsWith('HRSJM-SEK') ||
    (application.membershipType || '').toLowerCase().includes('seeker');

  // Filter to show authentic uploaded documents only (exclude sample/placeholder entries)
  const isRealDocument = (d: any): boolean => {
    if (!d) return false;
    const rawUri = String(
      d.storage_path || d.uri || d.fileUri || d.url || ''
    ).trim();
    const id = String(d.id || '').trim();
    if (
      rawUri.includes('sample_aadhaar') ||
      rawUri.includes('sample_address') ||
      rawUri.includes('sample_qualification') ||
      rawUri.startsWith('data:image/svg+xml')
    ) {
      return false;
    }
    if (/^doc-.*-(aadhaar|address|qual|qualification|photo|idproof)$/i.test(id)) {
      return false;
    }

    const fileName = String(
      d.original_file_name || d.fileName || d.file_name || d.name || ''
    )
      .toLowerCase()
      .trim();

    const fakePlaceholderNames = [
      'electricity_bill_sept.pdf',
      'degree_certificate.pdf',
      'passport_size_white_bg.jpg',
      'pan_card_front_back.pdf',
      'passport_scan_page1.pdf',
      'voter_id_official.pdf',
      'driving_license_valid.jpg',
      'rent_agreement_notarized.pdf',
      'bank_statement_last_month.pdf',
      'lpg_gas_bill_aug.pdf',
      'qualification_marksheet.pdf',
      'diploma_certificate.pdf',
      'board_passing_cert.pdf',
      'recent_headshot_hd.jpg',
      'studio_formal_photo.png',
    ];
    if (fakePlaceholderNames.includes(fileName)) {
      return false;
    }
    if (fileName.includes('_applicant.pdf') || fileName.includes('_applicant.jpg')) {
      return false;
    }
    if (d.isUploaded !== undefined && !d.isUploaded) {
      return false;
    }
    return Boolean(rawUri || id || fileName);
  };

  // 1. Fetch latest documents directly from backend
  useEffect(() => {
    let mounted = true;
    setAsyncDocs([]);
    if (application.id) {
      setIsLoadingDocs(true);
      const endpoint = isSeeker
        ? `${API_ENDPOINTS.ASSISTANCE.LIST}/${application.id}/documents`
        : `${API_ENDPOINTS.MEMBERSHIPS.LIST}/${application.id}/documents`;

      apiClient
        .get<any>(endpoint)
        .then((res: any) => {
          if (!mounted) return;
          const data =
            (res as any)?.data?.data ||
            (res as any)?.data?.documents ||
            (res as any)?.data ||
            (res as any)?.documents ||
            res;
          const items = Array.isArray(data) ? data.filter(isRealDocument) : [];
          const mapped: DocumentItemData[] = items.map((d: any, idx: number) => {
            const fileName = d.original_file_name || d.fileName || d.file_name || d.name || 'document.pdf';
            const sPath = d.storage_path ? `/${String(d.storage_path).replace(/\\/g, '/').replace(/^\/+/, '')}` : undefined;
            const downloadFallback = d.id ? `/api/v1/documents/${d.id}/download` : undefined;
            const rawUri = sPath || d.uri || d.fileUri || d.url || downloadFallback;
            return {
              id: d.id || `doc-async-${idx}`,
              title: d.document_name || d.title || (isSeeker ? 'Identity / Verification Document' : 'Membership Document'),
              fileName,
              fileSize: d.fileSize || (d.file_size ? `${(Number(d.file_size) / (1024 * 1024)).toFixed(2)} MB` : '—'),
              uploadDate: d.uploadDate || d.uploadedAt || (d.created_at ? new Date(d.created_at).toLocaleDateString('en-GB') : 'Uploaded'),
              uri: resolveUploadedFileUri(fileName, rawUri),
              isUploaded: true,
              verified: Boolean(d.verified ?? true),
            };
          });
          setAsyncDocs(mapped);
        })
        .catch(() => {})
        .finally(() => {
          if (mounted) setIsLoadingDocs(false);
        });
    }
    return () => {
      mounted = false;
    };
  }, [application.id, application.applicationId, isSeeker]);

  const photoDoc = (asyncDocs.length > 0 ? asyncDocs : application.documents)?.find(
    doc => (doc.title || doc.fileName || doc.id || '').toLowerCase().includes('photo')
  );
  const resolvedAvatar =
    (application.avatarUrl ? resolveUploadedFileUri(undefined, application.avatarUrl) : undefined) ||
    (photoDoc?.uri ? resolveUploadedFileUri(photoDoc.fileName, photoDoc.uri) : undefined) ||
    undefined;

  let rawDocs: DocumentItemData[] = [];
  if (asyncDocs.length > 0) {
    rawDocs = [...asyncDocs];
  } else if (application.documents && application.documents.length > 0) {
    rawDocs = (application.documents as any[]).filter(isRealDocument).map((d: any, idx: number) => {
      const fileName = d.original_file_name || d.fileName || d.file_name || 'document.pdf';
      const sPath = d.storage_path ? `/${String(d.storage_path).replace(/\\/g, '/').replace(/^\/+/, '')}` : undefined;
      const downloadFallback = d.id && !String(d.id).startsWith('doc-') ? `/api/v1/documents/${d.id}/download` : undefined;
      return {
        id: d.id || `doc-app-${idx}`,
        title: d.document_name || d.title || 'Verification Document',
        fileName,
        fileSize: d.fileSize || (d.file_size ? `${(Number(d.file_size) / (1024 * 1024)).toFixed(2)} MB` : '—'),
        uploadDate: d.uploadDate || d.uploadedAt || (d.created_at ? new Date(d.created_at).toLocaleDateString('en-GB') : 'Uploaded'),
        uri: resolveUploadedFileUri(fileName, sPath || d.uri || d.fileUri || d.url || downloadFallback),
        isUploaded: true,
        verified: Boolean(d.verified),
      };
    });
  }

  // Deduplicate documents by normalized fileName + title so the same file isn't listed twice
  const seenKeys = new Set<string>();
  const documents: DocumentItemData[] = [];
  for (const d of rawDocs) {
    const dedupKey = `${(d.title || '').toLowerCase().trim()}::${(d.fileName || '').toLowerCase().trim()}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    documents.push({
      ...d,
      uri: resolveUploadedFileUri(d.fileName, d.uri || (d as any).fileUri),
      uploadDate: d.uploadDate || (d as any).uploadedAt || 'Uploaded',
    });
  }

  const handleOpenDoc = (doc: DocumentItemData) => {
    const resolvedDoc = {
      ...doc,
      uri: resolveUploadedFileUri(doc.fileName, doc.uri),
    };
    setSelectedDoc(resolvedDoc);
    setViewerVisible(true);
    onViewDocument?.(resolvedDoc);
  };

  const renderFileIcon = (doc: DocumentItemData) => {
    const isImage =
      doc.fileName.toLowerCase().endsWith('.jpg') ||
      doc.fileName.toLowerCase().endsWith('.jpeg') ||
      doc.fileName.toLowerCase().endsWith('.png') ||
      doc.fileName.toLowerCase().endsWith('.webp');

    if (isImage) {
      return (
        <View style={styles.imageIconBadge}>
          <Text style={styles.imageIconSymbol}>🖼️</Text>
        </View>
      );
    }

    return (
      <View style={styles.pdfIconBadge}>
        <Text style={styles.pdfIconDoc}>📄</Text>
        <Text style={styles.pdfIconText}>PDF</Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        {/* Card Header with Blue Document Icon */}
        <View style={styles.cardHeaderRow}>
          <View style={styles.headerIconContainer}>
            <Text style={styles.headerIcon}>📄</Text>
          </View>
          <Text style={styles.sectionHeader}>Submitted Documents</Text>
        </View>

        <View style={styles.divider} />

        {/* Documents List, Loading Skeleton, or Empty State */}
        {isLoadingDocs && documents.length === 0 ? (
          <PageSkeleton rows={3} showStats={false} message="Fetching documents from server..." />
        ) : documents.length === 0 ? (
          <View style={styles.emptyDocsContainer}>
            <Text style={styles.emptyDocsIcon}>📁</Text>
            <Text style={styles.emptyDocsText}>No documents attached to this application</Text>
          </View>
        ) : (
          <View style={styles.docList}>
            {documents.map(doc => (
              <View key={doc.id} style={styles.docRow}>
                {/* File type icon badge */}
                <View style={styles.iconCol}>{renderFileIcon(doc)}</View>

                {/* Title and metadata */}
                <View style={styles.docDetails}>
                  <Text style={styles.docTitle} numberOfLines={1}>
                    {doc.title}
                  </Text>
                  <Text style={styles.docMeta} numberOfLines={1}>
                    {doc.fileName} • {doc.fileSize} • {doc.uploadDate}
                  </Text>
                </View>

                {/* View Button */}
                <TouchableOpacity
                  style={styles.viewButton}
                  onPress={() => handleOpenDoc(doc)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${doc.title}`}
                >
                  <Text style={styles.viewEyeIcon}>👁</Text>
                  <Text style={styles.viewButtonText}>View</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Interactive Document Preview Modal */}
      <MembershipDocumentViewerModal
        visible={viewerVisible}
        document={selectedDoc}
        applicant={{
          applicantName: application.applicantName,
          applicationId: application.applicationId,
          membershipType: application.membershipType,
          dob: application.dob,
          gender: application.gender,
          phone: application.phone,
          email: application.email,
          address: application.address,
          fatherName: application.fatherName,
          occupation: application.occupation,
          avatarUrl: resolvedAvatar || application.avatarUrl,
        }}
        onClose={() => setViewerVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: Spacing.base,
    paddingBottom: Spacing.lg,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: '#E8EFF8',
    padding: 16,
    shadowColor: '#0F2860',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconContainer: {
    width: 26,
    height: 26,
    borderRadius: 6,
    backgroundColor: '#EEF3FC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIcon: {
    fontSize: 14,
    color: '#1E3A8A',
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F2860',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginTop: 12,
    marginBottom: 12,
  },
  docList: {
    gap: 12,
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    padding: 10,
    gap: 10,
  },
  iconCol: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  pdfIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfIconDoc: {
    fontSize: 12,
  },
  pdfIconText: {
    fontSize: 7.5,
    fontWeight: '900',
    color: '#DC2626',
    marginTop: -2,
  },
  imageIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageIconSymbol: {
    fontSize: 18,
  },
  docDetails: {
    flex: 1,
    justifyContent: 'center',
  },
  docTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F2860',
  },
  docMeta: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  viewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: BorderRadius.md,
    backgroundColor: '#EEF3FC',
    borderWidth: 1,
    borderColor: '#D8E5F8',
  },
  viewEyeIcon: {
    fontSize: 11,
    color: '#1D4ED8',
  },
  viewButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  emptyDocsContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  emptyDocsIcon: {
    fontSize: 28,
    marginBottom: 8,
  },
  emptyDocsText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
    textAlign: 'center',
  },
});
