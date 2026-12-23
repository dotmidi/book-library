/**
 * One limiter per outside service, shared by the whole app: ISBN lookups, covers, title search,
 * series shelves and imports all queue behind the same one, so together they stay within what
 * each service allows (separate limiters used to add up to several times that).
 */
import { DailyQuota, Throttle } from './throttle';

const limiter = (intervalMs: number, daily?: DailyQuota) => new Throttle(intervalMs, 3, undefined, undefined, daily);

export const limits = {
  /** Google Books: about 1,000 a day for the whole app; once that's gone, skipped until tomorrow. */
  googleBooks: limiter(300, new DailyQuota('bl.googleQuotaUsedUp', /per day|dailyLimit/i)),
  /** Open Library asks for no more than about one a second. */
  openLibrary: limiter(1000),
  /** AniList: 30 a minute. */
  anilist: limiter(2100),
  /** MusicBrainz: one a second. */
  musicbrainz: limiter(1100),
  /** 60 a minute for the whole app. */
  discogs: limiter(1100),
  /** Apple Books: about 20 a minute. */
  apple: limiter(3100),
  openbd: limiter(500),
  ndl: limiter(1000),
  bnf: limiter(1000),
  crossref: limiter(1000),
};
