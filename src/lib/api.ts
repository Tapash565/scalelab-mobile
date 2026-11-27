// Mirrors scalelab `apps/web/src/lib/api.ts`: bearer auth, `X-Workspace-Id` on notes and folders,
// one shared refresh on 401, and a short wait-and-retry on 429.
// No React Native imports here, so `node --test` can run it.

// Must match apps/api/src/modules/auth/legal-policy.ts and apps/web/src/data/legal.ts in scalelab.
export const termsVersion = '1.0.0';
export const privacyVersion = '1.0.0';

export type UserProfile = { id: string; email: string; name: string | null };
export type Workspace = { id: string; name: string };
export type Folder = { id: string; name: string; noteCount: number };
export type Note = {
  id: string;
  title: string;
  content: string;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
  /** Set only on notes someone else shared with the current user. */
  ownerName?: string;
  /** `VIEW` or `EDIT` on shared notes, absent on the user's own notes. */
  permission?: 'VIEW' | 'EDIT';
  pinned: boolean;
  /** Set while the note is in the trash. */
  deletedAt: string | null;
};
export type Permission = 'VIEW' | 'EDIT';
export type Share = { userId: string; name: string | null; email: string; permission: Permission; createdAt: string };
export type AppNotification = {
  id: string;
  type: 'NOTE_SHARED' | 'NOTE_SHARE_REVOKED';
  permission: Permission | null;
  readAt: string | null;
  createdAt: string;
  actor: { id: string; name: string | null; email: string };
  note: { id: string; title: string };
};
export type DayStats = { date: string; notesCreated: number; notesUpdated: number; notesDeleted: number; notesShared: number; foldersCreated: number };
export type Stats = {
  totals: { notes: number; folders: number; workspaces: number; pinned: number; trashed: number; sharedByMe: number; sharedWithMe: number };
  daily: DayStats[];
  streakDays: number;
};
export type Activity = {
  id: string;
  action: 'NOTE_CREATED' | 'NOTE_UPDATED' | 'NOTE_DELETED' | 'NOTE_SHARED' | 'NOTE_SHARE_REVOKED' | 'NOTE_RESTORED';
  createdAt: string;
  noteId: string | null;
  noteTitle: string | null;
};
export type NotesPage = { notes: Note[]; hasNextPage: boolean; total: number };

export const displayName = (p: UserProfile) => p.name?.trim() || p.email;
export const isShared = (n: Note) => n.permission != null;
export const canEdit = (n: Note) => n.permission == null || n.permission === 'EDIT';

/** expo-secure-store's shape, so the module itself can be passed in. */
export type TokenStore = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

export class ApiException extends Error {
  /** HTTP status, or undefined when the server could not be reached. */
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

/** Release builds must not send passwords and tokens over plain http. */
export function checkedApiUrl(url: string, release: boolean) {
  if (release && !url.startsWith('https://')) throw new Error(`Release builds need an https API URL, got ${url}`);
  return url.replace(/\/+$/, '');
}

type Json = Record<string, any>;
type SendOptions = {
  body?: unknown;
  query?: Record<string, string | undefined>;
  auth?: boolean;
  retryAuth?: boolean;
  attempt?: number;
  workspaceId?: string | null;
};

const accessKey = 'scalelab.accessToken';
const refreshKey = 'scalelab.refreshToken';
const workspaceRoute = /^\/(notes|folders)(\/|$)/;
const maxRetryWaitMs = 15_000;
const maxRateLimitRetries = 2;
const legalBody = { termsAccepted: true, privacyAcknowledged: true, termsVersion, privacyVersion };

function toNote(json: Json): Note {
  const owner = json.owner as Json | undefined;
  return {
    id: json.id,
    title: json.title,
    content: json.content,
    folderId: json.folderId ?? null,
    createdAt: json.createdAt,
    updatedAt: json.updatedAt,
    ownerName: owner ? owner.name?.trim() || owner.email : undefined,
    permission: json.permission ?? undefined,
    pinned: json.pinned === true,
    deletedAt: json.deletedAt ?? null,
  };
}

const toFolder = (json: Json): Folder => ({ id: json.id, name: json.name, noteCount: json._count?.notes ?? 0 });

export class ApiClient {
  /** Sent as `X-Workspace-Id` on note and folder requests. */
  workspaceId: string | null = null;
  /** Called when the refresh token is rejected and the local session is cleared. */
  onSignedOut?: () => void;

  #base: string;
  #store: TokenStore;
  #fetch: typeof fetch;
  #sleep: (ms: number) => Promise<void>;
  // Render's free plan sleeps; the first request after a pause can take most of a minute.
  #timeoutMs: number;
  #refreshing: Promise<void> | null = null;

  constructor(opts: {
    baseUrl: string;
    store: TokenStore;
    release: boolean;
    fetch?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    timeoutMs?: number;
  }) {
    this.#base = checkedApiUrl(opts.baseUrl, opts.release);
    this.#store = opts.store;
    this.#fetch = opts.fetch ?? fetch;
    this.#sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.#timeoutMs = opts.timeoutMs ?? 60_000;
  }

  async hasSession() {
    return (await this.#store.getItemAsync(refreshKey)) != null;
  }

  // Auth

  async login(email: string, password: string) {
    await this.#storeTokens((await this.send('POST', '/auth/login', { body: { email, password }, auth: false })) as Json);
  }

  async register(name: string, email: string, password: string) {
    const body = { ...(name.trim() ? { name: name.trim() } : {}), email, password, ...legalBody };
    await this.send('POST', '/auth/register', { body, auth: false });
    await this.login(email, password);
  }

  /** Forgets the session at once, then revokes the refresh token in the background, so sign-out is instant offline. */
  async logout() {
    await this.#refreshing?.catch(() => {}); // A refresh in flight would write tokens back after the clear.
    const refreshToken = await this.#store.getItemAsync(refreshKey);
    await this.#clearTokens();
    if (refreshToken) this.send('POST', '/auth/logout', { body: { refreshToken }, auth: false }).catch(() => {});
  }

  // User

  getProfile = async () => (await this.send('GET', '/user/profile')) as UserProfile;
  updateProfile = async (name: string) => (await this.send('PATCH', '/user/profile', { body: { name } })) as UserProfile;

  async deleteAccount(password: string) {
    // The API answers a wrong password with 401; that must not look like an expired token (refresh, then retry).
    await this.send('DELETE', '/user/account', { body: { password }, retryAuth: false });
    await this.#clearTokens();
  }

  legalCurrent = async () => ((await this.send('GET', '/user/legal-acceptance')) as Json).current === true;
  acceptLegal = () => this.send('POST', '/user/legal-acceptance', { body: legalBody });

  // Workspaces and folders

  getWorkspaces = async () => (await this.send('GET', '/workspaces')) as Workspace[];
  createWorkspace = async (name: string) => (await this.send('POST', '/workspaces', { body: { name } })) as Workspace;
  getFolders = async () => ((await this.send('GET', '/folders')) as Json[]).map(toFolder);
  createFolder = async (name: string) => toFolder((await this.send('POST', '/folders', { body: { name } })) as Json);
  renameFolder = async (id: string, name: string) => toFolder((await this.send('PATCH', `/folders/${id}`, { body: { name } })) as Json);
  deleteFolder = (id: string) => this.send('DELETE', `/folders/${id}`);
  renameWorkspace = async (id: string, name: string) => (await this.send('PATCH', `/workspaces/${id}`, { body: { name } })) as Workspace;
  deleteWorkspace = (id: string) => this.send('DELETE', `/workspaces/${id}`);

  // Notes

  async getNotes(
    q: { page?: number; limit?: number; search?: string; folderId?: string | null; sortBy?: string; sortOrder?: string; trashed?: boolean } = {},
  ) {
    const query = {
      trashed: q.trashed ? 'true' : undefined,
      page: String(q.page ?? 1),
      limit: String(q.limit ?? 20),
      search: q.search || undefined,
      folderId: q.folderId ?? undefined,
      sortBy: q.sortBy ?? 'updatedAt',
      sortOrder: q.sortOrder ?? 'desc',
    };
    const json = (await this.send('GET', '/notes', { query })) as Json;
    return { notes: (json.data as Json[]).map(toNote), hasNextPage: json.meta?.hasNextPage ?? false, total: json.meta?.total ?? 0 };
  }

  getNote = async (id: string) => toNote((await this.send('GET', `/notes/${id}`)) as Json);

  createNote = async (title: string, content: string, folderId: string | null) =>
    toNote((await this.send('POST', '/notes', { body: { title, content, ...(folderId ? { folderId } : {}) } })) as Json);

  /** The API validates PATCH as a full note. Pass `keepFolder` for shared notes: it answers 403 to any `folderId` from a non-owner. */
  updateNote = (id: string, title: string, content: string, folderId: string | null, keepFolder = false) =>
    this.send('PATCH', `/notes/${id}`, { body: { title, content, ...(keepFolder ? {} : { folderId }) } });

  /** Moves the note to the trash; `restoreNote` brings it back. */
  deleteNote = (id: string) => this.send('DELETE', `/notes/${id}`);
  restoreNote = async (id: string) => toNote((await this.send('POST', `/notes/${id}/restore`)) as Json);
  deleteForever = (id: string) => this.send('DELETE', `/notes/${id}/permanent`);
  emptyTrash = async () => ((await this.send('DELETE', '/notes/trash')) as Json).deleted as number;
  setPinned = async (id: string, pinned: boolean) => toNote((await this.send(pinned ? 'POST' : 'DELETE', `/notes/${id}/pin`)) as Json);

  /** `who` is an email or a user ID. Sharing again with the same person changes their permission. */
  shareNote = (id: string, who: string, permission: Permission) =>
    this.send('POST', `/notes/${id}/shares`, { body: { ...(who.includes('@') ? { email: who } : { sharedWithUserId: who }), permission } });
  getShares = async (id: string) => (await this.send('GET', `/notes/${id}/shares`)) as Share[];
  revokeShare = (id: string, userId: string) => this.send('DELETE', `/notes/${id}/shares/${userId}`);

  // Notifications, stats and activity

  getNotifications = async () =>
    (await this.send('GET', '/notifications', { query: { limit: '50' } })) as { data: AppNotification[]; unreadCount: number };
  markRead = (id: string) => this.send('POST', `/notifications/${id}/read`);
  markAllRead = () => this.send('POST', '/notifications/read-all');
  getStats = async (days = 30) => (await this.send('GET', '/user/stats', { query: { days: String(days) } })) as Stats;
  getActivity = async (limit = 30) => ((await this.send('GET', '/user/activity', { query: { limit: String(limit) } })) as { data: Activity[] }).data;
  /** Everything the account holds, as the API's JSON export. */
  exportData = () => this.send('GET', '/user/export');

  // Transport

  async send(method: string, path: string, opts: SendOptions = {}): Promise<unknown> {
    const { body, query, auth = true, retryAuth = true, attempt = 0 } = opts;
    // Read before any await: a workspace switch during the token read must not re-target this request.
    const workspaceId = opts.workspaceId ?? this.workspaceId;
    let token = auth ? await this.#store.getItemAsync(accessKey) : null;
    // Refresh first rather than spend a round trip on a 401 (slow while Render wakes up).
    if (token && expiresSoon(token)) {
      await this.#refresh();
      token = await this.#store.getItemAsync(accessKey);
    }
    const headers: Record<string, string> = { accept: 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    if (workspaceId && workspaceRoute.test(path)) headers['x-workspace-id'] = workspaceId;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const qs = Object.entries(query ?? {})
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v!)}`)
      .join('&');

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), this.#timeoutMs);
    let response: Response;
    let text: string;
    try {
      response = await this.#fetch(`${this.#base}${path}${qs ? `?${qs}` : ''}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: abort.signal,
      });
      text = await response.text();
    } catch {
      throw new ApiException(
        abort.signal.aborted ? 'The server took too long to respond. Try again.' : 'Could not reach the server. Check your connection.',
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 401 && auth && retryAuth) {
      // Another request may already have refreshed while this one was in flight.
      if ((await this.#store.getItemAsync(accessKey)) === token) await this.#refresh();
      return this.send(method, path, { body, query, retryAuth: false, workspaceId });
    }
    if (response.status === 429 && attempt < maxRateLimitRetries) {
      const seconds = Number.parseInt(response.headers.get('retry-after') ?? '', 10);
      await this.#sleep(Math.min((Number.isFinite(seconds) ? seconds : 1) * 1000, maxRetryWaitMs));
      return this.send(method, path, { ...opts, attempt: attempt + 1, workspaceId });
    }

    let decoded: unknown = null;
    try {
      decoded = text ? JSON.parse(text) : null;
    } catch {}
    if (response.status >= 400) throw new ApiException(errorMessage(decoded, response.status), response.status);
    return decoded;
  }

  #refresh() {
    return (this.#refreshing ??= this.#doRefresh().finally(() => (this.#refreshing = null)));
  }

  async #doRefresh() {
    const expired = new ApiException('Your session has expired. Please sign in again.', 401);
    const refreshToken = await this.#store.getItemAsync(refreshKey);
    try {
      if (!refreshToken) throw expired;
      await this.#storeTokens((await this.send('POST', '/auth/refresh', { body: { refreshToken }, auth: false })) as Json);
    } catch (error) {
      // Only a rejected refresh token ends the session. Offline, 429 and 5xx (Render waking up) keep it for a retry.
      const status = (error as ApiException).status;
      if (status === undefined || status === 429 || status >= 500) throw error;
      await this.#clearTokens();
      this.onSignedOut?.();
      throw expired;
    }
  }

  async #storeTokens(tokens: Json) {
    await this.#store.setItemAsync(accessKey, tokens.accessToken);
    await this.#store.setItemAsync(refreshKey, tokens.refreshToken);
  }

  async #clearTokens() {
    await this.#store.deleteItemAsync(accessKey);
    await this.#store.deleteItemAsync(refreshKey);
  }
}

/** True when a JWT's `exp` is less than 30 s away. False for anything that doesn't decode. */
function expiresSoon(token: string) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4)));
    return typeof exp === 'number' && exp * 1000 < Date.now() + 30_000;
  } catch {
    return false;
  }
}

function errorMessage(body: unknown, status: number) {
  const message = (body as Json | null)?.message;
  if (typeof message === 'string') return message;
  if (Array.isArray(message)) return message.filter((m) => typeof m === 'string').join('. ');
  return `Request failed (${status})`;
}
