import { ReactNode, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Boxes,
  ClipboardList,
  FileSpreadsheet,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Package,
  Phone,
  Settings,
  Target,
  User,
  X,
} from 'lucide-react';
import { Button } from '@/pages/components/ui/button';
import LogoutModal from '@/components/LogoutModal';
import LanguageSwitcher from './LanguageSwitcher';
import ritzyardLogo from '@/assets/RITZYARD3.svg';

// Grouped the way a supplier plans the day, not the way the routes are named.
const navGroups = [
  {
    heading: 'Selling',
    items: [
      { to: '/products', label: 'My Products', icon: Package },
      { to: '/automation/lead-scoring', label: 'Buyer Leads', icon: Target },
      { to: '/products/inquiries', label: 'Messages', icon: MessageSquare },
    ],
  },
  {
    heading: 'Stock & listings',
    items: [
      { to: '/automation/smart-inventory', label: 'My Stock', icon: Boxes },
      { to: '/automation/bulk-upload', label: 'Bulk Upload', icon: FileSpreadsheet },
      { to: '/orders', label: 'Orders', icon: ClipboardList },
    ],
  },
  {
    heading: 'Account',
    items: [
      { to: '/profile', label: 'Profile', icon: User },
      { to: '/status', label: 'Account Status', icon: Settings },
    ],
  },
];

const isActive = (path: string, pathname: string) => {
  // "My Products" covers the list and the add form, but not the chat page.
  if (path === '/products') return pathname === '/products' || pathname.startsWith('/products/add');
  return pathname === path || pathname.startsWith(`${path}/`);
};

const readUser = () => {
  try {
    return JSON.parse(localStorage.getItem('supplierUser') || '{}');
  } catch {
    return {};
  }
};

interface SidebarBodyProps {
  onNavigate?: () => void;
  onRequestLogout: () => void;
}

/** The menu itself, shared by the fixed desktop sidebar and the mobile drawer. */
const SidebarBody = ({ onNavigate, onRequestLogout }: SidebarBodyProps) => {
  const { pathname } = useLocation();
  const user = readUser();
  const company = user?.companyName || 'My business';

  return (
    <div className="flex h-full flex-col">
      <Link to="/products" onClick={onNavigate} className="flex shrink-0 items-center gap-3 border-b border-white/60 px-5 py-4 dark:border-white/10">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-primary via-primary-glow to-secondary">
          <img src={ritzyardLogo} alt="RitzYard logo" className="h-7 w-7 object-contain" />
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-base font-semibold tracking-tight notranslate">
            <span className="text-primary">ritz</span>
            <span className="text-[#452a21] dark:text-white"> yard</span>
          </span>
          <span className="text-[11px] font-medium text-muted-foreground">Supplier Portal</span>
        </span>
      </Link>

      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Supplier sections">
        {navGroups.map(group => (
          <div key={group.heading} className="mb-5 last:mb-0">
            <p className="px-3 pb-2 text-[11px] font-semibold text-muted-foreground">{group.heading}</p>
            <ul className="space-y-1">
              {group.items.map(item => {
                const active = isActive(item.to, pathname);
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-primary/10 text-primary ring-1 ring-primary/20'
                          : 'text-muted-foreground hover:bg-primary/5 hover:text-foreground'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Which account you are in, and the two things at the end of the day */}
      <div className="shrink-0 border-t border-white/60 px-4 py-4 dark:border-white/10">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
            {company.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-foreground">{company}</span>
            <span className="block truncate text-xs text-muted-foreground">{user?.email || 'Signed in'}</span>
          </span>
        </div>
        <div className="mt-3 flex items-center gap-2">
          {/* Opens to the right: the button sits by the screen edge, so a right-aligned panel runs off it. */}
          <span className="shrink-0"><LanguageSwitcher dropUp align="left" /></span>
          <Button
            variant="outline"
            onClick={onRequestLogout}
            className="flex-1 border-primary/25 text-primary hover:bg-primary/5"
          >
            <LogOut className="mr-2 h-4 w-4" />
            Logout
          </Button>
        </div>
      </div>
    </div>
  );
};

const footerLinks = [
  { to: '/status', label: 'Account Status' },
  { to: '/terms-of-service', label: 'Terms of Service' },
  { to: '/privacy-policy', label: 'Privacy Policy' },
];

/** Slim closing strip. The section links live in the sidebar, so they are not repeated here. */
const SupplierFooter = () => (
  <footer className="border-t border-white/60 bg-white/50 px-4 py-6 dark:border-white/10 dark:bg-white/5 sm:px-6 lg:px-8">
    <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-x-6 gap-y-3 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="font-medium text-foreground notranslate">ritz yard</span>
        <span>© {new Date().getFullYear()} RitzYard. Mumbai, Maharashtra, India.</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {footerLinks.map(item => (
          <Link key={item.to} to={item.to} className="transition-colors hover:text-foreground">
            {item.label}
          </Link>
        ))}
        <a href="mailto:support@ritzyard.com" className="flex items-center gap-1.5 transition-colors hover:text-foreground">
          <Mail className="h-3.5 w-3.5" /> support@ritzyard.com
        </a>
        <a href="tel:+919559262525" className="flex items-center gap-1.5 transition-colors hover:text-foreground">
          <Phone className="h-3.5 w-3.5" /> +91 95592 62525
        </a>
        <a href="https://ritzyard.com/" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-foreground">
          Buyer Portal
        </a>
      </div>
    </div>
  </footer>
);

interface SupplierShellProps {
  children: ReactNode;
}

/** Sidebar, page body and footer for the signed-in supplier pages. */
const SupplierShell = ({ children }: SupplierShellProps) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  // A new page should always start with the menu put away.
  useEffect(() => { setDrawerOpen(false); }, [pathname]);

  // While the drawer is open the page behind it should not scroll.
  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [drawerOpen]);

  const handleConfirmLogout = () => {
    localStorage.removeItem('supplierToken');
    localStorage.removeItem('supplierUser');
    setShowLogoutModal(false);
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#f3f0ec] text-foreground dark:bg-[#1b1310]">
      {/* Desktop: the menu stays on screen so it never has to be reopened */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] border-r border-white/60 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-black/40 lg:block">
        <SidebarBody onRequestLogout={() => setShowLogoutModal(true)} />
      </aside>

      {/* Phone: a thin bar, and the menu slides over the page */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-white/60 bg-white/85 px-4 py-3 backdrop-blur-xl dark:border-white/10 dark:bg-black/60 lg:hidden">
        <Link to="/products" className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-primary via-primary-glow to-secondary">
            <img src={ritzyardLogo} alt="RitzYard logo" className="h-6 w-6 object-contain" />
          </span>
          <span className="truncate text-sm font-semibold tracking-tight notranslate">
            <span className="text-primary">ritz</span>
            <span className="text-[#452a21] dark:text-white"> yard</span>
            <span className="ml-2 text-xs font-medium text-muted-foreground">Supplier</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-expanded={drawerOpen}
          aria-label="Open menu"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 text-primary transition-colors hover:bg-primary/5"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/45" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <div className="absolute inset-y-0 left-0 w-[86%] max-w-[300px] border-r border-white/60 bg-[#f7f4f1] shadow-2xl dark:bg-[#211713] dark:border-white/10">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-3.5 z-10 inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-primary/5 hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarBody onNavigate={() => setDrawerOpen(false)} onRequestLogout={() => { setDrawerOpen(false); setShowLogoutModal(true); }} />
          </div>
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:pl-[264px]">
        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
        <SupplierFooter />
      </div>

      <LogoutModal
        isOpen={showLogoutModal}
        onConfirm={handleConfirmLogout}
        onCancel={() => setShowLogoutModal(false)}
      />
    </div>
  );
};

export { SidebarBody, SupplierFooter };
export default SupplierShell;
