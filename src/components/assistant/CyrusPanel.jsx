import React, { useEffect, useRef, useState } from 'react';
import { X, Send, Sparkles } from 'lucide-react';
import { invokeSession } from '@/lib/session';

const MAX_MESSAGE_CHARS = 2000;

export default function CyrusPanel({ onClose, onDenied }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, sending]);

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;
    if (text.length > MAX_MESSAGE_CHARS) {
      setError(`Keep it under ${MAX_MESSAGE_CHARS} characters.`);
      return;
    }

    const next = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setInput('');
    setError('');
    setSending(true);

    try {
      const response = await invokeSession('adminAssistant', { messages: next });
      const reply = response?.data?.reply || '';
      setMessages([...next, { role: 'assistant', content: reply }]);
    } catch (sessionError) {
      const status = sessionError?.response?.status;
      if (status === 401 || status === 403) {
        onDenied();
        return;
      }
      setError(sessionError?.response?.data?.error || 'Cyrus could not answer right now.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-40 right-4 z-[55] w-[min(22rem,calc(100vw-2rem))] h-[min(26rem,calc(100vh-13rem))] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </span>
          <span className="font-semibold text-slate-800">Cyrus</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Cyrus"
          className="w-9 h-9 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-2 bg-slate-50">
        {messages.length === 0 && (
          <p className="text-sm text-slate-500 px-1">Ask Cyrus anything about 1Planner.</p>
        )}
        {messages.map((message, index) => (
          <div
            key={index}
            className={
              message.role === 'user'
                ? 'ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-indigo-600 px-3 py-2 text-sm text-white whitespace-pre-wrap'
                : 'mr-auto max-w-[85%] rounded-2xl rounded-bl-sm bg-white border border-slate-200 px-3 py-2 text-sm text-slate-700 whitespace-pre-wrap'
            }
          >
            {message.content}
          </div>
        ))}
        {sending && (
          <div className="mr-auto max-w-[85%] rounded-2xl rounded-bl-sm bg-white border border-slate-200 px-3 py-2 text-sm text-slate-400">
            Cyrus is typing…
          </div>
        )}
        {error && <p className="text-sm text-rose-600 px-1">{error}</p>}
      </div>

      <div className="flex items-end gap-2 border-t border-slate-100 p-2">
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
          rows={1}
          placeholder="Message Cyrus"
          className="flex-1 resize-none max-h-24 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-400"
        />
        <button
          type="button"
          onClick={send}
          disabled={sending || !input.trim()}
          aria-label="Send message"
          className="w-10 h-10 shrink-0 rounded-full bg-indigo-600 text-white flex items-center justify-center disabled:opacity-40"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}