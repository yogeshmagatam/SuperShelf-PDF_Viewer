import React, { useState, useEffect } from 'react';
import { Mail, Phone, MapPin, Copy, Check, X, Send, Clock, Building2 } from 'lucide-react';

export default function ContactModal({ isOpen, onClose }) {
  const [copiedKey, setCopiedKey] = useState(null);
  const [formState, setFormState] = useState({ name: '', email: '', message: '' });
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const handleKeyDown = e => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const copyToClipboard = (text, key) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSubmit = e => {
    e.preventDefault();
    if (!formState.name || !formState.email || !formState.message) return;
    setSubmitted(true);
  };

  const contactDetails = [
    {
      key: 'email',
      icon: Mail,
      label: 'Email Us',
      value: 'connect@superteacher.in',
      subtext: 'We respond to all inquiries within 24 business hours.',
      actionLabel: 'Send Mail',
      actionHref: 'mailto:connect@superteacher.in'
    },
    {
      key: 'phone',
      icon: Phone,
      label: 'Call Toll-Free',
      value: '18001237765',
      subtext: 'Monday – Saturday: 9:00 AM – 6:00 PM IST',
      actionLabel: 'Call Now',
      actionHref: 'tel:18001237765'
    },
    {
      key: 'address',
      icon: MapPin,
      label: 'Head Office',
      value: '203, 2nd floor, SM Plaza, Anupuram Colony, AS Rao Nagar, Secunderabad 500062',
      subtext: 'Telangana, India',
      actionLabel: 'View on Maps',
      actionHref: 'https://maps.google.com/?q=203+SM+Plaza+Anupuram+Colony+AS+Rao+Nagar+Secunderabad+500062'
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div
        className="relative w-full max-w-2xl bg-white border border-line rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-scale-up"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-line bg-sunken flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="SuperTeacher" className="w-8 h-8 object-contain" />
            <div>
              <h2 className="text-base font-bold text-ink">Contact Us</h2>
              <p className="text-xs text-body">We are here to support your learning and document sharing needs.</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-body hover:text-ink hover:bg-raised transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Contact Details Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {contactDetails.map(item => {
              const Icon = item.icon;
              const isCopied = copiedKey === item.key;
              return (
                <div
                  key={item.key}
                  className="p-4 rounded-xl border border-line bg-panel hover:border-line-strong transition flex flex-col justify-between"
                >
                  <div>
                    <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center mb-2.5">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="text-[11px] font-semibold text-muted uppercase tracking-wider">{item.label}</div>
                    <div className="mt-1 text-xs font-bold text-ink leading-snug break-words">{item.value}</div>
                    <div className="mt-1 text-[11px] text-body">{item.subtext}</div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-line flex items-center gap-2">
                    <a
                      href={item.actionHref}
                      target={item.key === 'address' ? '_blank' : undefined}
                      rel={item.key === 'address' ? 'noopener noreferrer' : undefined}
                      className="flex-1 py-1 px-2 rounded-md bg-primary hover:bg-primary-hover text-on-primary text-[11px] font-medium text-center transition"
                    >
                      {item.actionLabel}
                    </a>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(item.value, item.key)}
                      title="Copy"
                      className="p-1.5 rounded-md border border-line hover:bg-raised text-body hover:text-ink transition"
                    >
                      {isCopied ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Message Form */}
          <div className="p-5 rounded-xl border border-line bg-sunken">
            <h3 className="text-sm font-semibold text-ink mb-1 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-primary" />
              <span>Leave a message</span>
            </h3>
            <p className="text-xs text-body mb-4">
              Have questions regarding our services or pricing? Fill out the details below.
            </p>

            {submitted ? (
              <div className="p-4 rounded-lg bg-primary/10 border border-primary/20 text-xs text-ink flex items-start gap-2.5">
                <Check className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-primary">Message sent successfully!</div>
                  <div className="text-body mt-0.5">
                    Thank you, {formState.name}. We have logged your request and our team will get back to you at{' '}
                    <span className="font-medium text-ink">{formState.email}</span> shortly.
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-body mb-1">Your Name</label>
                    <input
                      type="text"
                      required
                      value={formState.name}
                      onChange={e => setFormState(s => ({ ...s, name: e.target.value }))}
                      placeholder="John Doe"
                      className="w-full px-3 py-2 bg-white border border-line rounded-lg text-xs text-ink placeholder-muted focus:outline-none focus:border-primary transition"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-body mb-1">Your Email</label>
                    <input
                      type="email"
                      required
                      value={formState.email}
                      onChange={e => setFormState(s => ({ ...s, email: e.target.value }))}
                      placeholder="john@example.com"
                      className="w-full px-3 py-2 bg-white border border-line rounded-lg text-xs text-ink placeholder-muted focus:outline-none focus:border-primary transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-body mb-1">Message</label>
                  <textarea
                    rows={3}
                    required
                    value={formState.message}
                    onChange={e => setFormState(s => ({ ...s, message: e.target.value }))}
                    placeholder="How can we help your team?"
                    className="w-full px-3 py-2 bg-white border border-line rounded-lg text-xs text-ink placeholder-muted focus:outline-none focus:border-primary transition resize-none"
                  />
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-on-primary text-xs font-semibold shadow-sm transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Message</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-line bg-canvas flex items-center justify-between text-xs text-muted">
          <div className="flex items-center gap-1.5 text-[11px]">
            <Clock className="w-3.5 h-3.5 text-primary" />
            <span>Support: connect@superteacher.in | 18001237765</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-line hover:bg-raised text-xs font-medium text-ink transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

