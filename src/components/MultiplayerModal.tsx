import React, { useEffect, useState } from 'react';
import { X, Copy, Check, Send, Users, RefreshCw, Activity } from 'lucide-react';
import type { ChatMessage, NetworkMetrics, PlayerState, RoomSummary } from '../shared/types';

interface MultiplayerModalProps {
  roomId: string;
  status: 'connecting' | 'connected' | 'offline';
  metrics: NetworkMetrics;
  playerName: string;
  playerColor: string;
  peers: PlayerState[];
  chat: ChatMessage[];
  onClose: () => void;
  onJoinRoom: (roomId: string, name: string, color: string) => void;
  onSendChat: (text: string) => void;
}

const COLORS = ['#F59E0B', '#3B82F6', '#10B981', '#EF4444', '#8B5CF6', '#EC4899'];

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  roomId,
  status,
  metrics,
  playerName,
  playerColor,
  peers,
  chat,
  onClose,
  onJoinRoom,
  onSendChat,
}) => {
  const [nextRoom, setNextRoom] = useState(roomId);
  const [nextName, setNextName] = useState(playerName);
  const [nextColor, setNextColor] = useState(playerColor);
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [activeRooms, setActiveRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const loadRooms = async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms');
      if (res.ok) {
        const data = (await res.json()) as { rooms?: RoomSummary[] };
        if (Array.isArray(data.rooms)) setActiveRooms(data.rooms);
      }
    } catch {
      // ignore fetch error silently
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    void loadRooms();
  }, [roomId]);

  const handleCopyInvite = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    url.searchParams.set('autostart', '1');
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const t = draft.trim();
    if (!t) return;
    onSendChat(t);
    setDraft('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Multiplayer Room"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/65"
    >
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col bg-[#16191F] border border-white/12 rounded-xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3 flex-wrap">
            <Users className="w-4 h-4 text-[#F59E0B]" />
            <h2 className="font-display text-lg font-semibold text-white">Multiplayer</h2>
            <span className="text-xs text-[#9BA3B2]">
              {status === 'connected' ? 'Connected' : status === 'connecting' ? 'Connecting' : 'Offline'}
              {' · '}
              {peers.length} {peers.length === 1 ? 'player' : 'players'}
            </span>
          </div>
          <button
            type="button"
            aria-label="Close multiplayer"
            onClick={onClose}
            className="p-2 text-[#9BA3B2] hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto forge-scroll p-6 space-y-5">
          {/* Authoritative Physics Replication Metrics */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-[#101318] border border-white/8 rounded-lg text-xs">
            <div className="flex items-center gap-2 text-[#E5E9F0]">
              <Activity className={`w-3.5 h-3.5 ${status === 'connected' ? 'text-[#34D399]' : 'text-[#F59E0B]'}`} />
              <span className="font-medium">Authoritative Physics Sync</span>
            </div>
            <div className="flex items-center gap-4 text-[#9BA3B2] tabular-nums">
              <span>RTT <strong className="text-white">{status === 'connected' ? `${metrics.rttMs}ms` : '--'}</strong></span>
              <span>Rate <strong className="text-white">{metrics.snapshotHz}Hz</strong></span>
              <span>Tick <strong className="text-white">#{metrics.serverTick}</strong></span>
              {metrics.queuedMessages > 0 && (
                <span className="text-[#F59E0B]">{metrics.queuedMessages} queued</span>
              )}
            </div>
          </div>

          {/* Room Join & Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-5 border-b border-white/10">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#CBD2DE]">Room Code</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={nextRoom}
                  onChange={(e) => setNextRoom(e.target.value)}
                  maxLength={24}
                  className="flex-1 min-w-0 px-3 py-1.5 text-sm font-mono-code bg-[#101318] text-white border border-white/12 rounded-lg focus:outline-none focus:border-[#F59E0B]"
                />
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#252A34] hover:bg-[#323947] text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Invite'}
                </button>
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#CBD2DE]">Display Name</span>
              <input
                type="text"
                value={nextName}
                onChange={(e) => setNextName(e.target.value)}
                maxLength={24}
                className="w-full px-3 py-1.5 text-sm bg-[#101318] text-white border border-white/12 rounded-lg focus:outline-none focus:border-[#F59E0B]"
              />
            </label>

            <div className="flex items-center gap-2">
              <span className="text-xs text-[#9BA3B2] mr-1">Avatar:</span>
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Select avatar color ${c}`}
                  onClick={() => setNextColor(c)}
                  className={`w-6 h-6 rounded-full cursor-pointer border-2 ${
                    nextColor === c ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onJoinRoom(nextRoom.trim() || 'lobby', nextName.trim() || 'Creator', nextColor)}
                className="px-4 py-1.5 text-xs font-semibold bg-[#F59E0B] hover:bg-[#FBBF24] text-[#111317] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Switch Room
              </button>
            </div>
          </div>

          {/* Active Rooms Quick-Join Directory */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-[#CBD2DE]">Active Rooms</h3>
              <button
                type="button"
                onClick={() => void loadRooms()}
                className="inline-flex items-center gap-1 text-[11px] text-[#9BA3B2] hover:text-white cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loadingRooms ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeRooms.length === 0 ? (
                <span className="text-xs text-[#9BA3B2]">No active rooms discovered.</span>
              ) : (
                activeRooms.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setNextRoom(r.id);
                      onJoinRoom(r.id, nextName.trim() || 'Creator', nextColor);
                    }}
                    className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer tabular-nums ${
                      r.id === roomId
                        ? 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#FCD34D]'
                        : 'bg-[#101318] border-white/10 text-[#E5E9F0] hover:border-white/25'
                    }`}
                  >
                    <span className="font-mono-code font-medium">{r.id}</span>
                    <span className="text-[#9BA3B2] ml-2">
                      {r.peerCount}p · {r.entityCount} obj
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Active Peers */}
          <div>
            <h3 className="text-xs font-semibold text-[#CBD2DE] mb-2">Active Creators in Room</h3>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#E5E9F0]">
              {peers.length === 0 ? (
                <span className="text-[#9BA3B2]">Connecting to session...</span>
              ) : (
                peers.map((p) => (
                  <span key={p.id} className="inline-flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: p.color }} />
                    {p.name}
                    {p.drivingEntityId ? (
                      <span className="text-[#F59E0B]">· driving</span>
                    ) : p.editingEntityId ? (
                      <span className="text-[#38BDF8]">· editing</span>
                    ) : null}
                  </span>
                ))
              )}
            </div>
          </div>

          {/* Real-time WebSocket Chat */}
          <div className="flex flex-col border border-white/10 rounded-lg bg-[#101318] overflow-hidden">
            <div className="h-40 overflow-y-auto forge-scroll p-3 space-y-2">
              {chat.map((m) => (
                <div key={m.id} className="text-xs leading-relaxed">
                  {m.system ? (
                    <span className="text-[#9BA3B2] italic">{m.text}</span>
                  ) : (
                    <>
                      <span className="font-semibold mr-2" style={{ color: m.color }}>
                        {m.senderName}:
                      </span>
                      <span className="text-[#E5E9F0]">{m.text}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
            <form onSubmit={handleSend} className="flex border-t border-white/10">
              <input
                type="text"
                aria-label="Chat message"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Send message to room..."
                maxLength={260}
                className="flex-1 px-3 py-2 text-xs bg-transparent text-white focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Send chat message"
                className="px-3.5 py-2 text-[#F59E0B] hover:bg-white/5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
