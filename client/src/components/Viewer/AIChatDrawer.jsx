import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, X, Send, BookOpen, Bot, User } from 'lucide-react';
import { askAiChatStream } from '../../lib/api';

// Renders **bold** and turns [p3] page markers into buttons that jump to that page.
function renderAnswer(text, onJump) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|\[\s*p(?:ages?)?\.?\s*\d+\s*\])/gi);
  return parts.map((part, i) => {
    const bold = part.match(/^\*\*([^*]+)\*\*$/);
    if (bold)
      return (
        <strong key={i} className="font-semibold text-white">
          {bold[1]}
        </strong>
      );
    const page = part.match(/^\[\s*p(?:ages?)?\.?\s*(\d+)\s*\]$/i);
    if (page && onJump) {
      const n = parseInt(page[1], 10);
      return (
        <button
          key={i}
          onClick={() => onJump(n)}
          className="mx-0.5 px-1 py-px rounded bg-[#11141c] text-indigo-300 hover:bg-[#1e2433] border border-[#232b3d] text-[10px] font-medium align-baseline transition"
        >
          p.{n}
        </button>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export default function AIChatDrawer({ documentId, token = null, documentTitle, isOpen, onClose, onJumpToPage }) {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: `Hello! Ask me anything about **${documentTitle || 'this document'}**. My answers come from the document text and point to the pages they came from.`,
      citations: [],
      greeting: true
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const abortRef = useRef(null);

  // Stop an in-flight answer if the drawer unmounts.
  useEffect(() => () => abortRef.current?.abort(), []);

  const quickPrompts = ['Summarize this document', 'What are the key takeaways?', 'What should I read first?'];

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const handleSend = async questionText => {
    const q = (questionText || input).trim();
    if (!q || loading) return;

    // Earlier turns give the assistant context for follow-up questions.
    const history = messages
      .filter(m => !m.greeting && !m.error && m.text)
      .map(m => ({ role: m.role, content: m.text }));

    setMessages(prev => [
      ...prev,
      { role: 'user', text: q },
      { role: 'assistant', text: '', citations: [], streaming: true }
    ]);
    setInput('');
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;
    const updateLast = patch =>
      setMessages(prev =>
        prev.map((m, i) => (i === prev.length - 1 ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m))
      );

    try {
      const result = await askAiChatStream(documentId, q, history, token, {
        signal: controller.signal,
        onDelta: delta => updateLast(m => ({ text: m.text + delta }))
      });
      updateLast({ text: result.answer, citations: result.citations || [], streaming: false });
    } catch (err) {
      if (controller.signal.aborted) return;
      updateLast({
        text: err.message || 'Something went wrong. Please try again.',
        citations: [],
        streaming: false,
        error: true
      });
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="absolute top-0 right-0 bottom-0 w-80 sm:w-96 bg-[#11141c] border-l border-[#1e2433] shadow-2xl z-30 flex flex-col animate-slide-left text-slate-100">
      {/* Drawer Header */}
      <div className="p-4 border-b border-[#1e2433] flex items-center justify-between bg-[#0e121a]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#161a25] border border-[#232b3d] flex items-center justify-center text-indigo-400">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-semibold text-sm text-white">Chat with PDF</h3>
            <span className="text-[11px] text-slate-400 font-medium">Document Assistant</span>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#161a25] transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg, idx) => (
          <div key={idx} className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === 'assistant' && (
              <div className="w-7 h-7 rounded-full bg-[#161a25] text-indigo-400 border border-[#232b3d] flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-4 h-4" />
              </div>
            )}
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-indigo-600 text-white rounded-br-xs'
                  : 'bg-[#161a25] border border-[#232b3d] text-slate-200 rounded-bl-xs'
              }`}
            >
              <div className="whitespace-pre-line font-normal">
                {msg.error ? <span className="text-red-300">{msg.text}</span> : renderAnswer(msg.text, onJumpToPage)}
                {msg.streaming && (
                  <span className="inline-block w-1.5 h-3.5 ml-0.5 align-middle bg-indigo-400 animate-pulse" />
                )}
              </div>

              {msg.citations && msg.citations.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-[#232b3d] flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                  <BookOpen className="w-3 h-3 text-indigo-400" />
                  <span>References:</span>
                  {msg.citations.map(page => (
                    <button
                      key={page}
                      onClick={() => onJumpToPage && onJumpToPage(page)}
                      className="px-1.5 py-0.5 rounded bg-[#11141c] text-indigo-300 hover:bg-[#1e2433] border border-[#232b3d] font-medium transition"
                    >
                      Page {page}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {msg.role === 'user' && (
              <div className="w-7 h-7 rounded-full bg-[#1e2433] text-slate-300 flex items-center justify-center shrink-0 mt-0.5">
                <User className="w-4 h-4" />
              </div>
            )}
          </div>
        ))}

        {loading && !messages[messages.length - 1]?.text && (
          <div className="flex gap-2.5 justify-start">
            <div className="w-7 h-7 rounded-full bg-[#161a25] text-indigo-400 border border-[#232b3d] flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="bg-[#161a25] border border-[#232b3d] rounded-2xl px-4 py-3 text-xs text-slate-400 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
              <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse delay-150" />
              <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse delay-300" />
              <span className="ml-1">Reading the document...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Suggested Quick Prompts */}
      <div className="p-3 border-t border-[#1e2433] bg-[#0e121a]">
        <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Quick Prompts</div>
        <div className="flex flex-wrap gap-1.5">
          {quickPrompts.map((p, i) => (
            <button
              key={i}
              onClick={() => handleSend(p)}
              disabled={loading}
              className="text-[11px] px-2 py-1 rounded-md bg-[#161a25] hover:bg-[#1e2433] hover:text-white border border-[#232b3d] text-slate-300 transition text-left"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Input Box */}
      <div className="p-3 border-t border-[#1e2433] bg-[#0e121a]">
        <form
          onSubmit={e => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            placeholder="Ask about this document..."
            value={input}
            onChange={e => setInput(e.target.value)}
            disabled={loading}
            className="flex-1 px-3 py-2 text-xs sm:text-sm bg-[#11141c] border border-[#1e2433] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="p-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-lg transition"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
