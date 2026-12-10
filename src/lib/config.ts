export const config = {
  clientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '',
  booksApiKey: (import.meta.env.VITE_GOOGLE_BOOKS_API_KEY as string | undefined)?.trim() ?? '',
  /** Discogs app key and secret: they only allow searching the catalogue, nothing in anyone's account. */
  discogsKey: (import.meta.env.VITE_DISCOGS_KEY as string | undefined)?.trim() ?? '',
  discogsSecret: (import.meta.env.VITE_DISCOGS_SECRET as string | undefined)?.trim() ?? '',
  version: __APP_VERSION__,
  /** Full details of every version (the app's What's new page is the short, plain one). */
  releasesUrl: 'https://github.com/dotmidi/book-library/releases',
};

/** Only these two scopes: both are in Google's non-sensitive tier. */
export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.appdata',
];
