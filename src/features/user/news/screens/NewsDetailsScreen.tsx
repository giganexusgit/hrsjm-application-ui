import React, { useCallback, useEffect, useMemo } from 'react';
import {
  BackHandler,
  Image,
  ImageBackground,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AdminColors,
  BorderRadius,
  Shadows,
  Spacing,
  UserFontFamilies,
} from '../../../../core/theme';
import { AppIcon } from '../../components';
import { HomeHeader } from '../../home/components/HomeHeader';
import { SectionHeader } from '../../home/components/SectionHeader';
import { UserBottomNavigation } from '../../home/components/UserBottomNavigation';
import type { HomeTab } from '../../home/types/home.types';
import { NewsArticleCard } from '../components/NewsArticleCard';
import { USER_NEWS_ARTICLES, type UserNewsArticle } from '../data/user-news';
import { shareContent } from '../../../../core/utils/share';

interface NewsDetailsScreenProps {
  article: UserNewsArticle;
  onBack: () => void;
  onOpenArticle: (article: UserNewsArticle) => void;
  onOpenHome: () => void;
  onOpenAbout: () => void;
  onOpenRights: () => void;
  onOpenEvents: () => void;
  onOpenContact: () => void;
  showBottomNav?: boolean;
  hideBottomNav?: boolean;
}


const formatDateBadge = (publishedAt?: string) => {
  if (!publishedAt || typeof publishedAt !== 'string') {
    return { day: '14', month: 'OCT', year: '2026' };
  }
  const parts = publishedAt.split('-');
  if (parts.length >= 3) {
    const [year, month, day] = parts;
    const monthLabel = new Date(Number(year), Number(month) - 1, 1)
      .toLocaleString('en', { month: 'short' })
      .toUpperCase();
    return { day: day || '14', month: monthLabel || 'OCT', year: year || '2026' };
  }
  return { day: '14', month: 'OCT', year: '2026' };
};

const locationLines = (location?: string) =>
  location?.replace(', ', ',\n') ?? 'Not specified';

export const NewsDetailsScreen: React.FC<NewsDetailsScreenProps> = ({
  article: initialArticle,
  onBack,
  onOpenArticle,
  onOpenHome,
  onOpenAbout,
  onOpenRights,
  onOpenEvents,
  onOpenContact,
  showBottomNav = false,
  hideBottomNav = true,
}) => {
  const article = initialArticle;
  const { width } = useWindowDimensions();
  const dateBadge = useMemo(() => formatDateBadge(article?.publishedAt || ''), [article?.publishedAt]);
  const relatedArticles = useMemo<UserNewsArticle[]>(() => [], []);

  const handleBack = useCallback(() => {
    onBack();
  }, [onBack]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => subscription.remove();
  }, [handleBack]);

  if (!article) {
    return null;
  }

  const handleShare = async () => {
    await shareContent({
      title: article.title,
      message: `${article.title}\n${article.date}\n${article.excerpt}`,
    });
  };

  const handleTabPress = (tab: HomeTab) => {
    if (tab.id === 'home') {
      onOpenHome();
    } else if (tab.id === 'about') {
      onOpenAbout();
    } else if (tab.id === 'rights') {
      onOpenRights();
    } else if (tab.id === 'events') {
      onOpenEvents();
    } else if (tab.id === 'contact') {
      onOpenContact();
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      <HomeHeader
        onBack={handleBack}
        activeNav="news"
        onNavigateNav={(id: string) => {
          if (id === 'home') onOpenHome?.();
          else if (id === 'about') onOpenAbout?.();
          else if (id === 'rights') onOpenRights?.();
          else if (id === 'events') onOpenEvents?.();
          else if (id === 'contact') onOpenContact?.();
        }}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <ImageBackground
          source={article.image}
          style={[styles.hero, { height: Math.min(width * 0.52, 270) }]}
          imageStyle={styles.heroImage}
          resizeMode="cover"
          accessibilityLabel={`${article.category} article image`}
        >
          <View style={styles.heroShade} />
          <View style={styles.dateBadge}>
            <Text style={styles.dateDay}>{dateBadge.day}</Text>
            <Text style={styles.dateMonth}>{dateBadge.month}</Text>
            <Text style={styles.dateYear}>{dateBadge.year}</Text>
          </View>
          <View style={styles.heroCategory}>
            <Text style={styles.heroCategoryText}>{article.category}</Text>
          </View>
        </ImageBackground>

        <View style={styles.articleContent}>
          <Text style={styles.title}>{article.title}</Text>
          <Text style={styles.excerpt}>{article.excerpt.replace(/\.\.\.$/, '.')}</Text>

          <View style={styles.metadataRow}>
            <MetadataCard
              icon="calendar"
              label="Date"
              value={article.date}
            />
            <MetadataCard
              icon="clock"
              label="Time"
              value={article.time ?? 'Not specified'}
            />
            <MetadataCard
              icon="map-pin"
              label="Location"
              value={locationLines(article.location)}
            />
          </View>

          {article.isDemo ? (
            <View style={styles.demoNotice}>
              <Text style={styles.demoNoticeText}>
                Sample content for UI demonstration — not a verified news report.
              </Text>
            </View>
          ) : null}

          {article.highlights.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Key Highlights</Text>
              <View style={styles.highlightsCard}>
                {article.highlights.map((highlight, index) => (
                  <View key={`${article.id}-highlight-${index}`} style={styles.highlightRow}>
                    <View style={styles.checkCircle}>
                      <AppIcon name="check" size={10} color={AdminColors.textOnDark} />
                    </View>
                    <Text style={styles.highlightText}>{highlight}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>About This News</Text>
            {article.body.map((paragraph, index) => (
              <Text key={`${article.id}-paragraph-${index}`} style={styles.body}>
                {paragraph}
              </Text>
            ))}
          </View>
        </View>

        <View style={styles.paddedSection}>
          <Text style={styles.sectionTitle}>Related Topics</Text>
          <View style={styles.topicList}>
            {article.relatedTopics.map(topic => (
              <View key={`${article.id}-${topic}`} style={styles.topicChip}>
                <Text style={styles.topicText}>{topic}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.paddedSection}>
          <Text style={styles.sectionTitle}>Share This News</Text>
          <TouchableOpacity
            style={styles.shareButton}
            onPress={handleShare}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Share this news article"
          >
            <View style={styles.shareIconCircle}>
              <AppIcon name="share" size={19} color={AdminColors.primaryDark} />
            </View>
            <Text style={styles.shareButtonLabel}>Share</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.moreNewsSection}>
          <View style={styles.paddedSectionHeader}>
            <SectionHeader
              title="More News"
              linkLabel="View All"
              onLinkPress={onBack}
            />
          </View>
          {relatedArticles.map(related => (
            <NewsArticleCard
              key={related.id}
              article={related}
              onPress={onOpenArticle}
            />
          ))}
        </View>
      </ScrollView>

      {showBottomNav && !hideBottomNav && (
        <UserBottomNavigation activeTab="news" onTabPress={handleTabPress} />
      )}
    </SafeAreaView>
  );
};

interface MetadataCardProps {
  icon: 'calendar' | 'clock' | 'map-pin';
  label: string;
  value: string;
}

const MetadataCard: React.FC<MetadataCardProps> = ({ icon, label, value }) => (
  <View style={styles.metadataCard}>
    <AppIcon name={icon} size={16} color={AdminColors.primaryDark} />
    <Text style={styles.metadataLabel}>{label}</Text>
    <Text style={styles.metadataValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: AdminColors.cardSurface,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingBottom: Spacing.xl,
  },
  hero: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: AdminColors.primaryDark,
  },
  heroImage: {
    resizeMode: 'cover',
  },
  heroShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 40, 96, 0.08)',
  },
  dateBadge: {
    position: 'absolute',
    top: Spacing.md,
    left: Spacing.md,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.md,
    backgroundColor: AdminColors.cardSurface,
    ...Shadows.card,
  },
  dateDay: {
    color: AdminColors.primaryDark,
    fontSize: 20,
    lineHeight: 22,
    fontWeight: '800',
  },
  dateMonth: {
    color: AdminColors.primaryDark,
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
  },
  dateYear: {
    color: AdminColors.textSecondary,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '600',
  },
  heroCategory: {
    position: 'absolute',
    top: Spacing.md,
    right: Spacing.md,
    maxWidth: '55%',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
    backgroundColor: AdminColors.accentGold,
  },
  heroCategoryText: {
    color: AdminColors.primaryDark,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
  },
  articleContent: {
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.md,
  },
  title: {
    color: AdminColors.primaryDark,
    fontFamily: UserFontFamilies.heading,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
  },
  excerpt: {
    color: AdminColors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: Spacing.xs,
  },
  metadataRow: {
    flexDirection: 'row',
    marginTop: Spacing.md,
    marginHorizontal: -2,
  },
  metadataCard: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderColor: AdminColors.border,
    borderRadius: BorderRadius.md,
    backgroundColor: AdminColors.cardSurface,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.sm,
    marginHorizontal: 2,
  },
  metadataLabel: {
    color: AdminColors.textSecondary,
    fontSize: 10,
    lineHeight: 13,
    marginTop: Spacing.xs,
  },
  metadataValue: {
    color: AdminColors.primaryDark,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  demoNotice: {
    backgroundColor: AdminColors.accentGoldLight,
    borderRadius: BorderRadius.md,
    padding: Spacing.sm,
    marginTop: Spacing.md,
  },
  demoNoticeText: {
    color: AdminColors.primaryDark,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
  },
  section: {
    marginTop: Spacing.lg,
  },
  sectionTitle: {
    color: AdminColors.primaryDark,
    fontFamily: UserFontFamilies.heading,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    marginBottom: Spacing.xs,
  },
  highlightsCard: {
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    backgroundColor: AdminColors.accentGoldLight,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginVertical: 3,
  },
  checkCircle: {
    width: 14,
    height: 14,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AdminColors.accentGold,
    marginRight: Spacing.xs,
    marginTop: 1,
  },
  highlightText: {
    flex: 1,
    color: AdminColors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
  body: {
    color: AdminColors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: Spacing.xs,
  },
  paddedSectionHeader: {
    paddingHorizontal: Spacing.base,
  },
  paddedSection: {
    paddingHorizontal: Spacing.base,
    marginTop: Spacing.lg,
  },
  topicList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: Spacing.xs,
  },
  topicChip: {
    borderColor: AdminColors.border,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    backgroundColor: AdminColors.background,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    marginRight: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  topicText: {
    color: AdminColors.primaryDark,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '500',
  },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: AdminColors.border,
    backgroundColor: AdminColors.cardSurface,
    ...Shadows.card,
  },
  shareButtonLabel: {
    color: AdminColors.primaryDark,
    fontSize: 14,
    fontWeight: '600',
  },
  shareIconCircle: {
    width: 38,
    height: 38,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AdminColors.primaryLight,
  },
  
  moreNewsSection: {
    marginTop: Spacing.lg,
  },
});
