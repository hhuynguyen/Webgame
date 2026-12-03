import {
  ArrowLeft,
  Check,
  DoorOpen,
  MessageCircle,
  Send,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { ChatMessage, DirectMessage, FriendEntry, OnlineUser } from '../api/protocol';
import { useCatalogStore } from '../stores/catalogStore';
import { useRoomStore } from '../stores/roomStore';
import { CHAT_TEXT_MAX, useSocialStore, type SocialTab } from '../stores/socialStore';

function clock(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function Badge({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="ml-1 rounded-full bg-rose-500 px-1.5 text-[10px] leading-4 font-semibold text-white">
      {n > 99 ? '99+' : n}
    </span>
  );
}

/** Scrolls to the newest message when the list grows, unless the user scrolled up. */
function useStickToBottom(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [dep]);
  const onScroll = () => {
    const el = ref.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  };
  return { ref, onScroll };
}

function Composer({ placeholder, onSend, disabled }: { placeholder: string; onSend: (text: string) => void; disabled?: boolean }) {
  const [text, setText] = useState('');
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSend(text);
    setText('');
  };
  return (
    <form onSubmit={submit} className="flex gap-2 border-t border-line p-2">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        maxLength={CHAT_TEXT_MAX}
        disabled={disabled}
        className="min-w-0 flex-1 rounded-lg border border-line-strong bg-elevated px-3 py-1.5 text-sm outline-none focus:border-primary disabled:opacity-50"
      />
      <button
        type="submit"
        disabled={disabled || !text.trim()}
        className="rounded-lg bg-primary-solid px-2.5 text-white hover:brightness-110 disabled:opacity-40"
        title="Send"
      >
        <Send className="h-4 w-4" />
      </button>
    </form>
  );
}

function MessageList({ items, empty }: { items: { key: number; mine: boolean; from: string; text: string; at: number }[]; empty: string }) {
  const { ref, onScroll } = useStickToBottom(items.length);
  return (
    <div ref={ref} onScroll={onScroll} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
      {items.length === 0 && <p className="pt-6 text-center text-xs text-muted">{empty}</p>}
      {items.map((m) => (
        <div key={m.key} className={`flex flex-col ${m.mine ? 'items-end' : 'items-start'}`}>
          <span className="text-[10px] text-muted">
            {m.mine ? '' : `${m.from} · `}
            {clock(m.at)}
          </span>
          <span
            className={`max-w-[85%] rounded-xl px-2.5 py-1 text-sm break-words whitespace-pre-wrap ${
              m.mine ? 'bg-primary-solid text-white' : 'bg-elevated text-heading'
            }`}
          >
            {m.text}
          </span>
        </div>
      ))}
    </div>
  );
}

function ChatTab() {
  const selfUserId = useSocialStore((s) => s.selfUserId);
  const channel = useSocialStore((s) => s.chatChannel);
  const globalChat = useSocialStore((s) => s.globalChat);
  const roomChat = useSocialStore((s) => s.roomChat);
  const unreadGlobal = useSocialStore((s) => s.unreadGlobal);
  const unreadRoom = useSocialStore((s) => s.unreadRoom);
  const setChannel = useSocialStore((s) => s.setChatChannel);
  const sendChat = useSocialStore((s) => s.sendChat);
  const inRoom = useRoomStore((s) => s.room !== null);

  const active = channel === 'room' && !inRoom ? 'global' : channel;
  const list: ChatMessage[] = active === 'global' ? globalChat : roomChat;
  const items = list.map((m) => ({ key: m.id, mine: m.fromUserId === selfUserId, from: m.from, text: m.text, at: m.at }));

  return (
    <>
      {inRoom && (
        <div className="grid grid-cols-2 gap-1 p-2 pb-0 text-xs">
          {(['global', 'room'] as const).map((c) => (
            <button
              key={c}
              onClick={() => setChannel(c)}
              className={`rounded-md py-1 ${active === c ? 'bg-elevated text-heading' : 'text-body hover:bg-elevated'}`}
            >
              {c === 'global' ? 'Everyone' : 'This room'}
              <Badge n={c === 'global' ? unreadGlobal : unreadRoom} />
            </button>
          ))}
        </div>
      )}
      <MessageList items={items} empty={active === 'global' ? 'No messages yet. Say hi!' : 'Only players in this room see these.'} />
      <Composer placeholder={active === 'global' ? 'Message everyone…' : 'Message the room…'} onSend={sendChat} />
    </>
  );
}

function statusText(user: OnlineUser, gameName: (id: string) => string): string {
  if (user.status === 'playing') return `Playing ${user.gameId ? gameName(user.gameId) : ''}`.trim();
  if (user.status === 'room') return `In a room · ${user.gameId ? gameName(user.gameId) : ''}`;
  return 'In lobby';
}

const STATUS_DOT: Record<OnlineUser['status'], string> = {
  lobby: 'bg-emerald-400',
  room: 'bg-amber-400',
  playing: 'bg-sky-400',
};

function IconButton({ title, onClick, children, disabled }: { title: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="rounded-md p-1 text-body hover:bg-elevated hover:text-heading disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function OnlineTab() {
  const selfUserId = useSocialStore((s) => s.selfUserId);
  const online = useSocialStore((s) => s.online);
  const friends = useSocialStore((s) => s.friends);
  const requestFriend = useSocialStore((s) => s.requestFriend);
  const openConversation = useSocialStore((s) => s.openConversation);
  const rooms = useRoomStore((s) => s.rooms);
  const inRoom = useRoomStore((s) => s.room !== null);
  const joinRoom = useRoomStore((s) => s.joinRoom);
  const games = useCatalogStore((s) => s.games);
  const gameName = (id: string) => games.find((g) => g.id === id)?.name ?? id;

  const relation = useMemo(() => new Map(friends.map((f) => [f.userId, f.state])), [friends]);
  const users = useMemo(
    () =>
      Object.values(online).sort((a, b) => {
        const fa = relation.get(a.userId) === 'friend' ? 0 : 1;
        const fb = relation.get(b.userId) === 'friend' ? 0 : 1;
        return fa - fb || a.username.localeCompare(b.username);
      }),
    [online, relation],
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-2">
      <p className="px-1 pb-2 text-xs text-muted">{users.length} online</p>
      <ul className="space-y-1">
        {users.map((user) => {
          const self = user.userId === selfUserId;
          const state = relation.get(user.userId);
          const room = user.status === 'room' && user.roomId ? rooms.find((r) => r.id === user.roomId) : undefined;
          const canJoin = !inRoom && !!room && !room.started && room.playerCount < room.maxPlayers;
          return (
            <li key={user.userId} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-elevated">
              <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[user.status]}`} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">
                  {user.username}
                  {self && <span className="text-muted"> (you)</span>}
                  {state === 'friend' && <span className="ml-1 text-[10px] text-primary-ink">friend</span>}
                </p>
                <p className="truncate text-[11px] text-muted">{statusText(user, gameName)}</p>
              </div>
              {!self && canJoin && room && (
                <IconButton title={`Join ${room.name}`} onClick={() => joinRoom(room.id)}>
                  <DoorOpen className="h-4 w-4" />
                </IconButton>
              )}
              {!self && state === 'friend' && (
                <IconButton title="Message" onClick={() => openConversation(user.userId)}>
                  <MessageCircle className="h-4 w-4" />
                </IconButton>
              )}
              {!self && state === undefined && (
                <IconButton title="Add friend" onClick={() => requestFriend(user.username)}>
                  <UserPlus className="h-4 w-4" />
                </IconButton>
              )}
              {!self && (state === 'outgoing' || state === 'incoming') && (
                <span className="text-[10px] text-muted">{state === 'outgoing' ? 'requested' : 'wants to add you'}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Conversation({ friend }: { friend: FriendEntry }) {
  const selfUserId = useSocialStore((s) => s.selfUserId);
  const messages = useSocialStore((s) => s.dms[friend.userId]);
  const online = useSocialStore((s) => s.online[friend.userId]);
  const openConversation = useSocialStore((s) => s.openConversation);
  const sendDm = useSocialStore((s) => s.sendDm);
  const list: DirectMessage[] = messages ?? [];
  const items = list.map((m) => ({ key: m.id, mine: m.fromUserId === selfUserId, from: friend.username, text: m.text, at: m.at }));

  return (
    <>
      <div className="flex items-center gap-2 border-b border-line px-2 py-1.5">
        <IconButton title="Back" onClick={() => openConversation(null)}>
          <ArrowLeft className="h-4 w-4" />
        </IconButton>
        <span className={`h-2 w-2 rounded-full ${online ? STATUS_DOT[online.status] : 'bg-line-strong'}`} />
        <span className="truncate text-sm font-medium">{friend.username}</span>
        <span className="text-[11px] text-muted">{online ? 'online' : 'offline'}</span>
      </div>
      <MessageList items={items} empty={messages ? 'No messages yet.' : 'Loading…'} />
      <Composer placeholder={`Message ${friend.username}…`} onSend={sendDm} />
    </>
  );
}

function FriendsTab() {
  const friends = useSocialStore((s) => s.friends);
  const online = useSocialStore((s) => s.online);
  const openDm = useSocialStore((s) => s.openDm);
  const openConversation = useSocialStore((s) => s.openConversation);
  const requestFriend = useSocialStore((s) => s.requestFriend);
  const respondFriend = useSocialStore((s) => s.respondFriend);
  const removeFriend = useSocialStore((s) => s.removeFriend);
  const [name, setName] = useState('');

  const open = openDm !== null ? friends.find((f) => f.userId === openDm && f.state === 'friend') : undefined;
  if (open) return <Conversation friend={open} />;

  const incoming = friends.filter((f) => f.state === 'incoming');
  const accepted = friends
    .filter((f) => f.state === 'friend')
    .sort((a, b) => Number(!online[a.userId]) - Number(!online[b.userId]) || a.username.localeCompare(b.username));
  const outgoing = friends.filter((f) => f.state === 'outgoing');

  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    requestFriend(name);
    setName('');
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-2">
      <form onSubmit={add} className="mb-3 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Add friend by username"
          maxLength={20}
          className="min-w-0 flex-1 rounded-lg border border-line-strong bg-elevated px-3 py-1.5 text-sm outline-none focus:border-primary"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="rounded-lg bg-primary-solid px-2.5 text-white hover:brightness-110 disabled:opacity-40"
          title="Send friend request"
        >
          <UserPlus className="h-4 w-4" />
        </button>
      </form>

      {incoming.length > 0 && (
        <section className="mb-3">
          <h4 className="px-1 pb-1 text-[11px] font-semibold tracking-wide text-amber-300 uppercase">Requests</h4>
          <ul className="space-y-1">
            {incoming.map((f) => (
              <li key={f.userId} className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-2 py-1.5">
                <span className="min-w-0 flex-1 truncate text-sm">{f.username}</span>
                <IconButton title="Accept" onClick={() => respondFriend(f.userId, true)}>
                  <Check className="h-4 w-4 text-emerald-400" />
                </IconButton>
                <IconButton title="Decline" onClick={() => respondFriend(f.userId, false)}>
                  <X className="h-4 w-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h4 className="px-1 pb-1 text-[11px] font-semibold tracking-wide text-body uppercase">
        Friends {accepted.length > 0 && `(${accepted.length})`}
      </h4>
      {accepted.length === 0 && (
        <p className="px-1 pb-3 text-xs text-muted">No friends yet. Add someone from the Online tab or by name.</p>
      )}
      <ul className="space-y-1">
        {accepted.map((f) => {
          const presence = online[f.userId];
          return (
            <li key={f.userId} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-elevated">
              <span className={`h-2 w-2 shrink-0 rounded-full ${presence ? STATUS_DOT[presence.status] : 'bg-line-strong'}`} />
              <button onClick={() => openConversation(f.userId)} className="min-w-0 flex-1 truncate text-left text-sm">
                {f.username}
                <Badge n={f.unread} />
              </button>
              <IconButton title="Message" onClick={() => openConversation(f.userId)}>
                <MessageCircle className="h-4 w-4" />
              </IconButton>
              <span className="hidden group-hover:inline">
                <IconButton title="Remove friend" onClick={() => removeFriend(f.userId)}>
                  <UserMinus className="h-4 w-4" />
                </IconButton>
              </span>
            </li>
          );
        })}
      </ul>

      {outgoing.length > 0 && (
        <section className="mt-3">
          <h4 className="px-1 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">Sent</h4>
          <ul className="space-y-1">
            {outgoing.map((f) => (
              <li key={f.userId} className="flex items-center gap-2 px-2 py-1 text-sm text-body">
                <span className="min-w-0 flex-1 truncate">{f.username}</span>
                <IconButton title="Cancel request" onClick={() => removeFriend(f.userId)}>
                  <X className="h-4 w-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const TABS: { id: SocialTab; label: string; icon: ReactNode }[] = [
  { id: 'chat', label: 'Chat', icon: <MessageCircle className="h-4 w-4" /> },
  { id: 'online', label: 'Online', icon: <Users className="h-4 w-4" /> },
  { id: 'friends', label: 'Friends', icon: <UserPlus className="h-4 w-4" /> },
];

export function SocialPanel() {
  const tab = useSocialStore((s) => s.tab);
  const setTab = useSocialStore((s) => s.setTab);
  const togglePanel = useSocialStore((s) => s.togglePanel);
  const notice = useSocialStore((s) => s.notice);
  const onlineCount = useSocialStore((s) => Object.keys(s.online).length);
  const chatUnread = useSocialStore((s) => s.unreadGlobal + s.unreadRoom);
  const friendBadge = useSocialStore((s) => s.friends.reduce((n, f) => n + (f.state === 'incoming' ? 1 : f.unread), 0));
  const connection = useRoomStore((s) => s.connection);
  const setChatChannel = useSocialStore((s) => s.setChatChannel);
  const channel = useSocialStore((s) => s.chatChannel);

  // Opening the chat tab marks the visible channel as read.
  useEffect(() => {
    if (tab === 'chat') setChatChannel(channel);
  }, [tab, channel, setChatChannel]);

  return (
    <aside className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex items-center border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-sm ${
              tab === t.id ? 'border-b-2 border-primary text-heading' : 'text-body hover:text-heading'
            }`}
          >
            {t.icon}
            {t.label}
            {t.id === 'online' && <span className="text-[10px] text-muted">{onlineCount}</span>}
            {t.id === 'chat' && tab !== 'chat' && <Badge n={chatUnread} />}
            {t.id === 'friends' && <Badge n={friendBadge} />}
          </button>
        ))}
        <button onClick={togglePanel} className="px-2 text-muted hover:text-heading" title="Hide panel">
          <X className="h-4 w-4" />
        </button>
      </div>
      {connection !== 'online' ? (
        <p className="p-6 text-center text-sm text-muted">Offline</p>
      ) : tab === 'chat' ? (
        <ChatTab />
      ) : tab === 'online' ? (
        <OnlineTab />
      ) : (
        <FriendsTab />
      )}
      {notice && <div className="border-t border-line bg-primary/10 px-3 py-2 text-xs text-primary-ink">{notice}</div>}
    </aside>
  );
}
