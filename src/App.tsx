import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Routes, Route, useLocation } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from './i18n/config';
import { Toaster } from '@/pages/components/ui/toaster';
import { Toaster as Sonner } from '@/pages/components/ui/sonner';
import { TooltipProvider } from '@/pages/components/ui/tooltip';
import GoogleTranslateWidget from './pages/components/GoogleTranslateWidget';
import FirstVisitLanguageModal from './pages/components/FirstVisitLanguageModal';
import { TranslationPopup } from './pages/components/TranslationPopup';
import { applyTranslation } from './lib/translationUtils';
import ScrollToTop from './components/ScrollToTop';
import WhatsAppContact from './components/WhatsAppContact';
// Supplier Pages
import LandingPage from './pages/LandingPage';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Onboarding from './pages/Onboarding';
import Dashboard from './pages/Dashboard';
import ProductDashboard from './pages/ProductDashboard';
import ProductInquiries from './pages/ProductInquiries';
import AddProduct from './pages/AddProduct';
import Marketplace from './pages/Marketplace';
import BuyerChat from './pages/BuyerChat';
import AIBusinessIntelligence from './pages/AIBusinessIntelligence';
import MiloAI from './pages/MiloAI';
import TestPage from './pages/TestPage';
import Profile from './pages/Profile';
import SupplierStatus from './pages/SupplierStatus';
import Orders from './pages/Orders';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfService from './pages/TermsOfService';
// Automation Suite Pages
import AutoReplyPage from './pages/AutoReplyPage';
import BulkListingPage from './pages/BulkListingPage';
import LeadScoringPage from './pages/LeadScoringPage';
import OrderAutomationPage from './pages/OrderAutomationPage';
import SmartInventoryPage from './pages/SmartInventoryPage';
import PriceOptimizerPage from './pages/PriceOptimizerPage';
import AnalyticsHubPage from './pages/AnalyticsHubPage';
import SEOHead from './components/SEOHead';
import SupplierOpportunity, { supplierOpportunities } from './pages/SupplierOpportunity';
import { isPrerender } from './lib/leadEvents';

function PrivateRouteSEO() {
  const { pathname } = useLocation();
  return /^\/(?:chat\/[^/]+|forgot-password|reset-password|status|dashboard|products(?:\/inquiries|\/add)?|orders|profile|intelligence|test|automation\/[^/]+)\/?$/i.test(pathname)
    ? <SEOHead title="Supplier account | RitzYard" noindex /> : null;
}

function NotFound() {
  return <main className="mx-auto max-w-3xl px-6 py-24">
    <SEOHead title="Page not found | RitzYard Supplier Portal" noindex />
    <h1 className="text-4xl font-bold">Page not found</h1>
    <p className="mt-4"><Link to="/" className="underline">Return to the supplier portal</Link></p>
  </main>;
}

function App() {
  const [isTranslating, setIsTranslating] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState('English');

  const handleLanguageSelect = (langCode: string) => {
    // Show translation popup
    setIsTranslating(true);
    setSelectedLanguage(langCode === 'hi' ? 'Hindi' : 'English');
    
    // Apply translation with delay
    setTimeout(() => {
      applyTranslation(langCode, true);
      setIsTranslating(false);
    }, 2000);
  };
  return (
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        
        {/* Google Translate Widget - Hidden Implementation */}
        {!isPrerender && <GoogleTranslateWidget />}
        
        {/* First Visit Language Selection Modal */}
        {!isPrerender && <FirstVisitLanguageModal onLanguageSelect={handleLanguageSelect} />}
        
        {/* Translation Progress Popup */}
        <TranslationPopup 
          isOpen={isTranslating} 
          isTranslating={isTranslating} 
          language={selectedLanguage} 
        />
        
        {/* WhatsApp Contact Button */}
        <WhatsAppContact />
        
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          {/* ✅ Correct placement for ScrollToTop - Inside BrowserRouter */}
          <ScrollToTop />
          <PrivateRouteSEO />
          
          <Routes>
            <Route path="/" element={<LandingPage />} />
            {supplierOpportunities.map((opportunity) => <Route key={opportunity.path} path={opportunity.path} element={<SupplierOpportunity opportunity={opportunity} />} />)}
            <Route path="/marketplace" element={<Marketplace />} />
            <Route path="/chat/:inquiryId" element={<BuyerChat />} />
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/status" element={<SupplierStatus />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/products" element={<ProductDashboard />} />
            <Route path="/products/inquiries" element={<ProductInquiries />} />
            <Route path="/products/add" element={<AddProduct />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/intelligence" element={<AIBusinessIntelligence />} />
            <Route path="/milo" element={<MiloAI />} />
            <Route path="/test" element={<TestPage />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/terms-of-service" element={<TermsOfService />} />
            {/* Automation Suite Pages */}
            <Route path="/automation/auto-reply" element={<AutoReplyPage />} />
            <Route path="/automation/lead-scoring" element={<LeadScoringPage />} />
            <Route path="/automation/order-automation" element={<OrderAutomationPage />} />
            <Route path="/automation/smart-inventory" element={<SmartInventoryPage />} />
            <Route path="/automation/bulk-upload" element={<BulkListingPage />} />
            <Route path="/automation/price-optimizer" element={<PriceOptimizerPage />} />
            <Route path="/automation/analytics-hub" element={<AnalyticsHubPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </I18nextProvider>
  );
}

export default App;
