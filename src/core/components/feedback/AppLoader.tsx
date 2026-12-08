import React from 'react';
import { View, ActivityIndicator, Text, StyleSheet, ViewStyle } from 'react-native';
import { AdminColors } from '../../theme/colors';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { SkeletonCard } from './SkeletonCard';

interface AppLoaderProps {
  message?: string;
  size?: 'small' | 'large';
  color?: string;
  fullScreen?: boolean;
  variant?: 'skeleton' | 'spinner';
  rows?: number;
  style?: ViewStyle;
}

export const PageSkeleton: React.FC<{
  rows?: number;
  showStats?: boolean;
  message?: string;
  style?: ViewStyle;
}> = ({ rows = 4, showStats = true, message, style }) => (
  <View style={[styles.skeletonPage, style]}>
    {showStats && (
      <View style={styles.statRow}>
        <SkeletonCard height={68} borderRadius={BorderRadius.md} style={styles.statItem} />
        <SkeletonCard height={68} borderRadius={BorderRadius.md} style={styles.statItem} />
      </View>
    )}
    <SkeletonCard height={44} borderRadius={BorderRadius.md} style={styles.headerBlock} />
    {Array.from({ length: rows }).map((_, idx) => (
      <View key={idx} style={styles.skeletonCardWrap}>
        <View style={styles.skeletonCardHeader}>
          <SkeletonCard height={40} borderRadius={20} style={styles.skeletonAvatar} />
          <View style={styles.skeletonTitleCol}>
            <SkeletonCard height={14} borderRadius={BorderRadius.sm} style={styles.skeletonTitle} />
            <SkeletonCard height={11} borderRadius={BorderRadius.sm} style={styles.skeletonSubtitle} />
          </View>
        </View>
        <SkeletonCard height={12} borderRadius={BorderRadius.sm} lines={2} />
      </View>
    ))}
    {message ? <Text style={styles.skeletonMessage}>{message}</Text> : null}
  </View>
);

export const AppLoader: React.FC<AppLoaderProps> = ({
  message,
  size = 'large',
  color = AdminColors.primary,
  fullScreen = false,
  variant,
  rows = 4,
  style,
}) => {
  const useSkeleton = variant === 'skeleton' || (variant !== 'spinner' && (fullScreen || size === 'large'));

  if (useSkeleton) {
    return (
      <View style={[fullScreen ? styles.fullScreenSkeleton : styles.inlineSkeleton, style]}>
        <PageSkeleton rows={fullScreen ? rows : Math.min(rows, 3)} showStats={fullScreen} message={message} />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        fullScreen && styles.fullScreen,
        style,
      ]}
    >
      <ActivityIndicator size={size} color={color} />
      {message && <Text style={styles.message}>{message}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: Spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreen: {
    flex: 1,
    backgroundColor: AdminColors.background,
  },
  fullScreenSkeleton: {
    flex: 1,
    backgroundColor: AdminColors.background,
    padding: Spacing.lg,
  },
  inlineSkeleton: {
    width: '100%',
    padding: Spacing.md,
  },
  skeletonPage: {
    width: '100%',
    gap: Spacing.md,
  },
  statRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  statItem: {
    flex: 1,
  },
  headerBlock: {
    width: '100%',
  },
  skeletonCardWrap: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: AdminColors.border,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  skeletonCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  skeletonAvatar: {
    width: 40,
  },
  skeletonTitleCol: {
    flex: 1,
    gap: 6,
  },
  skeletonTitle: {
    width: '65%',
  },
  skeletonSubtitle: {
    width: '40%',
  },
  skeletonMessage: {
    ...Typography.caption,
    color: AdminColors.textSecondary,
    textAlign: 'center',
    marginTop: Spacing.xs,
  },
  message: {
    ...Typography.secondaryMedium,
    color: AdminColors.textSecondary,
    marginTop: Spacing.md,
  },
});
