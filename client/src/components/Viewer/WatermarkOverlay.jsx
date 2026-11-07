import React from 'react';

export default function WatermarkOverlay({ text, opacity = 0.15, angle = -30, userEmail = '' }) {
  if (!text || !text.trim()) return null;

  // Suppress student watermark if present
  if (
    text.includes('Licensed Student copy') ||
    text.includes('student@edusphere.edu') ||
    (userEmail && userEmail.includes('student@edusphere.edu'))
  ) {
    return null;
  }

  const displayText = userEmail ? `${userEmail} • ${text}` : text;
  if (!displayText || !displayText.trim()) return null;

  // Repeat watermark pattern across canvas area
  return (
    <div 
      className="absolute inset-0 pointer-events-none overflow-hidden z-20 flex items-center justify-center select-none"
      style={{ opacity }}
    >
      <div 
        className="w-[180%] h-[180%] flex flex-wrap content-center justify-center gap-16 select-none"
        style={{ transform: `rotate(${angle}deg)` }}
      >
        {Array.from({ length: 16 }).map((_, i) => (
          <div 
            key={i} 
            className="text-slate-900 dark:text-slate-100 font-mono font-bold tracking-widest text-lg opacity-70 whitespace-nowrap"
          >
            {displayText}
          </div>
        ))}
      </div>
    </div>
  );
}

