import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Store, Building2, User, Mail, Phone, MapPin, FileText, Check, Eye, EyeOff, Trash2,
  ArrowLeft, ArrowRight, Lock, Upload, Image as ImageIcon, ChevronLeft, Loader2,
  ShieldCheck, Sparkles, Clock, CheckCircle2,
} from 'lucide-react';
import ritzyardLogo from "@/assets/RITZYARD3.svg";
import { Button } from '@/pages/components/ui/button';
import { Input } from '@/pages/components/ui/input';
import { Textarea } from '@/pages/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/pages/components/ui/select';
import SEOHead from '@/components/SEOHead';
import { recordAcceptedApplication } from '@/lib/leadEvents';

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

const waitForApiReady = async (): Promise<boolean> => {
  const deadline = Date.now() + 60000;
  while (true) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return false;
    try {
      const response = await fetch(`${API_URL}/health`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(Math.min(10000, remaining)),
      });
      if (response.ok) {
        const health = await response.json();
        // Older servers report liveness only; accept them during rollout.
        if (health?.success === true && health.ready !== false) return true;
      }
    } catch {
      // Only the readiness probe is safe to repeat on a network failure.
    }
    await new Promise(resolve => setTimeout(resolve, Math.max(0, Math.min(2000, deadline - Date.now()))));
  }
};

const inputClass = "h-11 rounded-xl border-gray-200 bg-white focus:border-primary focus:ring-primary/20";

const FieldLabel = ({ icon: Icon, htmlFor, children }: { icon?: any; htmlFor?: string; children: React.ReactNode }) => (
  <label htmlFor={htmlFor} className="text-xs font-semibold text-gray-700 mb-1.5 flex items-center gap-1.5">
    {Icon && <Icon className="w-3.5 h-3.5 text-primary" />} {children}
  </label>
);

const SupplierOnboarding = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    if (step === 2) {
      void fetch(`${API_URL}/health`, { cache: 'no-store', signal: AbortSignal.timeout(15000) }).catch(() => undefined);
    }
  }, [step]);

  const [formData, setFormData] = useState({
    companyName: '',
    email: '',
    phone: '',
    contactPerson: '',
    businessType: 'business',
    password: '',
    confirmPassword: '',
    address: {
      street: '',
      city: '',
      state: '',
      pincode: '',
      country: 'India',
    },
    businessDescription: '',
    productsOffered: '',
    yearsInBusiness: '',
  });

  const [files, setFiles] = useState<{ [key: string]: File | null }>({
    logo: null,
    pan: null,
    aadhaar: null,
    bankProof: null,
    gst: null,
  });

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleAddressChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      address: { ...prev.address, [name]: value },
    }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, fieldName: string) => {
    if (e.target.files && e.target.files[0]) {
      setFiles(prev => ({ ...prev, [fieldName]: e.target.files![0] }));
    }
  };

  const handleSubmit = async () => {
    if (loading) return;
    console.log('🎯 Starting submission validation...');
    setLoading(true);
    
    // Validation before submission
    if (!formData.companyName || !formData.email || !formData.phone || !formData.contactPerson) {
      console.error('❌ Step 1 validation failed:', {
        companyName: !!formData.companyName,
        email: !!formData.email,
        phone: !!formData.phone,
        contactPerson: !!formData.contactPerson
      });
      
      const missingFields = [];
      if (!formData.companyName) missingFields.push('Company Name');
      if (!formData.email) missingFields.push('Email');
      if (!formData.phone) missingFields.push('Phone');
      if (!formData.contactPerson) missingFields.push('Contact Person');
      
      toast({
        title: 'Step 1 incomplete',
        description: `Please go back to Step 1 and fill: ${missingFields.join(', ')}`,
        variant: 'destructive',
        duration: 6000,
      });
      setLoading(false);
      setStep(1);
      return;
    }

    // Validate password
    if (!formData.password || !formData.confirmPassword) {
      console.error('❌ Password validation failed:', {
        password: !!formData.password,
        confirmPassword: !!formData.confirmPassword
      });
      
      const issue = !formData.password && !formData.confirmPassword 
        ? 'both Password and Confirm Password'
        : !formData.password 
        ? 'Password'
        : 'Confirm Password';
      
      toast({
        title: 'Password required',
        description: `Please go back to Step 1 and enter ${issue}`,
        variant: 'destructive',
        duration: 6000,
      });
      setLoading(false);
      setStep(1);
      return;
    }

    if (formData.password.length < 6) {
      console.error('❌ Password too short:', formData.password.length);
      toast({
        title: 'Password too short',
        description: `Password must be at least 6 characters (current: ${formData.password.length})`,
        variant: 'destructive',
        duration: 6000,
      });
      setLoading(false);
      setStep(1);
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      console.error('❌ Passwords do not match');
      toast({
        title: 'Passwords don\'t match',
        description: 'Please go back to Step 1 and ensure both password fields match',
        variant: 'destructive',
        duration: 6000,
      });
      setLoading(false);
      setStep(1);
      return;
    }

    if (!formData.businessDescription || !formData.productsOffered || !formData.yearsInBusiness) {
      console.error('❌ Step 2 validation failed:', {
        businessDescription: !!formData.businessDescription,
        productsOffered: !!formData.productsOffered,
        yearsInBusiness: !!formData.yearsInBusiness
      });
      
      // Build specific error message
      const missingFields = [];
      if (!formData.businessDescription) missingFields.push('Business Description');
      if (!formData.productsOffered) missingFields.push('Products/Services Offered');
      if (!formData.yearsInBusiness) missingFields.push('Years in Business');
      
      toast({
        title: 'Step 2 incomplete',
        description: `Please go back to Step 2 and fill: ${missingFields.join(', ')}`,
        variant: 'destructive',
        duration: 6000,
      });
      setLoading(false);
      setStep(2);
      return;
    }

    if (!files.pan) {
      console.error('❌ Step 3 validation failed: PAN Card missing');
      toast({
        title: 'Document required',
        description: 'Please upload your PAN Card (Required)',
        variant: 'destructive',
        duration: 6000,
      });
      setLoading(false);
      return;
    }

    if (!files.bankProof) {
      console.error('❌ Step 3 validation failed: Bank Proof missing');
      toast({
        title: 'Document required',
        description: 'Please upload your Bank Proof (Required)',
        variant: 'destructive',
        duration: 6000,
      });
      setLoading(false);
      return;
    }

    console.log('✅ All validations passed! Proceeding with submission...');

    try {
      const submitData = new FormData();

      // Append form fields
      submitData.append('companyName', formData.companyName);
      submitData.append('email', formData.email);
      submitData.append('phone', formData.phone);
      submitData.append('contactPerson', formData.contactPerson);
      submitData.append('businessType', formData.businessType);
      submitData.append('password', formData.password);
      submitData.append('address', JSON.stringify(formData.address));
      submitData.append('businessDescription', formData.businessDescription);
      // Parse products offered as array, then stringify it (backend will parse once)
      const productsArray = formData.productsOffered.split(',').map(p => p.trim()).filter(p => p.length > 0);
      submitData.append('productsOffered', JSON.stringify(productsArray));
      submitData.append('yearsInBusiness', formData.yearsInBusiness);

      // Append files
      Object.entries(files).forEach(([key, file]) => {
        if (file) {
          submitData.append(key, file);
        }
      });

      toast({ title: 'Checking service availability', duration: 5000 });
      const unavailable = 'The service is temporarily unavailable. Your application was not sent. Please try again shortly.';
      const unconfirmed = 'We could not confirm your application was received. Check your application status before submitting again.';
      if (!(await waitForApiReady())) throw new Error(unavailable);

      // Never automatically resend an upload whose outcome is unknown.
      const response = await fetch(`${API_URL}/supplier/submit`, {
        method: 'POST',
        body: submitData,
        signal: AbortSignal.timeout(90000),
      }).catch(() => null);
      if (!response) throw new Error(unconfirmed);

      const data = await response.json().catch(() => null);
      if (response.status === 503 && data?.code === 'API_NOT_READY') throw new Error(unavailable);
      if (response.status >= 500 || response.status === 408 || typeof data?.success !== 'boolean') {
        throw new Error(unconfirmed);
      }
      if (!response.ok) {
        if (Array.isArray(data.missingFields)) {
          const fieldsList = data.missingFields.map((f: string) => `• ${f}`).join('\n');
          throw new Error(`Missing Required Fields:\n\n${fieldsList}`);
        }
        throw new Error(data.message || 'The application was not accepted. Please review your details.');
      }

      if (data.success === true) {
        recordAcceptedApplication();
        console.log('🎉 SUCCESS! Showing toast and redirecting...');
        console.log('📧 Redirecting to status page with email:', formData.email);
        
        toast({
          title: 'Application submitted',
          description: 'Your application is pending admin review. Redirecting to status page...',
          duration: 3000,
        });
        
        // Redirect to status page with email parameter
        const redirectUrl = `/status?email=${encodeURIComponent(formData.email)}`;
        console.log('🔗 Redirect URL:', redirectUrl);
        
        // Use a shorter delay and ensure redirect happens
        setTimeout(() => {
          console.log('🚀 Executing redirect now...');
          navigate(redirectUrl);
        }, 1000);
      } else {
        throw new Error(data.message || 'Submission failed');
      }
    } catch (error) {
      toast({
        title: 'Application not confirmed',
        description: error instanceof Error ? error.message : 'We could not confirm your application was received.',
        variant: 'destructive',
        duration: 8000,
      });
      setLoading(false); // Only set loading to false on error
    }
  };

  const nextStep = () => setStep(prev => prev + 1);
  const prevStep = () => setStep(prev => prev - 1);

  const steps = [
    { number: 1, title: 'Company Info', icon: Building2 },
    { number: 2, title: 'Business Details', icon: FileText },
    { number: 3, title: 'Documents', icon: ShieldCheck },
  ];

  const DocumentCard = ({
    id, title, badge, badgeClass, fileKey, required,
  }: {
    id: string; title: string; badge: string; badgeClass: string;
    fileKey: 'pan' | 'aadhaar' | 'bankProof' | 'gst'; required?: boolean;
  }) => {
    const file = files[fileKey];
    return (
      <div className={`rounded-xl border p-4 transition-colors ${required ? 'border-primary/25 bg-primary/[0.02]' : 'border-gray-200 bg-white'}`}>
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <label htmlFor={id} className="text-xs font-semibold text-gray-700">
                {title}
              </label>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${badgeClass}`}>{badge}</span>
            </div>
            {!file ? (
              <Input
                id={id}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                onChange={(e) => handleFileChange(e, fileKey)}
                required={required}
                className="h-11 rounded-xl border-gray-200 bg-white cursor-pointer text-[13px] file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary hover:border-primary/40"
              />
            ) : (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-[13px] text-emerald-800 font-medium truncate">{file.name}</span>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => window.open(URL.createObjectURL(file), '_blank')}
                      className="p-1.5 rounded-lg hover:bg-white transition-colors"
                      title="View document"
                    >
                      <Eye className="w-4 h-4 text-gray-600" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiles(prev => ({ ...prev, [fileKey]: null }))}
                      className="p-1.5 rounded-lg hover:bg-white transition-colors"
                      title="Remove document"
                    >
                      <Trash2 className="w-4 h-4 text-red-600" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[hsl(var(--background))]">
      <SEOHead
        title="Construction Material Supplier Registration | RitzYard"
        description="Apply to supply construction materials through RitzYard. Submit company information, business details and supporting documents for review."
        canonicalUrl="https://ritzyardseller.com/onboarding"
      />

      {/* Left panel: brand + steps (desktop) */}
      <aside
        className="relative hidden lg:flex flex-col justify-between p-8 xl:p-10 overflow-hidden text-white lg:w-[460px] xl:w-[520px] shrink-0 lg:sticky lg:top-0 lg:h-screen"
        style={{ background: 'linear-gradient(140deg, #c15738 0%, #a8421f 55%, #5c2d23 100%)' }}
      >
        <div className="absolute -top-20 -right-20 w-80 h-80 rounded-full opacity-20 blur-3xl"
             style={{ background: 'radial-gradient(circle, #f8d3b8 0%, transparent 70%)' }} />
        <div className="absolute -bottom-24 -left-12 w-96 h-96 rounded-full opacity-15 blur-3xl"
             style={{ background: 'radial-gradient(circle, #f8d3b8 0%, transparent 70%)' }} />
        <div className="absolute inset-0 opacity-[0.06]"
             style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '32px 32px' }} />

        <div className="relative z-10">
          {/* Brand */}
          <button type="button" onClick={() => navigate('/')} className="inline-flex items-center gap-3 mb-7 text-left">
            <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur-md border border-white/20 flex items-center justify-center overflow-hidden shadow-lg">
              <img src={ritzyardLogo} alt="RitzYard" className="w-full h-full object-cover" />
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
              Apply in three steps. Once approved, list your products and respond to buyer inquiries.
            </p>
          </div>

          {/* Steps */}
          <div className="mt-7 max-w-md">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70 mb-2.5">Application steps</p>
            <ol className="space-y-2">
              {steps.map((stepItem) => {
                const active = step === stepItem.number;
                const done = step > stepItem.number;
                return (
                  <li
                    key={stepItem.number}
                    className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                      active ? 'bg-white/15 border-white/30' : 'bg-white/[0.06] border-white/10'
                    }`}
                  >
                    <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold ${
                      active || done ? 'bg-white text-[#a8421f]' : 'bg-white/10 border border-white/20 text-white/70'
                    }`}>
                      {done ? <Check className="w-3.5 h-3.5" /> : stepItem.number}
                    </span>
                    <div>
                      <p className={`text-[10px] uppercase tracking-wider ${active || done ? 'text-white/70' : 'text-white/50'}`}>
                        Step {stepItem.number}
                      </p>
                      <p className={`text-sm font-semibold ${active || done ? 'text-white' : 'text-white/70'}`}>
                        {stepItem.title}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className="relative z-10 mt-6 max-w-md">
          <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-3.5">
            <p className="text-[13px] font-semibold text-white">Already a supplier?</p>
            <p className="text-[12px] text-white/80 leading-relaxed mt-1">
              Sign in to manage your products, inquiries and orders.
            </p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-white text-[#8a3418] px-4 py-2 text-[13px] font-semibold hover:bg-white/90 transition-colors"
            >
              Sign in to dashboard
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Form side */}
      <div className="flex-1 flex flex-col min-h-screen">
        {/* Mobile brand bar */}
        <div className="lg:hidden px-5 pt-6 pb-2 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shadow-md overflow-hidden"
                 style={{ background: 'linear-gradient(135deg, #c15738, #a8421f)' }}>
              <img src={ritzyardLogo} alt="RitzYard" className="w-full h-full object-cover" />
            </div>
            <div>
              <p className="text-lg font-semibold leading-none tracking-tight">RitzYard</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">Where Value Meets Velocity</p>
            </div>
          </Link>
          <Link to="/" className="text-xs font-medium text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors">
            <ChevronLeft className="w-3.5 h-3.5" /> Home
          </Link>
        </div>

        <div className="flex-1 px-4 sm:px-6 lg:px-10 py-6 lg:py-10">
          <div className="w-full max-w-xl mx-auto animate-slide-up">
            {/* Header */}
            <div className="text-center mb-6">
              <div className="hidden lg:inline-flex items-center gap-1.5 bg-primary/10 border border-primary/20 rounded-full px-3 py-1 text-[11px] font-semibold text-primary mb-2.5">
                <Store className="w-3.5 h-3.5" /> Supplier Onboarding
              </div>
              <h2 className="text-2xl sm:text-[26px] font-semibold text-gray-900 tracking-tight">
                Create your supplier account
              </h2>
              <p className="text-[13px] text-muted-foreground mt-1.5 leading-relaxed">
                Step {step} of 3 — {steps[step - 1].title}
              </p>
            </div>

            {/* Card */}
            <div className="bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden">
              {/* Progress bar */}
              <div className="h-1 bg-gray-100">
                <div
                  className="h-full bg-primary rounded-r-full transition-all duration-300"
                  style={{ width: `${(step / 3) * 100}%` }}
                />
              </div>

              <div className="p-5 sm:p-6 lg:p-7">
                {/* Step 1: Company Information */}
                {step === 1 && (
                  <div className="space-y-5 animate-fade-in">
                    <div>
                      <FieldLabel icon={Building2} htmlFor="companyName">Company Name *</FieldLabel>
                      <Input
                        id="companyName"
                        name="companyName"
                        value={formData.companyName}
                        onChange={handleInputChange}
                        placeholder="Enter your company name"
                        className={inputClass}
                        required
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <FieldLabel icon={Mail} htmlFor="email">Email *</FieldLabel>
                        <Input
                          id="email"
                          name="email"
                          type="email"
                          value={formData.email}
                          onChange={handleInputChange}
                          placeholder="company@example.com"
                          className={inputClass}
                          required
                          autoComplete="email"
                        />
                      </div>
                      <div>
                        <FieldLabel icon={Phone} htmlFor="phone">Phone *</FieldLabel>
                        <Input
                          id="phone"
                          name="phone"
                          value={formData.phone}
                          onChange={handleInputChange}
                          placeholder="+91 XXXXXXXXXX"
                          className={inputClass}
                          required
                          autoComplete="tel"
                        />
                      </div>
                    </div>

                    <div>
                      <FieldLabel icon={User} htmlFor="contactPerson">Contact Person *</FieldLabel>
                      <Input
                        id="contactPerson"
                        name="contactPerson"
                        value={formData.contactPerson}
                        onChange={handleInputChange}
                        placeholder="Full name of contact person"
                        className={inputClass}
                        required
                      />
                    </div>

                    <div>
                      <FieldLabel icon={Store} htmlFor="businessType">Business Type *</FieldLabel>
                      <Select
                        value={formData.businessType}
                        onValueChange={(value) => setFormData(prev => ({ ...prev, businessType: value }))}
                      >
                        <SelectTrigger
                          id="businessType"
                          className="h-11 rounded-xl border-gray-200 bg-white focus:border-primary focus:ring-primary/20"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="business">Business/Company</SelectItem>
                          <SelectItem value="individual">Individual</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Password Fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <FieldLabel icon={Lock} htmlFor="password">Password *</FieldLabel>
                        <div className="relative">
                          <Input
                            id="password"
                            name="password"
                            type={showPassword ? "text" : "password"}
                            value={formData.password}
                            onChange={handleInputChange}
                            placeholder="Minimum 6 characters"
                            className={`${inputClass} pr-10`}
                            required
                            minLength={6}
                            autoComplete="new-password"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <FieldLabel icon={Lock} htmlFor="confirmPassword">Confirm Password *</FieldLabel>
                        <div className="relative">
                          <Input
                            id="confirmPassword"
                            name="confirmPassword"
                            type={showConfirmPassword ? "text" : "password"}
                            value={formData.confirmPassword}
                            onChange={handleInputChange}
                            placeholder="Re-enter password"
                            className={`${inputClass} pr-10`}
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
                        </div>
                      </div>
                    </div>

                    {/* Company Logo - Optional */}
                    <div>
                      <FieldLabel icon={ImageIcon}>Company Logo (Optional)</FieldLabel>
                      <p className="text-[11px] text-muted-foreground -mt-0.5 mb-2">JPG, PNG or WebP · up to 5MB</p>
                      {!files.logo ? (
                        <div className="relative rounded-xl border border-dashed border-gray-300 bg-gray-50/60 px-4 py-5 hover:border-primary/50 hover:bg-primary/[0.03] transition-colors cursor-pointer group">
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.webp"
                            onChange={(e) => handleFileChange(e, 'logo')}
                            className="absolute inset-0 opacity-0 cursor-pointer"
                          />
                          <div className="flex items-center justify-center gap-3">
                            <span className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                              <Upload className="w-4 h-4" />
                            </span>
                            <div className="text-left">
                              <p className="text-sm font-semibold text-gray-800">Click to upload logo</p>
                              <p className="text-[11px] text-muted-foreground">or drag and drop</p>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="w-12 h-12 rounded-lg bg-white border border-gray-200 flex items-center justify-center shrink-0 overflow-hidden">
                                <img
                                  src={URL.createObjectURL(files.logo)}
                                  alt="Logo preview"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-gray-800 truncate">{files.logo.name}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  {(files.logo.size / 1024 / 1024).toFixed(2)} MB · Ready
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setFiles(prev => ({ ...prev, logo: null }))}
                              className="p-2 rounded-lg hover:bg-red-50 transition-colors shrink-0"
                              title="Remove logo"
                            >
                              <Trash2 className="w-4 h-4 text-red-600" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Address */}
                    <div className="space-y-3">
                      <FieldLabel icon={MapPin}>Address *</FieldLabel>
                      <Input
                        name="street"
                        value={formData.address.street}
                        onChange={handleAddressChange}
                        placeholder="Street address"
                        className={inputClass}
                        required
                      />
                      <div className="grid grid-cols-2 gap-3">
                        <Input
                          name="city"
                          value={formData.address.city}
                          onChange={handleAddressChange}
                          placeholder="City"
                          className={inputClass}
                          required
                        />
                        <Input
                          name="state"
                          value={formData.address.state}
                          onChange={handleAddressChange}
                          placeholder="State"
                          className={inputClass}
                          required
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <Input
                          name="pincode"
                          value={formData.address.pincode}
                          onChange={handleAddressChange}
                          placeholder="Pincode"
                          className={inputClass}
                          required
                        />
                        <Input
                          name="country"
                          value={formData.address.country}
                          onChange={handleAddressChange}
                          placeholder="Country"
                          className={inputClass}
                          required
                        />
                      </div>
                    </div>

                    {/* Terms and Conditions */}
                    <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4">
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          id="terms"
                          checked={termsAccepted}
                          onChange={(e) => setTermsAccepted(e.target.checked)}
                          className="w-4 h-4 mt-0.5 rounded border-gray-300 cursor-pointer accent-[#c15738]"
                          required
                        />
                        <label htmlFor="terms" className="text-[13px] text-gray-600 leading-relaxed cursor-pointer">
                          I agree to the{' '}
                          <a
                            href="/terms-of-service"
                            target="_blank"
                            className="text-primary font-semibold hover:underline"
                          >
                            Terms and Conditions
                          </a>
                          {' '}and{' '}
                          <a
                            href="/privacy-policy"
                            target="_blank"
                            className="text-primary font-semibold hover:underline"
                          >
                            Privacy Policy
                          </a>
                          . I confirm that all information provided is accurate and complete.
                        </label>
                      </div>
                      {!termsAccepted && (
                        <p className="text-[11px] text-muted-foreground mt-2 ml-6">
                          You must accept the terms and conditions to proceed.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Step 2: Business Details */}
                {step === 2 && (
                  <div className="space-y-5 animate-fade-in">
                    <div>
                      <FieldLabel icon={FileText} htmlFor="businessDescription">Business Description *</FieldLabel>
                      <Textarea
                        id="businessDescription"
                        name="businessDescription"
                        value={formData.businessDescription}
                        onChange={handleInputChange}
                        placeholder="Describe your business and what you offer..."
                        rows={5}
                        className="rounded-xl border-gray-200 bg-white focus:border-primary focus:ring-primary/20 resize-none"
                        required
                      />
                    </div>

                    <div>
                      <FieldLabel icon={Sparkles} htmlFor="productsOffered">Products/Services Offered *</FieldLabel>
                      <Textarea
                        id="productsOffered"
                        name="productsOffered"
                        value={formData.productsOffered}
                        onChange={handleInputChange}
                        placeholder="Enter products separated by commas (e.g., Steel, Cement, Wood)"
                        rows={3}
                        className="rounded-xl border-gray-200 bg-white focus:border-primary focus:ring-primary/20 resize-none"
                        required
                      />
                    </div>

                    <div>
                      <FieldLabel icon={Clock} htmlFor="yearsInBusiness">Years in Business *</FieldLabel>
                      <Input
                        id="yearsInBusiness"
                        name="yearsInBusiness"
                        type="number"
                        min="0"
                        value={formData.yearsInBusiness}
                        onChange={handleInputChange}
                        placeholder="0"
                        className={inputClass}
                        required
                      />
                    </div>

                    <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-3">
                      <ShieldCheck className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                      <p className="text-[12px] text-gray-600 leading-snug">
                        <span className="font-semibold text-gray-800">Next step:</span> upload the documents required for verification.
                      </p>
                    </div>
                  </div>
                )}

                {/* Step 3: Document Upload */}
                {step === 3 && (
                  <div className="space-y-4 animate-fade-in">
                    <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-3">
                      <Upload className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                      <p className="text-[12px] text-gray-600 leading-snug">
                        Upload required documents. Accepted formats: PDF, JPG, PNG or DOC, up to 5MB each.
                      </p>
                    </div>

                    <DocumentCard
                      id="pan"
                      title="PAN Card"
                      badge="Required"
                      badgeClass="bg-red-50 text-red-600 border border-red-100"
                      fileKey="pan"
                      required
                    />
                    <DocumentCard
                      id="aadhaar"
                      title="Aadhaar Card"
                      badge="Optional"
                      badgeClass="bg-gray-100 text-gray-600 border border-gray-200"
                      fileKey="aadhaar"
                    />
                    <DocumentCard
                      id="bankProof"
                      title="Bank Proof"
                      badge="Required"
                      badgeClass="bg-red-50 text-red-600 border border-red-100"
                      fileKey="bankProof"
                      required
                    />
                    <DocumentCard
                      id="gst"
                      title="GST/Business License"
                      badge="Recommended"
                      badgeClass="bg-amber-50 text-amber-700 border border-amber-100"
                      fileKey="gst"
                    />

                    <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-3">
                      <Clock className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                      <p className="text-[12px] text-gray-600 leading-snug">
                        <span className="font-semibold text-gray-800">What happens next:</span> our team reviews your application and emails you when there is an update.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Navigation */}
              <div className="px-5 sm:px-6 lg:px-7 pb-6">
                <div className="flex gap-3 border-t border-gray-100 pt-5">
                  {step > 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={prevStep}
                      className="flex-1 h-11 rounded-full border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 hover:text-gray-900"
                    >
                      <ArrowLeft className="w-4 h-4 mr-1.5" />
                      Previous
                    </Button>
                  )}
                  {step < 3 ? (
                    <Button
                      type="button"
                      onClick={nextStep}
                      disabled={step === 1 && !termsAccepted}
                      className="flex-1 h-11 rounded-full text-sm font-semibold text-white shadow-md hover:shadow-lg transition-all group disabled:opacity-50 disabled:cursor-not-allowed"
                      style={{ background: 'linear-gradient(135deg,#c15738,#a8421f)' }}
                    >
                      Continue
                      <ArrowRight className="w-4 h-4 ml-1.5 group-hover:translate-x-0.5 transition-transform" />
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={handleSubmit}
                      disabled={loading || !files.pan}
                      className="flex-1 h-11 rounded-full text-sm font-semibold text-white shadow-md hover:shadow-lg transition-all disabled:opacity-50"
                      style={{ background: 'linear-gradient(135deg,#c15738,#a8421f)' }}
                    >
                      {loading ? (
                        <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Submitting…</>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4 mr-1.5" />
                          Submit application
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Footer links */}
            <div className="text-center mt-6 space-y-3">
              <p className="lg:hidden text-sm text-muted-foreground">
                Already a supplier?{' '}
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="text-primary font-semibold hover:underline"
                >
                  Sign in
                </button>
              </p>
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

export default SupplierOnboarding;
