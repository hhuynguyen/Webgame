import { create } from 'zustand';
import type {
  ChatChannel,
  ChatMessage,
  ClientMessage,
  DirectMessage,
  FriendEntry,
  OnlineUser,
  ServerMessage,
} from '../api/protocol';

export const CHAT_TEXT_MAX = 300; // matches the server's limit
const CHAT_KEEP = 100;
const DM_KEEP = 100;
const NOTICE_MS = 4000;

export type SocialTab = 'chat' | 'online' | 'friends';

/** Server messages this store consumes. */
export type SocialServerMessage = Extract<
  ServerMessage,
  {
    type:
      | 'notice'
      | 'online_users'
      | 'presence'
      | 'presence_off'
      | 'chat_history'
      | 'chat'
      | 'friends'
      | 'dm'
      | 'dm_history';
  }
>;

const SOCIAL_TYPES: ReadonlySet<string> = new Set<SocialServerMessage['type']>([
  'notice',
  'online_users',
  'presence',
  'presence_off',
  'chat_history',
  'chat',
  'friends',
  'dm',
  'dm_history',
]);

export function isSocialMessage(message: ServerMessage): message is SocialServerMessage {
  return SOCIAL_TYPES.has(message.type);
}

interface SocialState {
  selfUserId: number | null;
  online: Record<number, OnlineUser>;
  friends: FriendEntry[];
  globalChat: ChatMessage[];
  roomChat: ChatMessage[];
  unreadGlobal: number;
  unreadRoom: number;
  /** Conversations by friend user id, oldest first. */
  dms: Record<number, DirectMessage[]>;
  /** The open DM conversation, or null. */
  openDm: number | null;
  panelOpen: boolean;
  tab: SocialTab;
  chatChannel: ChatChannel;
  notice: string | null;

  setSelf: (userId: number | null) => void;
  handle: (message: SocialServerMessage) => void;
  reset: () => void;
  clearRoomChat: () => void;
  togglePanel: () => void;
  setTab: (tab: SocialTab) => void;
  setChatChannel: (channel: ChatChannel) => void;
  sendChat: (text: string) => void;
  openConversation: (userId: number | null) => void;
  sendDm: (text: string) => void;
  requestFriend: (username: string) => void;
  respondFriend: (userId: number, accept: boolean) => void;
  removeFriend: (userId: number) => void;
}

// Wired by roomStore so this store can talk over the shared signaling socket.
let sendToServer: (message: ClientMessage) => void = () => {};
export function setSocialSender(send: (message: ClientMessage) => void): void {
  sendToServer = send;
}

const PANEL_KEY = 'hub.socialPanel';

function readPanelOpen(): boolean {
  try {
    const stored = localStorage.getItem(PANEL_KEY);
    if (stored !== null) return stored === '1';
  } catch {
    // Storage unavailable: fall through to the screen-size default.
  }
  // Open by default where it fits beside the content, closed on phones.
  return window.matchMedia('(min-width: 1024px)').matches;
}

function storePanelOpen(open: boolean): void {
  try {
    localStorage.setItem(PANEL_KEY, open ? '1' : '0');
  } catch {
    // Storage unavailable: keep the choice for this session only.
  }
}

let noticeTimer: ReturnType<typeof setTimeout> | null = null;

/** Total badge count: unread DMs plus incoming friend requests. */
export function socialBadge(state: Pick<SocialState, 'friends'>): number {
  let n = 0;
  for (const f of state.friends) n += f.state === 'incoming' ? 1 : f.unread;
  return n;
}

export const useSocialStore = create<SocialState>()((set, get) => {
  const appendDm = (message: DirectMessage): void => {
    const self = get().selfUserId;
    const other = message.fromUserId === self ? message.toUserId : message.fromUserId;
    const list = get().dms[other] ?? [];
    if (list.some((m) => m.id === message.id)) return;
    const next = [...list, message].slice(-DM_KEEP);
    const viewing = get().panelOpen && get().tab === 'friends' && get().openDm === other;
    set((s) => ({
      dms: { ...s.dms, [other]: next },
      friends: s.friends.map((f) =>
        f.userId === other && message.fromUserId === other && !viewing ? { ...f, unread: f.unread + 1 } : f,
      ),
    }));
    if (viewing && message.fromUserId === other) sendToServer({ type: 'dm_read', userId: other });
  };

  return {
    selfUserId: null,
    online: {},
    friends: [],
    globalChat: [],
    roomChat: [],
    unreadGlobal: 0,
    unreadRoom: 0,
    dms: {},
    openDm: null,
    panelOpen: readPanelOpen(),
    tab: 'chat',
    chatChannel: 'global',
    notice: null,

    setSelf: (userId) => set({ selfUserId: userId }),

    handle: (message) => {
      switch (message.type) {
        case 'notice':
          if (noticeTimer) clearTimeout(noticeTimer);
          noticeTimer = setTimeout(() => set({ notice: null }), NOTICE_MS);
          set({ notice: message.message });
          return;
        case 'online_users': {
          const online: Record<number, OnlineUser> = {};
          for (const user of message.users) online[user.userId] = user;
          set({ online });
          return;
        }
        case 'presence':
          set((s) => ({ online: { ...s.online, [message.user.userId]: message.user } }));
          return;
        case 'presence_off':
          set((s) => {
            const online = { ...s.online };
            delete online[message.userId];
            return { online };
          });
          return;
        case 'chat_history':
          set({ globalChat: message.messages.slice(-CHAT_KEEP) });
          return;
        case 'chat': {
          const m = message.message;
          const s = get();
          const viewing = s.panelOpen && s.tab === 'chat' && s.chatChannel === m.channel;
          const mine = m.fromUserId === s.selfUserId;
          if (m.channel === 'global') {
            set({
              globalChat: [...s.globalChat, m].slice(-CHAT_KEEP),
              unreadGlobal: viewing || mine ? s.unreadGlobal : s.unreadGlobal + 1,
            });
          } else {
            set({
              roomChat: [...s.roomChat, m].slice(-CHAT_KEEP),
              unreadRoom: viewing || mine ? s.unreadRoom : s.unreadRoom + 1,
            });
          }
          return;
        }
        case 'friends':
          set({ friends: message.friends });
          return;
        case 'dm':
          appendDm(message.message);
          return;
        case 'dm_history':
          set((s) => ({
            dms: { ...s.dms, [message.userId]: message.messages },
            friends: s.friends.map((f) => (f.userId === message.userId ? { ...f, unread: 0 } : f)),
          }));
          return;
      }
    },

    reset: () =>
      set({
        selfUserId: null,
        online: {},
        friends: [],
        globalChat: [],
        roomChat: [],
        unreadGlobal: 0,
        unreadRoom: 0,
        dms: {},
        openDm: null,
        chatChannel: 'global',
        notice: null,
      }),

    clearRoomChat: () => set({ roomChat: [], unreadRoom: 0, chatChannel: 'global' }),

    togglePanel: () => {
      const open = !get().panelOpen;
      storePanelOpen(open);
      set({ panelOpen: open });
    },

    setTab: (tab) => set({ tab }),

    setChatChannel: (channel) =>
      set(channel === 'global' ? { chatChannel: channel, unreadGlobal: 0 } : { chatChannel: channel, unreadRoom: 0 }),

    sendChat: (text) => {
      const trimmed = text.trim().slice(0, CHAT_TEXT_MAX);
      if (trimmed) sendToServer({ type: 'chat_send', channel: get().chatChannel, text: trimmed });
    },

    openConversation: (userId) => {
      set({ openDm: userId, tab: 'friends' });
      if (userId !== null) sendToServer({ type: 'dm_history', userId });
    },

    sendDm: (text) => {
      const to = get().openDm;
      const trimmed = text.trim().slice(0, CHAT_TEXT_MAX);
      if (to !== null && trimmed) sendToServer({ type: 'dm_send', toUserId: to, text: trimmed });
    },

    requestFriend: (username) => {
      const name = username.trim();
      if (name) sendToServer({ type: 'friend_request', username: name });
    },

    respondFriend: (userId, accept) => sendToServer({ type: 'friend_respond', userId, accept }),

    removeFriend: (userId) => {
      if (get().openDm === userId) set({ openDm: null });
      sendToServer({ type: 'friend_remove', userId });
    },
  };
});
