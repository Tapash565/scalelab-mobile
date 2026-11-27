import { ApiException, type ApiClient, type Folder, type TokenStore, type UserProfile, type Workspace } from './api.ts';

export type SessionStatus = 'loading' | 'offline' | 'signedOut' | 'needsLegal' | 'ready';
export type Draft = { title: string; content: string };

const workspaceKey = 'scalelab.workspaceId';

/** Signed-in user, their workspaces, the active workspace and its folders. Subscribe with `useSession()`. */
export class Session {
  status: SessionStatus = 'loading';
  profile: UserProfile | null = null;
  workspaces: Workspace[] = [];
  activeWorkspace: Workspace | null = null;
  folders: Folder[] = [];
  /** Folder filter on the Notes tab; the Folders tab sets it. */
  folderFilter: string | null = null;
  /** Bumps whenever a note is saved or deleted, so lists reload. */
  notesVersion = 0;
  /** Why the last boot could not reach the server (status `offline`). */
  error: string | null = null;
  /** Unread notifications, for the bell on the Notes tab. */
  unread = 0;

  readonly api: ApiClient;
  #store: TokenStore;
  #listeners = new Set<() => void>();
  #version = 0;
  // ponytail: in memory only, so it survives a forced sign-out but not an app restart.
  #draft: (Draft & { userId: string }) | null = null;

  constructor(api: ApiClient, store: TokenStore) {
    this.api = api;
    this.#store = store;
    api.onSignedOut = () => void this.#reset();
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  getVersion = () => this.#version;

  #notify() {
    this.#version++;
    this.#listeners.forEach((l) => l());
  }

  /** Keeps an editor's unsaved text when the session ends under it. */
  keepDraft(userId: string, draft: Draft) {
    this.#draft = { userId, ...draft };
  }

  /** The kept draft, only for the user who wrote it. */
  draft(): Draft | null {
    return this.#draft && this.#draft.userId === this.profile?.id ? this.#draft : null;
  }

  clearDraft() {
    this.#draft = null;
  }

  async boot() {
    this.status = 'loading';
    this.#notify();
    try {
      if (!(await this.api.hasSession())) return this.#reset();
    } catch {
      // Secure storage throws when the Android keystore is unusable; never leave the splash spinning.
      return this.#offline('Could not read your saved sign-in on this device.');
    }
    await this.#load();
  }

  async signIn(email: string, password: string) {
    await this.api.login(email, password);
    await this.#load();
  }

  async signUp(name: string, email: string, password: string) {
    await this.api.register(name, email, password);
    await this.#load();
  }

  async acceptLegal() {
    await this.api.acceptLegal();
    this.status = 'ready';
    this.#notify();
  }

  async selectWorkspace(workspace: Workspace) {
    this.activeWorkspace = workspace;
    this.api.workspaceId = workspace.id;
    this.folders = [];
    this.folderFilter = null; // Folders belong to the old workspace.
    this.#notify();
    await this.#store.setItemAsync(workspaceKey, workspace.id);
    await this.refreshFolders();
  }

  async createWorkspace(name: string) {
    const workspace = await this.api.createWorkspace(name);
    this.workspaces = [...this.workspaces, workspace];
    await this.selectWorkspace(workspace);
  }

  async renameWorkspace(name: string) {
    const current = this.activeWorkspace!;
    const renamed = await this.api.renameWorkspace(current.id, name);
    this.workspaces = this.workspaces.map((w) => (w.id === renamed.id ? renamed : w));
    if (this.activeWorkspace?.id === renamed.id) this.activeWorkspace = renamed;
    this.#notify();
  }

  /** Deletes the active workspace with its notes and folders, then opens the first one left. */
  async deleteWorkspace() {
    const gone = this.activeWorkspace!.id;
    await this.api.deleteWorkspace(gone);
    this.workspaces = this.workspaces.filter((w) => w.id !== gone);
    await this.selectWorkspace(this.workspaces[0]);
    this.noteChanged();
  }

  setFolderFilter(id: string | null) {
    this.folderFilter = id;
    this.#notify();
  }

  /** Drops the answer if the workspace changed while it was in flight. */
  async refreshFolders() {
    const workspaceId = this.activeWorkspace?.id;
    const folders = await this.api.getFolders();
    if (this.activeWorkspace?.id !== workspaceId) return;
    this.folders = folders;
    this.#notify();
  }

  async createFolder(name: string) {
    const workspaceId = this.activeWorkspace?.id;
    const folder = await this.api.createFolder(name);
    if (this.activeWorkspace?.id !== workspaceId) return;
    this.folders = [...this.folders, folder].sort((a, b) => a.name.localeCompare(b.name));
    this.#notify();
  }

  async renameFolder(id: string, name: string) {
    const folder = await this.api.renameFolder(id, name);
    this.folders = this.folders.map((f) => (f.id === id ? folder : f)).sort((a, b) => a.name.localeCompare(b.name));
    this.#notify();
  }

  /** Its notes stay, unfiled. */
  async deleteFolder(id: string) {
    await this.api.deleteFolder(id);
    this.folders = this.folders.filter((f) => f.id !== id);
    if (this.folderFilter === id) this.folderFilter = null;
    this.noteChanged();
  }

  /** Quiet: a failed check keeps the last count. */
  async refreshUnread() {
    try {
      const { unreadCount } = await this.api.getNotifications();
      if (unreadCount !== this.unread) {
        this.unread = unreadCount;
        this.#notify();
      }
    } catch {}
  }

  setUnread(count: number) {
    this.unread = count;
    this.#notify();
  }

  /** A note was saved or deleted: reload lists and folder counts. */
  noteChanged() {
    this.notesVersion++;
    this.#notify();
    this.refreshFolders().catch(() => {}); // Counts on the Folders tab; not worth an error here.
  }

  async updateName(name: string) {
    this.profile = await this.api.updateProfile(name);
    this.#notify();
  }

  async signOut() {
    try {
      await this.api.logout();
    } finally {
      await this.#reset();
    }
  }

  async deleteAccount(password: string) {
    await this.api.deleteAccount(password);
    await this.#reset();
  }

  #offline(message: string) {
    this.error = message;
    this.status = 'offline';
    this.#notify();
  }

  async #load() {
    try {
      this.profile = await this.api.getProfile();
      this.workspaces = await this.api.getWorkspaces();
      const saved = await this.#store.getItemAsync(workspaceKey);
      this.activeWorkspace = this.workspaces.find((w) => w.id === saved) ?? this.workspaces[0];
      this.api.workspaceId = this.activeWorkspace.id;
      this.folders = await this.api.getFolders();
      this.status = (await this.api.legalCurrent()) ? 'ready' : 'needsLegal';
      this.error = null;
      this.#notify();
    } catch (error) {
      // A 401 means the refresh token was rejected (onSignedOut usually reset already) or survived a refresh.
      if (error instanceof ApiException && error.status === 401) return this.#reset();
      this.#offline(error instanceof ApiException ? error.message : 'Something went wrong while loading your workspace.');
    }
  }

  async #reset() {
    this.unread = 0;
    this.profile = null;
    this.workspaces = [];
    this.activeWorkspace = null;
    this.folders = [];
    this.folderFilter = null;
    this.api.workspaceId = null;
    this.status = 'signedOut';
    this.#notify();
    await this.#store.deleteItemAsync(workspaceKey);
  }
}
