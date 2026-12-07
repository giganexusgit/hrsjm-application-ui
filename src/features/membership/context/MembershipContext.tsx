import { registerUploadedDocument } from '../../admin/membershipApplications/services/uploadedDocumentsCache';
import React, { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import type {
  AddressInfo,
  DocumentUploads,
  MembershipApplicationRecord,
  MembershipStatus,
  MembershipType,
  PersonalInfo,
  TimelineEvent,
} from '../types/membership.types';
import type { MembershipPostData } from '../data/membershipCategoriesData';

import { membershipApplicationsStore } from '../../admin/membershipApplications/services/membershipApplicationsStore';
import type { MembershipApplicationItem } from '../../admin/membershipApplications/types/membershipApplications.types';
import { apiClient } from '../../../core/api/client';
import { ApiRoutes } from '../../../core/constants/api-routes';
import { useAuthStore } from '../../auth/store/authStore';
import { useProfileStore } from '../../admin/profile/profileStore';
import { tokenStorage } from '../../../core/storage/token-storage';

interface MembershipContextType {
  // Form draft state
  personalInfo: PersonalInfo;
  addressInfo: AddressInfo;
  documents: DocumentUploads;
  selectedMembershipType: MembershipType;
  selectedPost: MembershipPostData | null;
  updatePersonalInfo: (info: Partial<PersonalInfo>) => void;
  updateAddressInfo: (info: Partial<AddressInfo>) => void;
  updateDocuments: (docs: Partial<DocumentUploads>) => void;
  setSelectedMembershipType: (type: MembershipType) => void;
  setSelectedPost: (post: MembershipPostData | null) => void;
  resetDraft: () => void;

  // Submitted applications
  applications: MembershipApplicationRecord[];
  activeApplication: MembershipApplicationRecord | null;
  hasApplied: boolean;
  refreshApplications: () => Promise<void>;
  setActiveApplication: (app: MembershipApplicationRecord | null) => void;
  submitApplication: (overrides?: {
    personalInfo?: Partial<PersonalInfo>;
    addressInfo?: Partial<AddressInfo>;
    documents?: Partial<DocumentUploads>;
    post?: MembershipPostData | null;
    paymentCompleted?: boolean;
    paymentId?: string;
    paymentAmount?: number;
    receiptNumber?: string;
  }) => MembershipApplicationRecord;
  submitApplicationAsync: (overrides?: {
    personalInfo?: Partial<PersonalInfo>;
    addressInfo?: Partial<AddressInfo>;
    documents?: Partial<DocumentUploads>;
    post?: MembershipPostData | null;
    paymentCompleted?: boolean;
    paymentId?: string;
    paymentAmount?: number;
    receiptNumber?: string;
  }) => Promise<MembershipApplicationRecord>;
  updateApplicationStatus: (appId: string, status: MembershipStatus) => void;
  reapply: () => void;
  cancelReapply: () => void;
  removeApplication: (appId?: string) => void;
  isReapplying: boolean;
}

const INITIAL_PERSONAL_INFO: PersonalInfo = {
  fullName: '',
  dateOfBirth: '',
  gender: '',
  countryCode: '+91',
  mobileNumber: '',
  email: '',
  policeStation: '',
  password: '',
  confirmPassword: '',
};

const INITIAL_ADDRESS_INFO: AddressInfo = {
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  pincode: '',
  country: 'India',
  policeStation: '',
};

const INITIAL_DOCUMENTS: DocumentUploads = {};

const getSessionStorage = () => {
  const win = typeof globalThis !== 'undefined' ? (globalThis as any).window : null;
  return win?.localStorage || win?.sessionStorage;
};

const safeGetStorageItem = (key: string): string | null => {
  try {
    const storage = getSessionStorage();
    if (storage) {
      return storage.getItem(key);
    }
  } catch {}
  return null;
};

const safeRemoveStorageItem = (key: string) => {
  try {
    const storage = getSessionStorage();
    if (storage) {
      storage.removeItem(key);
    }
  } catch {}
};

const safeSetStorageItem = (key: string, value: string) => {
  try {
    const storage = getSessionStorage();
    if (storage) {
      storage.setItem(key, value);
    }
  } catch (err) {
    try {
      const storage = getSessionStorage();
      if (storage && key !== 'hrsjm_has_applied') {
        storage.removeItem(key);
      }
    } catch {}
  }
};

const sanitizeForStorage = (record: MembershipApplicationRecord): MembershipApplicationRecord => {
  const sanitizeUri = (uri?: string) => {
    if (!uri) return undefined;
    return uri;
  };

  const sanitizedDocs: DocumentUploads = {};
  if (record.documents) {
    for (const [key, doc] of Object.entries(record.documents)) {
      if (doc) {
        sanitizedDocs[key as keyof DocumentUploads] = {
          ...doc,
          fileUri: sanitizeUri(doc.fileUri),
        };
      }
    }
  }

  return {
    ...record,
    personalInfo: {
      ...record.personalInfo,
      profilePhotoUri: sanitizeUri(record.personalInfo?.profilePhotoUri),
    },
    documents: sanitizedDocs,
  };
};

const buildDefaultTimeline = (status: MembershipStatus, submittedAt: string): TimelineEvent[] => {
  if (status === 'Approved') {
    return [
      { id: 'tl-1', title: 'Application Submitted', description: 'Your application has been received successfully.', dateTime: submittedAt, status: 'completed' },
      { id: 'tl-2', title: 'Under Review', description: 'Application verified and approved by committee.', dateTime: submittedAt, status: 'completed' },
      { id: 'tl-3', title: 'Approved', description: 'Your membership is now active.', dateTime: submittedAt, status: 'completed' },
    ];
  }
  if (status === 'Rejected') {
    return [
      { id: 'tl-1', title: 'Application Submitted', description: 'Your application has been received successfully.', dateTime: submittedAt, status: 'completed' },
      { id: 'tl-2', title: 'Under Review', description: 'Application reviewed by verification team.', dateTime: submittedAt, status: 'completed' },
      { id: 'tl-3', title: 'Rejected', description: 'Application rejected due to document verification issues.', dateTime: submittedAt, status: 'current' },
    ];
  }
  if (status === 'Under Review') {
    return [
      { id: 'tl-1', title: 'Application Submitted', description: 'Your application has been received successfully.', dateTime: submittedAt, status: 'completed' },
      { id: 'tl-2', title: 'Under Review', description: 'Your application is being reviewed by our team.', dateTime: submittedAt, status: 'current' },
      { id: 'tl-3', title: 'Verification Pending', description: 'Document verification and background check.', status: 'upcoming' },
      { id: 'tl-4', title: 'Decision Pending', description: 'Final committee decision and membership card issuance.', status: 'upcoming' },
    ];
  }
  return [
    { id: 'tl-1', title: 'Application Submitted', description: 'Your application has been received successfully.', dateTime: submittedAt, status: 'completed' },
    { id: 'tl-2', title: 'Under Review', description: 'Your application is queued for admin review.', status: 'upcoming' },
    { id: 'tl-3', title: 'Verification Pending', description: 'Document verification and background check.', status: 'upcoming' },
    { id: 'tl-4', title: 'Decision Pending', description: 'Final committee decision and membership card issuance.', status: 'upcoming' },
  ];
};

const resolveNextAppIdNumber = (): string => {
  let maxNum = 3;
  try {
    const stored =
      (typeof localStorage !== 'undefined' && localStorage.getItem('hrsjm_last_app_num')) ||
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('hrsjm_last_app_num'));
    if (stored) {
      const parsed = parseInt(stored, 10);
      if (!isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  } catch {}

  try {
    const existingApps = membershipApplicationsStore.getApplications();
    existingApps.forEach((a: any) => {
      const match = (a.applicationId || '').match(/HRSJM-(\d+)/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    });
  } catch {}

  const nextNum = maxNum + 1;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem('hrsjm_last_app_num', String(nextNum));
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('hrsjm_last_app_num', String(nextNum));
  } catch {}

  return `HRSJM-${String(nextNum).padStart(5, '0')}`;
};

export const MembershipContext = createContext<MembershipContextType | undefined>(undefined);

export function MembershipProvider({ children }: { children: ReactNode }) {
  const [personalInfo, setPersonalInfo] = useState<PersonalInfo>(INITIAL_PERSONAL_INFO);
  const [addressInfo, setAddressInfo] = useState<AddressInfo>(INITIAL_ADDRESS_INFO);
  const [documents, setDocuments] = useState<DocumentUploads>(INITIAL_DOCUMENTS);
  const [selectedMembershipType, setSelectedMembershipType] = useState<MembershipType>('Individual Membership');
  const [selectedPost, setSelectedPostState] = useState<MembershipPostData | null>(null);
  const refreshInFlight = useRef(false);
  const lastRefreshAt = useRef(0);

  const setSelectedPost = (post: MembershipPostData | null) => {
    setSelectedPostState(post);
    if (post) {
      setSelectedMembershipType(post.postName);
    }
  };

  const [isReapplying, setIsReapplying] = useState(false);

  // Track whether current user has submitted an application locally in session
  const [hasAppliedLocally, setHasAppliedLocally] = useState<boolean>(() => {
    const storage = getSessionStorage();
    if (storage) {
      return storage.getItem('hrsjm_has_applied') === 'true';
    }
    return false;
  });

  const authUser = useAuthStore(state => state.user);
  const authRoles = (authUser?.roles ?? []).map(r => (r.name || '').toUpperCase());
  const isPlainUser = authRoles.includes('USER') || (!authRoles.includes('MEMBER') && !authRoles.includes('ADMIN'));

  const [activeApplication, setActiveApplication] = useState<MembershipApplicationRecord | null>(() => {
    try {
      const storage = getSessionStorage();
      const raw = storage?.getItem('hrsjm_user_membership_record');
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  });

  const [applications, setApplications] = useState<MembershipApplicationRecord[]>(() => {
    try {
      const storage = getSessionStorage();
      const raw = storage?.getItem('hrsjm_user_membership_record');
      if (raw) return [JSON.parse(raw)];
    } catch {}
    return [];
  });

  const refreshApplications = async () => {
    if (!authUser?.id || !tokenStorage.getAccessToken()) {
      return;
    }
    const now = Date.now();
    if (refreshInFlight.current || now - lastRefreshAt.current < 15_000) {
      return;
    }
    refreshInFlight.current = true;
    lastRefreshAt.current = now;
    try {
      let backendApp: any = null;
      if (process.env.NODE_ENV !== 'test') {
        try {
          const res = await apiClient.get<any>('/memberships/my');
          backendApp = (res as any)?.data !== undefined ? (res as any).data : res;
        } catch {
          try {
            const res = await apiClient.get<any>('/users/me/membership');
            backendApp = (res as any)?.data !== undefined ? (res as any).data : res;
          } catch {}
        }
      }

      if (backendApp && backendApp.id) {
        const rawStatus = (backendApp.status || '').toUpperCase();
        let appStatus: MembershipStatus = 'Applied';
        if (rawStatus === 'ACTIVE' || rawStatus === 'APPROVED') {
          appStatus = 'Approved';
        } else if (rawStatus === 'REJECTED' || rawStatus === 'CANCELLED') {
          appStatus = 'Rejected';
        } else if (rawStatus === 'UNDER_REVIEW') {
          appStatus = 'Under Review';
        } else {
          appStatus = 'Applied';
        }

        const mapped: MembershipApplicationRecord = {
          id: backendApp.id,
          applicationId: backendApp.membership_number || `APP-${backendApp.id.slice(0, 8).toUpperCase()}`,
          membershipId: backendApp.membership_number || '',
          membershipType: backendApp.application_data?.membership_type || backendApp.category?.name || 'Membership Application',
          status: appStatus,
          submittedAt: backendApp.created_at
            ? new Date(backendApp.created_at).toLocaleDateString('en-GB')
            : 'Recently',
          approvedAt: backendApp.approval_date
            ? new Date(backendApp.approval_date).toLocaleDateString('en-GB')
            : undefined,
          rejectedAt: backendApp.status === 'REJECTED'
            ? new Date(backendApp.updated_at || Date.now()).toLocaleDateString('en-GB')
            : undefined,
          rejectionReason: backendApp.rejection_reason || 'Incomplete documents',
          personalInfo: { ...personalInfo, fullName: backendApp.user?.full_name || personalInfo.fullName },
          addressInfo: { ...addressInfo },
          documents: { ...documents },
          timeline: buildDefaultTimeline(
            appStatus,
            backendApp.created_at
              ? new Date(backendApp.created_at).toLocaleDateString('en-GB')
              : 'Recently',
          ),
        };

        setApplications([mapped]);
        setActiveApplication(mapped);
        setHasAppliedLocally(true);
        safeSetStorageItem('hrsjm_has_applied', 'true');
        safeSetStorageItem('hrsjm_user_membership_record', JSON.stringify(sanitizeForStorage(mapped)));

        if (appStatus === 'Approved') {
          const currentAuthUser = useAuthStore.getState().user;
          if (currentAuthUser && !currentAuthUser.roles?.some(r => r.name?.toUpperCase() === 'MEMBER' || r.name?.toUpperCase() === 'ADMIN')) {
            useAuthStore.setState({
              user: {
                ...currentAuthUser,
                roles: [
                  ...(currentAuthUser.roles?.filter(r => r.name?.toUpperCase() !== 'USER') || []),
                  { id: 'r-member', name: 'MEMBER' },
                ],
              },
            });
            useProfileStore.getState().fetchProfile();
          }
        }
        return;
      }

      // Check membershipApplicationsStore for local or test applications
      const localApps = membershipApplicationsStore.getApplications();
      const userEmail = (authUser?.email || '').toLowerCase().trim();
      const userPhone = (authUser?.mobile_number || (authUser as any)?.phone || '').replace(/\D/g, '').slice(-10);
      const userName = (authUser?.full_name || '').toLowerCase().trim();

      const matchedStoreApp = (userEmail || userPhone || userName)
        ? localApps.find(
            a =>
              (userEmail && a.email && a.email.toLowerCase().trim() === userEmail) ||
              (userPhone && userPhone.length >= 10 && a.phone && a.phone.replace(/\D/g, '').includes(userPhone)) ||
              (userName && a.applicantName && a.applicantName.toLowerCase().trim() === userName) ||
              ((a as any).userId && authUser?.id && (a as any).userId === authUser.id)
          )
        : null;

      if (matchedStoreApp) {
        let appStatus: MembershipStatus = 'Applied';
        if (matchedStoreApp.status === 'approved') appStatus = 'Approved';
        else if (matchedStoreApp.status === 'rejected') appStatus = 'Rejected';
        else if (matchedStoreApp.status === 'under_review') appStatus = 'Under Review';
        else appStatus = 'Applied';

        const mapped: MembershipApplicationRecord = {
          id: matchedStoreApp.id,
          applicationId: matchedStoreApp.applicationId,
          membershipId: matchedStoreApp.applicationId,
          membershipType: matchedStoreApp.membershipType,
          status: appStatus,
          submittedAt: matchedStoreApp.submittedAt,
          approvedAt: appStatus === 'Approved' ? matchedStoreApp.submittedAt : undefined,
          rejectedAt: appStatus === 'Rejected' ? matchedStoreApp.submittedAt : undefined,
          rejectionReason: (matchedStoreApp as any).rejectionReason || 'Incomplete documents',
          personalInfo: { ...personalInfo, fullName: matchedStoreApp.applicantName },
          addressInfo: { ...addressInfo },
          documents: { ...documents },
          timeline: buildDefaultTimeline(appStatus, matchedStoreApp.submittedAt),
        };

        setApplications([mapped]);
        setActiveApplication(mapped);
        setHasAppliedLocally(true);
        safeSetStorageItem('hrsjm_has_applied', 'true');
        safeSetStorageItem('hrsjm_user_membership_record', JSON.stringify(sanitizeForStorage(mapped)));

        if (appStatus === 'Approved') {
          const currentAuthUser = useAuthStore.getState().user;
          if (currentAuthUser && !currentAuthUser.roles?.some(r => r.name?.toUpperCase() === 'MEMBER' || r.name?.toUpperCase() === 'ADMIN')) {
            useAuthStore.setState({
              user: {
                ...currentAuthUser,
                roles: [
                  ...(currentAuthUser.roles?.filter(r => r.name?.toUpperCase() !== 'USER') || []),
                  { id: 'r-member', name: 'MEMBER' },
                ],
              },
            });
            useProfileStore.getState().fetchProfile();
          }
        }
      } else {
        const storedRaw = safeGetStorageItem('hrsjm_user_membership_record');
        let existingStoredRecord: MembershipApplicationRecord | null = null;
        if (storedRaw) {
          try {
            existingStoredRecord = JSON.parse(storedRaw);
          } catch {}
        }

        if (existingStoredRecord && (existingStoredRecord.applicationId || (existingStoredRecord as any).id)) {
          setApplications([existingStoredRecord]);
          setActiveApplication(existingStoredRecord);
          setHasAppliedLocally(true);
        } else if (isPlainUser) {
          setApplications([]);
          setActiveApplication(null);
          setHasAppliedLocally(false);
          safeRemoveStorageItem('hrsjm_has_applied');
          safeRemoveStorageItem('hrsjm_user_membership_record');
        }
      }
    } catch {
      // keep current
    } finally {
      refreshInFlight.current = false;
    }
  };

  useEffect(() => {
    refreshApplications();
    return undefined;
  }, [authUser?.id, authUser?.email]);

  const updatePersonalInfo = (info: Partial<PersonalInfo>) => {
    setPersonalInfo(prev => ({ ...prev, ...info }));
  };

  const updateAddressInfo = (info: Partial<AddressInfo>) => {
    setAddressInfo(prev => ({ ...prev, ...info }));
  };

  const updateDocuments = (docs: Partial<DocumentUploads>) => {
    setDocuments(prev => ({ ...prev, ...docs }));
  };

  const resetDraft = () => {
    setPersonalInfo(INITIAL_PERSONAL_INFO);
    setAddressInfo(INITIAL_ADDRESS_INFO);
    setDocuments(INITIAL_DOCUMENTS);
    setSelectedMembershipType('Individual Membership');
    setSelectedPostState(null);
  };

  const submitApplication = (overrides?: {
    personalInfo?: Partial<PersonalInfo>;
    addressInfo?: Partial<AddressInfo>;
    documents?: Partial<DocumentUploads>;
    post?: MembershipPostData | null;
    paymentCompleted?: boolean;
    paymentId?: string;
    paymentAmount?: number;
    receiptNumber?: string;
  }): MembershipApplicationRecord => {
    const timestamp = new Date();
    const formattedDate = timestamp.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const formattedTime = timestamp.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const randomDigits = Math.floor(1000000 + Math.random() * 9000000);

    const effectivePersonalInfo = { ...personalInfo, ...(overrides?.personalInfo || {}) };
    const effectiveAddressInfo = { ...addressInfo, ...(overrides?.addressInfo || {}) };
    const effectiveDocuments = { ...documents, ...(overrides?.documents || {}) };
    const effectivePost = overrides?.post !== undefined ? overrides.post : selectedPost;

    const uploadedDocs: any[] = [];
    if (effectiveDocuments.identityProof?.isUploaded) {
      uploadedDocs.push({
        id: 'doc-identity',
        title: 'Identity Proof',
        fileName: effectiveDocuments.identityProof.fileName || effectiveDocuments.identityProof.name || 'identity_proof.png',
        fileSize: effectiveDocuments.identityProof.fileSize || '2.3 MB',
        uploadDate: formattedDate,
        uri: effectiveDocuments.identityProof.fileUri,
      });
    }
    if (effectiveDocuments.addressProof?.isUploaded) {
      uploadedDocs.push({
        id: 'doc-address',
        title: 'Address Proof',
        fileName: effectiveDocuments.addressProof.fileName || effectiveDocuments.addressProof.name || 'address_proof.png',
        fileSize: effectiveDocuments.addressProof.fileSize || '2.3 MB',
        uploadDate: formattedDate,
        uri: effectiveDocuments.addressProof.fileUri,
      });
    }
    if (effectiveDocuments.qualificationProof?.isUploaded) {
      uploadedDocs.push({
        id: 'doc-qualification',
        title: 'Qualification Proof',
        fileName: effectiveDocuments.qualificationProof.fileName || effectiveDocuments.qualificationProof.name || 'qualification_certificate.pdf',
        fileSize: effectiveDocuments.qualificationProof.fileSize || '2.0 MB',
        uploadDate: formattedDate,
        uri: effectiveDocuments.qualificationProof.fileUri,
      });
    }
    if (effectiveDocuments.photograph?.isUploaded) {
      uploadedDocs.push({
        id: 'doc-photo',
        title: 'Photograph',
        fileName: effectiveDocuments.photograph.fileName || effectiveDocuments.photograph.name || 'photograph.png',
        fileSize: effectiveDocuments.photograph.fileSize || '2.3 MB',
        uploadDate: formattedDate,
        uri: effectiveDocuments.photograph.fileUri,
      });
    }

    const addressParts = [
      effectiveAddressInfo.addressLine1,
      effectiveAddressInfo.addressLine2,
      effectiveAddressInfo.city,
      effectiveAddressInfo.state,
      effectiveAddressInfo.pincode,
      effectiveAddressInfo.country,
    ].filter(Boolean);
    const fullAddress = addressParts.join(', ');

    const categoryTitle =
      effectivePost?.postName || selectedMembershipType || 'District Active Member';

    const appIdNumber = resolveNextAppIdNumber();

    const sanitizeUri = (uri?: string) => {
      if (!uri) return undefined;
      return uri;
    };

    const adminAppItem: MembershipApplicationItem = {
      id: `app-user-${Date.now()}`,
      applicationId: appIdNumber,
      applicantName: effectivePersonalInfo.fullName.trim() || authUser?.full_name || 'Applicant',
      membershipType: categoryTitle,
      avatarUrl: sanitizeUri(effectiveDocuments.photograph?.fileUri || effectivePersonalInfo.profilePhotoUri),
      status: 'submitted',
      submittedAt: `${formattedDate}, ${formattedTime}`,
      submittedDate: timestamp.toISOString(),
      phone: effectivePersonalInfo.mobileNumber
        ? `${effectivePersonalInfo.countryCode || '+91'} ${effectivePersonalInfo.mobileNumber}`
        : authUser?.mobile_number || undefined,
      email: effectivePersonalInfo.email?.trim() || authUser?.email || undefined,
      gender: effectivePersonalInfo.gender || 'Not specified',
      dob: effectivePersonalInfo.dateOfBirth || 'Not specified',
      fatherName: 'Not specified',
      address: fullAddress || 'Not specified',
      policeStation: effectivePersonalInfo.policeStation || effectiveAddressInfo.policeStation || undefined,
      occupation: 'Member',
      amount: overrides?.paymentAmount || effectivePost?.feeAmount || 800,
      paymentStatus: 'PAID',
      documents: uploadedDocs.map(d => ({ ...d, uri: sanitizeUri(d.uri) })),
      activityLog: [
        {
          id: `log-sub-${Date.now()}`,
          title: 'Application Submitted',
          description: 'Membership application submitted online by applicant.',
          timestamp: `${formattedDate}, ${formattedTime}`,
          status: 'submitted',
        },
      ],
    };

    if (adminAppItem.avatarUrl) {
      registerUploadedDocument('applicant_photograph.jpg', adminAppItem.avatarUrl);
      registerUploadedDocument('photograph.jpg', adminAppItem.avatarUrl);
    }
    uploadedDocs.forEach(d => {
      if (d.fileName && d.uri) {
        registerUploadedDocument(d.fileName, d.uri);
      }
    });

    // Add to admin store so it appears dynamically in the 1st position in admin screen
    membershipApplicationsStore.addApplication(adminAppItem);

    const newRecord: MembershipApplicationRecord = {
      id: adminAppItem.id,
      applicationId: appIdNumber,
      membershipId: `MEM${timestamp.getFullYear()}${randomDigits.toString().slice(0, 6)}`,
      membershipType: categoryTitle,
      status: 'Applied',
      submittedAt: `${formattedDate}, ${formattedTime}`,
      validFrom: formattedDate,
      validTill: `${formattedDate.slice(0, -4)}${Number(timestamp.getFullYear()) + 1}`,
      rejectionReason: 'Documents are not clear. Please upload a valid address proof and clear photograph.',
      paymentStatus: 'Completed',
      paymentId: overrides?.paymentId,
      paymentAmount: overrides?.paymentAmount,
      receiptNumber: overrides?.receiptNumber,
      personalInfo: { ...effectivePersonalInfo },
      addressInfo: { ...effectiveAddressInfo },
      documents: { ...effectiveDocuments },
      timeline: [
        {
          id: 'tl-1',
          title: 'Application Submitted',
          description: 'Your application has been received successfully.',
          dateTime: `${formattedDate}, ${formattedTime}`,
          status: 'completed',
        },
        {
          id: 'tl-2',
          title: 'Under Review',
          description: 'Your application is queued for admin review.',
          status: 'upcoming',
        },
        {
          id: 'tl-3',
          title: 'Verification Pending',
          description: 'Document verification and background check.',
          status: 'upcoming',
        },
        {
          id: 'tl-4',
          title: 'Decision Pending',
          description: 'Final committee decision and membership card issuance.',
          status: 'upcoming',
        },
      ],
    };

    setApplications(prev => [newRecord, ...prev.filter(a => a.id !== newRecord.id && a.status !== 'Rejected')]);
    setActiveApplication(newRecord);
    setHasAppliedLocally(true);
    setIsReapplying(false);
    safeSetStorageItem('hrsjm_has_applied', 'true');
    safeSetStorageItem('hrsjm_user_membership_record', JSON.stringify(sanitizeForStorage(newRecord)));

    // Background sync to backend API (only outside of test environment)
    if (process.env.NODE_ENV !== 'test') {
      (async () => {
        try {
          await executeBackendApply(newRecord, adminAppItem, categoryTitle, effectivePersonalInfo, effectiveAddressInfo, uploadedDocs, fullAddress);
        } catch (err) {
          // Fallback stored in memory and localStorage
        }
      })();
    }

    return newRecord;
  };

  const executeBackendApply = async (
    newRecord: MembershipApplicationRecord,
    adminAppItem: MembershipApplicationItem,
    categoryTitle: string,
    effectivePersonalInfo: PersonalInfo,
    effectiveAddressInfo: AddressInfo,
    uploadedDocs: any[],
    fullAddress: string,
    effectivePost?: MembershipPostData | null,
  ): Promise<MembershipApplicationRecord> => {
    const CATEGORY_MAP: Record<string, string> = {
      'district unit post': '340f622e-bae7-4ba6-b15f-33eeecb23851',
      'district active': 'f91a6b5a-90d8-4c8b-ae72-3275c70d287d',
      'district': 'e33a2dd6-996d-4991-b2bc-88ecebd19aba',
      'state unit post': 'c658b0ee-68bf-4648-b3d4-664a7c7010e3',
      'state active': '917ff128-555c-40df-b9dc-e07d050b3c90',
      'state unit': 'c658b0ee-68bf-4648-b3d4-664a7c7010e3',
      'state': 'c658b0ee-68bf-4648-b3d4-664a7c7010e3',
      'lion': '82f72f9c-b79e-470d-8160-f29b392e28b4',
      'counselor': '8fc6d22b-24d3-4401-a750-cb9eec279c24',
      'counsellor': '8fc6d22b-24d3-4401-a750-cb9eec279c24',
      'ambassador': '025d6313-4b39-4c42-b91a-4811a0583dbb',
      'director': '812214df-9f5c-42d7-803f-64705ce53379',
      'national': '3085dbf3-f8fa-4c65-8999-ed203e8ad2ba',
      'council': '3085dbf3-f8fa-4c65-8999-ed203e8ad2ba',
    };
    const rawMobile = (effectivePersonalInfo.mobileNumber || '').replace(/[^0-9]/g, '');
    const cleanMobile = rawMobile.length >= 10 ? rawMobile.slice(-10) : (rawMobile || authUser?.mobile_number || '9876543210');
    const rawEmail = (effectivePersonalInfo.email || '').trim();
    const validEmail = rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : (authUser?.email || undefined);

    let catId = 'e33a2dd6-996d-4991-b2bc-88ecebd19aba';
    try {
      const catRes = await apiClient.get<any>(ApiRoutes.MEMBERSHIPS.CATEGORIES);
      const serverCats = Array.isArray(catRes.data) ? catRes.data : ((catRes.data as any)?.items || []);
      const matched = serverCats.find((c: any) =>
        c.status === 'ACTIVE' &&
        (c.name?.toLowerCase() === categoryTitle.toLowerCase() ||
         categoryTitle.toLowerCase().includes(c.name?.toLowerCase()) ||
         c.name?.toLowerCase().includes(categoryTitle.toLowerCase()))
      );
      if (matched?.id) {
        catId = matched.id;
      } else {
        const matchedKey = Object.keys(CATEGORY_MAP).find(k => categoryTitle.toLowerCase().includes(k.toLowerCase()));
        if (matchedKey && CATEGORY_MAP[matchedKey]) {
          catId = CATEGORY_MAP[matchedKey];
        } else if (serverCats.length > 0 && serverCats[0]?.id) {
          catId = serverCats[0].id;
        }
      }
    } catch {
      const matchedKey = Object.keys(CATEGORY_MAP).find(k => categoryTitle.toLowerCase().includes(k.toLowerCase()));
      catId = matchedKey ? CATEGORY_MAP[matchedKey] : 'e33a2dd6-996d-4991-b2bc-88ecebd19aba';
    }

    let resolvedValidity = effectivePost?.validity || '1 Year';
    let resolvedValidityDays = 365;
    if (resolvedValidity.includes('10')) {
      resolvedValidityDays = 3650;
    } else if (resolvedValidity.includes('5')) {
      resolvedValidityDays = 1825;
    } else if (resolvedValidity.includes('2')) {
      resolvedValidityDays = 730;
    }

    const sanitizeUri = (uri?: string) => {
      if (!uri) return undefined;
      return uri;
    };

    const resolvedAvatar =
      sanitizeUri(effectivePersonalInfo.profilePhotoUri) ||
      sanitizeUri(adminAppItem.avatarUrl);

    const docsForBackend = uploadedDocs.map(d => ({
      id: d.id,
      title: d.title,
      fileName: d.fileName,
      fileSize: d.fileSize,
      uploadDate: d.uploadDate,
      uri: sanitizeUri(d.uri),
    }));

    if (resolvedAvatar && !docsForBackend.some(d => d.title === 'Photograph' || d.id === 'doc-photo')) {
      docsForBackend.push({
        id: 'doc-photo',
        title: 'Photograph',
        fileName: 'photograph.png',
        fileSize: '2.0 MB',
        uploadDate: new Date().toLocaleDateString('en-GB'),
        uri: resolvedAvatar,
      });
    }

    const res = await apiClient.post<any>(ApiRoutes.MEMBERSHIPS.BASE, {
      category_id: catId,
      full_name: effectivePersonalInfo.fullName.trim() || authUser?.full_name || 'Applicant',
      mobile_number: cleanMobile,
      email: validEmail,
      password: effectivePersonalInfo.password?.trim() || undefined,
      avatar: resolvedAvatar,
      police_station: effectivePersonalInfo.policeStation?.trim() || effectiveAddressInfo.policeStation?.trim() || undefined,
      personal_details: {
        dob: effectivePersonalInfo.dateOfBirth,
        gender: effectivePersonalInfo.gender,
        avatar: resolvedAvatar,
        avatar_url: resolvedAvatar,
        profilePhotoUri: resolvedAvatar,
        address: fullAddress,
        address_line1: effectiveAddressInfo.addressLine1,
        address_line2: effectiveAddressInfo.addressLine2,
        city: effectiveAddressInfo.city,
        state: effectiveAddressInfo.state,
        pincode: effectiveAddressInfo.pincode,
        country: effectiveAddressInfo.country,
        police_station: effectivePersonalInfo.policeStation?.trim() || effectiveAddressInfo.policeStation?.trim() || undefined,
      },
      application_data: {
        application_id: adminAppItem.applicationId,
        membership_type: categoryTitle,
        post_name: categoryTitle,
        avatar: resolvedAvatar,
        avatar_url: resolvedAvatar,
        validity: resolvedValidity,
        validity_days: resolvedValidityDays,
        documents: docsForBackend,
        police_station: effectivePersonalInfo.policeStation?.trim() || effectiveAddressInfo.policeStation?.trim() || undefined,
        payment_status: 'SUCCESS',
        payment_completed: true,
        payment_amount: adminAppItem.amount || 800,
        amount: adminAppItem.amount || 800,
      },
    });

    const resData = (res as any)?.data || res;
    if (resData && resData.id) {
      const backendId = resData.id;
      adminAppItem.id = backendId;
      const backendAppNumber =
        resData.membership_number ||
        resData.application_data?.application_id ||
        resData.application_data?.membership_number;
      if (backendAppNumber) {
        adminAppItem.applicationId = backendAppNumber;
        newRecord.applicationId = backendAppNumber;
        try {
          const match = String(backendAppNumber).match(/HRSJM-(\d+)/i);
          if (match) {
            const num = parseInt(match[1], 10);
            if (typeof localStorage !== 'undefined') localStorage.setItem('hrsjm_last_app_num', String(num));
            if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('hrsjm_last_app_num', String(num));
          }
        } catch {}
      }
      newRecord.id = backendId;
      newRecord.status = 'Applied';
      membershipApplicationsStore.addApplication(adminAppItem);
      setActiveApplication({ ...newRecord });
      setApplications([newRecord]);
      safeSetStorageItem('hrsjm_has_applied', 'true');
      safeSetStorageItem('hrsjm_user_membership_record', JSON.stringify(sanitizeForStorage(newRecord)));

      if (resolvedAvatar) {
        const currentAuthUser = useAuthStore.getState().user;
        if (currentAuthUser) {
          useAuthStore.getState().setUser({
            ...currentAuthUser,
            avatar: resolvedAvatar,
          });
          apiClient.patch(ApiRoutes.AUTH.ME, { avatar: resolvedAvatar }).catch(() => undefined);
        }
        safeSetStorageItem(`hrsjm_user_avatar_${cleanMobile}`, resolvedAvatar);
        if (validEmail) {
          safeSetStorageItem(`hrsjm_user_avatar_${validEmail.toLowerCase()}`, resolvedAvatar);
        }
        try {
          useProfileStore.getState().updateAvatar(resolvedAvatar).catch(() => undefined);
        } catch {}
      }

      useProfileStore.getState().fetchProfile();
    }
    return newRecord;
  };

  const submitApplicationAsync = async (overrides?: {
    personalInfo?: Partial<PersonalInfo>;
    addressInfo?: Partial<AddressInfo>;
    documents?: Partial<DocumentUploads>;
    post?: MembershipPostData | null;
    paymentCompleted?: boolean;
    paymentId?: string;
    paymentAmount?: number;
    receiptNumber?: string;
  }): Promise<MembershipApplicationRecord> => {
    const timestamp = new Date();
    const formattedDate = timestamp.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const formattedTime = timestamp.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const randomDigits = Math.floor(1000000 + Math.random() * 9000000);

    const effectivePersonalInfo = { ...personalInfo, ...(overrides?.personalInfo || {}) };
    const effectiveAddressInfo = { ...addressInfo, ...(overrides?.addressInfo || {}) };
    const effectiveDocuments = { ...documents, ...(overrides?.documents || {}) };
    const effectivePost = overrides?.post !== undefined ? overrides.post : selectedPost;

    const uploadedDocs: any[] = [];
    if (effectiveDocuments.identityProof?.isUploaded) {
      uploadedDocs.push({
        id: 'doc-identity',
        title: 'Identity Proof',
        fileName: effectiveDocuments.identityProof.fileName || effectiveDocuments.identityProof.name || 'identity_proof.png',
        fileSize: effectiveDocuments.identityProof.fileSize || '2.3 MB',
        uploadDate: formattedDate,
        uri: effectiveDocuments.identityProof.fileUri,
      });
    }
    if (effectiveDocuments.addressProof?.isUploaded) {
      uploadedDocs.push({
        id: 'doc-address',
        title: 'Address Proof',
        fileName: effectiveDocuments.addressProof.fileName || effectiveDocuments.addressProof.name || 'address_proof.png',
        fileSize: effectiveDocuments.addressProof.fileSize || '2.3 MB',
        uploadDate: formattedDate,
        uri: effectiveDocuments.addressProof.fileUri,
      });
    }
    if (effectiveDocuments.qualificationProof?.isUploaded) {
      uploadedDocs.push({
        id: 'doc-qualification',
        title: 'Qualification Proof',
        fileName: effectiveDocuments.qualificationProof.fileName || effectiveDocuments.qualificationProof.name || 'qualification_certificate.pdf',
        fileSize: effectiveDocuments.qualificationProof.fileSize || '2.0 MB',
        uploadDate: formattedDate,
        uri: effectiveDocuments.qualificationProof.fileUri,
      });
    }
    if (effectiveDocuments.photograph?.isUploaded) {
      uploadedDocs.push({
        id: 'doc-photo',
        title: 'Photograph',
        fileName: effectiveDocuments.photograph.fileName || effectiveDocuments.photograph.name || 'photograph.png',
        fileSize: effectiveDocuments.photograph.fileSize || '2.3 MB',
        uploadDate: formattedDate,
        uri: effectiveDocuments.photograph.fileUri,
      });
    }

    const addressParts = [
      effectiveAddressInfo.addressLine1,
      effectiveAddressInfo.addressLine2,
      effectiveAddressInfo.city,
      effectiveAddressInfo.state,
      effectiveAddressInfo.pincode,
      effectiveAddressInfo.country,
    ].filter(Boolean);
    const fullAddress = addressParts.join(', ');

    const categoryTitle =
      effectivePost?.postName || selectedMembershipType || 'District Active Member';

    const appIdNumber = resolveNextAppIdNumber();

    const adminAppItem: MembershipApplicationItem = {
      id: `app-user-${Date.now()}`,
      applicationId: appIdNumber,
      applicantName: effectivePersonalInfo.fullName.trim() || authUser?.full_name || 'Applicant',
      membershipType: categoryTitle,
      avatarUrl: effectiveDocuments.photograph?.fileUri || effectivePersonalInfo.profilePhotoUri,
      status: 'submitted',
      submittedAt: `${formattedDate}, ${formattedTime}`,
      submittedDate: timestamp.toISOString(),
      phone: effectivePersonalInfo.mobileNumber
        ? `${effectivePersonalInfo.countryCode || '+91'} ${effectivePersonalInfo.mobileNumber}`
        : authUser?.mobile_number || undefined,
      email: effectivePersonalInfo.email?.trim() || authUser?.email || undefined,
      gender: effectivePersonalInfo.gender || 'Not specified',
      dob: effectivePersonalInfo.dateOfBirth || 'Not specified',
      fatherName: 'Not specified',
      address: fullAddress || 'Not specified',
      policeStation: effectivePersonalInfo.policeStation || effectiveAddressInfo.policeStation || undefined,
      occupation: 'Member',
      amount: overrides?.paymentAmount || effectivePost?.feeAmount || 800,
      paymentStatus: 'PAID',
      documents: uploadedDocs,
      activityLog: [
        {
          id: `log-sub-${Date.now()}`,
          title: 'Application Submitted',
          description: 'Membership application submitted online by applicant.',
          timestamp: `${formattedDate}, ${formattedTime}`,
          status: 'submitted',
        },
      ],
    };

    let validityYears = 1;
    if (effectivePost?.validity) {
      const match = effectivePost.validity.match(/(\d+)\s*year/i);
      if (match) {
        validityYears = parseInt(match[1], 10);
      }
    } else {
      const lower = categoryTitle.toLowerCase();
      if (lower.includes('director') || lower.includes('council')) {
        validityYears = 10;
      } else if (lower.includes('lion') || lower.includes('counselor') || lower.includes('ambassador')) {
        validityYears = 5;
      } else if (lower.includes('state unit')) {
        validityYears = 2;
      }
    }

    const newRecord: MembershipApplicationRecord = {
      id: adminAppItem.id,
      applicationId: appIdNumber,
      membershipId: `MEM${timestamp.getFullYear()}${randomDigits.toString().slice(0, 6)}`,
      membershipType: categoryTitle,
      status: 'Applied',
      submittedAt: `${formattedDate}, ${formattedTime}`,
      validFrom: formattedDate,
      validTill: `${formattedDate.slice(0, -4)}${Number(timestamp.getFullYear()) + validityYears}`,
      rejectionReason: 'Documents are not clear. Please upload a valid address proof and clear photograph.',
      paymentStatus: 'Completed',
      paymentId: overrides?.paymentId,
      paymentAmount: overrides?.paymentAmount,
      receiptNumber: overrides?.receiptNumber,
      personalInfo: { ...effectivePersonalInfo },
      addressInfo: { ...effectiveAddressInfo },
      documents: { ...effectiveDocuments },
      timeline: [
        {
          id: 'tl-1',
          title: 'Application Submitted',
          description: 'Your application has been received successfully.',
          dateTime: `${formattedDate}, ${formattedTime}`,
          status: 'completed',
        },
        {
          id: 'tl-2',
          title: 'Under Review',
          description: 'Your application is queued for admin review.',
          status: 'upcoming',
        },
        {
          id: 'tl-3',
          title: 'Verification Pending',
          description: 'Document verification and background check.',
          status: 'upcoming',
        },
        {
          id: 'tl-4',
          title: 'Decision Pending',
          description: 'Final committee decision and membership card issuance.',
          status: 'upcoming',
        },
      ],
    };

    setApplications(prev => [newRecord, ...prev]);
    setActiveApplication(newRecord);
    setHasAppliedLocally(true);
    setIsReapplying(false);
    safeSetStorageItem('hrsjm_has_applied', 'true');
    safeSetStorageItem('hrsjm_user_membership_record', JSON.stringify(sanitizeForStorage(newRecord)));

    if (process.env.NODE_ENV !== 'test') {
      try {
        const saved = await executeBackendApply(
          newRecord,
          adminAppItem,
          categoryTitle,
          effectivePersonalInfo,
          effectiveAddressInfo,
          uploadedDocs,
          fullAddress,
          effectivePost,
        );
        return saved;
      } catch {
        return newRecord;
      }
    }
    return newRecord;
  };

  const updateApplicationStatus = (appId: string, status: MembershipStatus, rejectionReason?: string) => {
    setApplications(prev =>
      prev.map(app => (app.applicationId === appId || app.id === appId ? { ...app, status, rejectionReason: rejectionReason || app.rejectionReason } : app))
    );
    setActiveApplication(prev => {
      if (prev && (prev.applicationId === appId || prev.id === appId)) {
        const updated = { ...prev, status, rejectionReason: rejectionReason || prev.rejectionReason };
        safeSetStorageItem('hrsjm_user_membership_record', JSON.stringify(sanitizeForStorage(updated)));
        return updated;
      }
      return prev;
    });
  };

  const reapply = () => {
    setIsReapplying(true);
    setHasAppliedLocally(false);
    const storage = getSessionStorage();
    if (storage) {
      try {
        storage.removeItem('hrsjm_has_applied');
      } catch {}
    }
    // Pre-populate personal and address info from existing application so applicant doesn't have to retype
    const sourceApp = activeApplication || applications[0];
    if (sourceApp) {
      if (sourceApp.personalInfo) {
        setPersonalInfo({ ...INITIAL_PERSONAL_INFO, ...sourceApp.personalInfo });
      }
      if (sourceApp.addressInfo) {
        setAddressInfo({ ...INITIAL_ADDRESS_INFO, ...sourceApp.addressInfo });
      }
      if (sourceApp.membershipType) {
        setSelectedMembershipType(sourceApp.membershipType);
      }
    }
  };

  const removeApplication = (appId?: string) => {
    setApplications([]);
    setActiveApplication(null);
    setHasAppliedLocally(false);
    setIsReapplying(false);
    const storage = getSessionStorage();
    if (storage) {
      try {
        storage.removeItem('hrsjm_has_applied');
        storage.removeItem('hrsjm_user_membership_record');
      } catch {}
    }
    if (appId) {
      try {
        membershipApplicationsStore.removeApplication(appId);
      } catch {}
    }
  };

  const cancelReapply = () => {
    setIsReapplying(false);
  };

  const hasAppliedCalculated = Boolean(
    (hasAppliedLocally || activeApplication || applications.length > 0) &&
    applications.some(a => a.status !== 'Rejected') &&
    !isReapplying
  );

  return (
    <MembershipContext.Provider
      value={{
        personalInfo,
        addressInfo,
        documents,
        selectedMembershipType,
        selectedPost,
        updatePersonalInfo,
        updateAddressInfo,
        updateDocuments,
        setSelectedMembershipType,
        setSelectedPost,
        resetDraft,
        applications,
        activeApplication,
        hasApplied: hasAppliedCalculated,
        isReapplying,
        refreshApplications,
        setActiveApplication,
        submitApplication,
        submitApplicationAsync,
        updateApplicationStatus,
        reapply,
        cancelReapply,
        removeApplication,
      }}>
      {children}
    </MembershipContext.Provider>
  );
}

export function useSafeMembership() {
  return useContext(MembershipContext);
}

export function useMembership() {
  const context = useContext(MembershipContext);
  if (!context) {
    throw new Error('useMembership must be used within a MembershipProvider');
  }
  return context;
}
