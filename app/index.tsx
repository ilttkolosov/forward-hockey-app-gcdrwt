// app/index.tsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import SegmentedControl from '@react-native-segmented-control/segmented-control';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { commonStyles, colors } from '../styles/commonStyles';
import { Game } from '../types';
import {
  getLocalRecentGamesForTeam74,
  getUpcomingGamesMasterData,
  getPastGamesForTeam74,
  restoreUpcomingGamesMasterData,
  selectFutureGames,
  subscribeUpcomingGamesUpdates,
} from '../data/gameData';
import GameCard from '../components/GameCard';
import LoadingSpinner from '../components/LoadingSpinner';
import { usePersistentBottomNavigationInset } from '../components/PersistentBottomNavigation';
import { useNetworkStatus } from '../contexts/NetworkStatusContext';
import { useReferenceDataRevision } from '../services/referenceDataUpdates';
import { getNewsPage, type NewsArticle } from '../services/newsService';
import NewsCard from '../components/NewsCard';
import { useStartupFeature } from '../services/startupConfigRuntime';
import Icon from '../components/Icon';
import { subscribeHomeScrollToTop } from '../services/primaryDataRefresh';
import { waitForAppInteractive } from '../services/appInteractive';

const headerStyles = StyleSheet.create({
  headerContainer: {
    marginBottom: 24,
    alignItems: 'center',
  },
  teamName: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
});

const warningStyles = StyleSheet.create({
  container: {
    backgroundColor: '#FFF4E5',
    borderColor: colors.warning,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  text: {
    color: colors.text,
    fontSize: 14,
    textAlign: 'center',
  },
  retry: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 8,
  },
});

export default function HomeScreen() {
  const scrollViewRef = useRef<ScrollView>(null);
  const bottomNavigationInset = usePersistentBottomNavigationInset();
  const { isOffline } = useNetworkStatus();
  const homeGamesEnabled = useStartupFeature('home_games');
  const homeNewsEnabled = useStartupFeature('home_news');
  const referenceRevision = useReferenceDataRevision([
    'teams',
    'venues',
    'leagues',
    'seasons',
    'players',
    'tournaments',
  ]);
  const [upcomingSnapshot, setUpcomingSnapshot] = useState<Game[]>([]);
  const [pastGames, setPastGames] = useState<Game[]>([]);
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [newsPage, setNewsPage] = useState(1);
  const [newsTotalPages, setNewsTotalPages] = useState(1);
  const [newsLoadingMore, setNewsLoadingMore] = useState(false);
  const [newsLoading, setNewsLoading] = useState(true);
  const [gamesTab, setGamesTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const upcomingLoad = useRef(0);
  const pastLoad = useRef(0);
  const { currentGames, upcomingGames } = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const current = upcomingSnapshot.filter(game => {
      const date = new Date(game.event_date);
      const start = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
      const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 2);
      return now >= start && now < end;
    });
    const finishedOutsideToday = (game: Game) => {
      const date = new Date(game.event_date);
      return game.status === 'finished' && date.setHours(0, 0, 0, 0) !== today;
    };
    current.sort((a, b) => (
      Number(finishedOutsideToday(a)) - Number(finishedOutsideToday(b))
      || new Date(a.event_date).getTime() - new Date(b.event_date).getTime()
    ));
    return { currentGames: current, upcomingGames: selectFutureGames(upcomingSnapshot, now) };
  }, [upcomingSnapshot]);

  const loadUpcoming = useCallback(async (force = false) => {
    const request = ++upcomingLoad.current;
    const started = Date.now();
    try {
      setError(null);
      const games = force
        ? await getUpcomingGamesMasterData(true)
        : await restoreUpcomingGamesMasterData();
      if (request !== upcomingLoad.current) return;
      setUpcomingSnapshot(games);
      if (!force) console.log(`[Главный экран] Локальные матчи готовы за ${Date.now() - started} мс; игр=${games.length}`);
    } catch (error) {
      console.warn('[Главный экран] Не удалось подготовить матчи:', error);
      if (request === upcomingLoad.current) setError('Не удалось обновить данные матчей.');
    } finally {
      if (request === upcomingLoad.current) setLoading(false);
    }
  }, []);

  const loadPast = useCallback(async (force = false) => {
    const request = ++pastLoad.current;
    if (!homeGamesEnabled) return;
    const showRecent = (games: Game[]) => {
      if (request !== pastLoad.current) return;
      const threshold = Date.now() - 100 * 60 * 1_000;
      const recent = games.filter(game => (
        (String(game.homeTeamId) === '74' || String(game.awayTeamId) === '74')
        && (game.status === 'finished' || Date.parse(game.event_date) < threshold)
      )).sort((a, b) => Date.parse(b.event_date) - Date.parse(a.event_date)).slice(0, 3);
      if (recent.length) setPastGames(recent);
    };
    let local: Game[] = [];
    try {
      local = await getLocalRecentGamesForTeam74();
      showRecent(local);
    } catch (error) {
      console.warn('[Главный экран] История матчей временно недоступна в SQLite:', error);
    }
    if (request !== pastLoad.current) return;
    if (!force) {
      await waitForAppInteractive();
      if (request !== pastLoad.current) return;
    }
    const refreshed = await getPastGamesForTeam74(force);
    const merged = new Map([...local, ...refreshed].map(game => [game.id, game]));
    showRecent([...merged.values()]);
  }, [homeGamesEnabled]);

  const loadInitialNews = useCallback(async (force = false) => {
    if (!homeNewsEnabled) {
      setNews([]);
      setNewsLoading(false);
      return;
    }
    setNewsLoading(true);
    try {
      const firstPage = await getNewsPage(1, 3, force);
      setNews(firstPage.articles);
      setNewsPage(1);
      setNewsTotalPages(firstPage.totalPages);
      if (firstPage.backgroundRefresh) {
        void firstPage.backgroundRefresh.then(freshPage => {
          setNews(current => {
            const merged = new Map(current.map(article => [article.id, article]));
            freshPage.articles.forEach(article => merged.set(article.id, article));
            return [...merged.values()].sort(
              (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
            );
          });
          setNewsTotalPages(freshPage.totalPages);
        });
      }
    } catch (error) {
      console.warn('[Главный экран] Новости временно недоступны:', error);
      setNews([]);
    } finally {
      setNewsLoading(false);
    }
  }, [homeNewsEnabled]);

  useEffect(() => {
    void loadUpcoming();
    return () => { upcomingLoad.current += 1; };
  }, [loadUpcoming, referenceRevision]);

  useEffect(() => {
    void loadPast();
    return () => { pastLoad.current += 1; };
  }, [loadPast]);

  useEffect(() => {
    void loadInitialNews();
  }, [loadInitialNews]);

  useEffect(() => subscribeUpcomingGamesUpdates(setUpcomingSnapshot), []);

  useEffect(() => subscribeHomeScrollToTop(() => {
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
  }), []);


  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadUpcoming(true), loadPast(true), loadInitialNews(true)]);
    } finally {
      setRefreshing(false);
    }
  };

  const loadMoreNews = async () => {
    if (newsLoadingMore || newsPage >= newsTotalPages) return;
    setNewsLoadingMore(true);
    try {
      const nextPage = await getNewsPage(newsPage + 1, 3);
      setNews(current => {
        const merged = new Map(current.map(article => [article.id, article]));
        nextPage.articles.forEach(article => merged.set(article.id, article));
        return [...merged.values()];
      });
      setNewsPage(nextPage.page);
      setNewsTotalPages(nextPage.totalPages);
      if (nextPage.backgroundRefresh) {
        void nextPage.backgroundRefresh.then(freshPage => {
          setNews(current => {
            const merged = new Map(current.map(article => [article.id, article]));
            freshPage.articles.forEach(article => merged.set(article.id, article));
            return [...merged.values()].sort(
              (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
            );
          });
          setNewsTotalPages(freshPage.totalPages);
        });
      }
    } catch (error) {
      console.warn('[Главный экран] Следующая страница новостей не загружена:', error);
    } finally {
      setNewsLoadingMore(false);
    }
  };

  const warningMessage = isOffline
    ? 'Нет подключения к интернету. Показаны последние сохранённые данные.'
    : error;

  if (loading) {
    return (
      <SafeAreaView edges={['top']} style={commonStyles.container}>
        <LoadingSpinner />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={commonStyles.container}>
      <ScrollView
        ref={scrollViewRef}
        style={commonStyles.content}
        contentContainerStyle={{ paddingBottom: bottomNavigationInset }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        {warningMessage && (
          <View accessibilityRole="alert" style={warningStyles.container}>
            <Text style={warningStyles.text}>{warningMessage}</Text>
            <TouchableOpacity onPress={() => void onRefresh()}>
              <Text style={warningStyles.retry}>Повторить обновление</Text>
            </TouchableOpacity>
          </View>
        )}
        {/* Header */}
        <View style={headerStyles.headerContainer}>
          <View style={headerStyles.headerRow}>
            <Text style={headerStyles.teamName}>ХК Динамо Форвард 2014</Text>
          </View>
        </View>

        {homeGamesEnabled && (currentGames.length > 0 || pastGames.length > 0) && (
          <View style={homeStyles.gamesSection}>
            <SegmentedControl
              values={[`Текущие игры (${currentGames.length})`, 'Прошедшие игры']}
              selectedIndex={gamesTab}
              onChange={event => setGamesTab(event.nativeEvent.selectedSegmentIndex)}
              tintColor={colors.primary}
              fontStyle={homeStyles.segmentFont}
              activeFontStyle={homeStyles.activeSegmentFont}
            />
            <View style={homeStyles.gameList}>
              {(gamesTab === 0 ? currentGames : pastGames).map(game => (
                <GameCard key={game.id} game={game} showScore />
              ))}
              {(gamesTab === 0 ? currentGames : pastGames).length === 0 && (
                <View style={homeStyles.emptyBlock}>
                  <Text style={homeStyles.emptyText}>
                    {gamesTab === 0 ? 'Сейчас текущих игр нет.' : 'Прошедшие игры не найдены.'}
                  </Text>
                </View>
              )}
              {gamesTab === 1 && (
                <Link href="/upcoming" asChild>
                  <TouchableOpacity accessibilityRole="link" style={homeStyles.allGamesLink}>
                    <Text style={homeStyles.allGamesText}>Смотреть все игры</Text>
                  </TouchableOpacity>
                </Link>
              )}
            </View>
          </View>
        )}

        {/* Upcoming Games */}
        {upcomingGames.length > 0 && (
          <View style={{ marginBottom: 24 }}>
            <View style={{ marginBottom: 12 }}>
              <Text style={commonStyles.subtitle}>Ближайшие игры</Text>
            </View>
            {upcomingGames.slice(0, 3).map((game) => (
              <GameCard key={game.id} game={game} showScore={false} />
            ))}
            <Link href="/upcoming" asChild>
              <TouchableOpacity accessibilityRole="link" style={homeStyles.allGamesLink}>
                <Text style={homeStyles.allGamesText}>Все игры</Text>
              </TouchableOpacity>
            </Link>
          </View>
        )}

        {homeNewsEnabled && (
          <View style={homeStyles.newsSection}>
            <View style={homeStyles.sectionHeader}>
              <Text style={commonStyles.subtitle}>Новости</Text>
            </View>
            {newsLoading && <ActivityIndicator color={colors.primary} style={homeStyles.newsLoader} />}
            {news.map(article => <NewsCard article={article} key={article.id} />)}
            {!newsLoading && news.length === 0 && (
              <View style={homeStyles.emptyBlock}><Text style={homeStyles.emptyText}>Новостей пока нет.</Text></View>
            )}
            {newsPage < newsTotalPages && (
              <TouchableOpacity
                accessibilityLabel="Загрузить ещё три новости"
                accessibilityRole="button"
                disabled={newsLoadingMore}
                onPress={() => void loadMoreNews()}
                style={[homeStyles.moreNewsButton, newsLoadingMore && homeStyles.moreNewsButtonDisabled]}
              >
                <Text style={homeStyles.moreNewsText}>{newsLoadingMore ? 'Загрузка…' : 'Ещё'}</Text>
                {!newsLoadingMore && <Icon color={colors.primary} name="chevron-down" size={20} />}
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const homeStyles = StyleSheet.create({
  gamesSection: { marginBottom: 24 },
  gameList: { marginTop: 14 },
  segmentFont: { color: colors.text, fontSize: 13, fontWeight: '600' },
  activeSegmentFont: { color: colors.background, fontWeight: '700' },
  newsSection: { marginBottom: 24 },
  sectionHeader: { marginBottom: 12 },
  emptyBlock: { minHeight: 80, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 16, marginBottom: 12 },
  emptyText: { color: colors.textSecondary, fontSize: 14, textAlign: 'center' },
  allGamesLink: { alignSelf: 'flex-end', paddingVertical: 8, paddingLeft: 16, marginTop: -2 },
  allGamesText: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  moreNewsButton: { minHeight: 48, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.primary, marginTop: 2 },
  moreNewsButtonDisabled: { opacity: 0.55 },
  moreNewsText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  newsLoader: { marginVertical: 28 },
});
