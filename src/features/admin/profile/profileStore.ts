/**
 * Frontend state & backend sync for the My Profile flow.
 *
 * Connects directly with backend auth & membership APIs:
 * - GET /auth/me & GET /memberships/my to dynamically load the logged-in user profile & ID card
 * - PATCH /auth/me to update personal info in the database
 * - PATCH /users/:id/status for admin status updates
 * - Auto-generates Member ID formatted as HRSJM-00001
 */
import { create } from 'zustand';
import {
  AdminDetailsInput,
  AdminProfile,
  PersonalInfoInput,
} from './types/profile.types';
import { useAuthStore } from '../../auth/store/authStore';
import { DEFAULT_ADMIN_AVATAR } from '../../auth/components/UserProfileModal';
import { apiClient } from '../../../core/api/client';
import { ApiRoutes } from '../../../core/constants/api-routes';
import { tokenStorage } from '../../../core/storage/token-storage';
import { membershipApplicationsStore } from '../../admin/membershipApplications/services/membershipApplicationsStore';
import {
  resolveIdCardRole,
  generateRoleSpecificId,
} from './utils/format';

interface ProfileStore {
  profile: AdminProfile;
  isLoading: boolean;
  /** One-shot success message staged for the profile screen toast. */
  stagedMessage: string | null;
  fetchProfile: () => Promise<void>;
  updatePersonalInfo: (input: PersonalInfoInput) => Promise<void>;
  updateAdminDetails: (input: AdminDetailsInput) => Promise<void>;
  updateAvatar: (avatarUri: string | null) => Promise<void>;
  stageMessage: (message: string) => void;
  consumeStagedMessage: () => string | null;
}

const formatDateStr = (dateStr?: string | Date | null, fallback = ''): string => {
  if (!dateStr) return fallback;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return fallback;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return fallback;
  }
};

const mapBackendRole = (roles?: Array<{ name: string }>): string => {
  if (!roles || roles.length === 0) return 'User';
  const roleNames = roles.map(r => r.name.toUpperCase());
  if (roleNames.includes('ADMIN') || roleNames.includes('SUPER_ADMIN')) return 'Admin';
  if (roleNames.includes('DONATION_SEEKER')) return 'Donar Seeker';
  if (roleNames.includes('USER')) return 'User';
  if (roleNames.includes('MEMBER')) return 'Member';
  const first = roles[0].name;
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
};

const generateAutoMemberId = (userId?: string, seq = 1): string => {
  if (!userId) return 'HRSJM-00001';
  const digits = userId.replace(/\D/g, '');
  if (digits.length >= 5) {
    return `HRSJM-${digits.slice(-5)}`;
  }
  const numericVal = parseInt(digits, 10);
  if (!isNaN(numericVal) && numericVal > 0) {
    return `HRSJM-${String(numericVal % 100000).padStart(5, '0')}`;
  }
  return `HRSJM-${String(seq).padStart(5, '0')}`;
};

const getInitialProfile = (): AdminProfile => {
  const user = useAuthStore.getState().user;
  if (user) {
    const roleInfo = resolveIdCardRole(undefined, undefined, user.roles);
    const roleId = generateRoleSpecificId(roleInfo.roleType, user.id);
    const roleName = mapBackendRole(user.roles);
    return {
      fullName: user.full_name || '',
      accountName: user.full_name || '',
      email: user.email || '',
      phone: user.mobile_number || '',
      avatar: user.avatar || null,
      role: roleName,
      accountStatus: user.status === 'INACTIVE' ? 'Inactive' : 'Active',
      membershipType: roleInfo.defaultMembershipType,
      memberId: roleId,
      adminId: roleId,
      dateOfBirth: '',
      memberSince: formatDateStr(user.created_at, ''),
      validTill: roleInfo.roleType === 'admin' ? 'Lifetime' : '',
    };
  }
  return {
    accountName: '',
    adminId: 'ADMIN001',
    fullName: '',
    email: '',
    phone: '',
    avatar: null,
    role: 'Admin',
    accountStatus: 'Active',
    membershipType: 'Executive Member',
    memberId: 'ADMIN001',
    dateOfBirth: '',
    memberSince: '',
    validTill: 'Lifetime',
  };
};

let profileFetchInFlight: Promise<void> | null = null;
let lastProfileFetchAt = 0;

export const useProfileStore = create<ProfileStore>((set, get) => ({
  profile: getInitialProfile(),
  isLoading: false,
  stagedMessage: null,

  fetchProfile: async () => {
    const authUser = useAuthStore.getState().user;
    if (!authUser?.id || !tokenStorage.getAccessToken()) {
      return;
    }
    if (profileFetchInFlight) {
      return profileFetchInFlight;
    }
    if (Date.now() - lastProfileFetchAt < 30_000) {
      return;
    }
    lastProfileFetchAt = Date.now();
    profileFetchInFlight = (async () => {
    set({ isLoading: true });
    try {
      // 1. Fetch fresh authenticated user profile from /auth/me to always stay synced with DB
      let user: any = null;
      try {
        const res: any = await apiClient.get<any>(ApiRoutes.AUTH.ME);
        user = res?.data || res;
        if (user && user.id) {
          const merged = { ...useAuthStore.getState().user, ...user };
          useAuthStore.getState().setUser(merged);
        }
      } catch {
        user = useAuthStore.getState().user;
      }

      if (!user) {
        set({ isLoading: false });
        return;
      }

      // 2. Safely check for user's membership details
      let membershipData: any = null;
      try {
        const rawRes: any = await apiClient.get<any>('/memberships/my');
        membershipData = rawRes?.data !== undefined ? rawRes.data : rawRes;
      } catch {
        try {
          const rawRes: any = await apiClient.get<any>('/users/me/membership');
          membershipData = rawRes?.data !== undefined ? rawRes.data : rawRes;
        } catch {
          membershipData = null;
        }
      }

      // Check application status
      let hasAppliedMembership = Boolean(membershipData?.id);
      let membershipStatus: string | undefined = undefined;
      let rejectionReason: string | undefined = membershipData?.rejection_reason || undefined;

      if (membershipData?.status) {
        const raw = String(membershipData.status).toUpperCase();
        if (raw === 'ACTIVE' || raw === 'APPROVED') membershipStatus = 'Approved';
        else if (raw === 'REJECTED') membershipStatus = 'Rejected';
        else if (raw === 'UNDER_REVIEW') membershipStatus = 'Under Review';
        else membershipStatus = 'Applied';
      }

      // If not in backend /memberships/my yet, check local store & session record
      let localUserRecord: any = null;
      try {
        const win = typeof window !== 'undefined' ? window : (globalThis as any).window;
        const raw = win?.sessionStorage?.getItem('hrsjm_user_membership_record') || win?.localStorage?.getItem('hrsjm_user_membership_record');
        if (raw) {
          localUserRecord = JSON.parse(raw);
        }
      } catch {}

      const localApps = membershipApplicationsStore.getApplications();
      const userEmail = (user.email || '').toLowerCase().trim();
      const userPhone = (user.mobile_number || user.phone || '').replace(/\D/g, '').slice(-10);
      const userName = (user.full_name || '').toLowerCase().trim();
      const match = localApps.find(
        a =>
          (userEmail && a.email && a.email.toLowerCase().trim() === userEmail) ||
          (userPhone && userPhone.length >= 10 && a.phone && a.phone.replace(/\D/g, '').includes(userPhone)) ||
          (userName && a.applicantName && a.applicantName.toLowerCase().trim() === userName) ||
          ((a as any).userId && user.id && (a as any).userId === user.id)
      );

      if (!hasAppliedMembership) {
        if (match || localUserRecord) {
          hasAppliedMembership = true;
          const status = match?.status || localUserRecord?.status;
          if (status === 'approved' || status === 'Approved') membershipStatus = 'Approved';
          else if (status === 'rejected' || status === 'Rejected') {
            membershipStatus = 'Rejected';
            rejectionReason = (match as any)?.rejectionReason || localUserRecord?.rejectionReason || 'Incomplete documents';
          } else if (status === 'under_review' || status === 'Under Review') {
            membershipStatus = 'Under Review';
          } else {
            membershipStatus = 'Applied';
          }
        }
      }

      try {
        const win = typeof window !== 'undefined' ? window : (globalThis as any).window;
        const storedHasApplied = win?.sessionStorage?.getItem('hrsjm_has_applied') || win?.localStorage?.getItem('hrsjm_has_applied');
        if (storedHasApplied === 'true') {
          hasAppliedMembership = true;
          if (!membershipStatus) membershipStatus = 'Applied';
        }
      } catch {}

      const resolvedAppId =
        membershipData?.membership_number ||
        membershipData?.application_data?.application_id ||
        membershipData?.application_data?.membership_number ||
        match?.applicationId ||
        (match as any)?.membershipNumber ||
        localUserRecord?.applicationId ||
        localUserRecord?.membershipId ||
        (localUserRecord?.id && String(localUserRecord.id).startsWith('HRSJM-') ? localUserRecord.id : undefined) ||
        (hasAppliedMembership && user?.id ? `HRSJM-${String(user.id).replace(/\D/g, '').slice(-5).padStart(5, '0')}` : undefined);

      const rawAppliedType =
        localUserRecord?.membershipType ||
        localUserRecord?.categoryTitle ||
        membershipData?.category?.name ||
        membershipData?.application_data?.membership_type ||
        membershipData?.application_data?.category_name ||
        membershipData?.application_data?.post_name ||
        match?.membershipType ||
        (match as any)?.category ||
        (match as any)?.appliedRole ||
        (match as any)?.postName;

      const resolvedAppliedType =
        rawAppliedType && rawAppliedType !== 'General User'
          ? rawAppliedType
          : (hasAppliedMembership ? 'Hon\x27ble State Director' : undefined);

      const role = mapBackendRole(user.roles);
      const isApprovedMember =
        membershipStatus === 'Approved' ||
        user.roles?.some((r: any) => r.name?.toUpperCase() === 'MEMBER');

      if (isApprovedMember && !membershipStatus) {
        membershipStatus = 'Approved';
      }

      // Convert user's role to Member if approved and currently a standard User
      let effectiveRole = role;
      const isPlainUser =
        role === 'User' ||
        (user.roles && user.roles.length > 0 && user.roles.every((r: any) => r.name?.toUpperCase() === 'USER'));

      if (membershipStatus === 'Approved' && isPlainUser) {
        effectiveRole = 'Member';
        const hasMemberRole = user.roles?.some((r: any) => r.name?.toUpperCase() === 'MEMBER');
        if (!hasMemberRole) {
          useAuthStore.setState({
            user: {
              ...user,
              roles: [
                ...(user.roles?.filter((r: any) => r.name?.toUpperCase() !== 'USER') || []),
                { id: 'r-member', name: 'MEMBER' },
              ],
            },
          });
        }
      }

      const roleInfo = resolveIdCardRole(
        effectiveRole,
        membershipData?.category?.name || (membershipData?.application_data as any)?.membership_type,
        user.roles,
      );

      const isPlainUserPending =
        effectiveRole === 'User' &&
        hasAppliedMembership &&
        membershipStatus !== 'Approved' &&
        membershipStatus !== 'Active';

      const effectiveId =
        isPlainUserPending
          ? ''
          : roleInfo.roleType === 'member'
            ? (membershipData?.membership_number || generateRoleSpecificId('member', user.id))
            : generateRoleSpecificId(roleInfo.roleType, user.id);

      const memberSince = formatDateStr(
        membershipData?.start_date || user.created_at,
        '',
      );
      const isAdminOrLifetime =
        roleInfo.roleType === 'admin' ||
        effectiveRole === 'Admin' ||
        Boolean((user as any)?.is_lifetime);
      const defaultValidDate = new Date();
      defaultValidDate.setFullYear(defaultValidDate.getFullYear() + 1);
      const validTill = isAdminOrLifetime
        ? 'Lifetime'
        : membershipData &&
            !membershipData.expiry_date &&
            (membershipData.status === 'ACTIVE' || membershipData.status === 'APPROVED')
          ? 'Lifetime'
          : formatDateStr(
              membershipData?.expiry_date || (user as any)?.membership_expires_at || defaultValidDate,
              formatDateStr(defaultValidDate),
            );

      const resolvedMembershipType =
        membershipData?.category?.name ||
        (membershipData?.application_data as any)?.membership_type ||
        roleInfo.defaultMembershipType;

      const resolvedAvatar =
        user?.avatar ||
        (membershipData?.user as any)?.avatar ||
        (membershipData?.application_data as any)?.avatar ||
        (membershipData?.application_data as any)?.avatar_url ||
        (membershipData?.application_data as any)?.personal_details?.avatar ||
        (membershipData?.application_data as any)?.personal_details?.profilePhotoUri ||
        get().profile.avatar ||
        null;

      if (resolvedAvatar && user && !user.avatar) {
        user.avatar = resolvedAvatar;
        useAuthStore.getState().setUser({ ...user, avatar: resolvedAvatar });
      }

      const dynamicProfile: AdminProfile = {
        fullName: user.full_name || '',
        accountName: user.full_name || '',
        email: user.email || '—',
        phone: user.mobile_number || user.phone || '—',
        avatar: resolvedAvatar,
        role: effectiveRole,
        accountStatus: user.status === 'INACTIVE' ? 'Inactive' : 'Active',
        membershipType: resolvedMembershipType,
        memberId: effectiveId,
        adminId: effectiveId,
        dateOfBirth: (user as any)?.dob || (membershipData?.application_data as any)?.personal_details?.dob || '',
        memberSince,
        validTill,
        hasAppliedMembership,
        membershipStatus,
        rejectionReason,
        applicationId: resolvedAppId,
        appliedMembershipType: resolvedAppliedType,
      };

      set({ profile: dynamicProfile, isLoading: false });
    } catch {
      set({ isLoading: false });
    }
    })();
    try {
      await profileFetchInFlight;
    } finally {
      profileFetchInFlight = null;
    }
  },

  updatePersonalInfo: async input => {
    const cleanEmail = (input.email || '').trim().toLowerCase();
    const cleanPhone = (input.phone || '').replace(/\D/g, '').slice(-10);
    const dob = (input.dob || input.dateOfBirth || '').trim();

    const patchPayload: Record<string, any> = {
      full_name: input.fullName.trim(),
      email: cleanEmail,
      mobile_number: cleanPhone,
      phone: cleanPhone,
    };
    if (dob) {
      patchPayload.dob = dob;
      patchPayload.dateOfBirth = dob;
    }

    // 1. Persist to backend /auth/me
    const res: any = await apiClient.patch<any>(ApiRoutes.AUTH.ME, patchPayload);

    const userData = res?.data || res;

    // 2. Sync useAuthStore with updated user (safely preserving roles)
    const currentUser = useAuthStore.getState().user;
    const roles =
      userData?.roles && Array.isArray(userData.roles) && userData.roles.length > 0
        ? userData.roles
        : currentUser?.roles || [];

    if (currentUser || userData) {
      const mergedUser = {
        ...currentUser,
        ...(typeof userData === 'object' && userData ? userData : {}),
        full_name: input.fullName.trim(),
        email: cleanEmail,
        mobile_number: cleanPhone,
        dob: dob || (currentUser as any)?.dob,
        roles,
      };
      useAuthStore.getState().setUser(mergedUser);
    }

    set(state => ({
      profile: {
        ...state.profile,
        fullName: input.fullName.trim(),
        accountName: input.fullName.trim(),
        email: cleanEmail,
        phone: cleanPhone,
        dateOfBirth: dob || state.profile.dateOfBirth,
      },
    }));
  },

  updateAdminDetails: async input => {
    // Sync to backend if user id exists and status changed
    try {
      const currentUser = useAuthStore.getState().user;
      if (currentUser?.id && input.accountStatus) {
        await apiClient.patch(`/users/${currentUser.id}/status`, {
          status: input.accountStatus === 'Active' ? 'ACTIVE' : 'INACTIVE',
        }).catch(() => undefined);
      }
    } catch {
      // best-effort
    }

    set(state => ({
      profile: {
        ...state.profile,
        role: input.role,
        accountStatus: input.accountStatus,
      },
    }));
  },

  updateAvatar: async (avatarUri: string | null) => {
    // 1. Sync useAuthStore so global header avatar updates immediately and persists to storage
    const currentUser = useAuthStore.getState().user;
    if (currentUser) {
      useAuthStore.getState().setUser({
        ...currentUser,
        avatar: avatarUri,
      });
    }

    // 2. Update profileStore state
    set(state => ({
      profile: {
        ...state.profile,
        avatar: avatarUri,
      },
    }));

    // 3. Best effort sync to backend
    try {
      await apiClient.patch(ApiRoutes.AUTH.ME, {
        avatar: avatarUri,
      }).catch(() => undefined);
    } catch {
      // ignore
    }
  },

  stageMessage: message => set({ stagedMessage: message }),
  consumeStagedMessage: () => {
    let message: string | null = null;
    set(state => {
      message = state.stagedMessage;
      return { stagedMessage: null };
    });
    return message;
  },
}));
