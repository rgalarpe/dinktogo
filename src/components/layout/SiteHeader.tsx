import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { apiFetch } from '@/lib/api-client';

interface NavItem {
  to: string;
  label: string;
  badgeCount?: number;
}

export function SiteHeader() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, unreadCount, logout } = useAuth();
  const menuId = useId();
  const [venueCount, setVenueCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    void apiFetch<{ items: unknown[] }>('/api/venues')
      .then((res) => {
        if (active) {
          setVenueCount(Array.isArray(res.items) ? res.items.length : 0);
        }
      })
      .catch(() => {
        // Keep null fallback on transient error
      });
    return () => {
      active = false;
    };
  }, [location.pathname]);

  const navItems: NavItem[] = [
    { to: '/', label: 'Player Booking' },
    { to: '/bookings', label: 'My Bookings' },
  ];
  if (user) {
    navItems.push({ to: '/notifications', label: 'Alerts', badgeCount: unreadCount });
    navItems.push({ to: '/profile', label: 'Profile' });
  }
  if (user?.role === 'OWNER') {
    navItems.push({
      to: user.status === 'PENDING_APPROVAL' ? '/pending-approval' : '/owner',
      label: 'Court Owner',
    });
  }
  if (user?.role === 'ADMIN') {
    navItems.push({ to: '/admin', label: 'Admin' });
  }
  if (!user) {
    navItems.push({ to: '/signin', label: 'Sign In' });
  }
  const headerRef = useRef<HTMLElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLUListElement | null>(null);
  const lastHeaderWidthRef = useRef<number>(0);
  const [isWide, setIsWide] = useState(false);

  // Conditionally load Popover polyfill only when native support is absent
  useEffect(() => {
    if (typeof HTMLElement !== 'undefined' && !Object.hasOwn(HTMLElement.prototype, 'popover')) {
      void import('@oddbird/popover-polyfill');
    }
  }, []);

  // Measure whether the full inline nav fits without hard-coded breakpoints (MWG `navbar`)
  useEffect(() => {
    const header = headerRef.current;
    const inner = innerRef.current;
    const menu = menuRef.current;
    if (!header || !inner || !menu || typeof ResizeObserver === 'undefined') {
      return;
    }

    let rafId = 0;

    const syncLayout = () => {
      const wasWide = header.classList.contains('is-wide');
      const currentWidth = header.clientWidth;

      if (
        !wasWide &&
        currentWidth <= lastHeaderWidthRef.current &&
        lastHeaderWidthRef.current > 0
      ) {
        lastHeaderWidthRef.current = currentWidth;
        return;
      }
      lastHeaderWidthRef.current = currentWidth;

      const wasOpen = !wasWide && menu.matches(':popover-open');
      header.classList.add('is-measuring');
      header.classList.add('is-wide');
      menu.removeAttribute('popover');

      const fits = inner.scrollWidth <= inner.clientWidth;

      if (fits) {
        setIsWide(true);
      } else {
        header.classList.remove('is-wide');
        menu.setAttribute('popover', 'auto');
        setIsWide(false);
        if (wasOpen && typeof menu.showPopover === 'function') {
          try {
            menu.showPopover();
          } catch {
            // Ignore if already open
          }
        }
      }

      rafId = window.requestAnimationFrame(() => {
        header.classList.remove('is-measuring');
      });
    };

    syncLayout();

    const observer = new ResizeObserver(() => {
      syncLayout();
    });
    observer.observe(header);
    observer.observe(menu);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const handleNavClick = () => {
    const menu = menuRef.current;
    if (
      !isWide &&
      menu &&
      menu.matches(':popover-open') &&
      typeof menu.hidePopover === 'function'
    ) {
      try {
        menu.hidePopover();
      } catch {
        // Ignore if already closed
      }
    }
  };

  return (
    <header ref={headerRef} className={`site-header${isWide ? ' is-wide' : ''}`}>
      <div ref={innerRef} className="container header-inner">
        <div className="brand-group">
          <Link to="/" className="site-logo" aria-label="DinkToGo Home">
            <span className="site-logo-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="8" stroke="#111111" strokeWidth="2.5" />
                <circle cx="9" cy="10" r="1.3" fill="#111111" />
                <circle cx="14" cy="9" r="1.3" fill="#111111" />
                <circle cx="11" cy="14" r="1.3" fill="#111111" />
                <circle cx="15" cy="13.5" r="1.3" fill="#111111" />
              </svg>
            </span>
            <span className="site-logo-text">DINKTOGO</span>
          </Link>

          <span
            role="status"
            className="brutal-badge brutal-badge--pill brutal-badge--primary header-live-badge"
          >
            <span>
              {venueCount !== null ? `${venueCount} VENUES AVAILABLE!` : 'VENUES AVAILABLE!'}
            </span>
          </span>
        </div>

        <nav className="site-nav" aria-label="Primary">
          <button
            type="button"
            className="menu-button"
            popoverTarget={menuId}
            popoverTargetAction="toggle"
            aria-controls={menuId}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" strokeWidth="2.5" />
            </svg>
            <span>Menu</span>
          </button>

          <ul id={menuId} ref={menuRef} className="site-menu" popover="auto">
            {navItems.map((item) => {
              const isCurrent =
                item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="site-menu-link"
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={handleNavClick}
                  >
                    <span>{item.label}</span>
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span
                        className="nav-alert-count"
                        aria-label={`${item.badgeCount} unread notifications`}
                      >
                        {item.badgeCount > 99 ? '99+' : item.badgeCount}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>

          {user ? (
            <button
              type="button"
              className="brutal-btn"
              onClick={() => {
                void logout().then(() => navigate('/', { replace: true }));
              }}
            >
              <span>Sign Out ({user.role})</span>
            </button>
          ) : (
            <Link to="/signup" className="brutal-btn brutal-btn--primary">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Book a Court</span>
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
