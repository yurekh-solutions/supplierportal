import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Plus, Edit, Trash2, Eye, Package, TrendingUp, LogOut, MessageSquare, CheckCircle, Settings, CreditCard, X, Search, BarChart3, PieChart, DollarSign, AlertCircle, Clock, ShoppingBag, TrendingDown, Activity, Target, Star, LayoutDashboard, User, FileSpreadsheet, Boxes, UploadCloud, ArrowRight } from 'lucide-react';
import { products as predefinedProducts } from '../data';
import { Button } from '@/pages/components/ui/button';
import { Input } from '@/pages/components/ui/input';
import { Label } from '@/pages/components/ui/label';
import { Textarea } from '@/pages/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/pages/components/ui/card';
import { Badge } from '@/pages/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/pages/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/pages/components/ui/select';
import SupplierShell from './components/SupplierShell';
import ProductDetailModal from '@/components/ProductDetailModal';
import LogoutModal from '@/components/LogoutModal';
import { useToast } from '@/hooks/use-toast';
import { getFixedImageUrl, handleImageErrorWithFallback, handleImageErrorWithRetry } from '@/lib/imageUtils';
import { ensureApiReady } from '@/lib/apiUtils';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Category interface
interface Category {
  _id: string;
  name: string;
  slug: string;
  icon?: string;
  subcategories: Subcategory[];
}

interface Subcategory {
  _id?: string;
  name: string;
  slug: string;
  isActive: boolean;
}

// Category options (will be loaded from API)
const INITIAL_CATEGORIES = [
  { value: 'mild-steel', label: 'Mild Steel', icon: '🔩' },
  { value: 'stainless-steel', label: 'Stainless Steel', icon: '⚙️' },
  { value: 'construction', label: 'Construction Materials', icon: '🏗️' },
  { value: 'electrical', label: 'Electrical Materials', icon: '⚡' },
];

// Suppliers upload a sheet without photos, and a grid of empty boxes makes the catalogue
// look broken. The site already ships a photo for the goods we sell, so an unphotographed
// listing borrows the closest match and is clearly labelled as a reference image.
const splitWords = (value: string) => value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  // "MS Angle" and "MS Angles" are the same goods, so both sides are compared singular.
  // Two-letter material codes (ms, ss, gi) are left alone or they collapse into noise.
  .map((word) => (word.length > 2 && word.endsWith('s') ? word.slice(0, -1) : word));
// "block" is deliberately absent: a block board is a wood panel, and matching it to a
// concrete block photo would show the supplier something plainly wrong.
const LOOKUP_WORDS = new Set(['tmt', 'ms', 'ss', 'gi', 'gp', 'pipe', 'tube', 'sheet', 'plate', 'angle', 'flat', 'bar', 'round', 'square', 'wire', 'mesh', 'coil', 'plywood', 'door', 'cement', 'sand', 'brick', 'grating', 'rod', 'bucket', 'fitting']);
const CATALOGUE_IMAGES = predefinedProducts
  .filter((item) => typeof item.image === 'string' && item.image.trim().length > 0)
  .map((item) => ({ words: new Set(splitWords(`${item.name} ${item.category}`)), category: item.category, image: item.image as string }));

const findReferenceImage = (name: string, category: string) => {
  const wanted = splitWords(name).filter((word) => LOOKUP_WORDS.has(word));
  if (!wanted.length) return '';
  let best = '';
  let bestScore = 0;
  CATALOGUE_IMAGES.forEach((entry) => {
    const hits = wanted.filter((word) => entry.words.has(word)).length;
    if (!hits) return;
    const score = hits + (entry.category === category ? 0.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = entry.image;
    }
  });
  return best;
};

interface Product {
  _id: string;
  name: string;
  category: string;
  description: string;
  price?: {
    amount?: number;
    currency?: string;
    unit?: string;
  };
  stock?: {
    available?: boolean;
    quantity?: number;
    minimumOrder?: number;
  };
  status: string;
  createdAt?: string;
  image?: string;
}

const SupplierProductDashboard = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [showProductDialog, setShowProductDialog] = useState(false);
  const [showSuccessPopup, setShowSuccessPopup] = useState(false);
  const [availableSubcategories, setAvailableSubcategories] = useState<Subcategory[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  // The dashboard is three panels, not one long scroll.
  const [dashboardTab, setDashboardTab] = useState<'overview' | 'products' | 'leads'>('overview');
  const [aiSuggestions, setAiSuggestions] = useState<any>(null);
  const [loadingAI, setLoadingAI] = useState(false);

  const [productForm, setProductForm] = useState({
    name: '',
    category: '',
    subcategory: '',
    customCategory: '',
    customSubcategory: '',
    description: '',
    imageFile: null as File | null,
    imagePreview: '',
    features: [] as string[],
    applications: [] as string[],
    specifications: {} as any,
  });

  const [showCustomCategory, setShowCustomCategory] = useState(false);
  const [showCustomSubcategory, setShowCustomSubcategory] = useState(false);
  const [showProductSuggestions, setShowProductSuggestions] = useState(false);
  const [productSuggestions, setProductSuggestions] = useState<typeof predefinedProducts>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [showProductDetail, setShowProductDetail] = useState(false);
  const [showAutoReplyChatbox, setShowAutoReplyChatbox] = useState(false);
  const [autoReplyMessages, setAutoReplyMessages] = useState<Array<{id: number, text: string, sender: 'user' | 'bot', timestamp: Date}>>([]);
  const [autoReplyInput, setAutoReplyInput] = useState('');
  const [autoReplyStep, setAutoReplyStep] = useState<'menu' | 'select-type' | 'write-response' | 'confirm' | 'ai-suggestion' | 'view-saved'>('menu');
  const [autoReplyConfig, setAutoReplyConfig] = useState({messageType: '', response: '', triggerKeywords: '', useAI: false});
  const [autoReplyLoading, setAutoReplyLoading] = useState(false);
  const [savedAutoReplies, setSavedAutoReplies] = useState<any[]>([]);
  const chatInputRef = useRef<HTMLInputElement>(null);

  // Lead Scoring Chatbox
  const [showLeadScoringChatbox, setShowLeadScoringChatbox] = useState(false);
  const [leadScoringMessages, setLeadScoringMessages] = useState<Array<{id: number, text: string, sender: 'user' | 'bot', timestamp: Date}>>([]);
  const [leadScoringInput, setLeadScoringInput] = useState('');
  
  // Order Automation Chatbox
  const [showOrderAutomationChatbox, setShowOrderAutomationChatbox] = useState(false);
  const [orderAutomationMessages, setOrderAutomationMessages] = useState<Array<{id: number, text: string, sender: 'user' | 'bot', timestamp: Date}>>([]);
  const [orderAutomationInput, setOrderAutomationInput] = useState('');
  
  // Smart Inventory Chatbox
  const [showSmartInventoryChatbox, setShowSmartInventoryChatbox] = useState(false);
  const [smartInventoryMessages, setSmartInventoryMessages] = useState<Array<{id: number, text: string, sender: 'user' | 'bot', timestamp: Date}>>([]);
  const [smartInventoryInput, setSmartInventoryInput] = useState('');
  
  // Price Optimizer Chatbox
  const [showPriceOptimizerChatbox, setShowPriceOptimizerChatbox] = useState(false);
  const [priceOptimizerMessages, setPriceOptimizerMessages] = useState<Array<{id: number, text: string, sender: 'user' | 'bot', timestamp: Date}>>([]);
  const [priceOptimizerInput, setPriceOptimizerInput] = useState('');
  
  // Analytics Hub Chatbox
  const [showAnalyticsHubChatbox, setShowAnalyticsHubChatbox] = useState(false);
  const [analyticsHubMessages, setAnalyticsHubMessages] = useState<Array<{id: number, text: string, sender: 'user' | 'bot', timestamp: Date}>>([]);
  const [analyticsHubInput, setAnalyticsHubInput] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');

  // ── LIVE LEADS ──
  const [liveLeads, setLiveLeads] = useState<any[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const productInputRef = useRef<HTMLDivElement>(null);

  const token = localStorage.getItem('supplierToken');
  const user = JSON.parse(localStorage.getItem('supplierUser') || '{}');
  
  // Check for 401 Unauthorized and clear invalid tokens
  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }
    
    // Clear mock tokens that start with 'test-supplier-token-'
    if (token.startsWith('test-supplier-token-')) {
      console.warn('Invalid mock token detected, clearing...');
      localStorage.removeItem('supplierToken');
      localStorage.removeItem('supplierUser');
      toast({
        title: 'Session Expired',
        description: 'Please login again with valid credentials',
        variant: 'destructive',
      });
      navigate('/login');
    }
  }, [token, navigate]);

const getRecommendedProducts = () => {
    // Get the selected product
    const selectedProduct = predefinedProducts.find(p => p.name === productForm.name);
    
    if (!selectedProduct) {
      // Return random featured products from all categories for dynamic feel
      const shuffled = [...predefinedProducts].sort(() => Math.random() - 0.5);
      return shuffled.slice(0, 4);
    }
    
    // Get products from different categories (not just same category) for variety
    const otherCategories = predefinedProducts.filter(p => p.category !== selectedProduct.category);
    const sameCategory = predefinedProducts.filter(p => p.category === selectedProduct.category && p.name !== selectedProduct.name);
    
    // Mix products from same category and other categories for dynamic recommendations
    const mixed = [
      ...sameCategory.slice(0, 2),
      ...otherCategories.sort(() => Math.random() - 0.5).slice(0, 2)
    ];
    
    // Shuffle and return up to 4 products
    return mixed.sort(() => Math.random() - 0.5).slice(0, 4);
  };

  // Handle redirecting to add product with auto-filled data including features
  const handleAddProductWithAutofill = (product: typeof predefinedProducts[0]) => {
    navigate('/products/add', {
      state: {
        selectedProduct: {
          id: product.id,
          name: product.name,
          category: product.category,
          description: product.description,
          image: product.image,
          features: product.features || [],
          applications: product.applications || [],
          specifications: product.specifications || {}
        }
      }
    });
  };

  // Fetch live leads (buyer inquiries) for this supplier
  const fetchLiveLeads = async () => {
    if (!token) return;
    try {
      setLeadsLoading(true);
      const res = await fetch(`${API_URL}/supplier/inquiries`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) setLiveLeads((data.inquiries || []).slice(0, 6));
    } catch (e) {
      console.warn('Leads fetch failed', e);
    } finally {
      setLeadsLoading(false);
    }
  };

  // Priority for a lead, from the value and freshness of the inquiry
  const scoreLead = (inq: any): { label: string; color: string; bg: string; dot: string } => {
    const budget = parseFloat(String(inq.budget || '').replace(/[^0-9.]/g, '')) || 0;
    const qty    = parseFloat(String(inq.quantity || '').replace(/[^0-9.]/g, '')) || 0;
    const isNew  = inq.status === 'new' || !inq.status;
    if (budget > 50000 || qty > 500 || isNew)
      return { label: 'High priority', color: '#b91c1c', bg: '#fef2f2', dot: '#ef4444' };
    if (budget > 10000 || qty > 100)
      return { label: 'Medium priority', color: '#92400e', bg: '#fffbeb', dot: '#f59e0b' };
    return   { label: 'Low priority', color: '#1e3a5f', bg: '#eff6ff', dot: '#3b82f6' };
  };

  // Handle tool click and send to API
  const handleToolClick = async (toolName: string, toolType: string, description: string) => {
    try {
      // Send to backend
      const response = await fetch(`${API_URL}/automation/tools/record-click`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          toolName,
          toolType,
          description
        })
      });

      const data = await response.json();
      if (data.success) {
        toast({
          title: toolName,
          description: description,
          duration: 3000
        });
      }
    } catch (error) {
      console.error('Error recording tool click:', error);
      toast({
        title: toolName,
        description: description,
        duration: 3000
      });
    }
  };

  // Handle Auto Reply Manager chatbox with configuration steps
  const handleAutoReplyOpen = () => {
    setShowAutoReplyChatbox(true);
    setAutoReplyStep('menu');
    setAutoReplyMessages([{
      id: 1,
      text: 'Hello! 👋 I\'m your Auto Reply Manager. I can help you set up automatic responses to customer inquiries. What would you like to do?',
      sender: 'bot',
      timestamp: new Date()
    }]);
  };

  const handleAutoReplyClose = () => {
    setShowAutoReplyChatbox(false);
  };

  const addBotMessage = (text: string) => {
    setAutoReplyMessages(prev => [...prev, {
      id: prev.length + 1,
      text,
      sender: 'bot',
      timestamp: new Date()
    }]);
  };

  const handleAutoReplyAction = (action: string) => {
    const userMessage = {
      id: autoReplyMessages.length + 1,
      text: action,
      sender: 'user' as const,
      timestamp: new Date()
    };
    setAutoReplyMessages(prev => [...prev, userMessage]);

    setTimeout(() => {
      if (action === 'Create Auto-Reply') {
        setAutoReplyStep('select-type');
        addBotMessage('Great! What type of inquiry would you like to respond to? Choose one:\n\n1️⃣ General Inquiry\n2️⃣ Price Quote Request\n3️⃣ Product Availability\n4️⃣ Custom Message');
      } else if (action === 'View Saved Replies') {
        fetchAndShowSavedReplies();
      }
    }, 300);
  };

  // Handle 401 Unauthorized responses
  const handleApiError = (error: any, context: string) => {
    const errorMessage = error?.message || '';
    if (errorMessage.includes('401') || errorMessage.includes('Unauthorized')) {
      console.warn(`❌ 401 Unauthorized in ${context} - Session expired`);
      localStorage.removeItem('supplierToken');
      localStorage.removeItem('supplierUser');
      toast({
        title: 'Session Expired',
        description: 'Your session has expired. Please login again.',
        variant: 'destructive',
      });
      navigate('/login');
      return true;
    }
    return false;
  };

  const fetchAndShowSavedReplies = async () => {
    try {
      const response = await fetch(`${API_URL}/automation/auto-replies`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      
      if (response.status === 401) {
        handleApiError({ message: 'Unauthorized' }, 'fetchAndShowSavedReplies');
        return;
      }
      
      if (data.success && data.data && data.data.length > 0) {
        setSavedAutoReplies(data.data);
        setAutoReplyStep('view-saved');
        
        let message = '📋 Your Saved Auto-Replies:\n\n';
        data.data.forEach((reply: any, idx: number) => {
          const emoji = reply.isActive ? '✅' : '❌';
          const typeDisplay = reply.messageType.replace('-', ' ').toUpperCase();
          message += `${idx + 1}. ${emoji} ${typeDisplay}\n   "${reply.responseText.substring(0, 50)}..."\n\n`;
        });
        message += 'Reply "Create New" to add another, or "Back" to go to menu.';
        addBotMessage(message);
      } else {
        addBotMessage('📭 You don\'t have any saved auto-replies yet. Let\'s create your first one! 🚀');
        setTimeout(() => {
          setAutoReplyStep('select-type');
          addBotMessage('What type of inquiry would you like to respond to?\n\n1️⃣ General Inquiry\n2️⃣ Price Quote Request\n3️⃣ Product Availability\n4️⃣ Custom Message');
        }, 600);
      }
    } catch (error: any) {
      console.error('Error fetching saved replies:', error);
      if (handleApiError(error, 'fetchAndShowSavedReplies')) return;
      addBotMessage('❌ Error loading saved replies. Please try again.');
    }
  };

  const handleMessageTypeSelect = (type: string) => {
    const typeMap: Record<string, string> = {
      '1': 'General Inquiry',
      '2': 'Price Quote Request',
      '3': 'Product Availability',
      '4': 'Custom Message'
    };
    const selectedType = typeMap[type] || type;

    const userMessage = {
      id: autoReplyMessages.length + 1,
      text: `I want to set up: ${selectedType}`,
      sender: 'user' as const,
      timestamp: new Date()
    };
    setAutoReplyMessages(prev => [...prev, userMessage]);
    setAutoReplyConfig({...autoReplyConfig, messageType: selectedType});

    setTimeout(() => {
      setAutoReplyStep('ai-suggestion');
      addBotMessage(`Great choice! 🤖 Would you like me to generate an AI-powered response for ${selectedType}, or would you prefer to write it yourself?\n\n1️⃣ Generate with AI\n2️⃣ Write manually`);
    }, 300);
  };

  const generateAIResponse = async (messageType: string) => {
    setAutoReplyLoading(true);
    try {
      const prompts: Record<string, string> = {
        'General Inquiry': 'Generate a professional, friendly auto-reply for a general product inquiry. Keep it concise (50-100 words) and include gratitude and next steps.',
        'Price Quote Request': 'Generate a professional auto-reply for a price quote request. Include thanks, mention custom quote availability, and timeline. Keep it 50-100 words.',
        'Product Availability': 'Generate a professional auto-reply for product availability inquiries. Mention current availability, alternatives if needed, and contact info. Keep it 50-100 words.',
        'Custom Message': 'Generate a professional and friendly auto-reply for customer messages. Be warm and helpful. Keep it 50-100 words.'
      };

      const response = await fetch(`${API_URL}/ai/generate-auto-reply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          messageType,
          prompt: prompts[messageType] || prompts['Custom Message']
        })
      });

      const data = await response.json();
      if (data.success && data.reply) {
        const userMessage = {
          id: autoReplyMessages.length + 1,
          text: `Generate with AI`,
          sender: 'user' as const,
          timestamp: new Date()
        };
        setAutoReplyMessages(prev => [...prev, userMessage]);
        setAutoReplyConfig({...autoReplyConfig, response: data.reply, useAI: true});
        
        setTimeout(() => {
          setAutoReplyStep('confirm');
          addBotMessage(`AI-Generated Response:

"${data.reply}"

Does this look good? Reply YES to save or NO to edit.`);
        }, 300);
      } else {
        addBotMessage('❌ Failed to generate AI response. Please write manually instead.');
        setAutoReplyStep('write-response');
      }
    } catch (error) {
      console.error('Error generating AI response:', error);
      addBotMessage('❌ Error generating response. Please write it manually.');
      setAutoReplyStep('write-response');
    } finally {
      setAutoReplyLoading(false);
    }
  };

  const handleAISuggestionChoice = (choice: string) => {
    if (choice === '1') {
      const userMsg = {
        id: autoReplyMessages.length + 1,
        text: 'Generate with AI',
        sender: 'user' as const,
        timestamp: new Date()
      };
      setAutoReplyMessages(prev => [...prev, userMsg]);
      addBotMessage('⏳ Generating AI response for you...');
      generateAIResponse(autoReplyConfig.messageType);
    } else {
      const userMsg = {
        id: autoReplyMessages.length + 1,
        text: 'Write manually',
        sender: 'user' as const,
        timestamp: new Date()
      };
      setAutoReplyMessages(prev => [...prev, userMsg]);
      setAutoReplyStep('write-response');
      setTimeout(() => {
        addBotMessage(`Perfect! What should the automatic response be for ${autoReplyConfig.messageType}? Please type your message.`);
      }, 300);
    }
  };

  const handleResponseText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!autoReplyInput.trim()) return;

    const userMessage = {
      id: autoReplyMessages.length + 1,
      text: autoReplyInput,
      sender: 'user' as const,
      timestamp: new Date()
    };
    setAutoReplyMessages(prev => [...prev, userMessage]);
    setAutoReplyConfig({...autoReplyConfig, response: autoReplyInput});
    setAutoReplyInput('');

    setTimeout(() => {
      setAutoReplyStep('confirm');
      addBotMessage(`Great! Here's your auto-reply:\n\n"${autoReplyInput}"\n\nDoes this look good? Reply YES to save or NO to edit.`);
    }, 300);
  };

  const handleConfirmReply = (action: string) => {
    const userMessage = {
      id: autoReplyMessages.length + 1,
      text: action,
      sender: 'user' as const,
      timestamp: new Date()
    };
    setAutoReplyMessages(prev => [...prev, userMessage]);

    if (action.toUpperCase() === 'YES') {
      // Save to backend
      const messageTypeMap: Record<string, string> = {
        'General Inquiry': 'general-inquiry',
        'Price Quote Request': 'price-quote',
        'Product Availability': 'product-availability',
        'Custom Message': 'custom'
      };

      const saveAutoReply = async () => {
        try {
          const response = await fetch(`${API_URL}/automation/auto-replies`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
              messageType: messageTypeMap[autoReplyConfig.messageType] || 'custom',
              responseText: autoReplyConfig.response,
              triggerKeywords: []
            })
          });

          const data = await response.json();
          if (data.success) {
            setTimeout(() => {
              addBotMessage('Auto-reply saved. Your response will now be sent automatically when customers inquire about ' + autoReplyConfig.messageType + '.');
              setTimeout(() => {
                addBotMessage('Would you like to set up another auto-reply? Reply YES or NO.');
                setAutoReplyStep('menu');
              }, 600);
            }, 300);
          } else {
            console.error('Auto-reply save failed:', data);
            addBotMessage(`❌ Failed to save auto-reply: ${data.message || 'Unknown error'}`);
          }
        } catch (error) {
          console.error('Error saving auto-reply:', error);
          addBotMessage('❌ Error saving auto-reply. Please try again.');
        }
      };

      saveAutoReply();
    } else {
      setTimeout(() => {
        addBotMessage('No problem! Let\'s try again. What should the response be?');
        setAutoReplyStep('write-response');
      }, 300);
    }
  };

  const handleAutoReplySubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (autoReplyStep === 'menu') {
      handleAutoReplyAction(autoReplyInput);
    } else if (autoReplyStep === 'select-type') {
      handleMessageTypeSelect(autoReplyInput);
    } else if (autoReplyStep === 'ai-suggestion') {
      handleAISuggestionChoice(autoReplyInput);
    } else if (autoReplyStep === 'write-response') {
      handleResponseText(e);
      return;
    } else if (autoReplyStep === 'confirm') {
      handleConfirmReply(autoReplyInput);
    } else if (autoReplyStep === 'view-saved') {
      if (autoReplyInput.toLowerCase() === 'create new') {
        setAutoReplyStep('select-type');
        addBotMessage('What type would you like to create?\n\n1️⃣ General Inquiry\n2️⃣ Price Quote Request\n3️⃣ Product Availability\n4️⃣ Custom Message');
      } else if (autoReplyInput.toLowerCase() === 'back') {
        setAutoReplyStep('menu');
        addBotMessage('Hello! 👋 What would you like to do?');
      }
    }

    setAutoReplyInput('');
  };

  // Lead Scoring Handlers
  const handleLeadScoringOpen = () => {
    setShowLeadScoringChatbox(true);
    setLeadScoringMessages([{
      id: 1,
      text: '🎯 Lead Scoring Assistant ready! This tool analyzes your inquiries and scores them by value potential.\n\nFeatures:\n• AI-powered lead evaluation\n• Priority ranking (Hot → Warm → Cold)\n• Custom scoring criteria\n• Auto-tagging high-value leads',
      sender: 'bot',
      timestamp: new Date()
    }]);
  };

  const handleLeadScoringClose = () => {
    setShowLeadScoringChatbox(false);
  };

  // Order Automation Handlers
  const handleOrderAutomationOpen = async () => {
    setShowOrderAutomationChatbox(true);

    setOrderAutomationMessages([{
      id: 1,
      text: '📦 Order Automation loading...',
      sender: 'bot',
      timestamp: new Date()
    }]);

    try {
      const ordersRes = await fetch(`${API_URL}/automation/orders`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const ordersData = await ordersRes.json();

      let openingText = '';
      if (ordersData.success && ordersData.orders && ordersData.orders.length > 0) {
        const orders = ordersData.orders;
        const pending = orders.filter((o: any) => o.status === 'pending').length;
        const processing = orders.filter((o: any) => o.status === 'processing').length;
        const shipped = orders.filter((o: any) => o.status === 'shipped' || o.status === 'delivered').length;
        const total = orders.length;

        openingText = `📦 Order Automation — Live Orders\n\n📊 Order Overview:\n• Total Orders: ${total}\n• Pending: ${pending}\n• Processing: ${processing}\n• Shipped/Delivered: ${shipped}\n\n🤖 Automation Capabilities:\n• Instant order confirmations\n• Automatic invoice generation\n• Shipment tracking updates\n• Payment reminders\n\n💡 Ask me:\n• "Order status" — detailed breakdown\n• "Setup automation" — configure workflows\n• "Pending orders" — what needs action`;
      } else {
        openingText = `📦 Order Automation System Ready\n\n📊 No orders yet.\n\nStart selling to see order automation in action!\n\n🤖 Automation Features:\n• Instant confirmation emails\n• Auto invoice generation\n• Shipment tracking\n• Payment reminders\n\n💡 Ask me:\n• "Setup automation"\n• "How does it work?"`;
      }

      setOrderAutomationMessages([{
        id: 1,
        text: openingText,
        sender: 'bot',
        timestamp: new Date()
      }]);
    } catch {
      setOrderAutomationMessages([{
        id: 1,
        text: `📦 Order Automation System initialized!\n\n🤖 Capabilities:\n• Instant order confirmation emails\n• Automatic invoice generation\n• Shipment tracking updates\n• Payment reminders\n• Reduces processing time by 60%\n\n💡 Ask me about order status or automation setup.`,
        sender: 'bot',
        timestamp: new Date()
      }]);
    }
  };

  const handleOrderAutomationClose = () => {
    setShowOrderAutomationChatbox(false);
  };

  // Smart Inventory Handlers
  const handleSmartInventoryOpen = async () => {
    setShowSmartInventoryChatbox(true);

    // Build opening message from real products state
    const totalProducts = products.length;
    const active = products.filter(p => p.status === 'active').length;
    const pending = products.filter(p => p.status === 'pending').length;
    const rejected = products.filter(p => p.status === 'rejected').length;
    const uniqueCategories = [...new Set(products.map(p => p.category))];

    let openingText = '';

    if (totalProducts === 0) {
      openingText = '📊 Smart Inventory Tracker activated!\n\nYou have no products listed yet.\n\nStart by adding products and your inventory stats will appear here in real-time.\n\n💡 Ask me:\n• "Stock overview"\n• "Inventory alerts"\n• "Forecast demand"';
    } else {
      openingText = `📊 Smart Inventory — Live Snapshot\n\n📦 Total Products: ${totalProducts}\n✅ Active: ${active}\n⏳ Pending Review: ${pending}${rejected > 0 ? `\n❌ Rejected: ${rejected}` : ''}\n\n🗂️ Categories: ${uniqueCategories.join(', ')}\n\n💡 Ask me:\n• "Stock overview" — see full inventory\n• "Low stock alerts" — find items needing attention\n• "Demand forecast" — plan ahead`;
    }

    setSmartInventoryMessages([{
      id: 1,
      text: openingText,
      sender: 'bot',
      timestamp: new Date()
    }]);

    // Fetch low-stock alerts in background to enrich context
    try {
      const alertsRes = await fetch(`${API_URL}/inventory/alerts`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const alertsData = await alertsRes.json();
      if (alertsData.success && alertsData.data && alertsData.data.length > 0) {
        const alertMsg = `\n⚠️ Low Stock Alert: ${alertsData.data.length} item(s) need attention. Ask me "low stock alerts" for details.`;
        setSmartInventoryMessages(prev => {
          const updated = [...prev];
          updated[0] = { ...updated[0], text: updated[0].text + alertMsg };
          return updated;
        });
      }
    } catch {
      // silent — opening message is already shown
    }
  };

  const handleSmartInventoryClose = () => {
    setShowSmartInventoryChatbox(false);
  };

  // Price Optimizer Handlers
  const handlePriceOptimizerOpen = () => {
    setShowPriceOptimizerChatbox(true);

    const activeProducts = products.filter(p => p.status === 'active');
    const totalProducts = products.length;

    let openingText = '';
    if (totalProducts === 0) {
      openingText = '💰 Price Optimizer activated!\n\nNo products found yet. Add products to start getting pricing recommendations.\n\n💡 Ask me:\n• "Price recommendations"\n• "Market analysis"\n• "Revenue boost tips"';
    } else {
      const productList = activeProducts.slice(0, 4).map(p => `• ${p.name} (${p.category})`).join('\n');
      openingText = `💰 Price Optimizer — ${totalProducts} Products Found\n\nActive Products:\n${productList}${activeProducts.length > 4 ? `\n• ...and ${activeProducts.length - 4} more` : ''}\n\n📈 Dynamic Pricing Engine Ready!\n\n💡 Ask me:\n• "Price recommendations" — optimize your pricing\n• "Market analysis" — competitor insights\n• "Revenue forecast" — growth opportunities`;
    }

    setPriceOptimizerMessages([{
      id: 1,
      text: openingText,
      sender: 'bot',
      timestamp: new Date()
    }]);
  };

  const handlePriceOptimizerClose = () => {
    setShowPriceOptimizerChatbox(false);
  };

  // Analytics Hub Handlers
  const handleAnalyticsHubOpen = async () => {
    setShowAnalyticsHubChatbox(true);

    // Show loading message first
    setAnalyticsHubMessages([{
      id: 1,
      text: '📈 Analytics Hub loading your live data...',
      sender: 'bot',
      timestamp: new Date()
    }]);

    try {
      const [statsRes, perfRes] = await Promise.all([
        fetch(`${API_URL}/automation/analytics/stats`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/automation/analytics/performance`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      const statsData = await statsRes.json();
      const perfData = await perfRes.json();

      const totalProducts = products.length;
      const activeProducts = products.filter(p => p.status === 'active').length;

      let openingText = `📈 Analytics Hub — Live Dashboard\n\n`;

      if (statsData.success && statsData.data) {
        const s = statsData.data;
        openingText += `📊 Automation Stats:\n• Total Leads: ${s.totalLeads || 0}\n• Auto-Replies: ${s.totalAutoReplies || 0}\n• Orders: ${s.totalOrders || 0}\n\n`;
      }

      if (perfData.success && perfData.data) {
        const p = perfData.data;
        openingText += `💰 Performance:\n• Revenue: ₹${(p.totalRevenue || 0).toLocaleString()}\n• Orders This Period: ${p.totalOrders || 0}\n• Avg Order: ₹${(p.avgOrderValue || 0).toLocaleString()}\n\n`;
      }

      openingText += `📦 Your Products:\n• Total Listed: ${totalProducts}\n• Active: ${activeProducts}\n• Categories: ${[...new Set(products.map(p => p.category))].length}\n\n💡 Ask me:\n• "Sales report" — revenue trends\n• "Key insights" — business analysis\n• "Performance" — detailed metrics`;

      setAnalyticsHubMessages([{
        id: 1,
        text: openingText,
        sender: 'bot',
        timestamp: new Date()
      }]);
    } catch {
      // Fallback with product data only
      const openingText = `📈 Analytics Hub Dashboard\n\n📦 Your Products:\n• Total: ${products.length}\n• Active: ${products.filter(p => p.status === 'active').length}\n• Pending: ${products.filter(p => p.status === 'pending').length}\n\n💡 Ask me:\n• "Sales report"\n• "Key insights"\n• "Performance metrics"`;
      setAnalyticsHubMessages([{
        id: 1,
        text: openingText,
        sender: 'bot',
        timestamp: new Date()
      }]);
    }
  };

  const handleAnalyticsHubClose = () => {
    setShowAnalyticsHubChatbox(false);
  };

  // Lead Scoring Submit Handler
  const handleLeadScoringSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadScoringInput.trim()) return;

    const userMessage = {
      id: leadScoringMessages.length + 1,
      text: leadScoringInput,
      sender: 'user' as const,
      timestamp: new Date()
    };
    setLeadScoringMessages(prev => [...prev, userMessage]);
    setLeadScoringInput('');

    try {
      const input = leadScoringInput.toLowerCase();
      let response = '';

      if (input.includes('score') || input.includes('analyze')) {
        // Fetch real leads from backend
        const leadsResponse = await fetch(`${API_URL}/automation/leads`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const leadsData = await leadsResponse.json();
        
        if (leadsData.success && leadsData.leads) {
          const hotLeads = leadsData.leads.filter((l: any) => l.score >= 80).length;
          const warmLeads = leadsData.leads.filter((l: any) => l.score >= 60 && l.score < 80).length;
          const coldLeads = leadsData.leads.filter((l: any) => l.score < 60).length;
          const avgScore = Math.round(leadsData.leads.reduce((sum: number, l: any) => sum + (l.score || 0), 0) / leadsData.leads.length);
          const topLead = leadsData.leads.sort((a: any, b: any) => (b.score || 0) - (a.score || 0))[0];
          
          response = `🎯 Analyzing your leads...

📊 Lead Score Analysis:
• Hot Leads: ${hotLeads} (80+ score)
• Warm Leads: ${warmLeads} (60-79 score)
• Cold Leads: ${coldLeads} (<60 score)
• Average Score: ${avgScore}

🏆 Top Priority: ${topLead?.company || 'Unknown'} (Score: ${topLead?.score || 0})
📧 Contact: ${topLead?.email || 'N/A'}
💼 Potential: ₹${topLead?.potential || 0}`;
        } else {
          response = '📊 No leads found yet. Start collecting inquiries to see scoring analysis!';
        }
      } else if (input.includes('criteria') || input.includes('weight')) {
        response = '⚙️ Your Scoring Criteria:\n• Budget Size: 30%\n• Company Size: 25%\n• Industry Match: 20%\n• Engagement Level: 15%\n• Product Interest: 10%\n\n💡 Tip: Leads are automatically scored. Higher scores = Better conversion potential!';
      } else if (input.includes('hot') || input.includes('best')) {
        const leadsResponse = await fetch(`${API_URL}/automation/leads`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const leadsData = await leadsResponse.json();
        
        if (leadsData.success && leadsData.leads) {
          const hotLeads = leadsData.leads
            .filter((l: any) => l.score >= 80)
            .sort((a: any, b: any) => (b.score || 0) - (a.score || 0))
            .slice(0, 3);
          
          if (hotLeads.length > 0) {
            response = '🔥 Your Hottest Leads:\n\n';
            hotLeads.forEach((lead: any, idx: number) => {
              response += `${idx + 1}. ${lead.company} - Score: ${lead.score}
   📧 ${lead.email}
   💰 ${lead.potential}

`;
            });
            response += '👉 These are your priority contacts!';
          } else {
            response = '❄️ No hot leads yet. Keep nurturing your inquiries!';
          }
        }
      } else {
        response = '✅ I can help you with:\n• Score and analyze your leads\n• Show your hottest prospects\n• Explain scoring criteria\n• Identify high-value leads\n\n📝 Try asking: "Score my leads" or "Show hot leads"';
      }

      const botMessage = {
        id: userMessage.id + 1,
        text: response,
        sender: 'bot' as const,
        timestamp: new Date()
      };
      setLeadScoringMessages(prev => [...prev, botMessage]);
    } catch (error) {
      console.error('Error fetching leads:', error);
      const botMessage = {
        id: userMessage.id + 1,
        text: '❌ Error analyzing leads. Please try again.',
        sender: 'bot' as const,
        timestamp: new Date()
      };
      setLeadScoringMessages(prev => [...prev, botMessage]);
    }
  };

  // Order Automation Submit Handler
  const handleOrderAutomationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderAutomationInput.trim()) return;

    const userMessage = {
      id: orderAutomationMessages.length + 1,
      text: orderAutomationInput,
      sender: 'user' as const,
      timestamp: new Date()
    };
    setOrderAutomationMessages(prev => [...prev, userMessage]);
    const inputText = orderAutomationInput;
    setOrderAutomationInput('');

    try {
      const input = inputText.toLowerCase();
      let response = '';

      if (input.includes('status') || input.includes('pending') || input.includes('order')) {
        // Fetch real orders from backend
        const ordersRes = await fetch(`${API_URL}/automation/orders`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const ordersData = await ordersRes.json();

        if (ordersData.success && ordersData.orders && ordersData.orders.length > 0) {
          const orders = ordersData.orders;
          const pending = orders.filter((o: any) => o.status === 'pending').length;
          const processing = orders.filter((o: any) => o.status === 'processing').length;
          const readyToShip = orders.filter((o: any) => o.status === 'ready-to-ship' || o.status === 'ready').length;
          const shipped = orders.filter((o: any) => o.status === 'shipped').length;
          const delivered = orders.filter((o: any) => o.status === 'delivered').length;
          const cancelled = orders.filter((o: any) => o.status === 'cancelled').length;

          // Show recent orders
          const recentOrders = orders.slice(0, 3);
          let recentDetails = '';
          recentOrders.forEach((o: any, idx: number) => {
            recentDetails += `\n${idx + 1}. Order #${o.orderNumber || o._id?.slice(-6) || idx + 1} — ${o.status?.toUpperCase()}\n   ₹${(o.totalAmount || o.amount || 0).toLocaleString()} • ${new Date(o.createdAt || Date.now()).toLocaleDateString()}`;
          });

          response = `📦 Order Status — Live Data\n\n📊 Breakdown:\n• Pending: ${pending}\n• Processing: ${processing}${readyToShip > 0 ? `\n• Ready to Ship: ${readyToShip}` : ''}\n• Shipped: ${shipped}\n• Delivered: ${delivered}${cancelled > 0 ? `\n• Cancelled: ${cancelled}` : ''}\n• Total: ${orders.length}\n\n📋 Recent Orders:${recentDetails}\n\n⏱️ ${pending > 0 ? `${pending} order(s) need your attention!` : 'All orders on track!'}`;
        } else {
          response = `📦 No orders found yet.\n\nYour order management will appear here once you start receiving orders.\n\n💡 Tips to get orders:\n• Keep products active and updated\n• Respond to inquiries promptly\n• Set up Auto-Reply for faster responses`;
        }

      } else if (input.includes('setup') || input.includes('configure') || input.includes('automation')) {
        response = `⚙️ Order Automation Setup\n\n✅ Active Automations:\n• Email Confirmations — Auto-sent on new orders\n• Invoice Generation — Created automatically\n• Shipment Tracking — Updates sent to buyers\n• Payment Reminders — Sent after 3 days\n\n📦 Your Products: ${products.length} listed (${products.filter(p => p.status === 'active').length} active)\n\n💡 All systems are configured and ready to automate your order workflow!`;

      } else if (input.includes('how') || input.includes('work') || input.includes('help')) {
        response = `🤖 How Order Automation Works\n\n1️⃣ Buyer places an order\n2️⃣ Confirmation email sent automatically\n3️⃣ Invoice generated in seconds\n4️⃣ You prepare & ship the order\n5️⃣ Tracking updates sent to buyer\n6️⃣ Payment reminder if overdue\n\n⏱️ Time saved: Up to 60% per order\n📦 Your active products: ${products.filter(p => p.status === 'active').length}`;

      } else {
        response = `📦 Order Automation\n\n📊 Products Ready to Sell: ${products.filter(p => p.status === 'active').length}\n\nAsk me:\n• "Order status" — current order breakdown\n• "Setup automation" — configure workflows\n• "How does it work?" — automation guide\n• "Pending orders" — items needing action`;
      }

      const botMessage = {
        id: userMessage.id + 1,
        text: response,
        sender: 'bot' as const,
        timestamp: new Date()
      };
      setOrderAutomationMessages(prev => [...prev, botMessage]);
    } catch (error) {
      console.error('Order Automation error:', error);
      const botMessage = {
        id: userMessage.id + 1,
        text: '❌ Error fetching order data. Please try again.',
        sender: 'bot' as const,
        timestamp: new Date()
      };
      setOrderAutomationMessages(prev => [...prev, botMessage]);
    }
  };

  // Smart Inventory Submit Handler
  const handleSmartInventorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smartInventoryInput.trim()) return;

    const userMessage = {
      id: smartInventoryMessages.length + 1,
      text: smartInventoryInput,
      sender: 'user' as const,
      timestamp: new Date()
    };
    setSmartInventoryMessages(prev => [...prev, userMessage]);
    const inputText = smartInventoryInput;
    setSmartInventoryInput('');

    try {
      const input = inputText.toLowerCase();
      let response = '';

      const asksForAlerts = /alert|low stock|reorder/.test(input);
      if (!asksForAlerts && (input.includes('stock') || input.includes('overview') || input.includes('inventory'))) {
        // Use real products state for live snapshot
        const totalProducts = products.length;
        const active = products.filter(p => p.status === 'active').length;
        const pending = products.filter(p => p.status === 'pending').length;
        const rejected = products.filter(p => p.status === 'rejected').length;
        const uniqueCategories = [...new Set(products.map(p => p.category))];

        if (totalProducts === 0) {
          response = '📦 No products in your inventory yet.\n\nAdd your first product to start tracking stock levels!';
        } else {
          // Also fetch inventory API for quantity data
          let inventoryDetails = '';
          try {
            const invRes = await fetch(`${API_URL}/inventory`, {
              headers: { Authorization: `Bearer ${token}` }
            });
            const invData = await invRes.json();
            if (invData.success && invData.data && invData.data.length > 0) {
              const lowStock = invData.data.filter((item: any) => item.alerts?.lowStockAlert).length;
              const outOfStock = invData.data.filter((item: any) => item.alerts?.outOfStockAlert).length;
              inventoryDetails = `\n\n📊 Stock Records:\n• Tracked SKUs: ${invData.data.length}\n• Low Stock: ${lowStock}\n• Out of Stock: ${outOfStock}\nSee Smart Inventory for balances by SKU and unit.`;
            } else if (invData.success) {
              inventoryDetails = '\n\nNo stock records yet. Record opening counts in Smart Inventory.';
            }
          } catch { /* use product data only */ }

          response = `📦 Your Inventory Overview\n\n✅ Active Products: ${active}\n⏳ Pending Review: ${pending}${rejected > 0 ? `\n❌ Rejected: ${rejected}` : ''}\n📋 Total Listed: ${totalProducts}\n\n🗂️ Categories (${uniqueCategories.length}): ${uniqueCategories.join(', ')}${inventoryDetails}`;
        }

      } else if (asksForAlerts) {
        // Fetch real low-stock alerts
        const alertsRes = await fetch(`${API_URL}/inventory/alerts`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const alertsData = await alertsRes.json();

        const alertedItems = alertsData.success && alertsData.data ? [...alertsData.data.outOfStock, ...alertsData.data.lowStock] : [];
        if (alertedItems.length > 0) {
          response = `⚠️ Stock Alerts (${alertedItems.length} items)\n\n`;
          alertedItems.slice(0, 6).forEach((item: any, idx: number) => {
            const urgency = item.alerts?.outOfStockAlert ? '🔴 Out of stock' : '🟡 Low stock';
            response += `${idx + 1}. ${item.productId?.name || item.sku}\n   Available: ${item.stock.availableQuantity} ${item.stock.unit} — ${urgency}\n\n`;
          });
          response += '💡 Reorder soon to avoid stockouts!';
        } else {
          // Fallback: check products with pending/rejected status
          const needAttention = products.filter(p => p.status !== 'active');
          if (needAttention.length > 0) {
            response = `🔔 ${needAttention.length} product(s) are not yet active:\n\n`;
            needAttention.slice(0, 5).forEach((p, idx) => {
              response += `${idx + 1}. ${p.name} — Status: ${p.status}\n`;
            });
            response += '\nActivate products to improve availability!';
          } else {
            response = '✅ All Clear! No low stock alerts at the moment.\n\nAll your active products are in good standing.';
          }
        }

      } else if (input.includes('forecast') || input.includes('predict') || input.includes('demand')) {
        // Fetch inventory analytics for real forecast data
        const analyticsRes = await fetch(`${API_URL}/inventory/analytics`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const analyticsData = await analyticsRes.json();

        if (analyticsData.success && analyticsData.data) {
          const d = analyticsData.data;
          response = `🔮 Demand Forecast & Analytics\n\n📈 Total Items Tracked: ${d.totalProducts}\n💰 Total Inventory Value: ₹${d.totalStockValue.toLocaleString()}\n⚠️ Low Stock Items: ${d.lowStockItems}\n📦 Out of Stock: ${d.outOfStockItems}\n\n📊 Your Active Products: ${products.filter(p => p.status === 'active').length}\n🗂️ Categories: ${[...new Set(products.map(p => p.category))].length}\n\n💡 Focus on restocking low-stock items to meet demand!`;
        } else {
          const activeCount = products.filter(p => p.status === 'active').length;
          response = `🔮 Demand Forecast (Based on Your Listings)\n\n📦 Active Products Ready to Sell: ${activeCount}\n⏳ Pending Approval: ${products.filter(p => p.status === 'pending').length}\n\n📈 To improve forecast accuracy:\n• Record opening counts in Smart Inventory\n• Keep products active and updated\n• Monitor inquiry trends\n\n💡 Your ${activeCount} active products are visible to buyers!`;
        }

      } else {
        response = `📦 Smart Inventory — Your Data\n\nYou have ${products.length} product(s) listed.\n✅ Active: ${products.filter(p => p.status === 'active').length}\n⏳ Pending: ${products.filter(p => p.status === 'pending').length}\n\nAsk me:\n• "Stock overview" — full inventory status\n• "Low stock alerts" — items needing attention\n• "Demand forecast" — planning insights`;
      }

      const botMessage = {
        id: userMessage.id + 1,
        text: response,
        sender: 'bot' as const,
        timestamp: new Date()
      };
      setSmartInventoryMessages(prev => [...prev, botMessage]);
    } catch (error) {
      console.error('Smart Inventory error:', error);
      const botMessage = {
        id: userMessage.id + 1,
        text: '❌ Error fetching inventory data. Please try again.',
        sender: 'bot' as const,
        timestamp: new Date()
      };
      setSmartInventoryMessages(prev => [...prev, botMessage]);
    }
  };

  // Price Optimizer Submit Handler
  const handlePriceOptimizerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!priceOptimizerInput.trim()) return;

    const userMessage = {
      id: priceOptimizerMessages.length + 1,
      text: priceOptimizerInput,
      sender: 'user' as const,
      timestamp: new Date()
    };
    setPriceOptimizerMessages(prev => [...prev, userMessage]);
    const inputText = priceOptimizerInput;
    setPriceOptimizerInput('');

    try {
      const input = inputText.toLowerCase();
      let response = '';

      if (input.includes('recommend') || input.includes('suggest') || input.includes('price')) {
        const activeProducts = products.filter(p => p.status === 'active');

        if (activeProducts.length === 0) {
          response = '💰 No active products found.\n\nAdd and get approval for products to receive pricing recommendations!';
        } else {
          // Show real product names with pricing suggestions
          response = `💰 Price Recommendations for Your Products\n\n`;
          activeProducts.slice(0, 5).forEach((p, idx) => {
            const currentPrice = p.price?.amount;
            if (currentPrice && currentPrice > 0) {
              const suggestedIncrease = Math.round(currentPrice * 1.05);
              const currency = p.price?.currency || '₹';
              const unit = p.price?.unit || 'unit';
              response += `${idx + 1}. ${p.name}\n   Current: ${currency}${currentPrice.toLocaleString()}/${unit}\n   Suggested: ${currency}${suggestedIncrease.toLocaleString()}/${unit} (+5%)\n\n`;
            } else {
              response += `${idx + 1}. ${p.name} (${p.category})\n   💡 Add pricing to unlock recommendations\n\n`;
            }
          });
          if (activeProducts.length > 5) {
            response += `...and ${activeProducts.length - 5} more products.\n\n`;
          }
          response += '📈 Tip: Products with pricing data get better optimization insights!';
        }

      } else if (input.includes('market') || input.includes('competitor') || input.includes('analysis')) {
        // Fetch automation stats for market context
        const statsRes = await fetch(`${API_URL}/automation/analytics/stats`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const statsData = await statsRes.json();

        const activeCount = products.filter(p => p.status === 'active').length;
        const categories = [...new Set(products.map(p => p.category))];

        if (statsData.success && statsData.data) {
          const d = statsData.data;
          response = `🔍 Market Analysis\n\n📦 Your Active Listings: ${activeCount}\n🗂️ Categories Covered: ${categories.join(', ')}\n📩 Total Inquiries: ${d.totalLeads || 0}\n✉️ Auto-Replies Sent: ${d.totalAutoReplies || 0}\n📋 Orders Processed: ${d.totalOrders || 0}\n\n💡 Insights:\n• More categories = wider market reach\n• ${activeCount > 5 ? 'Good product variety!' : 'Add more products to increase visibility'}\n• Respond fast to beat competitors`;
        } else {
          response = `🔍 Market Analysis\n\n📦 Your Active Products: ${activeCount}\n🗂️ Categories: ${categories.join(', ')}\n\n💡 Strategy Tips:\n• Keep prices competitive in ${categories[0] || 'your category'}\n• Respond to inquiries within 2 hours\n• Add detailed product specs to win more deals\n• Offer bulk pricing for better conversions`;
        }

      } else if (input.includes('revenue') || input.includes('forecast') || input.includes('growth')) {
        const activeCount = products.filter(p => p.status === 'active').length;
        const pendingCount = products.filter(p => p.status === 'pending').length;

        // Try to get performance analytics
        const perfRes = await fetch(`${API_URL}/automation/analytics/performance`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const perfData = await perfRes.json();

        if (perfData.success && perfData.data) {
          const d = perfData.data;
          response = `📈 Revenue Forecast\n\n🎯 Current Performance:\n• Orders This Period: ${d.totalOrders || 0}\n• Revenue Generated: ₹${(d.totalRevenue || 0).toLocaleString()}\n• Avg Order Value: ₹${(d.avgOrderValue || 0).toLocaleString()}\n\n📦 Listing Health:\n• Active: ${activeCount} products\n• Pending: ${pendingCount} products\n\n💡 To increase revenue:\n• Approve pending products → +${pendingCount * 10}% potential reach\n• Add pricing to all products\n• Respond to all inquiries promptly`;
        } else {
          response = `📈 Revenue Growth Opportunities\n\n📦 Active Products: ${activeCount}\n⏳ Pending (Unlock These!): ${pendingCount}\n\n🎯 Growth Actions:\n1. Get ${pendingCount} pending products approved\n2. Add detailed pricing to all listings\n3. Use Auto-Reply for faster response rates\n4. Respond to leads within 1 hour\n\n💡 Estimated Impact: Each active product = more buyer inquiries!`;
        }

      } else {
        const activeCount = products.filter(p => p.status === 'active').length;
        response = `💎 Price Optimizer — ${products.length} Products\n\nActive & Earning: ${activeCount} products\n\nAsk me:\n• "Price recommendations" — optimize pricing\n• "Market analysis" — competitor insights\n• "Revenue forecast" — growth planning\n• "Suggest pricing" — per-product advice`;
      }

      const botMessage = {
        id: userMessage.id + 1,
        text: response,
        sender: 'bot' as const,
        timestamp: new Date()
      };
      setPriceOptimizerMessages(prev => [...prev, botMessage]);
    } catch (error) {
      console.error('Price Optimizer error:', error);
      const botMessage = {
        id: userMessage.id + 1,
        text: '❌ Error fetching pricing data. Please try again.',
        sender: 'bot' as const,
        timestamp: new Date()
      };
      setPriceOptimizerMessages(prev => [...prev, botMessage]);
    }
  };

  // Analytics Hub Submit Handler
  const handleAnalyticsHubSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!analyticsHubInput.trim()) return;

    const userMessage = {
      id: analyticsHubMessages.length + 1,
      text: analyticsHubInput,
      sender: 'user' as const,
      timestamp: new Date()
    };
    setAnalyticsHubMessages(prev => [...prev, userMessage]);
    const inputText = analyticsHubInput;
    setAnalyticsHubInput('');

    try {
      const input = inputText.toLowerCase();
      let response = '';

      if (input.includes('sales') || input.includes('revenue') || input.includes('report')) {
        // Fetch real performance analytics
        const perfRes = await fetch(`${API_URL}/automation/analytics/performance`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const perfData = await perfRes.json();

        if (perfData.success && perfData.data) {
          const d = perfData.data;
          response = `📈 Sales & Revenue Report\n\n💰 Revenue: ₹${(d.totalRevenue || 0).toLocaleString()}\n📦 Total Orders: ${d.totalOrders || 0}\n🧾 Avg Order Value: ₹${(d.avgOrderValue || 0).toLocaleString()}\n\n📊 Your Products:\n• Active: ${products.filter(p => p.status === 'active').length}\n• Pending: ${products.filter(p => p.status === 'pending').length}\n• Total Listed: ${products.length}\n\n💡 ${(d.totalRevenue || 0) === 0 ? 'Start getting orders to see revenue grow!' : 'Keep growing — great progress!'}`;
        } else {
          const activeCount = products.filter(p => p.status === 'active').length;
          const pendingCount = products.filter(p => p.status === 'pending').length;
          response = `📈 Sales Report\n\n📦 Product Status:\n• Active Products: ${activeCount}\n• Pending Approval: ${pendingCount}\n• Total: ${products.length}\n\n🗂️ Categories: ${[...new Set(products.map(p => p.category))].join(', ')}\n\n💡 Orders and revenue will appear here as you start selling!`;
        }

      } else if (input.includes('trend') || input.includes('insight') || input.includes('key')) {
        const statsRes = await fetch(`${API_URL}/automation/analytics/stats`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const statsData = await statsRes.json();

        const activeCount = products.filter(p => p.status === 'active').length;
        const categories = [...new Set(products.map(p => p.category))];

        if (statsData.success && statsData.data) {
          const s = statsData.data;
          response = `🎯 Key Business Insights\n\n✅ Strengths:\n• Active Products: ${activeCount}\n• Leads Collected: ${s.totalLeads || 0}\n• Auto-Replies Set Up: ${s.totalAutoReplies || 0}\n• Orders Processed: ${s.totalOrders || 0}\n\n📊 Your Reach:\n• Categories: ${categories.join(', ')}\n• Visibility Score: ${activeCount > 5 ? 'High' : activeCount > 2 ? 'Medium' : 'Low — add more products!'}\n\n⚠️ Opportunities:\n• ${products.filter(p => p.status === 'pending').length} products awaiting approval\n• ${s.totalAutoReplies === 0 ? 'Set up Auto-Reply to respond faster' : 'Auto-Reply is active — great!'}\n• ${activeCount < 5 ? 'Add more products to grow reach' : 'Good product variety!'}`;
        } else {
          response = `🎯 Key Insights\n\n✅ Current Status:\n• Active Products: ${activeCount}\n• Categories: ${categories.join(', ')}\n\n⚠️ Action Items:\n• ${products.filter(p => p.status === 'pending').length > 0 ? `${products.filter(p => p.status === 'pending').length} products pending approval` : 'All products approved!'}\n• Set up Auto-Reply for faster responses\n• Use Lead Scoring to prioritize inquiries\n\n📈 Growth Potential: ${activeCount < 5 ? '+' + ((5 - activeCount) * 20) + '% by adding more products' : 'Strong listing volume!'}`;
        }

      } else if (input.includes('performance') || input.includes('metric') || input.includes('stat')) {
        const [statsRes, perfRes] = await Promise.all([
          fetch(`${API_URL}/automation/analytics/stats`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API_URL}/automation/analytics/performance`, { headers: { Authorization: `Bearer ${token}` } })
        ]);
        const statsData = await statsRes.json();
        const perfData = await perfRes.json();

        response = `📊 Full Performance Metrics\n\n`;

        if (statsData.success && statsData.data) {
          const s = statsData.data;
          response += `🤖 Automation:\n• Leads: ${s.totalLeads || 0}\n• Auto-Replies: ${s.totalAutoReplies || 0}\n• Orders: ${s.totalOrders || 0}\n\n`;
        }

        if (perfData.success && perfData.data) {
          const p = perfData.data;
          response += `💰 Revenue:\n• Total: ₹${(p.totalRevenue || 0).toLocaleString()}\n• Orders: ${p.totalOrders || 0}\n• Avg Value: ₹${(p.avgOrderValue || 0).toLocaleString()}\n\n`;
        }

        response += `📦 Products:\n• Active: ${products.filter(p => p.status === 'active').length}\n• Pending: ${products.filter(p => p.status === 'pending').length}\n• Total: ${products.length}\n• Categories: ${[...new Set(products.map(p => p.category))].length}`;

      } else {
        response = `📊 Analytics Hub — Your Business\n\n📦 Products: ${products.length} (${products.filter(p => p.status === 'active').length} active)\n\nAsk me:\n• "Sales report" — revenue & orders\n• "Key insights" — strengths & opportunities\n• "Performance metrics" — full dashboard\n• "Revenue trends" — growth tracking`;
      }

      const botMessage = {
        id: userMessage.id + 1,
        text: response,
        sender: 'bot' as const,
        timestamp: new Date()
      };
      setAnalyticsHubMessages(prev => [...prev, botMessage]);
    } catch (error) {
      console.error('Analytics Hub error:', error);
      const botMessage = {
        id: userMessage.id + 1,
        text: '❌ Error fetching analytics data. Please try again.',
        sender: 'bot' as const,
        timestamp: new Date()
      };
      setAnalyticsHubMessages(prev => [...prev, botMessage]);
    }
  };

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }
    // Wait for the Render free tier instance to wake before the first data load
    const init = async () => {
      await ensureApiReady(API_URL);
      fetchCategories();
      fetchProducts();
      fetchLiveLeads();
    };
    void init();
  }, []);

  useEffect(() => {
    fetchAISuggestions();
  }, [products]);

  const fetchAISuggestions = async () => {
    try {
      setLoadingAI(true);
      const response = await fetch(`${API_URL}/ai/supplier-insights`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (data.success) {
        setAiSuggestions(data);
      }
    } catch (error) {
      console.error('Failed to fetch AI suggestions:', error);
    } finally {
      setLoadingAI(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const response = await fetch(`${API_URL}/categories/public`);
      const data = await response.json();
      if (data.success) {
        setCategories(data.data);
      }
    } catch (error) {
      console.error('Failed to fetch categories');
    }
  };

  const handleProductNameChange = (value: string) => {
    setProductForm({ ...productForm, name: value });
    
    if (value.trim().length > 0) {
      const filtered = predefinedProducts.filter(product => 
        product.name.toLowerCase().includes(value.toLowerCase())
      );
      setProductSuggestions(filtered);
      setShowProductSuggestions(true);
    } else {
      setShowProductSuggestions(false);
    }
  };

  const handleSelectPredefinedProduct = async (product: typeof predefinedProducts[0]) => {
    // Map category slugs
    const categoryMap: Record<string, string> = {
      'mild-steel': 'mild-steel',
      'stainless-steel': 'stainless-steel',
      'construction': 'construction',
      'electrical': 'electrical'
    };

    const mappedCategory = categoryMap[product.category] || product.category;

    // Convert image import to File object for upload
    let imageFile: File | null = null;
    let imagePreview = '';

    // Fetch the image and convert to File
    try {
      const response = await fetch(product.image);
      const blob = await response.blob();
      const fileName = product.name.replace(/[^a-z0-9]/gi, '_').toLowerCase() + '.jpg';
      imageFile = new File([blob], fileName, { type: blob.type });
      imagePreview = URL.createObjectURL(blob);
    } catch (error) {
      console.error('Failed to load product image:', error);
      // Fallback: use image URL directly
      imagePreview = product.image;
    }

    setProductForm({
      ...productForm,
      name: product.name,
      category: mappedCategory,
      subcategory: '',
      customCategory: '',
      customSubcategory: '',
      description: product.description,
      features: product.features || [],
      applications: product.applications || [],
      specifications: product.specifications || {},
      imageFile,
      imagePreview
    });

    setShowProductSuggestions(false);
    
    // Show success toast
    toast({
      title: 'Product Details Auto-Filled',
      description: `Loaded complete information for "${product.name}"`,
      variant: 'default',
    });
  };

  // Close suggestions when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (productInputRef.current && !productInputRef.current.contains(event.target as Node)) {
        setShowProductSuggestions(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchProducts = async () => {
    try {
      const response = await fetch(`${API_URL}/products/my-products`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (data.success) {
        setProducts(data.data);
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Could not load your products right now. The server may be waking up, please refresh in a moment.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  // ... existing code ...

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (!(await ensureApiReady(API_URL))) {
        throw new Error('The server is still waking up. Please submit again in a moment.');
      }
      const formDataToSend = new FormData();
      
      // Basic fields
      formDataToSend.append('name', productForm.name);
      formDataToSend.append('category', productForm.category === 'custom' ? productForm.customCategory : productForm.category);
      formDataToSend.append('subcategory', productForm.subcategory === 'custom' ? productForm.customSubcategory : productForm.subcategory);
      formDataToSend.append('description', productForm.description);
      
      // Image file
      if (productForm.imageFile) {
        formDataToSend.append('productImage', productForm.imageFile);
      }

      const response = await fetch(`${API_URL}/products`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formDataToSend,
      });

      const data = await response.json();
      if (data.success) {
        setShowProductDialog(false);
        setShowSuccessPopup(true);
        resetProductForm();
        fetchProducts();
      } else {
        throw new Error(data.message);
      }
    } catch (error) {
      toast({ title: 'Error', description: 'Could not add the product. Your details are still here, please try again.', variant: 'destructive' });
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!confirm('Are you sure you want to delete this product?')) return;

    try {
      const response = await fetch(`${API_URL}/products/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();
      if (data.success) {
        toast({ title: 'Success', description: 'Product deleted successfully' });
        fetchProducts();
      }
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to delete product', variant: 'destructive' });
    }
  };

  // ... existing code ...

  const resetProductForm = () => {
    setProductForm({
      name: '',
      category: '',
      subcategory: '',
      customCategory: '',
      customSubcategory: '',
      description: '',
      imageFile: null,
      imagePreview: '',
      features: [],
      applications: [],
      specifications: {},
    });
    setShowCustomCategory(false);
    setShowCustomSubcategory(false);
  };

  const handleLogoutClick = () => {
    setShowLogoutModal(true);
  };

  const handleConfirmLogout = () => {
    localStorage.removeItem('supplierToken');
    localStorage.removeItem('supplierUser');
    setShowLogoutModal(false);
    navigate('/login');
  };

  const handleCancelLogout = () => {
    setShowLogoutModal(false);
  };

  // Plain words a supplier understands, instead of raw database statuses.
  const getStatusBadge = (status: string) => {
    const variants: Record<string, { style: string; label: string }> = {
      pending: { style: 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border border-amber-200/50', label: 'In review' },
      active: { style: 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border border-green-200/50', label: 'Live' },
      inactive: { style: 'bg-gray-50 dark:bg-gray-900/20 text-gray-700 dark:text-gray-400 border border-gray-200/50', label: 'Inactive' },
      rejected: { style: 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 border border-red-200/50', label: 'Needs update' },
    };
    const entry = variants[status] || { style: 'bg-gray-50 dark:bg-gray-900/20 text-gray-700 dark:text-gray-400 border border-gray-200/50', label: status };
    return <Badge className={`${entry.style} px-2.5 py-0.5 text-xs font-medium capitalize`}>{entry.label}</Badge>;
  };

  // Analytics calculations with AI insights
  const analytics = {
    total: products.length,
    active: products.filter(p => p.status === 'active').length,
    pending: products.filter(p => p.status === 'pending').length,
    rejected: products.filter(p => p.status === 'rejected').length,
    inactive: products.filter(p => p.status === 'inactive').length,
  };

  // AI-powered insights
  const aiInsights = {
    approvalRate: analytics.total > 0 ? Math.round((analytics.active / analytics.total) * 100) : 0,
    pendingTrend: analytics.pending > analytics.total * 0.5 ? 'high' : analytics.pending > analytics.total * 0.2 ? 'medium' : 'low',
    topCategory: Object.entries(products.reduce((acc, product) => {
      const category = product.category || 'Uncategorized';
      acc[category] = (acc[category] || 0) + 1;
      return acc;
    }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A',
    recommendations: [
      analytics.pending > 5 ? 'High number of items in review - recheck their details and photos' : null,
      analytics.active === 0 && analytics.total > 0 ? 'No live listings yet - follow up with our team on the pending ones' : null,
      analytics.total < 5 ? 'Add more products so buyers can find you' : null,
      analytics.rejected > 0 ? 'Fix the rejected listings and resubmit them' : null,
    ].filter(Boolean) as string[],
  };

  const categoryBreakdown = products.reduce((acc, product) => {
    const category = product.category || 'Uncategorized';
    acc[category] = (acc[category] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  // Longest bar in the category widget, so the others read against it.
  const maxCategoryCount = Math.max(1, ...Object.values(categoryBreakdown));

  const filteredProducts = products.filter(product => {
    const matchesSearch = product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      product.category.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === 'all' || product.status === filterStatus;
    const matchesCategory = filterCategory === 'all' || product.category === filterCategory;
    return matchesSearch && matchesStatus && matchesCategory;
  });

  return (
    <SupplierShell>
      {/* Who you are, and the two things you do most */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-primary">Supplier dashboard</p>
          <h1 className="type-page-title mt-1 truncate">{user?.companyName || 'My business'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {analytics.total} listing{analytics.total === 1 ? '' : 's'} · {analytics.active} live · {analytics.pending} waiting on our team
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/profile"><Button variant="outline" className="border-primary/25 text-primary hover:bg-primary/5"><User className="mr-2 h-4 w-4" />My profile</Button></Link>
          <Link to="/products/add"><Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white"><Plus className="mr-2 h-4 w-4" />Add product</Button></Link>
        </div>
      </div>

      {/* Sections */}
      <div
        role="tablist"
        aria-label="Dashboard sections"
        className="mt-6 flex gap-1 overflow-x-auto rounded-2xl border border-white/60 bg-white/70 p-1 backdrop-blur-xl [scrollbar-width:none] dark:border-white/10 dark:bg-white/5"
      >
        {[
          { key: 'overview', label: 'Overview', icon: LayoutDashboard },
          { key: 'products', label: 'My products', icon: Package, count: analytics.total },
          { key: 'leads', label: 'Buyer leads', icon: Target, count: liveLeads.length },
        ].map(tab => {
          const Icon = tab.icon;
          const active = dashboardTab === tab.key;
          return (
            <button
              key={tab.key}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setDashboardTab(tab.key as typeof dashboardTab)}
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                active ? 'bg-primary/10 text-primary ring-1 ring-primary/20' : 'text-muted-foreground hover:bg-primary/5 hover:text-foreground'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
              {'count' in tab && tab.count !== undefined && tab.count > 0 && (
                <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary">{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-6 space-y-6">
        {dashboardTab === 'overview' && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {/* The numbers a supplier checks first */}
            {[
              { label: 'Total listings', value: analytics.total, hint: 'Submitted by you', dot: 'bg-slate-400' },
              { label: 'Live', value: analytics.active, hint: 'Visible to buyers', dot: 'bg-emerald-500' },
              { label: 'In review', value: analytics.pending, hint: 'With our team', dot: 'bg-amber-500' },
              { label: 'Needs update', value: analytics.rejected, hint: 'Fix and resubmit', dot: 'bg-red-500' },
              { label: 'Approval rate', value: `${aiInsights.approvalRate}%`, hint: 'Live of total', dot: 'bg-primary' },
              { label: 'Buyer leads', value: liveLeads.length, hint: 'On the Buyer leads tab', dot: 'bg-sky-500' },
            ].map((tile) => (
              <div key={tile.label} className="rounded-3xl border border-white/60 bg-white/70 p-4 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/5">
                <p className="type-label flex items-center gap-2 text-muted-foreground">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${tile.dot}`} />{tile.label}
                </p>
                <p className="type-stat mt-2">{tile.value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{tile.hint}</p>
              </div>
            ))}

            {/* How the catalogue is split */}
            <section className="rounded-3xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/5 sm:col-span-2 lg:col-span-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Activity className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="type-section-title">Listing status</h2>
                  <p className="text-sm text-muted-foreground">
                    How your {analytics.total} listing{analytics.total === 1 ? '' : 's'} are split.
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-4">
                {[
                  { label: 'Live', value: analytics.active, color: 'bg-emerald-500' },
                  { label: 'In review', value: analytics.pending, color: 'bg-amber-500' },
                  { label: 'Needs update', value: analytics.rejected, color: 'bg-red-500' },
                  { label: 'Inactive', value: analytics.inactive, color: 'bg-slate-400' },
                ].map((row) => (
                  <div key={row.label}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <span className={`h-2 w-2 rounded-full ${row.color}`} />
                        {row.label}
                      </span>
                      <span className="font-medium text-foreground">{row.value} of {analytics.total}</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted/40">
                      <div
                        className={`h-full rounded-full ${row.color} transition-all duration-500`}
                        style={{ width: `${analytics.total > 0 ? (row.value / analytics.total) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* The one thing to do next */}
            <section className="rounded-3xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/5 sm:col-span-2 lg:col-span-2">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <CheckCircle className="h-4 w-4" />
                </span>
                <h2 className="type-section-title">What to do next</h2>
              </div>

              <ul className="mt-4 space-y-3">
                {aiInsights.recommendations.length === 0 && (
                  <li className="text-sm text-muted-foreground">
                    Nothing is waiting on you right now. Keep your stock numbers current so buyers see real availability.
                  </li>
                )}
                {aiInsights.recommendations.map((step) => (
                  <li key={step} className="flex gap-3 rounded-2xl border border-white/60 bg-white/60 p-3 text-sm dark:border-white/10 dark:bg-white/5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">&#10003;</span>
                    <span className="text-foreground">{step}</span>
                  </li>
                ))}
              </ul>

              <Link to="/products/add" className="mt-4 block">
                <Button className="w-full bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">
                  <Plus className="mr-2 h-4 w-4" /> Add a product
                </Button>
              </Link>
            </section>

            {/* Analytics: where the catalogue actually sits */}
            <section className="rounded-3xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/5 sm:col-span-2 lg:col-span-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <PieChart className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="type-section-title">Listings by category</h2>
                  <p className="text-sm text-muted-foreground">Where your catalogue is thick and where it is thin.</p>
                </div>
              </div>

              {analytics.total === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">Add a few listings and this shows how they spread across categories.</p>
              ) : (
                <ul className="mt-5 space-y-4">
                  {Object.entries(categoryBreakdown)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 5)
                    .map(([name, count]) => (
                      <li key={name}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="truncate capitalize text-muted-foreground">{name.replace('-', ' ')}</span>
                          <span className="shrink-0 font-medium text-foreground">{count} · {Math.round((count / analytics.total) * 100)}%</span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted/40">
                          <div
                            className="h-full rounded-full bg-primary/70 transition-all duration-500"
                            style={{ width: `${(count / maxCategoryCount) * 100}%` }}
                          />
                        </div>
                      </li>
                    ))}
                </ul>
              )}
            </section>

            {/* Analytics: the leads that came in */}
            <section className="rounded-3xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/5 sm:col-span-2 lg:col-span-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Target className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="type-section-title">Latest buyer leads</h2>
                  <p className="text-sm text-muted-foreground">Recent inquiries that match what you list.</p>
                </div>
              </div>

              {leadsLoading ? (
                <p className="mt-4 text-sm text-muted-foreground">Loading your leads...</p>
              ) : liveLeads.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">No buyer has asked for your products yet. More live listings mean more leads.</p>
              ) : (
                <ul className="mt-3 divide-y divide-white/60 dark:divide-white/10">
                  {liveLeads.slice(0, 4).map((inq, idx) => {
                    const score = scoreLead(inq);
                    return (
                      <li key={inq._id || idx} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">{inq.productName}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {inq.buyerName}{inq.quantity ? ` · ${inq.quantity} ${inq.unit || ''}` : ''}
                          </p>
                        </div>
                        <span
                          className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                          style={{ backgroundColor: score.bg, color: score.color }}
                        >
                          {score.label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}

              <Link to="/automation/lead-scoring" className="mt-4 block">
                <Button variant="outline" size="sm" className="w-full border-primary/25 text-primary hover:bg-primary/5">
                  View all leads <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Button>
              </Link>
            </section>

            {/* List your whole catalogue without typing it */}
            <section className="rounded-3xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/5 sm:col-span-2 lg:col-span-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <FileSpreadsheet className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="type-section-title">Bulk listing: Excel sheet or Tally export</h2>
                    <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">
                      Upload the sheet you already maintain. We read the rows, match the columns, and fill in your products and stock.
                    </p>
                  </div>
                </div>
                <Link to="/automation/bulk-upload">
                  <Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">
                    <UploadCloud className="mr-2 h-4 w-4" /> Upload a sheet
                  </Button>
                </Link>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {[
                  { step: '1', title: 'Export your list', text: 'Your own Excel or CSV, or the items view from Tally exported to Excel or XML.' },
                  { step: '2', title: 'Upload it here', text: 'We look for item name, group, quantity in hand and rate. Nothing saves before you see it.' },
                  { step: '3', title: 'Check and confirm', text: 'New listings go for a quick review, and the quantities land in My Stock.' },
                ].map((item) => (
                  <div key={item.step} className="rounded-2xl border border-white/60 bg-white/60 p-4 dark:border-white/10 dark:bg-white/5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{item.step}</span>
                    <p className="mt-3 text-sm font-semibold text-foreground">{item.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{item.text}</p>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-xs text-muted-foreground">
                Tally runs on your own computer, so a website cannot read it live. For automatic stock updates we set up a small helper on your PC - tell our team and we will arrange it.
              </p>
            </section>

            {/* Account details, kept short */}
            <section className="rounded-3xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/5 sm:col-span-2 lg:col-span-2">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <User className="h-4 w-4" />
                </span>
                <h2 className="type-section-title">Your account</h2>
              </div>
              <dl className="mt-4 space-y-4">
                {[
                  { term: 'Company', value: user?.companyName || 'Add your company name', plain: true },
                  { term: 'Email', value: user?.email || 'Not added', plain: true },
                  { term: 'Phone', value: user?.phone || 'Not added', plain: true },
                  { term: 'Top category', value: aiInsights.topCategory.replace('-', ' ') },
                ].map((row) => (
                  <div key={row.term} className="flex items-baseline justify-between gap-3 border-b border-white/60 pb-2 last:border-0 last:pb-0 dark:border-white/10">
                    <dt className="type-label shrink-0 text-muted-foreground">{row.term}</dt>
                    <dd className={`truncate text-right text-sm font-medium text-foreground ${row.plain ? '' : 'capitalize'}`}>{row.value}</dd>
                  </div>
                ))}
              </dl>
              <Link to="/profile" className="mt-4 block">
                <Button variant="outline" size="sm" className="w-full border-primary/25 text-primary hover:bg-primary/5">
                  Edit profile
                </Button>
              </Link>
            </section>

            {/* Everywhere else you go often */}
            <section className="rounded-3xl border border-white/60 bg-white/70 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/5 sm:col-span-2 lg:col-span-6">
              <h2 className="type-section-title">Quick links</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { to: '/automation/smart-inventory', icon: Boxes, title: 'My Stock', text: 'Opening counts and corrections' },
                  { to: '/orders', icon: ShoppingBag, title: 'My Orders', text: 'Accept orders and update dispatch' },
                  { to: '/products/inquiries', icon: MessageSquare, title: 'Messages', text: 'Buyer questions and quotations' },
                  { to: '/automation/lead-scoring', icon: Target, title: 'Buyer Leads', text: 'Buyers asking for your products' },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className="group flex items-start gap-3 rounded-2xl border border-white/60 bg-white/60 p-4 transition-colors hover:border-primary/40 hover:bg-primary/5 dark:border-white/10 dark:bg-white/5"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1 text-sm font-semibold text-foreground">
                          {item.title}
                          <ArrowRight className="h-3.5 w-3.5 text-primary opacity-0 transition-opacity group-hover:opacity-100" />
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{item.text}</span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          </div>
        )}

      {dashboardTab === 'leads' && (<>
        {/* Buyer leads matched to your listings */}
        <section className="rounded-3xl border border-white/60 bg-white/70 p-5 shadow-lg backdrop-blur-xl sm:p-6 dark:border-white/10 dark:bg-white/5">
          <div>

            {/* Section Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Target className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="type-section-title text-foreground">
                    Your Leads
                    {liveLeads.length > 0 && (
                      <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        {liveLeads.length}
                      </span>
                    )}
                  </h3>
                  <p className="mt-0.5 text-sm text-muted-foreground">Buyer inquiries matched to your listings. Priority follows the quantity, budget and how recently they asked.</p>
                </div>
              </div>
              <Link to="/products/inquiries">
                <Button variant="outline" size="sm" className="border-primary/25 text-primary hover:bg-primary/5">
                  <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> View all
                </Button>
              </Link>
            </div>

            {/* Loading */}
            {leadsLoading && (
              <div className="flex items-center justify-center py-10 gap-3">
                <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin"></div>
                <p className="text-muted-foreground text-sm">Loading your leads...</p>
              </div>
            )}

            {/* Empty State */}
            {!leadsLoading && liveLeads.length === 0 && (
              <div className="rounded-2xl border border-white/60 bg-white/60 px-4 py-10 text-center dark:border-white/10 dark:bg-white/5">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Target className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-semibold text-foreground">No leads yet</p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                  When a buyer sends an inquiry that matches your listings, it shows up here as a lead.
                </p>
                <Link to="/products/add" className="mt-4 inline-block">
                  <Button variant="outline" size="sm" className="border-primary/25 text-primary hover:bg-primary/5">
                    <Plus className="mr-1.5 h-3.5 w-3.5" /> Add products
                  </Button>
                </Link>
              </div>
            )}

            {/* Lead Cards Grid */}
            {!leadsLoading && liveLeads.length > 0 && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {liveLeads.map((inq, idx) => {
                    const score = scoreLead(inq);
                    const timeAgo = inq.createdAt
                      ? (() => {
                          const diff = Date.now() - new Date(inq.createdAt).getTime();
                          const h = Math.floor(diff / 3600000);
                          const d = Math.floor(diff / 86400000);
                          return h < 1 ? 'Just now' : h < 24 ? `${h}h ago` : `${d}d ago`;
                        })()
                      : '';

                    return (
                      <div
                        key={inq._id || idx}
                        onClick={() => navigate('/products/inquiries')}
                        className="group flex cursor-pointer flex-col rounded-2xl border border-white/60 bg-white/80 p-4 transition-shadow hover:shadow-md dark:border-white/10 dark:bg-white/5"
                      >
                        {/* Lead quality + age */}
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium"
                            style={{ backgroundColor: score.bg, color: score.color }}
                          >
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: score.dot }} />
                            {score.label}
                          </span>
                          {timeAgo && <span className="text-xs text-muted-foreground">{timeAgo}</span>}
                        </div>

                        {/* Product */}
                        <h4 className="mt-3 truncate text-sm font-semibold text-foreground group-hover:text-primary">
                          {inq.productName}
                        </h4>

                        {/* Buyer */}
                        <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                          <User className="h-3 w-3 shrink-0" />
                          {inq.buyerName}{inq.buyerCompany && inq.buyerCompany !== 'Individual' ? ` · ${inq.buyerCompany}` : ''}
                        </p>

                        {/* What they want */}
                        {(inq.quantity || inq.budget) && (
                          <div className="mt-3 grid grid-cols-2 gap-2">
                            {inq.quantity && (
                              <div className="rounded-xl bg-muted/40 px-2.5 py-1.5 dark:bg-white/5">
                                <p className="text-[11px] text-muted-foreground">Quantity</p>
                                <p className="text-xs font-medium text-foreground">{inq.quantity} {inq.unit || ''}</p>
                              </div>
                            )}
                            {inq.budget && (
                              <div className="rounded-xl bg-muted/40 px-2.5 py-1.5 dark:bg-white/5">
                                <p className="text-[11px] text-muted-foreground">Budget</p>
                                <p className="text-xs font-medium text-foreground">₹{inq.budget}</p>
                              </div>
                            )}
                          </div>
                        )}

                        {inq.deliveryLocation && (
                          <p className="mt-2 truncate text-xs text-muted-foreground">Deliver to: {inq.deliveryLocation}</p>
                        )}

                        {/* CTA */}
                        <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary">
                          Open chat and send a quote
                          <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Mobile View All */}
                <div className="mt-4 sm:hidden">
                  <Link to="/products/inquiries">
                    <Button variant="outline" className="w-full border-primary/25 text-primary hover:bg-primary/5">
                      View all leads <ArrowRight className="ml-1.5 h-4 w-4" />
                    </Button>
                  </Link>
                </div>
              </>
            )}
          </div>
        </section>

        </>
      )}

      {dashboardTab === 'products' && (<>
       


        {/* Your listings, searchable and filterable */}
        <section className="overflow-hidden rounded-3xl border border-white/60 bg-white/70 shadow-lg backdrop-blur-xl dark:border-white/10 dark:bg-white/5">
          <div className="border-b border-white/60 p-5 dark:border-white/10">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="type-section-title">My products</h2>
                <p className="text-sm text-muted-foreground">
                  Showing {filteredProducts.length} of {analytics.total} listing{analytics.total === 1 ? '' : 's'}.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link to="/automation/smart-inventory">
                  <Button variant="outline" className="border-primary/25 text-primary hover:bg-primary/5">
                    <Boxes className="mr-2 h-4 w-4" /> My Stock
                  </Button>
                </Link>
                <Link to="/products/add">
                  <Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">
                    <Plus className="mr-2 h-4 w-4" /> Add product
                  </Button>
                </Link>
              </div>
            </div>

            <div className="mt-4 grid gap-3 lg:grid-cols-3 lg:items-end">
              {/* Search */}
              <div>
                <Label className="type-label mb-1.5 block text-muted-foreground">Search</Label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search name or category"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-10 rounded-xl pl-9"
                  />
                </div>
              </div>
              {/* Status */}
              <div>
                <Label className="type-label mb-1.5 block text-muted-foreground">Status</Label>
                <Select value={filterStatus} onValueChange={setFilterStatus}>
                  <SelectTrigger className="h-10 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl bg-white dark:bg-gray-900">
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="active">Live</SelectItem>
                    <SelectItem value="pending">In review</SelectItem>
                    <SelectItem value="rejected">Needs update</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {/* Category */}
              <div>
                <Label className="type-label mb-1.5 block text-muted-foreground">Category</Label>
                <Select value={filterCategory} onValueChange={setFilterCategory}>
                  <SelectTrigger className="h-10 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl bg-white dark:bg-gray-900">
                    <SelectItem value="all">All categories</SelectItem>
                    <SelectItem value="mild-steel">Mild Steel</SelectItem>
                    <SelectItem value="stainless-steel">Stainless Steel</SelectItem>
                    <SelectItem value="construction">Construction Materials</SelectItem>
                    <SelectItem value="electrical">Electrical Materials</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <div className="p-5">
                {loading ? (
                  <div className="py-12 text-center">
                    <div className="mx-auto mb-3 h-10 w-10 rounded-full border-4 border-primary/30 border-t-primary animate-spin"></div>
                    <p className="text-sm text-muted-foreground">Loading your products...</p>
                  </div>
                ) : products.length === 0 ? (
                  <div className="rounded-2xl border border-white/60 bg-white/60 px-4 py-12 text-center dark:border-white/10 dark:bg-white/5">
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Package className="h-5 w-5" />
                    </span>
                    <h3 className="type-section-title mt-3">No products yet</h3>
                    <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                      Add one listing by hand, or upload the Excel sheet and Tally export you already keep.
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <Link to="/products/add">
                        <Button className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white">
                          <Plus className="mr-2 h-4 w-4" /> Add product
                        </Button>
                      </Link>
                      <Link to="/automation/bulk-upload">
                        <Button variant="outline" className="border-primary/25 text-primary hover:bg-primary/5">
                          <UploadCloud className="mr-2 h-4 w-4" /> Upload a sheet
                        </Button>
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredProducts.map((product) => {
                      const rawImage = product.image;
                      const hasImage = rawImage && typeof rawImage === 'string' && rawImage.trim().length > 0;
                      const displayImage = hasImage ? getFixedImageUrl(rawImage) : '';
                      const referenceImage = displayImage ? '' : findReferenceImage(product.name, product.category);
                      const shownImage = displayImage || referenceImage;

                      return (
                        <article
                          key={product._id}
                          className="group flex flex-col overflow-hidden rounded-2xl border border-white/60 bg-white/80 shadow-sm transition-shadow hover:shadow-md dark:border-white/10 dark:bg-white/5"
                        >
                          {/* Photo, a reference photo, or a quiet placeholder */}
                          <div className="relative h-44 w-full overflow-hidden bg-muted/30">
                            {shownImage ? (
                              <>
                                <img
                                  src={shownImage}
                                  data-src={shownImage}
                                  alt={product.name}
                                  className="h-full w-full object-cover"
                                  crossOrigin="anonymous"
                                  data-retry="0"
                                  onError={(e) => handleImageErrorWithRetry(e)}
                                />
                                {!displayImage && (
                                  <span className="absolute bottom-2 left-2 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-medium tracking-wide text-white">
                                    Reference image
                                  </span>
                                )}
                              </>
                            ) : (
                              <div className="flex h-full w-full flex-col items-center justify-center bg-primary/5">
                                <Package className="mb-1 h-8 w-8 text-primary/40" />
                                <span className="text-xs text-muted-foreground">No photo yet</span>
                              </div>
                            )}
                            <div className="absolute right-3 top-3">
                              {getStatusBadge(product.status)}
                            </div>
                          </div>

                          {/* Details */}
                          <div className="flex flex-grow flex-col p-4">
                            <h3 className="line-clamp-2 text-sm font-semibold text-foreground">
                              {product.name}
                            </h3>
                            <span className="mt-2 self-start rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium capitalize text-primary">
                              {product.category.replace('-', ' ')}
                            </span>
                            <p className="mb-4 mt-2 line-clamp-2 flex-grow text-sm text-muted-foreground">
                              {product.description}
                            </p>

                            <div className="mt-auto flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                className="flex-1 rounded-xl border-primary/25 text-primary hover:bg-primary/5"
                                onClick={() => { setSelectedProduct(product); setShowProductDetail(true); }}
                              >
                                <Eye className="mr-1.5 h-3.5 w-3.5" /> View
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="flex-1 rounded-xl text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
                                onClick={() => handleDeleteProduct(product._id)}
                              >
                                <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Remove
                              </Button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
          </div>
        </section>
         {/* RitzYard AI Recommendations - Recommended by AI Products */}
        <section className="rounded-3xl border border-white/60 bg-white/70 p-5 shadow-lg backdrop-blur-xl sm:p-6 dark:border-white/10 dark:bg-white/5">
          <div>
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Star className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="type-section-title">Recommended for you</h2>
                  <p className="text-sm text-muted-foreground">Frequently requested items in the categories you already list. Tap one to fill the form.</p>
                </div>
              </div>
            </div>

            {/* Content Section */}
            {loadingAI ? (
              <div className="py-10 text-center">
                <div className="mx-auto mb-3 h-8 w-8 rounded-full border-4 border-primary/30 border-t-primary animate-spin"></div>
                <p className="text-sm text-muted-foreground">Loading recommendations...</p>
              </div>
            ) : products.length > 0 ? (
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {getRecommendedProducts().map((product) => (
                  <div
                    key={product.id}
                    onClick={() => handleAddProductWithAutofill(product)}
                    className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/60 bg-white/80 shadow-sm transition-shadow hover:shadow-md dark:border-white/10 dark:bg-white/5"
                  >
                    {/* Image */}
                    <div className="relative h-36 w-full shrink-0 overflow-hidden bg-muted/30">
                      {product.image ? (
                        <img
                          src={product.image}
                          alt={product.name}
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-primary/5">
                          <Package className="h-8 w-8 text-primary/50" />
                        </div>
                      )}
                    </div>
                    {/* Details */}
                    <div className="flex flex-grow flex-col p-4">
                      <h4 className="mb-1 line-clamp-2 text-sm font-semibold text-foreground">
                        {product.name}
                      </h4>
                      <p className="mb-3 line-clamp-2 flex-grow text-sm text-muted-foreground">
                        {product.description}
                      </p>
                      {product.category && (
                        <span className="mb-3 inline-block self-start rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium capitalize text-primary">
                          {product.category.replace('-', ' ')}
                        </span>
                      )}
                      <Button type="button" variant="outline" size="sm" className="w-full border-primary/25 text-primary hover:bg-primary/5">
                        <Plus className="mr-1.5 h-3.5 w-3.5" /> Add this product
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-5 rounded-2xl border border-white/60 bg-white/60 px-4 py-10 text-center dark:border-white/10 dark:bg-white/5">
                <p className="text-sm font-medium text-foreground">No recommendations yet</p>
                <p className="mt-1 text-sm text-muted-foreground">Add your first product and suggestions will appear here.</p>
              </div>
            )}
          </div>
        </section>
        </>
      )}
      </div>

        {/* Single listing view, opened from any product card */}
        {selectedProduct && (
          <ProductDetailModal 
            product={selectedProduct as any}
            open={showProductDetail}
            onOpenChange={setShowProductDetail}
            onEdit={(product) => {
              setSelectedProduct(product);
              toast({ title: 'Edit', description: `Now editing: ${product.name}` });
            }}
          />
        )}

      {/* Add Product Dialog */}
      <Dialog open={showProductDialog} onOpenChange={setShowProductDialog}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto glass-card border-2 border-white/30 rounded-3xl bg-white/70 dark:bg-black/40 backdrop-blur-3xl shadow-4xl">
          <DialogHeader>
            <div className="flex items-center gap-3 mb-2">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Plus className="h-5 w-5" />
              </span>
              <div>
                <DialogTitle className="text-lg font-semibold tracking-tight text-foreground">Add New Product</DialogTitle>
                <DialogDescription className="text-muted-foreground mt-0.5 text-sm">Submit your product for review and approval</DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <form onSubmit={handleAddProduct} className="space-y-6">
            {/* Basic Information */}
            <div className="space-y-4">
              <h3 className="type-section-title flex items-center gap-2 border-b border-primary/15 pb-3">
                <Package className="w-5 h-5 text-primary" />
                Basic Information
              </h3>
              <div className="relative" ref={productInputRef}>
                <Label htmlFor="name">Product Name *</Label>
                <div className="relative">
                  <Input
                    id="name"
                    placeholder="e.g., MS Round Bars IS 2062"
                    value={productForm.name}
                    onChange={(e) => handleProductNameChange(e.target.value)}
                    required
                    className="h-12 border-2 border-border/50 focus:border-primary/50 bg-background/50 backdrop-blur-sm rounded-lg transition-all duration-300 pr-10"
                  />
                  <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                </div>
                <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1">
                  <Package className="w-3 h-3" />
                  Start typing to see product suggestions with pre-filled data
                </p>
                
                {/* Autocomplete Suggestions Dropdown */}
                {showProductSuggestions && productSuggestions.length > 0 && (
                  <div className="absolute z-50 w-full mt-2 max-h-80 overflow-y-auto bg-white dark:bg-gray-900 border-2 border-primary/30 rounded-xl shadow-2xl animate-in fade-in slide-in-from-top-2">
                    <div className="p-2 border-b border-border/50 bg-primary/5">
                      <p className="text-xs font-semibold text-primary flex items-center gap-2">
                        <Package className="w-4 h-4" />
                        {productSuggestions.length} Products Found - Click to auto-fill
                      </p>
                    </div>
                    <div className="max-h-72 overflow-y-auto">
                      {productSuggestions.slice(0, 10).map((product) => (
                        <button
                          key={product.id}
                          type="button"
                          onClick={() => handleSelectPredefinedProduct(product)}
                          className="w-full p-3 hover:bg-primary/10 border-b border-border/30 last:border-0 text-left transition-all duration-200 flex items-start gap-3 group"
                        >
                          <div className="w-12 h-12 rounded-lg overflow-hidden border-2 border-primary/20 flex-shrink-0 group-hover:border-primary/50 transition-all">
                            <img 
                              src={product.image} 
                              alt={product.name}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                // Fallback to a placeholder if image fails to load
                                target.src = 'https://placehold.co/100x100/6366f1/ffffff?text=Product';
                              }}
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors truncate">
                              {product.name}
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5 capitalize">
                              {product.category.replace('-', ' ')}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                              {product.description}
                            </p>
                          </div>
                          <CheckCircle className="w-5 h-5 text-primary opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
                        </button>
                      ))}
                    </div>
                    {productSuggestions.length > 10 && (
                      <div className="p-2 border-t border-border/50 bg-muted/50">
                        <p className="text-xs text-center text-muted-foreground">
                          Showing 10 of {productSuggestions.length} results. Type more to refine search.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {/* Category Selection as Chips */}
              <div>
                <Label className="font-semibold text-foreground mb-2 block">Category *</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {categories.map((cat) => (
                    <button
                      key={cat.slug}
                      type="button"
                      className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${productForm.category === cat.slug
                        ? 'border-primary/40 bg-primary/10 font-medium text-primary'
                        : 'border-border/60 text-muted-foreground hover:border-primary/30 hover:bg-primary/5 hover:text-foreground'}`}
                      onClick={() => setProductForm({ ...productForm, category: cat.slug, subcategory: '', customSubcategory: '' })}
                    >
                      {cat.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="flex items-center gap-1.5 rounded-full border border-dashed border-border/60 px-3.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-foreground"
                    onClick={() => setShowCustomCategory(true)}
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Category</span>
                  </button>
                </div>
              </div>
                                
              {/* Custom Category Input */}
              {showCustomCategory && (
                <div className="mt-2 p-4 border-2 border-primary/30 rounded-xl bg-primary/5">
                  <Label className="font-semibold text-foreground mb-2 block">Request New Category</Label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Enter new category name"
                      value={productForm.customCategory}
                      onChange={(e) => setProductForm({ ...productForm, customCategory: e.target.value })}
                      className="flex-1 h-12 border-2 border-border/50 focus:border-primary/50 bg-background/50 backdrop-blur-sm rounded-lg transition-all duration-300"
                    />
                    <Button 
                      type="button"
                      className="bg-gradient-to-r from-primary to-secondary text-white"
                      onClick={() => {
                        if (productForm.customCategory.trim()) {
                          setProductForm({ ...productForm, category: 'custom' });
                        }
                      }}
                    >
                      Request
                    </Button>
                    <Button 
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setShowCustomCategory(false);
                        setProductForm({ ...productForm, customCategory: '' });
                      }}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground mt-2">Your category will be reviewed by admin before it becomes available.</p>
                </div>
              )}
                                
              {/* Subcategory Selection */}
              {productForm.category && productForm.category !== 'custom' && !showCustomCategory && (
                <div>
                  <Label className="font-semibold text-foreground mb-2 block">Subcategory (Optional)</Label>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {availableSubcategories.map((sub) => (
                      <button
                        key={sub.slug}
                        type="button"
                        className={`px-4 py-2 rounded-full border-2 transition-all duration-300 ${productForm.subcategory === sub.slug
                          ? 'border-primary bg-primary/10 text-primary font-semibold' 
                          : 'border-border/50 hover:border-primary/50 hover:bg-primary/5'}`}
                        onClick={() => setProductForm({ ...productForm, subcategory: sub.slug, customSubcategory: '' })}
                      >
                        <span>{sub.name}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="px-4 py-2 rounded-full border-2 border-dashed border-border/50 hover:border-primary/50 hover:bg-primary/5 transition-all duration-300 flex items-center gap-2 text-muted-foreground hover:text-foreground"
                      onClick={() => setShowCustomSubcategory(true)}
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add Subcategory</span>
                    </button>
                  </div>
                </div>
              )}
                                
              {/* Custom Subcategory Input */}
              {showCustomSubcategory && (
                <div className="mt-2 p-4 border-2 border-primary/30 rounded-xl bg-primary/5">
                  <Label className="font-semibold text-foreground mb-2 block">Request New Subcategory</Label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Enter new subcategory name"
                      value={productForm.customSubcategory}
                      onChange={(e) => setProductForm({ ...productForm, customSubcategory: e.target.value })}
                      className="flex-1 h-12 border-2 border-border/50 focus:border-primary/50 bg-background/50 backdrop-blur-sm rounded-lg transition-all duration-300"
                    />
                    <Button 
                      type="button"
                      className="bg-gradient-to-r from-primary to-secondary text-white"
                      onClick={() => {
                        if (productForm.customSubcategory.trim()) {
                          setProductForm({ ...productForm, subcategory: 'custom' });
                        }
                      }}
                    >
                      Request
                    </Button>
                    <Button 
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setShowCustomSubcategory(false);
                        setProductForm({ ...productForm, customSubcategory: '' });
                      }}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground mt-2">Your subcategory will be reviewed by admin before it becomes available.</p>
                </div>
              )}
                                
              {/* Image Upload */}
              <div>
                <Label className="font-semibold text-foreground mb-2 block">Product Image (Optional)</Label>
                <div className="mt-2 flex items-center gap-4">
                  {productForm.imagePreview && (
                    <div className="relative w-20 h-20 rounded-lg overflow-hidden border-2 border-primary/30">
                      <img 
                        src={productForm.imagePreview} 
                        alt="Preview" 
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setProductForm({ ...productForm, imageFile: null, imagePreview: '' })}
                        className="absolute top-1 right-1 w-5 h-5 bg-red-500 hover:bg-red-600 text-white rounded-full flex items-center justify-center transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  <div className="flex-1">
                    <Input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setProductForm({ 
                            ...productForm, 
                            imageFile: e.target.files[0],
                            imagePreview: URL.createObjectURL(e.target.files[0])
                          });
                        }
                      }}
                      className="h-12 border-2 border-border/50 focus:border-primary/50 bg-background/50 backdrop-blur-sm rounded-lg transition-all duration-300"
                    />
                    <p className="text-xs text-muted-foreground mt-1.5">
                      Upload product image or it will use a default placeholder
                    </p>
                  </div>
                </div>
              </div>
              <div>
                <Label htmlFor="description" className="font-semibold text-foreground mb-2 block">AI Recommended Summary</Label>
                <Textarea
                  id="description"
                  placeholder="Detailed product description including key features and specifications"
                  value={productForm.description}
                  onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                  rows={4}
                  className="border-2 border-border/50 focus:border-primary/50 bg-background/50 backdrop-blur-sm rounded-lg transition-all duration-300"
                />
              </div>

              {/* Auto-filled Features */}
              {productForm.features.length > 0 && (
                <div className="mt-6 p-4 border-2 border-green-500/30 rounded-xl bg-green-50/50 dark:bg-green-900/10 animate-in slide-in-from-bottom-4 duration-500">
                  <div className="flex items-center gap-2 mb-3">
                    <CheckCircle className="w-5 h-5 text-green-600" />
                    <Label className="font-semibold text-green-700 dark:text-green-400 text-base">Features (Auto-filled)</Label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {productForm.features.map((feature, index) => (
                      <div
                        key={index}
                        className="px-3 py-1.5 bg-green-100 dark:bg-green-900/30 border border-green-300 dark:border-green-700 rounded-lg text-sm font-medium text-green-800 dark:text-green-300 flex items-center gap-1.5"
                      >
                        <span className="w-1.5 h-1.5 bg-green-600 rounded-full"></span>
                        {feature}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Auto-filled Applications */}
              {productForm.applications.length > 0 && (
                <div className="mt-4 p-4 border-2 border-blue-500/30 rounded-xl bg-blue-50/50 dark:bg-blue-900/10 animate-in slide-in-from-bottom-4 duration-500 delay-100">
                  <div className="flex items-center gap-2 mb-3">
                    <Package className="w-5 h-5 text-blue-600" />
                    <Label className="font-semibold text-blue-700 dark:text-blue-400 text-base">Applications (Auto-filled)</Label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {productForm.applications.map((app, index) => (
                      <div
                        key={index}
                        className="px-3 py-2 bg-blue-100 dark:bg-blue-900/30 border border-blue-300 dark:border-blue-700 rounded-lg text-sm text-blue-800 dark:text-blue-300"
                      >
                        • {app}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Auto-filled Specifications */}
              {productForm.specifications && Object.keys(productForm.specifications).length > 0 && (
                <div className="mt-4 p-4 border-2 border-purple-500/30 rounded-xl bg-purple-50/50 dark:bg-purple-900/10 animate-in slide-in-from-bottom-4 duration-500 delay-200">
                  <div className="flex items-center gap-2 mb-3">
                    <Settings className="w-5 h-5 text-purple-600" />
                    <Label className="font-semibold text-purple-700 dark:text-purple-400 text-base">Product Specifications (Auto-filled)</Label>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {Object.entries(productForm.specifications).map(([key, value]) => (
                      <div key={key} className="flex items-start gap-2">
                        <span className="text-xs font-semibold text-purple-700 dark:text-purple-400 uppercase mt-0.5">{key.replace(/([A-Z])/g, ' $1').trim()}:</span>
                        <span className="text-sm text-purple-900 dark:text-purple-200 flex-1">
                          {Array.isArray(value) ? value.join(', ') : String(value)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-6 border-t border-border/50">
              <Button type="button" variant="outline" onClick={() => setShowProductDialog(false)} className="border-2 border-border/50">
                Cancel
              </Button>
              <Button type="submit" className="bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white px-6 rounded-xl">
                <CheckCircle className="w-4 h-4 mr-2" />
                Submit Product
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Success Popup - Glass Style */}
      {showSuccessPopup && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
          <div className="rounded-3xl border border-white/60 bg-white p-8 max-w-md w-full shadow-xl dark:border-white/10 dark:bg-gray-900">
            <div className="text-center">
              {/* Success Icon */}
              <div className="flex justify-center mb-5">
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400">
                  <CheckCircle className="h-7 w-7" />
                </span>
              </div>
              
              <h3 className="type-section-title text-foreground mb-2">Product Submitted</h3>
              <p className="text-muted-foreground mb-6">Your product listing is under admin review. You will be notified once approved.</p>
              
              <Button 
                className="w-full bg-gradient-to-r from-[#c1482b] to-[#e05a38] text-white py-6 rounded-xl"
                onClick={() => {
                  setShowSuccessPopup(false);
                }}
              >
                Continue
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Auto Reply Manager Chatbox */}
      {showAutoReplyChatbox && (
        <>
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={handleAutoReplyClose}></div>
          <div className="fixed bottom-0 right-0 w-full sm:w-96 h-screen sm:h-[600px] sm:rounded-t-3xl sm:rounded-br-none rounded-none glass-card border-2 border-white/30 bg-white dark:bg-slate-950 backdrop-blur-3xl overflow-hidden flex flex-col shadow-2xl z-50">
            {/* Header */}
            <div className="bg-gradient-to-r from-blue-500 to-blue-600 border-b border-blue-400/30 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-400/30 flex items-center justify-center">
                  <MessageSquare className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-semibold text-white">Auto Reply Manager</h3>
                  <p className="text-xs text-blue-100">Set up auto-responses</p>
                </div>
              </div>
              <button
                onClick={handleAutoReplyClose}
                className="p-2 hover:bg-blue-400/30 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>

          {/* Messages Container */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {autoReplyMessages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-xs px-4 py-3 rounded-2xl whitespace-pre-wrap transition-all ${
                    msg.sender === 'user'
                      ? 'bg-blue-500 text-white rounded-br-none shadow-md'
                      : 'bg-gray-100 dark:bg-gray-800 text-foreground rounded-bl-none shadow-sm'
                  }`}
                >
                  <p className="text-sm">{msg.text}</p>
                  <p className="text-xs mt-1 opacity-70">{msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            ))}            
            {/* Quick Action Buttons for Menu */}
            {autoReplyStep === 'menu' && autoReplyMessages.length > 0 && (
              <div className="flex flex-col gap-2 mt-4">
                <Button
                  onClick={() => handleAutoReplyAction('Create Auto-Reply')}
                  className="w-full bg-gradient-to-r from-blue-500 via-blue-600 to-blue-700 hover:from-blue-600 hover:via-blue-700 hover:to-blue-800 text-white rounded-2xl text-sm py-3 font-semibold transition-all shadow-lg hover:shadow-xl flex items-center justify-center gap-2 border border-blue-400/30"
                >
                  <span>Create Auto-Reply</span>
                </Button>
                <Button
                  onClick={() => handleAutoReplyAction('View Saved Replies')}
                  className="w-full bg-transparent hover:bg-white/10 text-foreground rounded-2xl text-sm py-3 font-semibold transition-all shadow-none hover:shadow-md flex items-center justify-center gap-2 border-2 border-dashed border-foreground/30 hover:border-foreground/50"
                >
                  <span className="text-lg">📋</span>
                  <span>View Saved Replies</span>
                </Button>
              </div>
            )}
          </div>

          {/* Input Area */}
          <div className="border-t border-gray-200 dark:border-gray-700 p-4 bg-gray-50 dark:bg-gray-900">
            <form onSubmit={handleAutoReplySubmit} className="flex gap-2">
              <Input
                ref={chatInputRef}
                type="text"
                placeholder="Type your message..."
                value={autoReplyInput}
                onChange={(e) => setAutoReplyInput(e.target.value)}
                className="flex-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-full text-foreground"
              />
              <Button
                type="submit"
                className="bg-gradient-to-r from-blue-500 to-blue-600 text-white rounded-full w-10 h-10 p-0 flex items-center justify-center hover:shadow-lg transition-all"
              >
                <span className="text-lg">↑</span>
              </Button>
            </form>
          </div>
        </div>
        </>
      )}

      {/* Lead Scoring Chatbox */}
      {showLeadScoringChatbox && (
        <>
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={handleLeadScoringClose}></div>
          <div className="fixed bottom-0 right-0 w-full sm:w-96 h-screen sm:h-[600px] sm:rounded-t-3xl sm:rounded-br-none rounded-none glass-card border-2 border-white/30 bg-white dark:bg-slate-950 backdrop-blur-3xl overflow-hidden flex flex-col shadow-2xl z-50">
            <div className="bg-gradient-to-r from-green-500 to-green-600 border-b border-green-400/30 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-green-400/30 flex items-center justify-center">
                  <Target className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-semibold text-white">Lead Scoring</h3>
                  <p className="text-xs text-green-100">Identify high-value leads</p>
                </div>
              </div>
              <button
                onClick={handleLeadScoringClose}
                className="p-2 hover:bg-green-400/30 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {leadScoringMessages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-xs px-4 py-3 rounded-2xl whitespace-pre-wrap transition-all ${
                    msg.sender === 'user'
                      ? 'bg-green-500 text-white rounded-br-none shadow-md'
                      : 'bg-gray-100 dark:bg-gray-800 text-foreground rounded-bl-none shadow-sm'
                  }`}
                >
                  <p className="text-sm">{msg.text}</p>
                  <p className="text-xs mt-1 opacity-70">{msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-gray-200 dark:border-gray-700 p-4 bg-gray-50 dark:bg-gray-900">
            <form onSubmit={handleLeadScoringSubmit} className="flex gap-2">
              <Input
                type="text"
                placeholder="Ask about lead scoring..."
                value={leadScoringInput}
                onChange={(e) => setLeadScoringInput(e.target.value)}
                className="flex-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-full text-foreground"
              />
              <Button
                type="submit"
                className="bg-gradient-to-r from-green-500 to-green-600 text-white rounded-full w-10 h-10 p-0 flex items-center justify-center hover:shadow-lg transition-all"
              >
                <span className="text-lg">↑</span>
              </Button>
            </form>
          </div>
        </div>
        </>
      )}

      {/* Order Automation Chatbox */}
      {showOrderAutomationChatbox && (
        <>
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={handleOrderAutomationClose}></div>
          <div className="fixed bottom-0 right-0 w-full sm:w-96 h-screen sm:h-[600px] sm:rounded-t-3xl sm:rounded-br-none rounded-none glass-card border-2 border-white/30 bg-white dark:bg-slate-950 backdrop-blur-3xl overflow-hidden flex flex-col shadow-2xl z-50">
            <div className="bg-gradient-to-r from-purple-500 to-purple-600 border-b border-purple-400/30 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-purple-400/30 flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-semibold text-white">Order Automation</h3>
                  <p className="text-xs text-purple-100">Auto-process & fulfill orders</p>
                </div>
              </div>
              <button
                onClick={handleOrderAutomationClose}
                className="p-2 hover:bg-purple-400/30 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {orderAutomationMessages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-xs px-4 py-3 rounded-2xl whitespace-pre-wrap transition-all ${
                    msg.sender === 'user'
                      ? 'bg-purple-500 text-white rounded-br-none shadow-md'
                      : 'bg-gray-100 dark:bg-gray-800 text-foreground rounded-bl-none shadow-sm'
                  }`}
                >
                  <p className="text-sm">{msg.text}</p>
                  <p className="text-xs mt-1 opacity-70">{msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-gray-200 dark:border-gray-700 p-4 bg-gray-50 dark:bg-gray-900">
            <form onSubmit={handleOrderAutomationSubmit} className="flex gap-2">
              <Input
                type="text"
                placeholder="Ask about order automation..."
                value={orderAutomationInput}
                onChange={(e) => setOrderAutomationInput(e.target.value)}
                className="flex-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-full text-foreground"
              />
              <Button
                type="submit"
                className="bg-gradient-to-r from-purple-500 to-purple-600 text-white rounded-full w-10 h-10 p-0 flex items-center justify-center hover:shadow-lg transition-all"
              >
                <span className="text-lg">↑</span>
              </Button>
            </form>
          </div>
        </div>
        </>
      )}

      {/* Smart Inventory Chatbox */}
      {showSmartInventoryChatbox && (
        <>
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={handleSmartInventoryClose}></div>
          <div className="fixed bottom-0 right-0 w-full sm:w-96 h-screen sm:h-[600px] sm:rounded-t-3xl sm:rounded-br-none rounded-none glass-card border-2 border-white/30 bg-white dark:bg-slate-950 backdrop-blur-3xl overflow-hidden flex flex-col shadow-2xl z-50">
            <div className="bg-gradient-to-r from-amber-500 to-amber-600 border-b border-amber-400/30 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-amber-400/30 flex items-center justify-center">
                  <BarChart3 className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-semibold text-white">Smart Inventory</h3>
                  <p className="text-xs text-amber-100">Real-time stock tracking</p>
                </div>
              </div>
              <button
                onClick={handleSmartInventoryClose}
                className="p-2 hover:bg-amber-400/30 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {smartInventoryMessages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-xs px-4 py-3 rounded-2xl whitespace-pre-wrap transition-all ${
                    msg.sender === 'user'
                      ? 'bg-amber-500 text-white rounded-br-none shadow-md'
                      : 'bg-gray-100 dark:bg-gray-800 text-foreground rounded-bl-none shadow-sm'
                  }`}
                >
                  <p className="text-sm">{msg.text}</p>
                  <p className="text-xs mt-1 opacity-70">{msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-gray-200 dark:border-gray-700 p-4 bg-gray-50 dark:bg-gray-900">
            <form onSubmit={handleSmartInventorySubmit} className="flex gap-2">
              <Input
                type="text"
                placeholder="Ask about inventory..."
                value={smartInventoryInput}
                onChange={(e) => setSmartInventoryInput(e.target.value)}
                className="flex-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-full text-foreground"
              />
              <Button
                type="submit"
                className="bg-gradient-to-r from-amber-500 to-amber-600 text-white rounded-full w-10 h-10 p-0 flex items-center justify-center hover:shadow-lg transition-all"
              >
                <span className="text-lg">↑</span>
              </Button>
            </form>
          </div>
        </div>
        </>
      )}

      {/* Price Optimizer Chatbox */}
      {showPriceOptimizerChatbox && (
        <>
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={handlePriceOptimizerClose}></div>
          <div className="fixed bottom-0 right-0 w-full sm:w-96 h-screen sm:h-[600px] sm:rounded-t-3xl sm:rounded-br-none rounded-none glass-card border-2 border-white/30 bg-white dark:bg-slate-950 backdrop-blur-3xl overflow-hidden flex flex-col shadow-2xl z-50">
            <div className="bg-gradient-to-r from-rose-500 to-rose-600 border-b border-rose-400/30 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-rose-400/30 flex items-center justify-center">
                  <TrendingUp className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-bold text-white">Price Optimizer</h3>
                  <p className="text-xs text-rose-100">Dynamic pricing engine</p>
                </div>
              </div>
              <button
                onClick={handlePriceOptimizerClose}
                className="p-2 hover:bg-rose-400/30 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {priceOptimizerMessages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-xs px-4 py-3 rounded-2xl whitespace-pre-wrap transition-all ${
                    msg.sender === 'user'
                      ? 'bg-rose-500 text-white rounded-br-none shadow-md'
                      : 'bg-gray-100 dark:bg-gray-800 text-foreground rounded-bl-none shadow-sm'
                  }`}
                >
                  <p className="text-sm">{msg.text}</p>
                  <p className="text-xs mt-1 opacity-70">{msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-gray-200 dark:border-gray-700 p-4 bg-gray-50 dark:bg-gray-900">
            <form onSubmit={handlePriceOptimizerSubmit} className="flex gap-2">
              <Input
                type="text"
                placeholder="Ask about pricing..."
                value={priceOptimizerInput}
                onChange={(e) => setPriceOptimizerInput(e.target.value)}
                className="flex-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-full text-foreground"
              />
              <Button
                type="submit"
                className="bg-gradient-to-r from-rose-500 to-rose-600 text-white rounded-full w-10 h-10 p-0 flex items-center justify-center hover:shadow-lg transition-all"
              >
                <span className="text-lg">↑</span>
              </Button>
            </form>
          </div>
        </div>
        </>
      )}

      {/* Analytics Hub Chatbox */}
      {showAnalyticsHubChatbox && (
        <>
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={handleAnalyticsHubClose}></div>
          <div className="fixed bottom-0 right-0 w-full sm:w-96 h-screen sm:h-[600px] sm:rounded-t-3xl sm:rounded-br-none rounded-none glass-card border-2 border-white/30 bg-white dark:bg-slate-950 backdrop-blur-3xl overflow-hidden flex flex-col shadow-2xl z-50">
            <div className="bg-gradient-to-r from-cyan-500 to-cyan-600 border-b border-cyan-400/30 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-cyan-400/30 flex items-center justify-center">
                  <PieChart className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-bold text-white">Analytics Hub</h3>
                  <p className="text-xs text-cyan-100">Business insights & reports</p>
                </div>
              </div>
              <button
                onClick={handleAnalyticsHubClose}
                className="p-2 hover:bg-cyan-400/30 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {analyticsHubMessages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-xs px-4 py-3 rounded-2xl whitespace-pre-wrap transition-all ${
                    msg.sender === 'user'
                      ? 'bg-cyan-500 text-white rounded-br-none shadow-md'
                      : 'bg-gray-100 dark:bg-gray-800 text-foreground rounded-bl-none shadow-sm'
                  }`}
                >
                  <p className="text-sm">{msg.text}</p>
                  <p className="text-xs mt-1 opacity-70">{msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-gray-200 dark:border-gray-700 p-4 bg-gray-50 dark:bg-gray-900">
            <form onSubmit={handleAnalyticsHubSubmit} className="flex gap-2">
              <Input
                type="text"
                placeholder="Ask about analytics..."
                value={analyticsHubInput}
                onChange={(e) => setAnalyticsHubInput(e.target.value)}
                className="flex-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-full text-foreground"
              />
              <Button
                type="submit"
                className="bg-gradient-to-r from-cyan-500 to-cyan-600 text-white rounded-full w-10 h-10 p-0 flex items-center justify-center hover:shadow-lg transition-all"
              >
                <span className="text-lg">↑</span>
              </Button>
            </form>
          </div>
        </div>
        </>
      )}

      {/* Logout Modal */}
      <LogoutModal
        isOpen={showLogoutModal}
        onConfirm={handleConfirmLogout}
        onCancel={handleCancelLogout}
      />
    </SupplierShell>
  );
};

export default SupplierProductDashboard;
