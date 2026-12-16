import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { AdminView, CustomerView } from '../types/clinic';

interface CustomerTopBarProps {
  mode: 'customer';
  activeView: CustomerView;
  onNavigate: (view: CustomerView) => void;
  isSignedIn: boolean;
  onPrimaryAction: () => void;
}

interface AdminTopBarProps {
  mode: 'admin';
  activeView: AdminView;
  onNavigate: (view: AdminView) => void;
  isAdminAuthenticated: boolean;
  onPrimaryAction: () => void;
  onGoCustomerPortal: () => void;
}

type TopBarProps = CustomerTopBarProps | AdminTopBarProps;

const CUSTOMER_NAV: { id: CustomerView; label: string }[] = [
  { id: 'book', label: 'Book Visit' },
  { id: 'my-bookings', label: 'My Bookings' },
  { id: 'my-profile', label: 'My Profile' },
];

const ADMIN_NAV: { id: AdminView; label: string }[] = [
  { id: 'appointments', label: 'Appointments' },
  { id: 'schedules', label: 'Doctor Schedules' },
  { id: 'patients', label: 'Patient Records' },
  { id: 'tokens', label: 'Admin Tokens' },
  { id: 'book', label: 'Book Visit' },
];

export function TopBar(props: TopBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdminMode = props.mode === 'admin';
  const navItems = isAdminMode ? ADMIN_NAV : CUSTOMER_NAV;

  const handleSelect = (id: string) => {
    if (props.mode === 'admin') {
      props.onNavigate(id as AdminView);
    } else {
      props.onNavigate(id as CustomerView);
    }
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200/80">
      <div className="h-1.5 w-full bg-[#0B1F51]" />

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() =>
            props.mode === 'admin'
              ? props.onNavigate('appointments')
              : props.onNavigate('book')
          }
          className="font-display text-xl font-bold tracking-tight text-[#0B1F51] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0B1F51]"
        >
          {isAdminMode ? 'Vela Clinic Admin' : 'Vela Clinic'}
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        {(!isAdminMode || props.isAdminAuthenticated) ? (
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = props.activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`relative py-2 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0B1F51] ${
                    active
                      ? 'text-[#0B1F51] font-semibold'
                      : 'text-slate-600 hover:text-[#0B1F51]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[1px] h-0.5 bg-[#0B1F51] rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>
        ) : (
          <nav
            aria-label="Portal navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            <button
              type="button"
              onClick={props.onGoCustomerPortal}
              className="py-2 text-slate-600 hover:text-[#0B1F51] whitespace-nowrap shrink-0 transition-colors"
            >
              Patient Booking Portal
            </button>
          </nav>
        )}

        {/* Zone 3: Single primary action + mobile menu toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={props.onPrimaryAction}
            className="px-5 py-2.5 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-medium hover:bg-[#132d6e] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1F51]"
          >
            {isAdminMode
              ? props.isAdminAuthenticated
                ? 'New Booking'
                : 'Admin Sign In'
              : props.isSignedIn
                ? 'Make Appointment'
                : 'Customer Sign In'}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden p-2 rounded-lg text-[#0B1F51] hover:bg-slate-100 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-slate-200 bg-white px-4 py-3 flex flex-col gap-1"
        >
          {(!isAdminMode || props.isAdminAuthenticated) ? (
            navItems.map((item) => {
              const active = props.activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium transition-colors min-h-[44px] ${
                    active
                      ? 'bg-[#EAF3FF] text-[#0B1F51] font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-[#0B1F51]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })
          ) : (
            <button
              type="button"
              onClick={() => {
                props.onGoCustomerPortal();
                setMobileOpen(false);
              }}
              className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-[#0B1F51] min-h-[44px]"
            >
              Return to Patient Booking Portal
            </button>
          )}
        </nav>
      )}
    </header>
  );
}
