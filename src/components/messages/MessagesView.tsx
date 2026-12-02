import React, { useState } from 'react';
import {
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Phone,
  Video,
  Info,
  CheckCheck,
} from 'lucide-react';
import { MessageThread } from '../../types';

interface MessagesViewProps {
  threads: MessageThread[];
  onSendMessage: (threadId: string, text: string) => void;
}

export const MessagesView: React.FC<MessagesViewProps> = ({ threads, onSendMessage }) => {
  const [activeThreadId, setActiveThreadId] = useState<string>(threads[0]?.id || '');
  const [inputText, setInputText] = useState('');

  const activeThread = threads.find((t) => t.id === activeThreadId) || threads[0];

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !activeThread) return;
    onSendMessage(activeThread.id, inputText.trim());
    setInputText('');
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden h-[calc(100vh-140px)] min-h-[550px] flex flex-col md:flex-row">
      {/* Left Column: Threads List */}
      <div className="w-full md:w-80 lg:w-96 border-r border-slate-200 flex flex-col bg-slate-50/50">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#164B91]" />
            <h2 className="font-bold text-slate-900 text-sm">Alumni Messages</h2>
          </div>
          <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-[#09285C] font-bold">
            {threads.length} Threads
          </span>
        </div>

        <div className="p-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search conversations..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#164B91]"
            />
          </div>
        </div>

        {/* Thread items */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {threads.map((thread) => {
            const isActive = thread.id === activeThreadId;

            return (
              <div
                key={thread.id}
                onClick={() => setActiveThreadId(thread.id)}
                className={`p-3.5 flex items-start gap-3 cursor-pointer transition-colors ${
                  isActive ? 'bg-white shadow-xs border-l-4 border-[#164B91]' : 'hover:bg-slate-100/70'
                }`}
              >
                <div className="relative shrink-0">
                  <img
                    src={thread.alumni.avatar}
                    alt={thread.alumni.name}
                    className="w-11 h-11 rounded-full object-cover border border-slate-200"
                  />
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-white" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-900 truncate">
                      {thread.alumni.name}
                    </h4>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {thread.lastTimestamp}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {thread.lastMessage}
                  </p>

                  <span className="inline-block text-[10px] font-semibold text-[#164B91] mt-1">
                    {thread.alumni.role} @ {thread.alumni.company}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right Column: Chat Canvas */}
      {activeThread ? (
        <div className="flex-1 flex flex-col bg-white">
          {/* Active Header */}
          <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-white">
            <div className="flex items-center gap-3">
              <img
                src={activeThread.alumni.avatar}
                alt={activeThread.alumni.name}
                className="w-10 h-10 rounded-full object-cover border border-slate-200"
              />
              <div>
                <h3 className="text-sm font-bold text-slate-900">{activeThread.alumni.name}</h3>
                <p className="text-xs text-slate-500">
                  {activeThread.alumni.role} @ {activeThread.alumni.company} • Batch of {activeThread.alumni.batch}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => alert(`Initiating secure alumni video call with ${activeThread.alumni.name}...`)}
                className="p-2 text-slate-500 hover:text-[#164B91] hover:bg-slate-100 rounded-xl transition-colors"
                title="Start Video Call"
              >
                <Video className="w-4 h-4" />
              </button>
              <button
                onClick={() => alert(`Contact: ${activeThread.alumni.name} (MSGI Alumni ID: ALM-${activeThread.alumni.batch}-049)`)}
                className="p-2 text-slate-500 hover:text-[#164B91] hover:bg-slate-100 rounded-xl transition-colors"
                title="Alumni Info"
              >
                <Info className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50/40">
            {activeThread.messages.map((msg) => {
              return (
                <div
                  key={msg.id}
                  className={`flex ${msg.isSelf ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-md rounded-2xl p-3 text-xs leading-relaxed shadow-2xs ${
                      msg.isSelf
                        ? 'bg-[#09285C] text-white rounded-br-none'
                        : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none'
                    }`}
                  >
                    <p>{msg.text}</p>
                    <div
                      className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                        msg.isSelf ? 'text-blue-200/80' : 'text-slate-400'
                      }`}
                    >
                      <span>{msg.timestamp}</span>
                      {msg.isSelf && <CheckCheck className="w-3 h-3 text-emerald-300" />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Message Input Footer */}
          <form
            onSubmit={handleSend}
            className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
          >
            <input
              type="text"
              placeholder={`Message ${activeThread.alumni.name}...`}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              className="flex-1 text-xs bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#164B91]"
            />
            <button
              type="submit"
              disabled={!inputText.trim()}
              className="px-4 py-2.5 bg-[#09285C] hover:bg-[#164B91] disabled:opacity-40 text-white rounded-xl text-xs font-bold transition-all shadow-xs active:scale-95 flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5 text-[#E9B52E]" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
};
