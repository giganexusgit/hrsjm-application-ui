import React from 'react';
import { StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuthStore } from '../../features/auth/store/authStore';
import { AuthNavigator } from './AuthNavigator';
import { AuthenticatedHomeScreen } from './AuthenticatedHomeScreen';
import { AdminTabNavigator } from './AdminTabNavigator';
import { UserTabNavigator } from '../../features/user/navigation/UserTabNavigator';
import { MemberTabNavigator } from '../../features/member';
import { SeekerTabNavigator } from '../../features/seeker';
import { HomeStackParamList } from './NavigationTypes';


const linking = {
  prefixes: [
    'hrsjm://',
    'https://app.hrsjm.org',
    'https://hrsjm.org',
    'http://194.164.151.17:3000',
    'http://localhost:8089',
    'http://localhost:3000',
  ],
  config: {
    screens: {
      ResetPassword: 'reset-password',
      Login: 'login',
      ForgotPassword: 'forgot-password',
    },
  },
};

const HomeStack = createNativeStackNavigator<HomeStackParamList>();

const RoleBasedHomeNavigator: React.FC<{ roleType: 'member' | 'user' | 'seeker' | 'default' }> = ({
  roleType,
}) => {
  if (roleType === 'member') {
    return <MemberTabNavigator />;
  }
  if (roleType === 'user') {
    return <UserTabNavigator />;
  }
  if (roleType === 'seeker') {
    return <SeekerTabNavigator />;
  }

  return (
    <HomeStack.Navigator>
      <HomeStack.Screen
        name="AuthenticatedHome"
        component={AuthenticatedHomeScreen}
        options={{ headerShown: false }}
      />
    </HomeStack.Navigator>
  );
};

/**
 * Root routing driven by the auth store status & roles:
 * - unauthenticated/idle → Auth stack (splash decides the first route)
 * - authenticated + ADMIN / SUPER_ADMIN → AdminTabNavigator (5 tabs + sidebar)
 * - authenticated + MEMBER → Member Portal (MemberTabNavigator)
 * - authenticated + USER / GENERAL_USER → User Portal (UserTabNavigator)
 * - authenticated + SEEKER / DONATION_SEEKER → Donation Seeker Portal (SeekerTabNavigator)
 * - authenticated + other → General Authenticated Home
 */
export const RootNavigator: React.FC = () => {
  const status = useAuthStore(state => state.status);
  const user = useAuthStore(state => state.user);

  const roleNames = (user?.roles ?? []).map((r: any) => {
    if (typeof r === 'string') return r.toUpperCase();
    return (r?.name || '').toUpperCase();
  });
  const isAdmin = roleNames.includes('ADMIN') || roleNames.includes('SUPER_ADMIN');
  const isMemberApproved =
    (user?.membership_status === 'ACTIVE' ||
      user?.membership_status === 'APPROVED' ||
      (roleNames.includes('MEMBER') &&
        user?.membership_status !== 'PENDING' &&
        user?.membership_status !== 'UNDER_REVIEW')) &&
    user?.membership_status !== 'REJECTED' &&
    user?.membership_status !== 'SUSPENDED' &&
    user?.status?.toUpperCase() !== 'INACTIVE' &&
    user?.status?.toUpperCase() !== 'BLOCKED';

  const isSeekerRole =
    roleNames.includes('SEEKER') ||
    roleNames.includes('DONATION_SEEKER') ||
    (user as any)?.account_type === 'seeker';

  // Approved seekers get SeekerTabNavigator; pending seekers route to UserTabNavigator.
  const isSeekerApproved =
    isSeekerRole &&
    (user?.assistance_status === 'APPROVED' ||
      ((roleNames.includes('SEEKER') || roleNames.includes('DONATION_SEEKER')) &&
        user?.assistance_status !== 'PENDING' &&
        user?.assistance_status !== 'UNDER_REVIEW'));

  let activeRoleType: 'member' | 'user' | 'seeker' | 'default' = 'user';
  if (isMemberApproved) {
    activeRoleType = 'member';
  } else if (isSeekerApproved) {
    activeRoleType = 'seeker';
  } else {
    // Both General Users and pending Donation Seekers open User dashboard
    activeRoleType = 'user';
  }

  return (
    <NavigationContainer linking={linking}>
      <StatusBar barStyle="dark-content" />
      {status === 'authenticated' ? (
        isAdmin ? (
          <AdminTabNavigator />
        ) : (
          <RoleBasedHomeNavigator roleType={activeRoleType} />
        )
      ) : (
        <AuthNavigator />
      )}
    </NavigationContainer>
  );
};

export default RootNavigator;
