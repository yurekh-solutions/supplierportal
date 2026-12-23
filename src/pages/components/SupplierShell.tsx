import { ReactNode, useState } from 'react';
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
  Target,
  User,
  X,
} from 'lucide-react';
import { Button } from '@/pages/components/ui/button';
import LogoutModal from '@/components/LogoutModal';
import LanguageSwitcher from './LanguageSwitcher';
import ritzyardLogo from '@/assets/RITZYARD3.svg';

// Only the places a supplier actually needs, named the way they name them.
const navItems = [
  { to: '/products', label: 'My Products', icon: Package },
  { to: '/automation/lead-scoring', label: 'Buyer Leads', icon: Target },
  { to: '/products/inquiries', label: 'Messages', icon: MessageSquare },
  { to: '/automation/smart-inventory', label: 'My Stock', icon: Boxes },
  { to: '/automation/bulk-upload', label: 'Bulk Upload', icon: FileSpreadsheet },
  { to: '/orders', label: 'Orders', icon: ClipboardList },
  { to: '/profile', label: 'Profile', icon: User },
];

const isActive = (path: string, pathname: string) => {
  // "My Products" covers the list and the add form, but not the chat page.
  if (path === '/products') return pathname === '/products' || pathname.startsWith('/products/add');
  return pathname === path || pathname.startsWith(`${path}/`);
};

const SupplierNavBar = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [isMenuOpen, setMenuOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const handleConfirmLogout = () => {
    localStorage.removeItem('supplierToken');
    localStorage.removeItem('supplierUser');
    setShowLogoutModal(false);
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/50 bg-white/80 shadow-sm backdrop-blur-xl dark:bg-black/50 dark:border-white/10">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link to="/products" className="flex shrink-0 items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-primary via-primary-glow to-secondary shadow-md">
            <img src={ritzyardLogo} alt="RitzYard logo" className="h-8 w-8 object-contain" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-lg font-semibold tracking-tight notranslate">
              <span className="text-primary">ritz</span>
              <span className="text-[#452a21] dark:text-white"> yard</span>
            </span>
            <span className="text-[11px] font-medium text-muted-foreground">Supplier Portal</span>
          </span>
        </Link>

        <nav className="hidden min-w-0 flex-1 items-center justify-end gap-1 overflow-x-auto xl:flex [scrollbar-width:none]" aria-label="Supplier sections">
          {navItems.map(item => {
            const active = isActive(item.to, pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-primary/10 text-primary shadow-sm ring-1 ring-primary/20'
                    : 'text-muted-foreground hover:bg-primary/5 hover:text-foreground'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden sm:inline-flex"><LanguageSwitcher /></span>
          <Button
            onClick={() => setShowLogoutModal(true)}
            className="hidden items-center bg-gradient-to-r from-primary to-secondary text-white font-semibold shadow-md transition-all hover:shadow-xl sm:inline-flex"
          >
            <LogOut className="mr-2 h-4 w-4" />
            Logout
          </Button>
          <button
            type="button"
            onClick={() => setMenuOpen(open => !open)}
            aria-expanded={isMenuOpen}
            aria-label="Open menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-primary/20 text-primary transition-colors hover:bg-primary/5 xl:hidden"
          >
            {isMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <nav className="border-t border-white/50 bg-white/95 px-4 pb-4 pt-2 backdrop-blur-xl dark:bg-black/60 dark:border-white/10 xl:hidden" aria-label="Supplier sections">
          <div className="grid gap-1 sm:grid-cols-2">
            {navItems.map(item => {
              const active = isActive(item.to, pathname);
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMenuOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${
                    active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-primary/5 hover:text-foreground'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </div>
          <div className="mt-3 flex items-center gap-2 sm:hidden">
            <LanguageSwitcher />
            <Button
              variant="outline"
              onClick={() => { setMenuOpen(false); setShowLogoutModal(true); }}
              className="flex-1"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Logout
            </Button>
          </div>
        </nav>
      )}

      <LogoutModal
        isOpen={showLogoutModal}
        onConfirm={handleConfirmLogout}
        onCancel={() => setShowLogoutModal(false)}
      />
    </header>
  );
};

const footerLinks = [
  {
    heading: 'My work',
    items: [
      { to: '/products', label: 'My Products' },
      { to: '/automation/lead-scoring', label: 'Buyer Leads' },
      { to: '/products/inquiries', label: 'Messages' },
    ],
  },
  {
    heading: 'Running the business',
    items: [
      { to: '/automation/smart-inventory', label: 'My Stock' },
      { to: '/automation/bulk-upload', label: 'Bulk Upload' },
      { to: '/orders', label: 'Orders' },
      { to: '/profile', label: 'My Profile' },
    ],
  },
  {
    heading: 'Good to know',
    items: [
      { to: '/status', label: 'Account Status' },
      { to: '/terms-of-service', label: 'Terms of Service' },
      { to: '/privacy-policy', label: 'Privacy Policy' },
    ],
  },
];

const SupplierFooter = () => (
  <footer className="relative mt-10 overflow-hidden bg-gradient-to-br from-secondary via-secondary to-primary text-white">
    <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff10_1px,transparent_1px),linear-gradient(to_bottom,#ffffff10_1px,transparent_1px)] bg-[size:24px_24px]" />
    <div className="relative mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.5fr_repeat(3,1fr)]">
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg bg-white/15">
            <img src={ritzyardLogo} alt="RitzYard logo" className="h-7 w-7 object-contain" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-lg font-semibold tracking-tight notranslate">ritz yard</span>
            <span className="text-[11px] text-white/70 notranslate">Where Value Meets Velocity</span>
          </span>
        </div>
        <p className="max-w-xs text-sm text-white/80">
          List your stock, answer buyers, and keep your numbers right in one place.
        </p>
      </div>

      {footerLinks.map(column => (
        <div key={column.heading}>
          <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <span className="h-5 w-1 rounded-full bg-white/70" />
            {column.heading}
          </h4>
          <ul className="space-y-2 text-sm text-white/80">
            {column.items.map(item => (
              <li key={item.to}>
                <Link to={item.to} className="inline-block transition-all hover:translate-x-0.5 hover:text-white">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>

    <div className="relative border-t border-white/15">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-white/75 sm:px-6">
        <p>© {new Date().getFullYear()} RitzYard. Mumbai, Maharashtra, India.</p>
        <div className="flex flex-wrap items-center gap-4">
          <a href="mailto:support@ritzyard.com" className="flex items-center gap-1.5 transition-colors hover:text-white">
            <Mail className="h-3.5 w-3.5" /> support@ritzyard.com
          </a>
          <a href="tel:+919559262525" className="flex items-center gap-1.5 transition-colors hover:text-white">
            <Phone className="h-3.5 w-3.5" /> +91 95592 62525
          </a>
          <a href="https://ritzyard.com/" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">
            Buyer Portal
          </a>
        </div>
      </div>
    </div>
  </footer>
);

interface SupplierShellProps {
  children: ReactNode;
}

/** Navbar, page body and footer for the signed-in supplier pages. */
const SupplierShell = ({ children }: SupplierShellProps) => (
  <div className="flex min-h-screen flex-col bg-[#f3f0ec] text-foreground dark:bg-[#1b1310]">
    <SupplierNavBar />
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    <SupplierFooter />
  </div>
);

export { SupplierNavBar, SupplierFooter };
export default SupplierShell;
