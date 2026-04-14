import { Component, OnInit } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, collection, getDocs, doc, getDoc, addDoc, updateDoc, Timestamp, query, orderBy, limit } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';

  interface JobSlipForm {
  jobSlipDate: string;
  jobSlipNo: string;
  jobType: string;
  agentId?: string;
  agentName?: string;
  garmentStyle?: string;
  process: string;
  karigarId: string;
  karigarName?: string;
  laborRate: number;
  estLaborCost: number;
  plannedQty: number;
  targetDueDate?: string;
  instructions?: string;
  priority: string;
  printOnSave: boolean;
  materials: Array<{
    materialName: string;
    quantity: number;
    unit?: string;
    stock?: number;
  }>;
  designImage?: string;
}

@Component({
  selector: 'app-create-job-slip',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  templateUrl: './create-job-slip.component.html',
  styleUrls: ['./create-job-slip.component.css']
})
export class CreateJobSlipComponent implements OnInit {
  storeId = '';
  jobSlipId?: string;
  isEditMode = false;
  loading = false;
  
  form: JobSlipForm = {
    jobSlipDate: new Date().toISOString().split('T')[0],
    jobSlipNo: '',
    jobType: 'Fresh Order',
    process: 'Stitching',
    karigarId: '',
    laborRate: 0,
    estLaborCost: 0,
    plannedQty: 0,
    priority: 'Normal',
    printOnSave: false,
    materials: []
  };
  
  // Options
  jobTypes = ['Fresh Order', 'Replenishment', 'Sample'];
  processes = ['Stitching', 'Embroidery', 'Finishing', 'Cutting', 'Packing'];
  priorities = ['Normal', 'High', 'Urgent'];
  
  // Data lists
  karigars: any[] = [];
  agents: any[] = [];
  garments: any[] = [];
  materials: any[] = [];
  
  // Material selection
  selectedMaterialId: string = '';
  materialQuantity: number = 0;
  
  // New material modal
  showNewMaterialModal = false;
  newMaterialForm = {
    materialName: '',
    unit: 'Pcs',
    openingStock: 0
  };
  
  materialUnits = ['Pcs', 'Kg', 'Meter', 'Cones', 'Rolls', 'Yard', 'Bundle'];
  
  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private firestore: Firestore,
    private toast: ToastService
  ) {}
  
  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    
    this.jobSlipId = this.route.snapshot.paramMap.get('id') || undefined;
    this.isEditMode = !!this.jobSlipId;
    
    this.generateJobSlipNo();
    this.loadData();
    
    if (this.isEditMode && this.jobSlipId) {
      this.loadJobSlip();
    }
  }
  
  async generateJobSlipNo(): Promise<void> {
    try {
      const jobSlipsRef = collection(this.firestore, `stores/${this.storeId}/jobslips`);
      const q = query(jobSlipsRef, orderBy('jobSlipNo', 'desc'), limit(1));
      const snap = await getDocs(q);
      
      let nextNum = 5000;
      if (!snap.empty) {
        const lastNo = snap.docs[0].data()['jobSlipNo'] || '';
        const match = lastNo.match(/JSL-(\d+)/);
        if (match) {
          nextNum = parseInt(match[1]) + 1;
        }
      }
      
      this.form.jobSlipNo = `JSL-${nextNum}`;
    } catch (error) {
      console.error('Error generating job slip number:', error);
      this.form.jobSlipNo = `JSL-${Date.now()}`;
    }
  }
  
  async loadData(): Promise<void> {
    await Promise.all([
      this.loadKarigars(),
      this.loadAgents(),
      this.loadGarments(),
      this.loadMaterials()
    ]);
  }
  
  async loadKarigars(): Promise<void> {
    try {
      const karigarsRef = collection(this.firestore, `stores/${this.storeId}/karigars`);
      const snap = await getDocs(query(karigarsRef, limit(100)));
      this.karigars = snap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
    } catch (error) {
      console.error('Error loading karigars:', error);
    }
  }
  
  async loadAgents(): Promise<void> {
    try {
      const agentsRef = collection(this.firestore, `stores/${this.storeId}/agents`);
      const snap = await getDocs(query(agentsRef, limit(100)));
      this.agents = snap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
    } catch (error) {
      console.error('Error loading agents:', error);
    }
  }
  
  async loadGarments(): Promise<void> {
    try {
      const productsRef = collection(this.firestore, `stores/${this.storeId}/products`);
      const snap = await getDocs(query(productsRef, limit(500)));
      this.garments = snap.docs.map(doc => ({
        id: doc.id,
        name: doc.data()['name'] || doc.id,
        ...doc.data()
      }));
    } catch (error) {
      console.error('Error loading garments:', error);
    }
  }
  
  async loadMaterials(): Promise<void> {
    try {
      const materialsRef = collection(this.firestore, `stores/${this.storeId}/materials`);
      const snap = await getDocs(query(materialsRef, limit(200)));
      this.materials = snap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
    } catch (error) {
      console.error('Error loading materials:', error);
      this.materials = [];
    }
  }
  
  openNewMaterialModal(): void {
    this.showNewMaterialModal = true;
    this.newMaterialForm = {
      materialName: '',
      unit: 'Pcs',
      openingStock: 0
    };
  }
  
  closeNewMaterialModal(): void {
    this.showNewMaterialModal = false;
    this.newMaterialForm = {
      materialName: '',
      unit: 'Pcs',
      openingStock: 0
    };
  }
  
  async saveNewMaterial(): Promise<void> {
    if (!this.newMaterialForm.materialName.trim()) {
      this.toast.show('Material name is required', 'error');
      return;
    }
    
    try {
      this.loading = true;
      const materialsRef = collection(this.firestore, `stores/${this.storeId}/materials`);
      const materialData = {
        materialName: this.newMaterialForm.materialName.trim(),
        unit: this.newMaterialForm.unit,
        stock: this.newMaterialForm.openingStock || 0,
        createdAt: Timestamp.now()
      };
      
      const docRef = await addDoc(materialsRef, materialData);
      this.toast.show('Material added successfully', 'success');
      
      // Reload materials list
      await this.loadMaterials();
      
      // Auto-select the newly added material
      this.selectedMaterialId = docRef.id;
      
      this.closeNewMaterialModal();
    } catch (error: any) {
      console.error('Error saving material:', error);
      this.toast.show('Failed to save material', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  getMaterialDisplayName(material: any): string {
    const stock = material.stock || 0;
    return `${material.materialName} (Stock: ${stock})`;
  }
  
  addMaterial(): void {
    if (!this.selectedMaterialId || this.materialQuantity <= 0) {
      this.toast.show('Please select a material and enter quantity', 'error');
      return;
    }
    
    const material = this.materials.find(m => m.id === this.selectedMaterialId);
    if (!material) {
      this.toast.show('Material not found', 'error');
      return;
    }
    
    // Check if material already exists in the list
    const existingIndex = this.form.materials.findIndex(
      m => m.materialName === material.materialName
    );
    
    if (existingIndex > -1) {
      // Update quantity if material already exists
      this.form.materials[existingIndex].quantity += this.materialQuantity;
      this.toast.show('Material quantity updated', 'success');
    } else {
      // Add new material with stock information
      this.form.materials.push({
        materialName: material.materialName,
        quantity: this.materialQuantity,
        unit: material.unit || 'Pcs',
        stock: material.stock || 0  // Store stock for display
      });
      this.toast.show('Material added', 'success');
    }
    
    // Reset selection
    this.selectedMaterialId = '';
    this.materialQuantity = 0;
  }
  
  async loadJobSlip(): Promise<void> {
    if (!this.jobSlipId) return;
    
    try {
      this.loading = true;
      const jobSlipRef = doc(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}`);
      const snap = await getDoc(jobSlipRef);
      
      if (snap.exists()) {
        const data = snap.data();
        this.form = {
          jobSlipDate: data['jobSlipDate']?.toDate?.() ? new Date(data['jobSlipDate'].toDate()).toISOString().split('T')[0] : this.form.jobSlipDate,
          jobSlipNo: data['jobSlipNo'] || '',
          jobType: data['jobType'] || 'Fresh Order',
          agentId: data['agentId'] || '',
          agentName: data['agentName'] || '',
          garmentStyle: data['garmentStyle'] || '',
          process: data['process'] || 'Stitching',
          karigarId: data['karigarId'] || '',
          karigarName: data['karigarName'] || '',
          laborRate: data['laborRate'] || 0,
          estLaborCost: data['estLaborCost'] || 0,
          plannedQty: data['plannedQty'] || 0,
          targetDueDate: data['targetDueDate']?.toDate?.() ? new Date(data['targetDueDate'].toDate()).toISOString().split('T')[0] : undefined,
          instructions: data['instructions'] || '',
          priority: data['priority'] || 'Normal',
          printOnSave: false,
          materials: (data['materials'] || []).map((m: any) => ({
            ...m,
            stock: m.stock || 0
          }))
        };
        this.calculateLaborCost();
      }
    } catch (error: any) {
      console.error('Error loading job slip:', error);
      this.toast.show('Failed to load job slip', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  onKarigarChange(): void {
    const karigar = this.karigars.find(k => k.id === this.form.karigarId);
    if (karigar) {
      this.form.karigarName = karigar['fullName'] || karigar['name'] || '';
    } else {
      this.form.karigarName = '';
    }
  }
  
  onAgentChange(): void {
    if (this.form.agentId) {
      const agent = this.agents.find(a => a.id === this.form.agentId);
      if (agent) {
        this.form.agentName = agent['name'] || agent['fullName'] || '';
      } else {
        this.form.agentName = '';
      }
    } else {
      this.form.agentName = '';
    }
  }
  
  calculateLaborCost(): void {
    this.form.estLaborCost = this.form.laborRate * this.form.plannedQty;
  }
  
  
  removeMaterial(index: number): void {
    this.form.materials.splice(index, 1);
  }
  
  async saveJobSlip(): Promise<void> {
    if (!this.form.karigarId || !this.form.plannedQty) {
      this.toast.show('Please fill all required fields', 'error');
      return;
    }
    
    try {
      this.loading = true;
      const jobSlipData: any = {
        jobSlipDate: Timestamp.fromDate(new Date(this.form.jobSlipDate)),
        jobSlipNo: this.form.jobSlipNo,
        jobType: this.form.jobType,
        process: this.form.process,
        karigarId: this.form.karigarId,
        karigarName: this.form.karigarName || '',
        laborRate: this.form.laborRate,
        estLaborCost: this.form.estLaborCost,
        plannedQty: this.form.plannedQty,
        issuedQty: this.form.plannedQty,
        receivedQty: 0,
        pendingQty: this.form.plannedQty,
        priority: this.form.priority,
        materials: this.form.materials || [],
        status: 'Issued',
        updatedAt: Timestamp.now()
      };
      
      // Only add fields that have values (not undefined)
      if (this.form.agentId) jobSlipData.agentId = this.form.agentId;
      if (this.form.agentName) jobSlipData.agentName = this.form.agentName;
      if (this.form.garmentStyle) jobSlipData.garmentStyle = this.form.garmentStyle;
      if (this.form.targetDueDate) jobSlipData.targetDueDate = Timestamp.fromDate(new Date(this.form.targetDueDate));
      if (this.form.instructions) jobSlipData.instructions = this.form.instructions;
      
      // Only add createdAt for new documents
      if (!this.isEditMode) {
        jobSlipData.createdAt = Timestamp.now();
      }
      
      if (this.isEditMode && this.jobSlipId) {
        const jobSlipRef = doc(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}`);
        await updateDoc(jobSlipRef, jobSlipData);
        this.toast.show('Job slip updated successfully', 'success');
      } else {
        const jobSlipsRef = collection(this.firestore, `stores/${this.storeId}/jobslips`);
        const docRef = await addDoc(jobSlipsRef, jobSlipData);
        
        console.log('Job slip created with ID:', docRef.id);
        
        // Add to karigar's work history - wait for it to complete
        if (this.form.karigarId) {
          await this.addToWorkHistory(docRef.id);
          console.log('Work history entry should be visible now');
          
          // Add materials to karigar's issued materials in karigar khata
          if (this.form.materials && this.form.materials.length > 0) {
            await this.addMaterialsToKarigarKhata(docRef.id);
            console.log('Materials added to karigar khata');
          }
        } else {
          console.warn('No karigar selected, skipping work history');
        }
        
        this.toast.show('Job slip created successfully', 'success');
      }
      
      // Small delay to ensure Firestore has processed the work history entry
      await new Promise(resolve => setTimeout(resolve, 500));
      
      this.router.navigate([`/stores/${this.storeId}/job-slips`]);
    } catch (error: any) {
      console.error('Error saving job slip:', error);
      this.toast.show('Failed to save job slip', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  async addToWorkHistory(jobSlipId: string): Promise<void> {
    if (!this.form.karigarId) {
      console.warn('No karigar ID, skipping work history');
      return;
    }
    
    try {
      const karigar = this.karigars.find(k => k.id === this.form.karigarId);
      if (!karigar) {
        console.warn('Karigar not found:', this.form.karigarId);
        return;
      }
      
      // Calculate total: laborRate * plannedQty (same as estLaborCost)
      const totalAmount = Number(this.form.laborRate || 0) * Number(this.form.plannedQty || 0);
      
      const workHistoryRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.form.karigarId}/workHistory`);
      const now = Timestamp.now();
      const jobSlipDate = Timestamp.fromDate(new Date(this.form.jobSlipDate));
      
      const workHistoryData: any = {
        date: jobSlipDate,
        createdAt: now, // For sorting
        jobslip: String(this.form.jobSlipNo || ''),
        jobslipId: String(jobSlipId),
        item: String(this.form.garmentStyle || 'N/A'),
        given: Number(this.form.plannedQty || 0),
        received: 0,
        rate: Number(this.form.laborRate || 0),
        total: totalAmount,
        status: 'In Progress',
        karigarId: String(this.form.karigarId)
      };
      
      const docRef = await addDoc(workHistoryRef, workHistoryData);
      console.log('✅ Work history added successfully!');
      console.log('📝 Document ID:', docRef.id);
      console.log('📋 Collection path:', `stores/${this.storeId}/karigars/${this.form.karigarId}/workHistory`);
      console.log('📊 Data saved:', JSON.stringify(workHistoryData, null, 2));
      console.log('🔍 Verify in Firestore console:', {
        storeId: this.storeId,
        karigarId: this.form.karigarId,
        workHistoryDocId: docRef.id
      });
    } catch (error: any) {
      console.error('❌ Error adding to work history:', error);
      console.error('Error details:', {
        karigarId: this.form.karigarId,
        jobSlipId: jobSlipId,
        errorMessage: error.message,
        errorCode: error.code
      });
      // Don't throw - job slip should still be saved even if work history fails
    }
  }
  
  async addMaterialsToKarigarKhata(jobSlipId: string): Promise<void> {
    if (!this.form.karigarId || !this.form.materials || this.form.materials.length === 0) {
      console.warn('No karigar ID or materials, skipping material issue');
      return;
    }
    
    try {
      const karigar = this.karigars.find(k => k.id === this.form.karigarId);
      if (!karigar) {
        console.warn('Karigar not found:', this.form.karigarId);
        return;
      }
      
      const materialsRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.form.karigarId}/issuedMaterials`);
      const jobSlipDate = Timestamp.fromDate(new Date(this.form.jobSlipDate));
      const now = Timestamp.now();
      
      // Add each material to karigar's issued materials
      for (const material of this.form.materials) {
        if (material.materialName && material.quantity > 0) {
          const materialData: any = {
            dateIssued: jobSlipDate,
            materialName: String(material.materialName),
            qtyIssued: Number(material.quantity),
            unit: String(material.unit || 'Pcs'),
            returned: 0,
            balance: Number(material.quantity),
            status: 'Pending',
            karigarId: String(this.form.karigarId),
            jobSlipId: String(jobSlipId),
            jobSlipNo: String(this.form.jobSlipNo || ''),
            createdAt: now
          };
          
          await addDoc(materialsRef, materialData);
          console.log(`✅ Material "${material.materialName}" added to karigar khata`);
        }
      }
      
      console.log('✅ All materials added to karigar khata successfully!');
      console.log('📋 Collection path:', `stores/${this.storeId}/karigars/${this.form.karigarId}/issuedMaterials`);
    } catch (error: any) {
      console.error('❌ Error adding materials to karigar khata:', error);
      console.error('Error details:', {
        karigarId: this.form.karigarId,
        jobSlipId: jobSlipId,
        errorMessage: error.message,
        errorCode: error.code
      });
      // Don't throw - job slip should still be saved even if material issue fails
    }
  }
  
  navigateBack(): void {
    this.router.navigate([`/stores/${this.storeId}/job-slips`]);
  }
}

