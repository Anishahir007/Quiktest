import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Firestore,
  collection,
  getDocs,
  query,
  where,
  addDoc,
  Timestamp,
  doc,
  deleteDoc
} from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';

interface Customer {
  id: string;
  name: string;
  email: string;
  phone?: string;
  city?: string;
  state?: string;
  totalOrders?: number;
  totalSpent?: number;
  lastOrderDate?: Date;
  source?: string; // 'CRM', 'Storefront', 'Orders', or combinations
  selected?: boolean;
}

interface Product {
  id: string;
  name: string;
  sku: string;
  price: number;
  photo?: string;
  photos?: string[];
  selected?: boolean;
}

interface Coupon {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minValue: number;
  maxValue?: number;
  validFrom: any;
  validTo: any;
  active: boolean;
  selected?: boolean;
}

interface EmailCampaign {
  id?: string;
  type: 'discount' | 'new_product' | 'announcement' | 'custom';
  subject: string;
  message: string;
  recipients: string[];
  recipientCount?: number;
  selectedProducts?: string[];
  discountCode?: string;
  discountValue?: number;
  discountType?: 'percentage' | 'fixed';
  validUntil?: Date;
  sentAt?: Date;
  status: 'draft' | 'sending' | 'sent' | 'failed';
}

@Component({
  selector: 'app-email-broadcast',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './email-broadcast.component.html',
  styleUrl: './email-broadcast.component.css'
})
export class EmailBroadcastComponent implements OnInit {
  storeId: string = '';
  
  // Customer Management
  customers: Customer[] = [];
  filteredCustomers: Customer[] = [];
  displayedCustomers: Customer[] = [];
  searchTerm: string = '';
  selectAll: boolean = false;
  customersPerPage: number = 20;
  currentCustomerPage: number = 1;
  
  // Product Management
  products: Product[] = [];
  filteredProducts: Product[] = [];
  displayedProducts: Product[] = [];
  productSearchTerm: string = '';
  selectAllProducts: boolean = false;
  productsPerPage: number = 20;
  currentProductPage: number = 1;
  
  // Coupon Management
  coupons: Coupon[] = [];
  filteredCoupons: Coupon[] = [];
  couponSearchTerm: string = '';
  selectedCoupon: Coupon | null = null;
  
  // Campaign Data
  campaignType: 'discount' | 'new_product' | 'announcement' | 'custom' = 'discount';
  emailSubject: string = '';
  emailMessage: string = '';
  
  // Discount Campaign
  discountCode: string = '';
  discountValue: number = 0;
  discountType: 'percentage' | 'fixed' = 'percentage';
  validUntil: string = '';
  
  // UI State
  loading: boolean = false;
  sending: boolean = false;
  activeTab: 'customers' | 'products' | 'message' | 'preview' = 'customers';
  
  // Statistics
  stats = {
    totalCustomers: 0,
    selectedCustomers: 0,
    selectedProducts: 0,
    estimatedReach: 0
  };
  
  // Campaign History
  campaignHistory: EmailCampaign[] = [];
  showHistory: boolean = false;
  showCampaignDetail: boolean = false;
  selectedCampaign: EmailCampaign | null = null;
  
  // Store Info
  storeName: string = 'Your Store';
  
  // Filter Options
  filterOptions = {
    minOrders: 0,
    minSpent: 0,
    city: '',
    state: '',
    source: '',
    lastOrderDays: 0
  };

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private functions: Functions,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    // Get store ID from route - check multiple levels
    const slug = this.route.parent?.parent?.parent?.snapshot.paramMap.get('slug') 
      || this.route.parent?.parent?.snapshot.paramMap.get('slug')
      || this.route.parent?.snapshot.paramMap.get('slug');
    
    if (!slug) {
      console.error('❌ No store slug found in route!');
      alert('Store ID not found. Please navigate from the store dashboard.');
      return;
    }
    
    this.storeId = slug;
    console.log('✅ Store ID set to:', this.storeId);
    
    this.loadStoreName();
    this.loadCustomers();
    this.loadProducts();
    this.loadCoupons();
    this.loadCampaignHistory();
  }

  async loadStoreName(): Promise<void> {
    try {
      const storeQuery = await getDocs(query(
        collection(this.firestore, 'stores'),
        where('slug', '==', this.storeId)
      ));
      
      if (!storeQuery.empty) {
        const storeData = storeQuery.docs[0].data();
        this.storeName = storeData['brandName'] || storeData['companyName'] || storeData['name'] || 'Your Store';
        console.log('📧 Store Name loaded:', this.storeName);
      }
    } catch (error) {
      console.error('❌ Error loading store name:', error);
    }
  }

  // ==================== LOAD DATA ====================
  
  async loadCustomers(): Promise<void> {
    this.loading = true;
    try {
      console.log('🔄 Loading customers from multiple sources...');
      console.log('🏪 Store ID:', this.storeId);
      
      // Source 1: CRM Customers (stores/{storeId}/customers)
      const crmCustomersRef = collection(this.firestore, `stores/${this.storeId}/customers`);
      const crmSnapshot = await getDocs(crmCustomersRef);
      console.log(`📦 CRM snapshot size: ${crmSnapshot.size}`);
      
      const crmCustomers = crmSnapshot.docs.map(doc => {
        const data = doc.data();
        
        // Extract name from various possible fields
        let customerName = data['fullName'] || data['name'];
        
        if (!customerName) {
          const firstName = data['firstName'] || '';
          const lastName = data['lastName'] || '';
          customerName = `${firstName} ${lastName}`.trim();
        }
        
        if (!customerName && data['email']) {
          // Use email username as fallback
          customerName = data['email'].split('@')[0];
        }
        
        if (!customerName) {
          customerName = 'Unknown Customer';
        }
        
        console.log('👤 CRM Customer:', { id: doc.id, email: data['email'], name: customerName });
        
        return {
          id: doc.id,
          name: customerName,
          email: data['email'] || '',
          phone: data['phone'] || '',
          city: data['city'] || '',
          state: data['state'] || '',
          totalOrders: data['totalOrders'] || 0,
          totalSpent: data['totalSpent'] || 0,
          lastOrderDate: data['lastOrderDate']?.toDate?.() || undefined,
          source: 'CRM',
          selected: false
        };
      });
      
      console.log(`📊 Loaded ${crmCustomers.length} CRM customers`);
      
      // Source 2: Extract unique customers from orders
      const ordersRef = collection(this.firestore, `stores/${this.storeId}/orders`);
      const ordersSnapshot = await getDocs(ordersRef);
      console.log(`📦 Orders snapshot size: ${ordersSnapshot.size}`);
      
      const orderCustomersMap = new Map<string, Customer>();
      
      ordersSnapshot.docs.forEach(doc => {
        const order = doc.data();
        const email = order['email'] || order['customer']?.['email'] || '';
        
        if (email && !orderCustomersMap.has(email)) {
          const customer = order['customer'] || {};
          const firstName = order['firstName'] || customer['firstName'] || '';
          const lastName = order['lastName'] || customer['lastName'] || '';
          const fullName = order['customerName'] || `${firstName} ${lastName}`.trim() || email.split('@')[0];
          
          console.log('🛒 Order Customer:', { email, name: fullName });
          
          orderCustomersMap.set(email, {
            id: `order-${email}`,
            name: fullName,
            email: email,
            phone: order['phone'] || customer['phone'] || '',
            city: order['city'] || customer['city'] || '',
            state: order['state'] || customer['state'] || '',
            totalOrders: 0,
            totalSpent: 0,
            lastOrderDate: undefined,
            source: 'Online Store',
            selected: false
          });
        }
        
        // Update order statistics for this customer
        if (email && orderCustomersMap.has(email)) {
          const customer = orderCustomersMap.get(email)!;
          customer.totalOrders = (customer.totalOrders || 0) + 1;
          customer.totalSpent = (customer.totalSpent || 0) + (Number(order['total']) || 0);
          const orderDate = order['createdAt']?.toDate?.() || undefined;
          if (orderDate && (!customer.lastOrderDate || orderDate > customer.lastOrderDate)) {
            customer.lastOrderDate = orderDate;
          }
        }
      });
      
      const orderCustomers = Array.from(orderCustomersMap.values());
      console.log(`📊 Loaded ${orderCustomers.length} customers from orders`);
      
      // Merge all customers and remove duplicates (by email)
      const allCustomersMap = new Map<string, Customer>();
      
      // Add CRM customers first (highest priority)
      crmCustomers.forEach(customer => {
        if (customer.email && customer.email.trim()) {
          allCustomersMap.set(customer.email.toLowerCase(), customer);
        }
      });
      
      console.log(`✅ Added ${allCustomersMap.size} CRM customers to map`);
      
      // Add order customers (merge with existing and update order stats)
      orderCustomers.forEach(orderCustomer => {
        if (orderCustomer.email && orderCustomer.email.trim()) {
          const email = orderCustomer.email.toLowerCase();
          if (allCustomersMap.has(email)) {
            // Update order statistics for existing CRM customer
            const existing = allCustomersMap.get(email)!;
            existing.totalOrders = orderCustomer.totalOrders;
            existing.totalSpent = orderCustomer.totalSpent;
            existing.lastOrderDate = orderCustomer.lastOrderDate;
            if (existing.source && !existing.source.includes('Online Store')) {
              existing.source = 'CRM + Online Store';
            }
          } else {
            // Add new customer from orders
            allCustomersMap.set(email, orderCustomer);
          }
        }
      });
      
      console.log(`✅ Total customers in map: ${allCustomersMap.size}`);
      
      // Convert map to array
      this.customers = Array.from(allCustomersMap.values());
      this.filteredCustomers = [...this.customers];
      this.stats.totalCustomers = this.customers.length;
      this.currentCustomerPage = 1;
      this.updateDisplayedCustomers();
      
      console.log(`✅ Total unique customers: ${this.customers.length}`);
      console.log('📊 Sources breakdown:', {
        crm: crmCustomers.length,
        orders: orderCustomers.length,
        unique: this.customers.length
      });
      
      // Debug: Show first 3 customers
      console.log('🔍 First 3 customers for debugging:', this.customers.slice(0, 3));
      console.log('🔍 Filtered customers count:', this.filteredCustomers.length);
      console.log('🔍 Loading state before setting false:', this.loading);
      
      if (this.customers.length === 0) {
        console.warn('⚠️ No customers found! Check if:');
        console.warn('1. CRM has customers in stores/' + this.storeId + '/customers');
        console.warn('2. Orders exist in stores/' + this.storeId + '/orders');
        console.warn('3. Customers have valid email addresses');
      } else {
        console.log('✅ SUCCESS! Customers loaded and ready to display');
      }
      
    } catch (error) {
      console.error('❌ Error loading customers:', error);
      alert('Failed to load customers. Please check console for details.');
    } finally {
      this.loading = false;
      console.log('🔍 Loading state after setting false:', this.loading);
      console.log('🔍 Active tab:', this.activeTab);
      
      // Force Angular to detect changes
      this.cdr.detectChanges();
      console.log('✅ Change detection triggered');
    }
  }

  async loadProducts(): Promise<void> {
    try {
      console.log('📦 Loading products from:', `stores/${this.storeId}/products`);
      const productsRef = collection(this.firestore, `stores/${this.storeId}/products`);
      const snapshot = await getDocs(productsRef);
      
      console.log(`📦 Products snapshot size: ${snapshot.size}`);
      
      const dataList = snapshot.docs.map(doc => {
        const data = doc.data() as any;
        const photos = Array.isArray(data.photos) ? data.photos : [];
        const photo = data.photo || (photos.length > 0 ? photos[0] : undefined);
        return {
          id: doc.id,
          name: data.name,
          sku: data.sku || '',
          price: Number(data.price) || 0,
          photo,
          photos,
          selected: false
        } as Product;
      });
      this.products = dataList;
      
      this.filteredProducts = [...this.products];
      this.currentProductPage = 1;
      this.updateDisplayedProducts();
      
      console.log(`✅ Loaded ${this.products.length} products`);
    } catch (error) {
      console.error('❌ Error loading products:', error);
    }
  }

  async loadCoupons(): Promise<void> {
    try {
      console.log('🎟️ Loading coupons from:', `stores/${this.storeId}/coupons`);
      const couponsRef = collection(this.firestore, `stores/${this.storeId}/coupons`);
      const snapshot = await getDocs(couponsRef);
      
      console.log(`📦 Coupons snapshot size: ${snapshot.size}`);
      
      this.coupons = snapshot.docs
        .map(doc => ({
          id: doc.id,
          ...doc.data(),
          selected: false
        }) as Coupon)
        .filter(coupon => coupon.active); // Only active coupons
      
      this.filteredCoupons = [...this.coupons];
      
      console.log(`✅ Loaded ${this.coupons.length} active coupons`);
    } catch (error) {
      console.error('❌ Error loading coupons:', error);
    }
  }

  async loadCampaignHistory(): Promise<void> {
    try {
      console.log('📧 Loading campaign history from:', `stores/${this.storeId}/email_campaigns`);
      const campaignsRef = collection(this.firestore, `stores/${this.storeId}/email_campaigns`);
      const snapshot = await getDocs(query(campaignsRef));
      
      this.campaignHistory = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          type: data['type'],
          subject: data['subject'],
          message: data['message'],
          recipients: data['recipients'],
          recipientCount: data['recipientCount'],
          selectedProducts: data['selectedProducts'],
          discountCode: data['discountCode'],
          discountValue: data['discountValue'],
          discountType: data['discountType'],
          validUntil: data['validUntil']?.toDate(),
          sentAt: data['sentAt']?.toDate(),
          status: data['status']
        } as EmailCampaign;
      });
      
      console.log(`✅ Loaded ${this.campaignHistory.length} campaigns`);
    } catch (error) {
      console.error('❌ Error loading campaign history:', error);
    }
  }

  // ==================== CUSTOMER SELECTION ====================
  
  toggleSelectAll(): void {
    this.filteredCustomers.forEach(customer => {
      customer.selected = this.selectAll;
    });
    this.updateStats();
  }

  toggleCustomer(customer: Customer): void {
    customer.selected = !customer.selected;
    this.selectAll = this.filteredCustomers.every(c => c.selected);
    this.updateStats();
  }

  /** Call when any customer checkbox is toggled (ngModelChange) so stats and Next button update. */
  onCustomerSelectionChange(): void {
    this.selectAll = this.filteredCustomers.length > 0 && this.filteredCustomers.every(c => c.selected);
    this.updateStats();
  }

  searchCustomers(): void {
    const term = this.searchTerm.toLowerCase();
    this.filteredCustomers = this.customers.filter(customer =>
      customer.name?.toLowerCase().includes(term) ||
      customer.email?.toLowerCase().includes(term) ||
      customer.phone?.includes(term) ||
      customer.city?.toLowerCase().includes(term)
    );
    this.currentCustomerPage = 1;
    this.updateDisplayedCustomers();
  }

  updateDisplayedCustomers(): void {
    const endIndex = this.currentCustomerPage * this.customersPerPage;
    this.displayedCustomers = this.filteredCustomers.slice(0, endIndex);
  }

  loadMoreCustomers(): void {
    this.currentCustomerPage++;
    this.updateDisplayedCustomers();
  }

  hasMoreCustomers(): boolean {
    return this.displayedCustomers.length < this.filteredCustomers.length;
  }

  applyFilters(): void {
    this.filteredCustomers = this.customers.filter(customer => {
      let match = true;
      
      if (this.filterOptions.minOrders > 0) {
        match = match && (customer.totalOrders || 0) >= this.filterOptions.minOrders;
      }
      
      if (this.filterOptions.minSpent > 0) {
        match = match && (customer.totalSpent || 0) >= this.filterOptions.minSpent;
      }
      
      if (this.filterOptions.city) {
        match = match && customer.city?.toLowerCase() === this.filterOptions.city.toLowerCase();
      }
      
      if (this.filterOptions.state) {
        match = match && customer.state?.toLowerCase() === this.filterOptions.state.toLowerCase();
      }
      
      if (this.filterOptions.source) {
        match = match && (customer.source?.includes(this.filterOptions.source) || false);
      }
      
      if (this.filterOptions.lastOrderDays > 0 && customer.lastOrderDate) {
        const daysSinceOrder = Math.floor((new Date().getTime() - new Date(customer.lastOrderDate).getTime()) / (1000 * 60 * 60 * 24));
        match = match && daysSinceOrder <= this.filterOptions.lastOrderDays;
      }
      
      return match;
    });
    
    this.currentCustomerPage = 1;
    this.updateDisplayedCustomers();
    this.updateStats();
  }

  clearFilters(): void {
    this.filterOptions = {
      minOrders: 0,
      minSpent: 0,
      city: '',
      state: '',
      source: '',
      lastOrderDays: 0
    };
    this.filteredCustomers = [...this.customers];
    this.currentCustomerPage = 1;
    this.updateDisplayedCustomers();
    this.updateStats();
  }

  // ==================== PRODUCT SELECTION ====================
  
  toggleSelectAllProducts(): void {
    this.filteredProducts.forEach(product => {
      product.selected = this.selectAllProducts;
    });
    this.updateStats();
  }

  toggleProduct(product: Product): void {
    product.selected = !product.selected;
    this.selectAllProducts = this.filteredProducts.every(p => p.selected);
    this.updateStats();
  }

  searchProducts(): void {
    const term = this.productSearchTerm.toLowerCase();
    this.filteredProducts = this.products.filter(product =>
      product.name?.toLowerCase().includes(term) ||
      product.sku?.toLowerCase().includes(term)
    );
    this.currentProductPage = 1;
    this.updateDisplayedProducts();
  }

  updateDisplayedProducts(): void {
    const endIndex = this.currentProductPage * this.productsPerPage;
    this.displayedProducts = this.filteredProducts.slice(0, endIndex);
  }

  loadMoreProducts(): void {
    this.currentProductPage++;
    this.updateDisplayedProducts();
  }

  hasMoreProducts(): boolean {
    return this.displayedProducts.length < this.filteredProducts.length;
  }

  // ==================== COUPON SELECTION ====================
  
  selectCoupon(coupon: Coupon): void {
    this.selectedCoupon = coupon;
    this.discountCode = coupon.code;
    this.discountValue = coupon.discountValue;
    this.discountType = coupon.discountType;
    
    // Set valid until date
    if (coupon.validTo) {
      const date = coupon.validTo.toDate ? coupon.validTo.toDate() : new Date(coupon.validTo);
      this.validUntil = date.toISOString().split('T')[0];
    }
    
    console.log('✅ Coupon selected:', coupon.code);
  }

  searchCoupons(): void {
    const term = this.couponSearchTerm.toLowerCase();
    this.filteredCoupons = this.coupons.filter(coupon =>
      coupon.code?.toLowerCase().includes(term)
    );
  }

  // ==================== CAMPAIGN TEMPLATES ====================
  
  onCampaignTypeChange(): void {
    switch (this.campaignType) {
      case 'discount':
        this.emailSubject = '🎉 Exclusive Discount Just for You!';
        this.emailMessage = `Dear Customer,\n\nWe're excited to offer you an exclusive discount!\n\nUse code: [DISCOUNT_CODE] to get [DISCOUNT_VALUE] off your next purchase.\n\nValid until: [VALID_UNTIL]\n\nShop now at our store!\n\nBest regards,\n[STORE_NAME]`;
        break;
      
      case 'new_product':
        this.emailSubject = '✨ New Arrivals - Check Out Our Latest Collection!';
        this.emailMessage = `Dear Customer,\n\nWe're thrilled to introduce our newest products!\n\n[PRODUCT_LIST]\n\nVisit our store to explore the full collection.\n\nBest regards,\n[STORE_NAME]`;
        break;
      
      case 'announcement':
        this.emailSubject = '📢 Important Announcement from [STORE_NAME]';
        this.emailMessage = `Dear Customer,\n\nWe have an important update to share with you.\n\n[YOUR_MESSAGE_HERE]\n\nThank you for being a valued customer!\n\nBest regards,\n[STORE_NAME]`;
        break;
      
      case 'custom':
        this.emailSubject = '';
        this.emailMessage = '';
        break;
    }
  }

  // ==================== PREVIEW & SEND ====================
  
  getEmailPreview(): string {
    let preview = this.emailMessage;
    
    // Replace placeholders
    preview = preview.replace(/\[DISCOUNT_CODE\]/g, this.discountCode || 'DISCOUNT10');
    preview = preview.replace(/\[DISCOUNT_VALUE\]/g, this.discountType === 'percentage' 
      ? `${this.discountValue}%` 
      : `₹${this.discountValue}`);
    preview = preview.replace(/\[VALID_UNTIL\]/g, this.validUntil || 'Limited time');
    preview = preview.replace(/\[STORE_NAME\]/g, this.storeName);
    preview = preview.replace(/\[CUSTOMER_NAME\]/g, 'Customer Name');
    
    // Add product list
    const selectedProducts = this.products.filter(p => p.selected);
    if (selectedProducts.length > 0) {
      const productList = selectedProducts.map(p => `• ${p.name} - ₹${p.price}`).join('\n');
      preview = preview.replace(/\[PRODUCT_LIST\]/g, productList);
    }
    
    return preview;
  }

  async sendCampaign(): Promise<void> {
    // Validation
    const selectedCustomers = this.customers.filter(c => c.selected);
    
    if (selectedCustomers.length === 0) {
      alert('Please select at least one customer');
      return;
    }
    
    if (!this.emailSubject.trim()) {
      alert('Please enter email subject');
      return;
    }
    
    if (!this.emailMessage.trim()) {
      alert('Please enter email message');
      return;
    }
    
    if (this.campaignType === 'discount' && !this.discountCode) {
      alert('Please enter discount code');
      return;
    }
    
    const confirmed = confirm(`Send email to ${selectedCustomers.length} customers?`);
    if (!confirmed) return;
    
    this.sending = true;
    
    try {
      // Build campaign object without undefined fields
      const campaignData: any = {
        type: this.campaignType,
        subject: this.emailSubject,
        message: this.getEmailPreview(),
        recipients: selectedCustomers.map(c => c.email),
        recipientCount: selectedCustomers.length,
        sentAt: Timestamp.now(),
        status: 'sent',
        createdAt: Timestamp.now()
      };
      
      // Only add fields if they have values
      if (this.products.filter(p => p.selected).length > 0) {
        campaignData.selectedProducts = this.products.filter(p => p.selected).map(p => p.id);
      }
      
      if (this.discountCode) {
        campaignData.discountCode = this.discountCode;
      }
      
      if (this.discountValue) {
        campaignData.discountValue = this.discountValue;
      }
      
      if (this.discountType) {
        campaignData.discountType = this.discountType;
      }
      
      if (this.validUntil) {
        campaignData.validUntil = Timestamp.fromDate(new Date(this.validUntil));
      }
      
      // Save campaign to Firestore
      const campaignsRef = collection(this.firestore, `stores/${this.storeId}/email_campaigns`);
      const campaignDoc = await addDoc(campaignsRef, campaignData);
      
      console.log('✅ Campaign saved successfully with ID:', campaignDoc.id);
      
      // Send actual emails via backend
      try {
        await this.sendEmailsViaBackend(campaignData, selectedCustomers);
        alert(`✅ Campaign sent successfully to ${selectedCustomers.length} customers!`);
      } catch (emailError) {
        console.error('❌ Error sending emails:', emailError);
        alert(`⚠️ Campaign saved but email sending failed. Please check email settings.\n\nError: ${emailError}`);
      }
      
      // Reset form
      this.resetForm();
      this.loadCampaignHistory();
      
    } catch (error) {
      console.error('Error sending campaign:', error);
      alert('Failed to send campaign. Please try again.');
    } finally {
      this.sending = false;
    }
  }

  resetForm(): void {
    this.campaignType = 'discount';
    this.emailSubject = '';
    this.emailMessage = '';
    this.discountCode = '';
    this.discountValue = 0;
    this.validUntil = '';
    this.customers.forEach(c => c.selected = false);
    this.products.forEach(p => p.selected = false);
    this.selectAll = false;
    this.selectAllProducts = false;
    this.activeTab = 'customers';
    this.updateStats();
  }

  // ==================== EMAIL SENDING ====================
  
  async sendEmailsViaBackend(campaignData: any, customers: Customer[]): Promise<void> {
    console.log('📧 Sending bulk emails via Firebase Cloud Function...');
    
    // Get store settings for email configuration
    const storeDoc = await getDocs(query(
      collection(this.firestore, 'stores'),
      where('slug', '==', this.storeId)
    ));
    
    if (storeDoc.empty) {
      throw new Error('Store not found');
    }
    
    const storeData = storeDoc.docs[0].data();
    const storeName = storeData['brandName'] || storeData['companyName'] || 'Your Store';
    
    console.log('📧 Store Name:', storeName);
    console.log('📧 Recipients:', customers.length);
    
    // Prepare selected products details
    const selectedProducts = this.products.filter(p => p.selected).map(p => ({
      name: p.name,
      price: p.price,
      image: p.photo || ''
    }));
    
    // Prepare discount details
    const discountDetails = this.discountCode ? {
      code: this.discountCode,
      value: this.discountValue,
      type: this.discountType,
      validUntil: this.validUntil
    } : null;
    
    console.log('📧 Campaign Details:', {
      type: this.campaignType,
      products: selectedProducts.length,
      hasDiscount: !!discountDetails
    });
    
    // Use Firebase Cloud Function (same as purchase module)
    const sendBulkEmailFunction = httpsCallable(this.functions, 'sendBulkEmail');
    
    // Send emails in batches to avoid timeout
    const batchSize = 50;
    let successCount = 0;
    let failCount = 0;
    
    for (let i = 0; i < customers.length; i += batchSize) {
      const batch = customers.slice(i, i + batchSize);
      
      try {
        console.log(`📧 Sending batch ${Math.floor(i / batchSize) + 1} (${batch.length} emails)...`);
        
        const result = await sendBulkEmailFunction({
          storeId: this.storeId,
          recipients: batch.map(c => ({
            email: c.email,
            name: c.name
          })),
          subject: campaignData.subject,
          body: campaignData.message,
          storeName: storeName,
          campaignType: this.campaignType,
          products: selectedProducts,
          discount: discountDetails
        });
        
        if (result.data && (result.data as any).success) {
          successCount += batch.length;
          console.log(`✅ Batch ${Math.floor(i / batchSize) + 1} sent successfully`);
        } else {
          failCount += batch.length;
          console.error(`❌ Batch ${Math.floor(i / batchSize) + 1} failed`);
        }
      } catch (error) {
        failCount += batch.length;
        console.error(`❌ Error sending batch ${Math.floor(i / batchSize) + 1}:`, error);
      }
    }
    
    console.log(`📊 Email Results: ${successCount} sent, ${failCount} failed`);
    
    if (failCount > 0 && successCount === 0) {
      throw new Error('All emails failed to send. Please check email settings in Store Profile.');
    }
    
    if (failCount > 0) {
      throw new Error(`Partially sent: ${successCount} succeeded, ${failCount} failed`);
    }
  }
  
  // ==================== UTILITIES ====================
  
  updateStats(): void {
    this.stats.selectedCustomers = this.customers.filter(c => c.selected).length;
    this.stats.selectedProducts = this.products.filter(p => p.selected).length;
    this.stats.estimatedReach = this.stats.selectedCustomers;
  }

  setActiveTab(tab: 'customers' | 'products' | 'message' | 'preview'): void {
    // Get current tab index
    const tabs: Array<'customers' | 'products' | 'message' | 'preview'> = ['customers', 'products', 'message', 'preview'];
    const currentIndex = tabs.indexOf(this.activeTab);
    const targetIndex = tabs.indexOf(tab);
    
    // If moving forward, validate current tab
    if (targetIndex > currentIndex) {
      if (!this.canProceedToNextTab()) {
        this.showValidationError();
        return;
      }
      
      // Validate all tabs between current and target
      for (let i = currentIndex; i < targetIndex; i++) {
        this.activeTab = tabs[i];
        if (!this.canProceedToNextTab()) {
          this.activeTab = tabs[currentIndex]; // Revert
          this.showValidationError();
          return;
        }
      }
    }
    
    // Allow tab change
    this.activeTab = tab;
  }

  showValidationError(): void {
    switch (this.activeTab) {
      case 'customers':
        alert('⚠️ Please select at least one customer to continue');
        break;
      case 'products':
        alert('⚠️ Please select at least one product for this campaign type');
        break;
      case 'message':
        alert('⚠️ Please enter both email subject and message to continue');
        break;
    }
  }

  canProceedToNextTab(): boolean {
    switch (this.activeTab) {
      case 'customers':
        return this.stats.selectedCustomers > 0;
      case 'products':
        return this.campaignType !== 'new_product' || this.stats.selectedProducts > 0;
      case 'message':
        return this.emailSubject.trim().length > 0 && this.emailMessage.trim().length > 0;
      default:
        return true;
    }
  }

  nextTab(): void {
    const tabs: Array<'customers' | 'products' | 'message' | 'preview'> = ['customers', 'products', 'message', 'preview'];
    const currentIndex = tabs.indexOf(this.activeTab);
    if (currentIndex < tabs.length - 1 && this.canProceedToNextTab()) {
      this.activeTab = tabs[currentIndex + 1];
    }
  }

  previousTab(): void {
    const tabs: Array<'customers' | 'products' | 'message' | 'preview'> = ['customers', 'products', 'message', 'preview'];
    const currentIndex = tabs.indexOf(this.activeTab);
    if (currentIndex > 0) {
      this.activeTab = tabs[currentIndex - 1];
    }
  }

  // ==================== CREATE CAMPAIGN ====================
  
  openCreateCampaign(): void {
    // Reset form and start fresh campaign
    this.resetForm();
    this.activeTab = 'customers';
    this.showHistory = false;
    
    // Show success message
    alert('✨ New Campaign Started!\n\nFollow the steps:\n1. Select customers\n2. Choose products (optional)\n3. Write your message\n4. Preview & Send');
  }

  // ==================== HISTORY ====================
  
  toggleHistory(): void {
    this.showHistory = !this.showHistory;
    if (this.showHistory) {
      this.loadCampaignHistory();
    }
  }

  viewCampaignDetail(campaign: EmailCampaign): void {
    this.selectedCampaign = campaign;
    this.showCampaignDetail = true;
    this.showHistory = false;
  }

  closeCampaignDetail(): void {
    this.showCampaignDetail = false;
    this.selectedCampaign = null;
    this.showHistory = true;
  }

  // ==================== STORE NAME REPLACEMENT ====================
  
  insertStoreName(): void {
    this.emailMessage += '[STORE_NAME]';
  }

  insertCustomerName(): void {
    this.emailMessage += '[CUSTOMER_NAME]';
  }
}
