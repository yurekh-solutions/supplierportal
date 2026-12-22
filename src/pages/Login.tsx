import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Lock, Mail, Eye, EyeOff, Loader2, ArrowRight, ArrowLeft, ShieldCheck, Store,
  MessageSquare, TrendingUp, ChevronLeft, CheckCircle2, Sparkles,
} from 'lucide-react';
import ritzLogo from "@/assets/ritz.png";
import { Button } from '@/pages/components/ui/button';
import { Input } from '@/pages/components/ui/input';
import LanguageSwitcher from './components/LanguageSwitcher';
import { useToast } from '@/hooks/use-toast';
import { waitForApiReady, fetchWithTimeout } from '@/lib/apiUtils';
import SEOHead from '@/components/SEOHead';

// Get API URL - use production URL from env or Render backend
const getApiUrl = () => {
  // Always use the environment variable if available and not localhost
  if (import.meta.env.VITE_API_URL && import.meta.env.VITE_API_URL !== 'http://localhost:5000/api') {
    return import.meta.env.VITE_API_URL;
  }
  // For production deployment (Vercel, custom domain, etc.)
  if (typeof window !== 'undefined' && window.location.hostname !== 'localhost') {
    return 'https://backendmatrix-ritzyard.onrender.com/api';
  }
  // Fallback to localhost for local development
  return 'http://localhost:5000/api';
};

const API_URL = getApiUrl();

const Field = ({
  label, icon: Icon, htmlFor, children,
}: { label: string; icon: any; htmlFor?: string; children: React.ReactNode }) => (
  <div>
    <label htmlFor={htmlFor} className="text-xs font-semibold text-gray-700 mb-1.5 flex items-center gap-1.5">
      <Icon className="w-3.5 h-3.5 text-primary" /> {label}
    </label>
    <div className="relative">{children}</div>
  </div>
);

const MarketingPanel = ({ onApply, onHome }: { onApply: () => void; onHome: () => void }) => {
  const features = [
    { icon: MessageSquare, label: 'Respond to buyer inquiries directly from your dashboard' },
    { icon: Store, label: 'Manage your catalogue, quotes and orders in one place' },
    { icon: ShieldCheck, label: 'Reach verified buyers across India' },
    { icon: TrendingUp, label: 'Track every order from quote to delivery' },
  ];
  return (
    <aside
      className="relative hidden lg:flex flex-col justify-between p-8 xl:p-10 overflow-hidden text-white lg:w-[460px] xl:w-[520px] shrink-0 lg:sticky lg:top-0 lg:h-screen"
      style={{ background: 'linear-gradient(140deg, #c15738 0%, #a8421f 55%, #5c2d23 100%)' }}
    >
      {/* Decorative blobs */}
      <div className="absolute -top-20 -right-20 w-80 h-80 rounded-full opacity-20 blur-3xl"
           style={{ background: 'radial-gradient(circle, #f8d3b8 0%, transparent 70%)' }} />
      <div className="absolute -bottom-24 -left-12 w-96 h-96 rounded-full opacity-15 blur-3xl"
           style={{ background: 'radial-gradient(circle, #f8d3b8 0%, transparent 70%)' }} />
      <div className="absolute inset-0 opacity-[0.06]"
           style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '32px 32px' }} />

      <div className="relative z-10">
        {/* Brand */}
        <button type="button" onClick={onHome} className="inline-flex items-center gap-3 mb-7 text-left">
          <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center overflow-hidden shadow-lg">
            <img src={ritzLogo} alt="RitzYard" className="w-full h-full object-cover" />
          </div>
          <div>
            <p className="text-xl font-semibold leading-none tracking-tight">RitzYard</p>
            <p className="text-[11px] text-white/70 mt-1 tracking-wide font-normal">Where Value Meets Velocity</p>
          </div>
        </button>

        {/* Hero copy */}
        <div className="max-w-md">
          <div className="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur-md border border-white/20 rounded-full px-3 py-1 text-[11px] font-semibold mb-4">
            <Sparkles className="w-3 h-3 text-white" />
            For Suppliers
          </div>
          <h1 className="text-3xl xl:text-4xl font-semibold leading-[1.15] tracking-tight">
            Supply projects.<br />
            <span className="text-white/95">Grow your business.</span>
          </h1>
          <p className="text-white/80 text-sm mt-3 leading-relaxed">
            List your materials, answer buyer inquiries and manage orders from one supplier dashboard built for Indian construction procurement.
          </p>
        </div>

        {/* Features */}
        <ul className="mt-6 space-y-2.5 max-w-md">
          {features.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-2.5">
              <span className="shrink-0 w-6 h-6 rounded-md bg-white/15 border border-white/20 flex items-center justify-center">
                <Icon className="w-3 h-3 text-white" />
              </span>
              <span className="text-[13px] text-white/90 leading-snug">{label}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="relative z-10 mt-6 max-w-md">
        <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-3.5">
          <p className="text-[13px] font-semibold text-white">New to RitzYard?</p>
          <p className="text-[12px] text-white/80 leading-relaxed mt-1">
            Apply in three steps. Our team reviews every application before access is enabled.
          </p>
          <button
            type="button"
            onClick={onApply}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-white text-[#8a3418] px-4 py-2 text-[13px] font-semibold hover:bg-white/90 transition-colors"
          >
            Apply for supplier onboarding
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};

const SupplierLogin = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [showPasswordSetup, setShowPasswordSetup] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Wait for the Render free tier server to finish waking (sleeps after 15 min)
      if (!(await waitForApiReady(API_URL))) {
        throw new Error('The service is temporarily unavailable. Please try again shortly.');
      }

      const response = await fetchWithTimeout(`${API_URL}/auth/supplier/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      }, 90000);

      const data = await response.json();

      if (data.success) {
        localStorage.setItem('supplierToken', data.token);
        localStorage.setItem('supplierUser', JSON.stringify(data.user));
        toast({
          title: 'Success',
          description: 'Logged in successfully',
        });
        navigate('/products');
      } else if (data.message === 'Please set up your password first') {
        // Show password setup form
        setShowPasswordSetup(true);
        toast({
          title: 'Password Setup Required',
          description: 'Please set up your password to continue',
        });
      } else {
        throw new Error(data.message || 'Invalid credentials');
      }
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error?.message && error.message !== 'Failed to fetch'
          ? error.message
          : 'Could not reach the server. Please try again shortly.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordSetup = async (e: React.FormEvent) => {
    e.preventDefault();

    if (newPassword.length < 6) {
      toast({
        title: 'Error',
        description: 'Password must be at least 6 characters long',
        variant: 'destructive',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: 'Error',
        description: 'Passwords do not match',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);

    try {
      if (!(await waitForApiReady(API_URL))) {
        throw new Error('The service is temporarily unavailable. Please try again shortly.');
      }
      const response = await fetchWithTimeout(`${API_URL}/auth/supplier/setup-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: formData.email,
          password: newPassword,
        }),
      }, 90000);

      const data = await response.json();

      if (data.success) {
        localStorage.setItem('supplierToken', data.token);
        localStorage.setItem('supplierUser', JSON.stringify(data.user));
        toast({
          title: 'Success',
          description: 'Password set up successfully!',
        });
        navigate('/products');
      } else {
        throw new Error(data.message);
      }
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to set up password',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[hsl(var(--background))]">
      <SEOHead
        noindex
        title="Supplier Login | ritzyard Supplier Portal"
        description="Log in to your ritzyard supplier account to manage products, respond to buyer inquiries, track orders and grow your construction material business across India."
        keywords="ritzyard supplier login, supplier portal login, seller dashboard, construction material supplier India"
        canonicalUrl="https://ritzyardseller.com/login"
      />

      {/* Marketing panel (desktop) */}
      <MarketingPanel onApply={() => navigate('/onboarding')} onHome={() => navigate('/')} />

      {/* Language Switcher */}
      <div className="absolute top-5 right-5 lg:top-6 lg:right-6 z-30">
        <LanguageSwitcher />
      </div>

      {/* Form side */}
      <div className="flex-1 flex flex-col min-h-screen">
        {/* Mobile brand bar */}
        <div className="lg:hidden px-5 pt-6 pb-2">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shadow-md overflow-hidden"
                 style={{ background: 'linear-gradient(135deg, #c15738, #a8421f)' }}>
              <img src={ritzLogo} alt="RitzYard" className="w-full h-full object-cover" />
            </div>
            <div>
              <p className="text-lg font-semibold leading-none tracking-tight">RitzYard</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">Where Value Meets Velocity</p>
            </div>
          </Link>
        </div>

        <div className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-10 py-6 lg:py-8">
          <div className="w-full max-w-md animate-slide-up">
            {/* Header */}
            <div className="text-center mb-6">
              <div className="hidden lg:inline-flex items-center gap-1.5 bg-primary/10 border border-primary/20 rounded-full px-3 py-1 text-[11px] font-semibold text-primary mb-2.5">
                <ShieldCheck className="w-3.5 h-3.5" /> Seller Account
              </div>
              <h2 className="text-2xl sm:text-[26px] font-semibold text-gray-900 tracking-tight">
                {showPasswordSetup ? 'Set your password' : 'Welcome back'}
              </h2>
              <p className="text-[13px] text-muted-foreground mt-1.5 leading-relaxed">
                {showPasswordSetup
                  ? 'Your application was approved — create a password to continue'
                  : 'Sign in to manage your products, inquiries and orders'}
              </p>
            </div>

            {/* Card */}
            <div className="bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden">
              <div className="p-5 sm:p-6">
                {!showPasswordSetup ? (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <Field label="Email Address" icon={Mail} htmlFor="email">
                      <Input
                        id="email"
                        type="email"
                        placeholder="your.email@example.com"
                        value={formData.email}
                        onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                        className="h-11 rounded-xl border-gray-200 focus:border-primary focus:ring-primary/20"
                        required
                        autoComplete="email"
                      />
                    </Field>

                    <Field label="Password" icon={Lock} htmlFor="password">
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        placeholder="Enter your password"
                        value={formData.password}
                        onChange={(e) => setFormData(prev => ({ ...prev, password: e.target.value }))}
                        className="h-11 rounded-xl pr-10 border-gray-200 focus:border-primary focus:ring-primary/20"
                        required
                        autoComplete="current-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </Field>

                    <div className="flex justify-end text-xs">
                      <button
                        type="button"
                        onClick={() => navigate('/forgot-password')}
                        className="text-primary font-semibold hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>

                    <Button
                      type="submit"
                      disabled={loading}
                      className="w-full h-11 rounded-full text-sm font-semibold text-white shadow-md hover:shadow-lg transition-all group"
                      style={{ background: 'linear-gradient(135deg,#c15738,#a8421f)' }}
                    >
                      {loading ? (
                        <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Signing in…</>
                      ) : (
                        <>
                          Sign in
                          <ArrowRight className="w-4 h-4 ml-1.5 group-hover:translate-x-0.5 transition-transform" />
                        </>
                      )}
                    </Button>

                    <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-3">
                      <ShieldCheck className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                      <p className="text-[12px] text-gray-600 leading-snug">
                        Access is enabled once your supplier application is approved by our team.
                      </p>
                    </div>

                    <p className="text-center text-sm text-muted-foreground pt-1">
                      New supplier?{' '}
                      <button
                        type="button"
                        onClick={() => navigate('/onboarding')}
                        className="text-primary font-semibold hover:underline"
                      >
                        Apply for onboarding
                      </button>
                    </p>
                  </form>
                ) : (
                  <form onSubmit={handlePasswordSetup} className="space-y-4">
                    <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                      <span className="text-sm text-emerald-800 leading-snug">
                        Your application was approved. Set a password to access your dashboard.
                      </span>
                    </div>

                    <Field label="New Password" icon={Lock} htmlFor="new-password">
                      <Input
                        id="new-password"
                        type={showNewPassword ? "text" : "password"}
                        placeholder="Enter new password (min 6 characters)"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="h-11 rounded-xl pr-10 border-gray-200 focus:border-primary focus:ring-primary/20"
                        required
                        minLength={6}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                        aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </Field>

                    <Field label="Confirm Password" icon={Lock} htmlFor="confirm-password">
                      <Input
                        id="confirm-password"
                        type={showConfirmPassword ? "text" : "password"}
                        placeholder="Re-enter password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="h-11 rounded-xl pr-10 border-gray-200 focus:border-primary focus:ring-primary/20"
                        required
                        minLength={6}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                        aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </Field>

                    <Button
                      type="submit"
                      disabled={loading}
                      className="w-full h-11 rounded-full text-sm font-semibold text-white shadow-md hover:shadow-lg transition-all group"
                      style={{ background: 'linear-gradient(135deg,#c15738,#a8421f)' }}
                    >
                      {loading ? (
                        <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Setting up…</>
                      ) : (
                        <>
                          Set password &amp; sign in
                          <ArrowRight className="w-4 h-4 ml-1.5 group-hover:translate-x-0.5 transition-transform" />
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowPasswordSetup(false)}
                      className="w-full h-11 rounded-full border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 hover:text-gray-900"
                    >
                      <ArrowLeft className="w-4 h-4 mr-1.5" />
                      Back to sign in
                    </Button>
                  </form>
                )}
              </div>
            </div>

            {/* Footer link */}
            <div className="text-center mt-6">
              <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
                <ChevronLeft className="w-3.5 h-3.5" /> Back to Home
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SupplierLogin;
