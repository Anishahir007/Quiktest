import { CommonModule } from '@angular/common';
import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Firestore, addDoc, collection, getDocs, query, orderBy, doc, updateDoc } from '@angular/fire/firestore';
import { ToastService } from '../../services/toast.service';

type MasterType = 'product' | 'fabric' | 'vendor';

interface ProductMaster {
  id: string;
  productCode: string;
  productName: string;
  category: string;
  uom: string;
  productType: 'Single' | 'Combo';
  components?: ProductBomRow[];
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: any;
}

interface ProductBomRow {
  componentProductId: string;
  quantity: number;
  componentProductCode?: string;
  componentProductName?: string;
}

interface FabricMaster {
  id: string;
  fabricCode: string;
  fabricName: string;
  color: string;
  fabricType: 'Woven' | 'Knit' | 'Other';
  composition: string;
  gsm: number;
  width: number;
  shrinkagePct?: number;
  rate?: number;
  hsnCode?: string;
  uom: string;
  defaultWastagePct: number;
  extraOrderAllowancePct: number;
  preferredVendorId?: string;
  minOrderQty?: number;
  leadTimeDays?: number;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: any;
}

interface VendorMaster {
  id: string;
  sourceVendorId?: string;
  vendorCode: string;
  vendorName: string;
  vendorType: string;
  gstin: string;
  phone: string;
  email: string;
  address: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt?: any;
}

interface PurchaseVendor {
  id: string;
  vendorUniqueId?: string;
  vendorCode?: string;
  name: string;
  gstin?: string;
  phone?: string;
  email?: string;
  address?: string;
  status?: string;
}

@Component({
  selector: 'app-manufacture-master',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './manufacture-master.component.html',
  styleUrls: ['./manufacture-master.component.css'],
  encapsulation: ViewEncapsulation.None
})
export class ManufactureMasterComponent implements OnInit {
  storeId = '';
  loading = true;
  activeType: MasterType = 'product';
  showAddModal = false;
  showQuickProductModal = false;

  products: ProductMaster[] = [];
  fabrics: FabricMaster[] = [];
  vendors: VendorMaster[] = [];
  purchaseVendors: PurchaseVendor[] = [];

  // Unified add form
  formType: MasterType = 'product';
  form: Record<string, any> = {};
  quickProductForm: Record<string, any> = {
    productName: '',
    productType: 'Single',
    category: '',
    uom: 'PCS'
  };

  sampleOrderQty: number | null = null;
  vendorTypeOptions: string[] = [
    'Fabric Supplier',
    'Trims Supplier',
    'Packaging Supplier',
    'Job Worker',
    'Cutting Unit',
    'Stitching Unit',
    'Dyeing Unit',
    'Printing Unit',
    'Embroidery Unit',
    'Washing Unit',
    'Finishing Unit',
    'Transport / Logistics',
    'QC / Inspection',
    'Machinery Supplier',
    'Maintenance Vendor'
  ];

  private resolvePurchaseVendorCode(v: PurchaseVendor): string {
    return String(
      v.vendorUniqueId ||
      v.vendorCode ||
      `VND-${String(v.id || '').slice(0, 8).toUpperCase()}`
    );
  }

  private generateProductCode(): string {
    const ts = Date.now().toString(36).toUpperCase();
    const rnd = Math.random().toString(36).slice(2, 5).toUpperCase();
    return `PRD-${ts}-${rnd}`;
  }

  createEmptyBomRow(): ProductBomRow {
    return {
      componentProductId: '',
      quantity: 1
    };
  }

  get availableComponentProducts(): ProductMaster[] {
    return this.products.filter((p) => (p.productType || 'Single') === 'Single');
  }

  constructor(
    private route: ActivatedRoute,
    private firestore: Firestore,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    const slug =
      this.route.parent?.parent?.snapshot.paramMap.get('slug') ??
      this.route.parent?.snapshot.paramMap.get('slug') ??
      this.route.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store', 'error');
      return;
    }
    this.storeId = slug;
    this.bindCollections();
    this.resetForm();
  }

  private async bindCollections(): Promise<void> {
    const productsRef = query(collection(this.firestore, `stores/${this.storeId}/manufactureMasterProducts`), orderBy('createdAt', 'desc'));
    const fabricsRef = query(collection(this.firestore, `stores/${this.storeId}/manufactureMasterFabrics`), orderBy('createdAt', 'desc'));
    const vendorsRef = query(collection(this.firestore, `stores/${this.storeId}/manufactureMasterVendors`), orderBy('createdAt', 'desc'));
    const purchaseVendorsRef = collection(this.firestore, `stores/${this.storeId}/vendors`);

    const productsSnap = await getDocs(productsRef);
    this.products = productsSnap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        productCode: String(data.productCode ?? ''),
        productName: String(data.productName ?? ''),
        category: String(data.category ?? ''),
        uom: String(data.uom ?? 'PCS'),
        productType: (data.productType as 'Single' | 'Combo') || 'Single',
        components: Array.isArray(data.components) ? data.components : [],
        status: (data.status as any) || 'ACTIVE',
        createdAt: data.createdAt
      };
    });
    this.loading = false;

    const fabricsSnap = await getDocs(fabricsRef);
    this.fabrics = fabricsSnap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        fabricCode: String(data.fabricCode ?? ''),
        fabricName: String(data.fabricName ?? ''),
        color: String(data.color ?? ''),
        fabricType: (String(data.fabricType ?? 'Woven') as 'Woven' | 'Knit' | 'Other'),
        composition: String(data.composition ?? ''),
        gsm: Number(data.gsm || 0),
        width: Number(data.width || 0),
        shrinkagePct: data.shrinkagePct != null ? Number(data.shrinkagePct) : undefined,
        rate: data.rate != null ? Number(data.rate) : undefined,
        hsnCode: data.hsnCode ? String(data.hsnCode) : undefined,
        uom: String(data.uom ?? 'METER'),
        defaultWastagePct: Number(data.defaultWastagePct || 0),
        extraOrderAllowancePct: Number(data.extraOrderAllowancePct || 0),
        preferredVendorId: data.preferredVendorId ? String(data.preferredVendorId) : undefined,
        minOrderQty: data.minOrderQty != null ? Number(data.minOrderQty) : undefined,
        leadTimeDays: data.leadTimeDays != null ? Number(data.leadTimeDays) : undefined,
        status: (data.status as any) || 'ACTIVE',
        createdAt: data.createdAt
      };
    });

    const vendorsSnap = await getDocs(vendorsRef);
    this.vendors = vendorsSnap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        sourceVendorId: data.sourceVendorId ? String(data.sourceVendorId) : undefined,
        vendorCode: String(data.vendorCode ?? ''),
        vendorName: String(data.vendorName ?? ''),
        vendorType: String(data.vendorType ?? ''),
        gstin: String(data.gstin ?? ''),
        phone: String(data.phone ?? ''),
        email: String(data.email ?? ''),
        address: String(data.address ?? ''),
        status: (data.status as any) || 'ACTIVE',
        createdAt: data.createdAt
      };
    });

    const purchaseVendorsSnap = await getDocs(purchaseVendorsRef);
    this.purchaseVendors = purchaseVendorsSnap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        vendorUniqueId: data.vendorUniqueId ? String(data.vendorUniqueId) : undefined,
        vendorCode: data.vendorCode ? String(data.vendorCode) : undefined,
        name: String(data.name ?? ''),
        gstin: data.gstin ? String(data.gstin) : '',
        phone: data.phone ? String(data.phone) : '',
        email: data.email ? String(data.email) : '',
        address: data.address ? String(data.address) : '',
        status: data.status ? String(data.status) : ''
      };
    });
  }

  setActiveType(type: MasterType): void {
    this.activeType = type;
  }

  openAddModal(): void {
    this.showAddModal = true;
    this.resetForm();
  }

  closeAddModal(): void {
    this.showAddModal = false;
  }

  onFormTypeChange(): void {
    this.resetForm();
  }

  onPurchaseVendorChange(): void {
    const sourceVendorId = String(this.form['sourceVendorId'] || '');
    if (!sourceVendorId) return;
    const picked = this.purchaseVendors.find((v) => v.id === sourceVendorId);
    if (!picked) return;
    this.form = {
      ...this.form,
      sourceVendorId,
      vendorCode: this.resolvePurchaseVendorCode(picked),
      vendorName: picked.name || '',
      vendorType: this.form['vendorType'] || 'Fabric Supplier',
      gstin: picked.gstin || '',
      phone: picked.phone || '',
      email: picked.email || '',
      address: picked.address || '',
      status: (picked.status || 'active').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE'
    };
  }

  onProductTypeChange(): void {
    const productType = String(this.form['productType'] || 'Single');
    if (productType === 'Combo') {
      if (!Array.isArray(this.form['components']) || this.form['components'].length === 0) {
        this.form['components'] = [this.createEmptyBomRow()];
      }
    } else {
      this.form['components'] = [];
    }
  }

  openQuickProductModal(): void {
    this.quickProductForm = {
      productName: '',
      productType: 'Single',
      category: '',
      uom: 'PCS'
    };
    this.showQuickProductModal = true;
  }

  closeQuickProductModal(): void {
    this.showQuickProductModal = false;
  }

  async saveQuickProduct(): Promise<void> {
    if (!String(this.quickProductForm['productName'] || '').trim()) {
      this.toast.show('Product name is required', 'error');
      return;
    }
    await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureMasterProducts`), {
      productCode: this.generateProductCode(),
      productName: String(this.quickProductForm['productName'] || '').trim(),
      category: String(this.quickProductForm['category'] || '').trim(),
      uom: String(this.quickProductForm['uom'] || 'PCS'),
      productType: 'Single',
      components: [],
      status: 'ACTIVE',
      createdAt: new Date()
    });
    this.toast.show('Product added', 'success');
    this.closeQuickProductModal();
  }

  addBomRow(): void {
    if (!Array.isArray(this.form['components'])) this.form['components'] = [];
    this.form['components'].push(this.createEmptyBomRow());
  }

  removeBomRow(index: number): void {
    if (!Array.isArray(this.form['components'])) return;
    this.form['components'].splice(index, 1);
  }

  isComponentDuplicate(componentProductId: string, rowIndex: number): boolean {
    if (!componentProductId) return false;
    const rows: ProductBomRow[] = Array.isArray(this.form['components']) ? this.form['components'] : [];
    return rows.some((r, i) => i !== rowIndex && r.componentProductId === componentProductId);
  }

  private resetForm(): void {
    switch (this.formType) {
      case 'product':
        this.form = {
          productCode: this.generateProductCode(),
          productName: '',
          category: '',
          uom: 'PCS',
          productType: 'Single',
          components: [],
          status: 'ACTIVE'
        };
        break;
      case 'fabric':
        this.form = {
          fabricCode: '',
          fabricName: '',
          color: '',
          fabricType: 'Woven',
          composition: '',
          gsm: null,
          width: null,
          shrinkagePct: null,
          rate: null,
          hsnCode: '',
          uom: 'METER',
          defaultWastagePct: 5,
          extraOrderAllowancePct: 10,
          preferredVendorId: '',
          minOrderQty: null,
          leadTimeDays: null,
          status: 'ACTIVE'
        };
        break;
      case 'vendor':
        this.form = {
          sourceVendorId: '',
          vendorCode: '',
          vendorName: '',
          vendorType: 'Fabric Supplier',
          gstin: '',
          phone: '',
          email: '',
          address: '',
          status: 'ACTIVE'
        };
        break;
    }
  }

  async saveMaster(): Promise<void> {
    try {
      switch (this.formType) {
        case 'product':
          if (!String(this.form['productName'] || '').trim()) return this.toast.show('Product name is required', 'error');
          const productType = String(this.form['productType'] || 'Single') as 'Single' | 'Combo';
          const rawComponents: ProductBomRow[] = Array.isArray(this.form['components']) ? this.form['components'] : [];
          const validComponents = rawComponents.filter((r) => String(r.componentProductId || '').trim() && Number(r.quantity || 0) > 0);

          if (productType === 'Combo') {
            if (!validComponents.length) return this.toast.show('At least 1 component is required for Combo product', 'error');
            const set = new Set<string>();
            for (const r of validComponents) {
              if (set.has(r.componentProductId)) return this.toast.show('Duplicate components are not allowed', 'error');
              set.add(r.componentProductId);
            }
          }

          const bomPayload = productType === 'Combo'
            ? validComponents.map((r) => {
                const p = this.products.find((x) => x.id === r.componentProductId);
                return {
                  componentProductId: r.componentProductId,
                  quantity: Number(r.quantity || 0),
                  componentProductCode: p?.productCode || '',
                  componentProductName: p?.productName || ''
                };
              })
            : [];

          await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureMasterProducts`), {
            productCode: String(this.form['productCode'] || '').trim(),
            productName: String(this.form['productName'] || '').trim(),
            category: String(this.form['category'] || '').trim(),
            uom: String(this.form['uom'] || 'PCS'),
            productType,
            components: bomPayload,
            status: this.form['status'] || 'ACTIVE',
            createdAt: new Date()
          });
          break;
        case 'fabric':
          if (!String(this.form['fabricName'] || '').trim()) return this.toast.show('Fabric name is required', 'error');
          await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureMasterFabrics`), {
            fabricCode: String(this.form['fabricCode'] || '').trim(),
            fabricName: String(this.form['fabricName'] || '').trim(),
            color: String(this.form['color'] || '').trim(),
            fabricType: String(this.form['fabricType'] || 'Woven'),
            composition: String(this.form['composition'] || '').trim(),
            gsm: Number(this.form['gsm'] || 0),
            width: Number(this.form['width'] || 0),
            shrinkagePct: this.form['shrinkagePct'] != null ? Number(this.form['shrinkagePct']) : null,
            rate: this.form['rate'] != null ? Number(this.form['rate']) : null,
            hsnCode: String(this.form['hsnCode'] || '').trim(),
            uom: String(this.form['uom'] || 'METER'),
            defaultWastagePct: Number(this.form['defaultWastagePct'] || 0),
            extraOrderAllowancePct: Number(this.form['extraOrderAllowancePct'] || 0),
            preferredVendorId: this.form['preferredVendorId'] || null,
            minOrderQty: this.form['minOrderQty'] != null ? Number(this.form['minOrderQty']) : null,
            leadTimeDays: this.form['leadTimeDays'] != null ? Number(this.form['leadTimeDays']) : null,
            status: this.form['status'] || 'ACTIVE',
            createdAt: new Date()
          });
          break;
        case 'vendor':
          if (!String(this.form['sourceVendorId'] || '').trim()) return this.toast.show('Please select existing vendor', 'error');
          const vendorPayload = {
            sourceVendorId: String(this.form['sourceVendorId'] || '').trim(),
            vendorCode: String(this.form['vendorCode'] || '').trim(),
            vendorName: String(this.form['vendorName'] || '').trim(),
            vendorType: String(this.form['vendorType'] || '').trim(),
            gstin: String(this.form['gstin'] || '').trim(),
            phone: String(this.form['phone'] || '').trim(),
            email: String(this.form['email'] || '').trim(),
            address: String(this.form['address'] || '').trim(),
            status: this.form['status'] || 'ACTIVE',
            updatedAt: new Date()
          };
          const existingMasterVendor = this.vendors.find((v) => v.sourceVendorId && v.sourceVendorId === vendorPayload.sourceVendorId);
          if (existingMasterVendor?.id) {
            const vendorRef = doc(this.firestore, `stores/${this.storeId}/manufactureMasterVendors/${existingMasterVendor.id}`);
            await updateDoc(vendorRef, vendorPayload as any);
          } else {
            await addDoc(collection(this.firestore, `stores/${this.storeId}/manufactureMasterVendors`), {
              ...vendorPayload,
              createdAt: new Date()
            });
          }
          break;
      }
      this.toast.show('Master saved', 'success');
      this.closeAddModal();
    } catch (e) {
      console.error(e);
      this.toast.show('Failed to save master', 'error');
    }
  }

  getVisibleList(): any[] {
    switch (this.activeType) {
      case 'product':
        return this.products;
      case 'fabric':
        return this.fabrics;
      case 'vendor':
        return this.vendors;
    }
  }

  getPlannedFabricQty(baseQty: number | null, fabric: FabricMaster | null): number {
    const qty = Number(baseQty || 0);
    if (!fabric || qty <= 0) return 0;
    const factor = 1 + (Number(fabric.defaultWastagePct || 0) + Number(fabric.extraOrderAllowancePct || 0)) / 100;
    return Math.ceil(qty * factor);
  }
}

