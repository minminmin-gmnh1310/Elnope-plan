import React from 'react';

interface ElnopeLogoProps {
  collapsed?: boolean;
}

export const ElnopeLogo: React.FC<ElnopeLogoProps> = React.memo(
  ({ collapsed = false }) => {
    return (
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="w-9 h-9 rounded-control ef-gradient-primary flex items-center justify-center shrink-0 border border-white/15"
          aria-hidden="true"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M6.5 6.5H17.5M6.5 6.5L12 17.5M17.5 6.5L12 17.5"
              stroke="#FFF1FC"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <circle cx="6.5" cy="6.5" r="2.7" fill="#FFF1FC" />
            <circle cx="17.5" cy="6.5" r="2.7" fill="#FFF1FC" />
            <circle cx="12" cy="17.5" r="2.9" fill="#48D6A1" stroke="#FFF1FC" strokeWidth="1.2" />
          </svg>
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <div className="text-[15px] font-semibold tracking-tight text-content-primary leading-tight truncate">
              Elnope Flow
            </div>
            <div className="text-[11.5px] text-content-muted leading-tight truncate">
              Visual Roadmap Graph
            </div>
          </div>
        )}
      </div>
    );
  }
);

ElnopeLogo.displayName = 'ElnopeLogo';
