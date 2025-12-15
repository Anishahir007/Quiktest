import { Component, OnInit } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, collection, doc, getDoc, getDocs, addDoc, updateDoc, Timestamp, query, orderBy, limit } from '@angular/fire/firestore';
import { ToastService } from '../../../services/toast.service';

interface JobSlip {
  id?: string;
  jobSlipNo: string;
  jobSlipDate: any;
  style?: string;
  garmentStyle?: string;
  jobType?: string;
  karigarId?: string;
  karigarName?: string;
  process?: string;
  agentId?: string;
  agentName?: string;
  laborRate: number;
  estLaborCost: number;
  plannedQty: number;
  issuedQty: number;
  receivedQty: number;
  pendingQty: number;
  dueDate?: any;
  targetDueDate?: any;
  status?: string;
  priority?: string;
  instructions?: string;
  materials?: Array<{
    materialName: string;
    quantity: number;
    issued?: number;
    consumed?: number;
    unit?: string;
  }>;
  createdAt?: any;
  updatedAt?: any;
}

interface Activity {
  id: string;
  type: string;
  description: string;
  timestamp: any;
  userId?: string;
  userName?: string;
  quantity?: number;
  rejected?: number;
}

interface Note {
  id: string;
  content: string;
  createdBy: string;
  createdAt: any;
}

@Component({
  selector: 'app-view-job-slip',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  templateUrl: './view-job-slip.component.html',
  styleUrls: ['./view-job-slip.component.css']
})
export class ViewJobSlipComponent implements OnInit {
  storeId = '';
  jobSlipId = '';
  jobSlip: JobSlip | null = null;
  loading = false;
  
  // Modals
  showIssueMaterialModal = false;
  showReceiveModal = false;
  showTransferModal = false;
  
  // Issue Material Form
  materialForm = {
    materialName: '',
    quantity: 0,
    unit: 'Pcs'
  };
  
  // Receive Goods Form
  receiveForm = {
    goodQty: 0,
    rejectedQty: 0,
    receiveDate: new Date().toISOString().split('T')[0],
    qcRemarks: ''
  };
  
  // Activity & Notes
  activities: Activity[] = [];
  notes: Note[] = [];
  newNote = '';
  
  // Transfer Job
  karigars: any[] = [];
  processes = ['Stitching', 'Embroidery', 'Finishing', 'Cutting', 'Packing'];
  transferForm = {
    nextProcess: '',
    karigarId: '',
    karigarName: '',
    jobType: 'Fresh Order',
    newLaborRate: 0,
    transferQty: 0,
    transferDate: new Date().toISOString().split('T')[0],
    expectedCompletion: '',
    transferMaterials: true,
    materialTransfers: [] as Array<{ materialName: string; maxAvail: number; transferring: number; unit: string }>,
    instructions: ''
  };
  availableToTransfer = 0;
  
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
    
    this.jobSlipId = this.route.snapshot.paramMap.get('id') || '';
    if (this.jobSlipId) {
      this.loadJobSlip();
      this.loadActivities();
      this.loadNotes();
    }
  }
  
  async loadJobSlip(): Promise<void> {
    if (!this.jobSlipId) return;
    
    try {
      this.loading = true;
      const jobSlipRef = doc(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}`);
      const snap = await getDoc(jobSlipRef);
      
      if (snap.exists()) {
        const data = snap.data();
        const receivedQty = data['receivedQty'] || 0;
        const issuedQty = data['issuedQty'] || 0;
        const transferredQty = data['transferredQty'] || 0;
        
        // Calculate pending: what was never received (not what was transferred)
        // If we transferred some received quantity, we don't want to count it in pending
        // Pending = issuedQty - (receivedQty - transferredQty) = issuedQty - receivedQty + transferredQty
        // But simpler: pending = issuedQty - (currently held receivedQty)
        // Actually: pending should be what still needs to be received
        // If receivedQty was reduced due to transfer, pending calculation stays same
        // Pending = issuedQty - (receivedQty + transferredQty) ??? No
        // 
        // Better approach: Pending = what was never received
        // Original pending = issuedQty - originalReceivedQty
        // After transfer: receivedQty reduced, but pending stays as "never received portion"
        // So: if we have transferredQty, it means we transferred from received
        // Pending = issuedQty - (receivedQty + transferredQty) where receivedQty is current after transfer
        // OR: Pending = issuedQty - originalReceivedQty (the never-received portion)
        
        // The correct logic: pending is what needs to be received
        // If we transferred received quantity, pending stays as original "never received" portion
        // But we need to track original received before transfers
        // For now, calculate pending as: issuedQty - (receivedQty + transferredQty) if transferredQty exists
        // Otherwise: issuedQty - receivedQty
        let pendingQty;
        if (transferredQty > 0) {
          // We transferred some quantity, so pending = what was never received
          // Original received = current received + transferred
          const originalReceivedQty = receivedQty + transferredQty;
          pendingQty = issuedQty - originalReceivedQty;
        } else {
          // No transfers, normal calculation
          pendingQty = issuedQty - receivedQty;
        }
        
        this.jobSlip = {
          id: snap.id,
          ...data,
          pendingQty: Math.max(0, pendingQty) // Ensure non-negative
        } as JobSlip;
      } else {
        this.toast.show('Job slip not found', 'error');
        this.navigateBack();
      }
    } catch (error: any) {
      console.error('Error loading job slip:', error);
      this.toast.show('Failed to load job slip', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  async loadActivities(): Promise<void> {
    if (!this.jobSlipId) return;
    
    try {
      const activitiesRef = collection(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}/activities`);
      const q = query(activitiesRef, orderBy('timestamp', 'desc'));
      const snap = await getDocs(q);
      
      this.activities = snap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as Activity));
      
      // Add initial creation activity if not exists
      if (this.activities.length === 0 && this.jobSlip?.createdAt) {
        this.activities.push({
          id: 'initial',
          type: 'created',
          description: 'Job Slip Created',
          timestamp: this.jobSlip.createdAt
        });
      }
    } catch (error) {
      console.error('Error loading activities:', error);
    }
  }
  
  async loadNotes(): Promise<void> {
    if (!this.jobSlipId) return;
    
    try {
      const notesRef = collection(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}/notes`);
      const q = query(notesRef, orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      
      this.notes = snap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as Note));
    } catch (error) {
      console.error('Error loading notes:', error);
    }
  }
  
  getCompletionPercentage(): number {
    if (!this.jobSlip || !this.jobSlip.issuedQty) return 0;
    return Math.round((this.jobSlip.receivedQty / this.jobSlip.issuedQty) * 100);
  }
  
  getStatusBadge(): string {
    if (!this.jobSlip) return '';
    const status = this.jobSlip.status || '';
    const received = this.jobSlip.receivedQty || 0;
    const issued = this.jobSlip.issuedQty || 0;
    
    if (received === 0) return 'Issued';
    if (received >= issued) return 'Completed';
    if (received > 0) return 'Partially Received';
    return status;
  }
  
  openIssueMaterialModal(): void {
    this.showIssueMaterialModal = true;
    this.materialForm = {
      materialName: '',
      quantity: 0,
      unit: 'Pcs'
    };
  }
  
  closeIssueMaterialModal(): void {
    this.showIssueMaterialModal = false;
  }
  
  async issueMaterial(): Promise<void> {
    if (!this.jobSlip || !this.materialForm.materialName || !this.materialForm.quantity) {
      this.toast.show('Please fill all required fields', 'error');
      return;
    }
    
    try {
      this.loading = true;
      
      // Add material to job slip materials array
      const jobSlipRef = doc(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}`);
      const currentMaterials = this.jobSlip.materials || [];
      
      const existingMaterial = currentMaterials.find(m => m.materialName === this.materialForm.materialName);
      
      let updatedMaterials;
      if (existingMaterial) {
        updatedMaterials = currentMaterials.map(m => 
          m.materialName === this.materialForm.materialName
            ? { ...m, issued: (m.issued || 0) + this.materialForm.quantity }
            : m
        );
      } else {
        updatedMaterials = [
          ...currentMaterials,
          {
            materialName: this.materialForm.materialName,
            quantity: this.materialForm.quantity,
            issued: this.materialForm.quantity
          }
        ];
      }
      
      await updateDoc(jobSlipRef, {
        materials: updatedMaterials,
        updatedAt: Timestamp.now()
      });
      
      // Issue material to karigar if karigar is assigned
      if (this.jobSlip.karigarId) {
        const materialsRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.jobSlip.karigarId}/issuedMaterials`);
        await addDoc(materialsRef, {
          dateIssued: Timestamp.now(),
          materialName: this.materialForm.materialName,
          qtyIssued: this.materialForm.quantity,
          unit: this.materialForm.unit,
          returned: 0,
          balance: this.materialForm.quantity,
          status: 'Pending',
          karigarId: this.jobSlip.karigarId,
          jobslipId: this.jobSlipId,
          createdAt: Timestamp.now()
        });
      }
      
      // Add activity
      await this.addActivity('material_issued', `Issued ${this.materialForm.quantity} ${this.materialForm.unit} of ${this.materialForm.materialName}`);
      
      this.toast.show('Material issued successfully', 'success');
      this.closeIssueMaterialModal();
      await this.loadJobSlip();
    } catch (error: any) {
      console.error('Error issuing material:', error);
      this.toast.show('Failed to issue material', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  async openReceiveModal(): Promise<void> {
    if (!this.jobSlip) return;
    
    // Reload job slip to ensure we have latest data (in case it was updated after transfer)
    await this.loadJobSlip();
    
    this.showReceiveModal = true;
    this.receiveForm = {
      goodQty: 0,
      rejectedQty: 0,
      receiveDate: new Date().toISOString().split('T')[0],
      qcRemarks: ''
    };
  }
  
  closeReceiveModal(): void {
    this.showReceiveModal = false;
  }
  
  async receiveGoods(): Promise<void> {
    if (!this.jobSlip || !this.receiveForm.goodQty) {
      this.toast.show('Please enter good quantity', 'error');
      return;
    }
    
    // Use pendingQty directly from jobSlip (which is calculated correctly)
    const pendingQty = this.jobSlip.pendingQty || 0;
    const totalReceived = this.receiveForm.goodQty + this.receiveForm.rejectedQty;
    
    if (totalReceived > pendingQty) {
      this.toast.show(`Cannot receive more than pending quantity (${pendingQty})`, 'error');
      return;
    }
    
    try {
      this.loading = true;
      
      // Update job slip
      const jobSlipRef = doc(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}`);
      const newReceivedQty = (this.jobSlip.receivedQty || 0) + this.receiveForm.goodQty;
      const newPendingQty = (this.jobSlip.issuedQty || 0) - newReceivedQty;
      
      const updateData: any = {
        receivedQty: newReceivedQty,
        pendingQty: newPendingQty,
        updatedAt: Timestamp.now()
      };
      
      // Update status
      if (newReceivedQty >= (this.jobSlip.issuedQty || 0)) {
        updateData.status = 'Completed';
      } else if (newReceivedQty > 0) {
        updateData.status = 'In Progress';
      }
      
      await updateDoc(jobSlipRef, updateData);
      
      // Update karigar's work history
      if (this.jobSlip.karigarId) {
        await this.updateWorkHistory(this.jobSlip.karigarId, this.receiveForm.goodQty, this.receiveForm.rejectedQty);
      }
      
      // Add activity
      const activityDesc = this.receiveForm.rejectedQty > 0
        ? `Received ${this.receiveForm.goodQty} pcs, ${this.receiveForm.rejectedQty} Rejected`
        : `Received ${this.receiveForm.goodQty} pcs from Karigar`;
      await this.addActivity('received', activityDesc, this.receiveForm.goodQty, this.receiveForm.rejectedQty);
      
      this.toast.show('Goods received successfully', 'success');
      this.closeReceiveModal();
      await this.loadJobSlip();
      await this.loadActivities();
    } catch (error: any) {
      console.error('Error receiving goods:', error);
      this.toast.show('Failed to receive goods', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  async updateWorkHistory(karigarId: string, received: number, rejected: number): Promise<void> {
    try {
      // Find the work history entry for this job slip
      const workHistoryRef = collection(this.firestore, `stores/${this.storeId}/karigars/${karigarId}/workHistory`);
      const q = query(workHistoryRef, orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      
      // Find entry with matching jobslipId
      const workHistoryEntry = snap.docs.find(doc => {
        const data = doc.data();
        return data['jobslipId'] === this.jobSlipId;
      });
      
      if (workHistoryEntry) {
        const data = workHistoryEntry.data();
        const currentReceived = data['received'] || 0;
        const newReceived = currentReceived + received;
        const currentGiven = data['given'] || 0;
        
        // Update work history
        const workHistoryDocRef = doc(this.firestore, `stores/${this.storeId}/karigars/${karigarId}/workHistory/${workHistoryEntry.id}`);
        await updateDoc(workHistoryDocRef, {
          received: newReceived,
          status: newReceived >= currentGiven ? 'Completed' : 'In Progress',
          updatedAt: Timestamp.now()
        });
      }
    } catch (error: any) {
      console.error('Error updating work history:', error);
      // Don't throw - work history update failure shouldn't block receipt
    }
  }
  
  async addActivity(type: string, description: string, quantity?: number, rejected?: number): Promise<void> {
    try {
      const activitiesRef = collection(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}/activities`);
      await addDoc(activitiesRef, {
        type,
        description,
        quantity,
        rejected,
        timestamp: Timestamp.now(),
        createdAt: Timestamp.now()
      });
    } catch (error) {
      console.error('Error adding activity:', error);
    }
  }
  
  async addActivityWithTimestamp(type: string, description: string, quantity: number | undefined, timestamp: Timestamp): Promise<void> {
    try {
      const activitiesRef = collection(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}/activities`);
      await addDoc(activitiesRef, {
        type,
        description,
        quantity,
        timestamp: timestamp,
        createdAt: Timestamp.now()
      });
    } catch (error) {
      console.error('Error adding activity with timestamp:', error);
    }
  }
  
  async loadKarigars(): Promise<void> {
    try {
      const karigarsRef = collection(this.firestore, `stores/${this.storeId}/karigars`);
      const snap = await getDocs(karigarsRef);
      this.karigars = snap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
    } catch (error) {
      console.error('Error loading karigars:', error);
    }
  }
  
  async openTransferModal(): Promise<void> {
    if (!this.jobSlip) return;
    
    // Calculate available to transfer - use receivedQty (quantity already received that can be transferred)
    this.availableToTransfer = this.jobSlip.receivedQty || 0;
    
    // Load materials from job slip and karigar issued materials
    await this.loadMaterialsForTransfer();
    
    this.showTransferModal = true;
    this.loadKarigars();
  }
  
  async loadMaterialsForTransfer(): Promise<void> {
    if (!this.jobSlip) return;
    
    try {
      const materials: Array<{ materialName: string; maxAvail: number; transferring: number; unit: string; issued: number }> = [];
      
      // Get materials from job slip materials array first
      const jobSlipMaterials = this.jobSlip.materials || [];
      const materialMap = new Map<string, { issued: number; consumed: number; unit: string }>();
      
      // Add materials from job slip materials array
      jobSlipMaterials.forEach(m => {
        if (m.materialName) {
          materialMap.set(m.materialName, {
            issued: m.issued || m.quantity || 0,
            consumed: m.consumed || 0,
            unit: m.unit || 'Pcs'
          });
        }
      });
      
      // Also get materials from karigar issuedMaterials for this job slip
      if (this.jobSlip.karigarId) {
        try {
          const issuedMaterialsRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.jobSlip.karigarId}/issuedMaterials`);
          const q = query(issuedMaterialsRef);
          const snap = await getDocs(q);
          
          const issuedMaterials = snap.docs
            .map(doc => ({ id: doc.id, ...doc.data() }))
            .filter((m: any) => {
              const jobslipId = m.jobslipId || '';
              const jobslipNo = m.jobslipNo || '';
              return jobslipId === this.jobSlipId || jobslipNo === this.jobSlip?.jobSlipNo;
            });
          
          // Add/update from karigar issued materials
          issuedMaterials.forEach((m: any) => {
            const materialName = m.materialName;
            if (!materialName) return;
            
            const qtyIssued = Number(m.qtyIssued || 0);
            const returned = Number(m.returned || 0);
            const balance = Number(m.balance || (qtyIssued - returned));
            const consumedQty = qtyIssued - balance;
            const unit = m.unit || 'Pcs';
            
            if (materialMap.has(materialName)) {
              const existing = materialMap.get(materialName)!;
              // Add issued quantities and consumed quantities
              existing.issued = Math.max(existing.issued, qtyIssued);
              existing.consumed = Math.max(existing.consumed, consumedQty);
            } else {
              materialMap.set(materialName, {
                issued: qtyIssued,
                consumed: consumedQty,
                unit: unit
              });
            }
          });
        } catch (err) {
          console.error('Error loading karigar materials:', err);
        }
      }
      
      // Convert map to array - show materials that have been issued
      materialMap.forEach((value, materialName) => {
        const maxAvail = value.issued - value.consumed;
        if (value.issued > 0) {
          materials.push({
            materialName,
            maxAvail: maxAvail > 0 ? maxAvail : 0,
            transferring: maxAvail > 0 ? maxAvail : 0,
            unit: value.unit,
            issued: value.issued
          });
        }
      });
      
      // Initialize transfer form with materials
      this.transferForm = {
        nextProcess: '',
        karigarId: '',
        karigarName: '',
        jobType: this.jobSlip.jobType || 'Fresh Order',
        newLaborRate: this.jobSlip.laborRate || 0,
        transferQty: this.availableToTransfer > 0 ? this.availableToTransfer : 0,
        transferDate: new Date().toISOString().split('T')[0],
        expectedCompletion: '',
        transferMaterials: materials.length > 0,
        materialTransfers: materials,
        instructions: ''
      };
    } catch (error) {
      console.error('Error loading materials for transfer:', error);
      // Fallback to job slip materials only
      const jobSlipMaterials = this.jobSlip.materials || [];
      this.transferForm = {
        nextProcess: '',
        karigarId: '',
        karigarName: '',
        jobType: this.jobSlip.jobType || 'Fresh Order',
        newLaborRate: this.jobSlip.laborRate || 0,
        transferQty: this.availableToTransfer > 0 ? this.availableToTransfer : 0,
        transferDate: new Date().toISOString().split('T')[0],
        expectedCompletion: '',
        transferMaterials: jobSlipMaterials.length > 0,
        materialTransfers: jobSlipMaterials.map(m => {
          const issued = m.issued || 0;
          const consumed = m.consumed || 0;
          const maxAvail = issued - consumed;
          return {
            materialName: m.materialName,
            maxAvail: maxAvail > 0 ? maxAvail : 0,
            transferring: maxAvail > 0 ? maxAvail : 0,
            unit: m.unit || 'Pcs'
          };
        }),
        instructions: ''
      };
    }
  }
  
  closeTransferModal(): void {
    this.showTransferModal = false;
  }
  
  onKarigarChange(): void {
    const karigar = this.karigars.find(k => k.id === this.transferForm.karigarId);
    if (karigar) {
      this.transferForm.karigarName = karigar['fullName'] || karigar['name'] || '';
    }
  }
  
  toggleMaterialTransfer(): void {
    if (!this.transferForm.transferMaterials) {
      // Reset transferring quantities when unchecked
      this.transferForm.materialTransfers = this.transferForm.materialTransfers.map(m => ({
        ...m,
        transferring: 0
      }));
    } else {
      // Set transferring to max available when checked
      this.transferForm.materialTransfers = this.transferForm.materialTransfers.map(m => ({
        ...m,
        transferring: m.maxAvail
      }));
    }
  }
  
  async confirmTransfer(): Promise<void> {
    if (!this.jobSlip) return;
    
    if (!this.transferForm.nextProcess || !this.transferForm.karigarId || !this.transferForm.transferQty) {
      this.toast.show('Please fill all required fields', 'error');
      return;
    }
    
    if (this.transferForm.transferQty > this.availableToTransfer) {
      this.toast.show(`Transfer quantity cannot exceed available quantity (${this.availableToTransfer})`, 'error');
      return;
    }
    
    try {
      this.loading = true;
      
      // Generate new job slip number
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
      const newJobSlipNo = `JSL-${nextNum}`;
      
      // Calculate remaining in current job slip
      // Scenario: Issued 100, Received 70, Pending 30 (not received yet)
      // When transferring 70 received pieces:
      // - receivedQty becomes 0 (we transferred all received pieces)
      // - pendingQty should remain 30 (the portion that was never received, not 100)
      // - The logic: pendingQty = issuedQty - (original receivedQty before any transfers)
      // - But since we're reducing receivedQty, we need to preserve the "never received" portion
      
      const currentReceivedQty = this.jobSlip.receivedQty || 0;
      const currentIssuedQty = this.jobSlip.issuedQty || 0;
      const currentPendingQty = this.jobSlip.pendingQty || (currentIssuedQty - currentReceivedQty);
      const newReceivedQty = currentReceivedQty - this.transferForm.transferQty;
      
      // Pending should be: the portion that was never received
      // Original pending = issuedQty - originalReceivedQty
      // After transfer, we maintain this pending because we're only transferring what was received
      // So: newPendingQty = currentPendingQty (the never-received portion stays the same)
      // OR: newPendingQty = currentIssuedQty - currentReceivedQty (original pending)
      // This ensures if 30 was never received, it stays 30 after transferring the 70 received
      const newPendingQty = currentPendingQty; // Keep original pending (never received portion)
      
      // Determine status
      let newStatus = this.jobSlip.status || 'Issued';
      if (newReceivedQty <= 0 && newPendingQty <= 0) {
        // All received transferred AND nothing pending to receive
        newStatus = 'Completed';
      } else if (newReceivedQty <= 0 && newPendingQty > 0) {
        // All received items transferred, but still need to receive remaining
        newStatus = 'Issued';
      } else if (newReceivedQty > 0) {
        // Still have some received quantity
        newStatus = 'In Progress';
      }
      
      // Track transferred quantity to maintain correct pending calculation
      const currentTransferredQty = (this.jobSlip as any)['transferredQty'] || 0;
      const newTransferredQty = currentTransferredQty + this.transferForm.transferQty;
      
      // Update current job slip - reduce receivedQty when transferring
      const currentJobSlipRef = doc(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}`);
      await updateDoc(currentJobSlipRef, {
        receivedQty: Math.max(0, newReceivedQty), // Ensure non-negative
        pendingQty: newPendingQty,
        transferredQty: newTransferredQty, // Track total transferred quantity
        status: newStatus,
        updatedAt: Timestamp.now()
      });
      
      // Update materials in current job slip if transferring materials
      if (this.transferForm.transferMaterials && this.transferForm.materialTransfers.length > 0) {
        const currentMaterials = this.jobSlip.materials || [];
        const updatedMaterials = currentMaterials.map(m => {
          const transfer = this.transferForm.materialTransfers.find(t => t.materialName === m.materialName);
          if (transfer && transfer.transferring > 0) {
            const consumed = (m.consumed || 0) + transfer.transferring;
            return { ...m, consumed };
          }
          return m;
        });
        await updateDoc(currentJobSlipRef, {
          materials: updatedMaterials
        });
      }
      
      // Create new job slip
      const newJobSlipData: any = {
        jobSlipDate: Timestamp.fromDate(new Date(this.transferForm.transferDate)),
        jobSlipNo: newJobSlipNo,
        jobType: this.transferForm.jobType,
        process: this.transferForm.nextProcess,
        karigarId: this.transferForm.karigarId,
        karigarName: this.transferForm.karigarName,
        laborRate: this.transferForm.newLaborRate,
        estLaborCost: this.transferForm.newLaborRate * this.transferForm.transferQty,
        plannedQty: this.transferForm.transferQty,
        issuedQty: this.transferForm.transferQty,
        receivedQty: 0,
        pendingQty: this.transferForm.transferQty,
        priority: this.jobSlip.priority || 'Normal',
        status: 'Issued',
        garmentStyle: this.jobSlip.garmentStyle || this.jobSlip.style || '',
        agentId: this.jobSlip.agentId,
        agentName: this.jobSlip.agentName,
        targetDueDate: this.transferForm.expectedCompletion 
          ? Timestamp.fromDate(new Date(this.transferForm.expectedCompletion))
          : null,
        instructions: this.transferForm.instructions || '',
        transferredFrom: this.jobSlipId,
        transferredFromJobSlip: this.jobSlip.jobSlipNo,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      };
      
      // Add transferred materials if transferring materials
      if (this.transferForm.transferMaterials && this.transferForm.materialTransfers.length > 0) {
        newJobSlipData.materials = this.transferForm.materialTransfers
          .filter(m => m.transferring > 0)
          .map(m => ({
            materialName: m.materialName,
            quantity: m.transferring,
            issued: m.transferring,
            unit: m.unit,
            transferred: true
          }));
      }
      
      const newJobSlipRef = await addDoc(jobSlipsRef, newJobSlipData);
      
      // Issue transferred materials to new karigar after job slip is created
      if (this.transferForm.transferMaterials && this.transferForm.karigarId && this.transferForm.materialTransfers.length > 0) {
        const materialsRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.transferForm.karigarId}/issuedMaterials`);
        for (const material of this.transferForm.materialTransfers.filter(m => m.transferring > 0)) {
          await addDoc(materialsRef, {
            dateIssued: Timestamp.fromDate(new Date(this.transferForm.transferDate)),
            materialName: material.materialName,
            qtyIssued: material.transferring,
            unit: material.unit,
            returned: 0,
            balance: material.transferring,
            status: 'Pending',
            karigarId: this.transferForm.karigarId,
            jobslipId: newJobSlipRef.id,
            jobslipNo: newJobSlipNo,
            transferredFrom: this.jobSlip.jobSlipNo,
            createdAt: Timestamp.now()
          });
        }
      }
      
      // Add to new karigar's work history
      if (this.transferForm.karigarId) {
        const workHistoryRef = collection(this.firestore, `stores/${this.storeId}/karigars/${this.transferForm.karigarId}/workHistory`);
        await addDoc(workHistoryRef, {
          date: Timestamp.fromDate(new Date(this.transferForm.transferDate)),
          createdAt: Timestamp.now(),
          jobslip: newJobSlipNo,
          jobslipId: newJobSlipRef.id,
          item: this.jobSlip.garmentStyle || this.jobSlip.style || 'N/A',
          given: this.transferForm.transferQty,
          received: 0,
          rate: this.transferForm.newLaborRate,
          total: this.transferForm.newLaborRate * this.transferForm.transferQty,
          status: 'In Progress',
          karigarId: this.transferForm.karigarId,
          transferred: true,
          transferredFrom: this.jobSlip.jobSlipNo
        });
      }
      
      // Add activity to current job slip (FROM which transfer happened)
      // Show detailed transfer information: to whom, date, quantity, new job slip number
      const transferDate = new Date(this.transferForm.transferDate);
      const transferTimestamp = Timestamp.fromDate(transferDate);
      const transferDateStr = transferDate.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
      
      // Detailed description: Job Transferred to [Karigar] ([Process]) - [Qty] pcs on [Date]. New Job: [JobSlipNo]
      await this.addActivityWithTimestamp('job_transferred', 
        `Job Transferred to ${this.transferForm.karigarName} (${this.transferForm.nextProcess}) - ${this.transferForm.transferQty} pcs on ${transferDateStr}. New Job Slip: ${newJobSlipNo}`,
        this.transferForm.transferQty,
        transferTimestamp);
      
      // Add activity to new job slip (TO which transfer happened)
      // Show: Job Slip Created (simple creation message)
      const newActivitiesRef = collection(this.firestore, `stores/${this.storeId}/jobslips/${newJobSlipRef.id}/activities`);
      await addDoc(newActivitiesRef, {
        type: 'created',
        description: `Job Slip Created`,
        timestamp: Timestamp.now(),
        createdAt: Timestamp.now()
      });
      
      this.toast.show(`Job transferred successfully. New Job Slip: ${newJobSlipNo}`, 'success');
      this.closeTransferModal();
      
      // Reload job slip and activities to reflect updated quantities
      await this.loadJobSlip();
      await this.loadActivities();
    } catch (error: any) {
      console.error('Error transferring job:', error);
      this.toast.show('Failed to transfer job: ' + (error.message || 'Unknown error'), 'error');
    } finally {
      this.loading = false;
    }
  }
  
  async addNote(): Promise<void> {
    if (!this.newNote.trim()) {
      this.toast.show('Please enter a note', 'error');
      return;
    }
    
    try {
      this.loading = true;
      const notesRef = collection(this.firestore, `stores/${this.storeId}/jobslips/${this.jobSlipId}/notes`);
      await addDoc(notesRef, {
        content: this.newNote.trim(),
        createdBy: 'Current User', // You can get this from auth service
        createdAt: Timestamp.now()
      });
      
      this.newNote = '';
      this.toast.show('Note added successfully', 'success');
      await this.loadNotes();
    } catch (error: any) {
      console.error('Error adding note:', error);
      this.toast.show('Failed to add note', 'error');
    } finally {
      this.loading = false;
    }
  }
  
  navigateBack(): void {
    this.router.navigate([`/stores/${this.storeId}/job-slips`]);
  }
  
  navigateToEdit(): void {
    this.router.navigate([`/stores/${this.storeId}/job-slips/edit/${this.jobSlipId}`]);
  }
  
  getStatusClass(status: string): string {
    const statusMap: Record<string, string> = {
      'Completed': 'badge-success',
      'In Progress': 'badge-warning',
      'Issued': 'badge-info',
      'Partially Received': 'badge-primary',
      'Delayed': 'badge-danger'
    };
    return statusMap[status] || 'badge-secondary';
  }
  
  getFormattedDate(date: any): string {
    if (!date) return '—';
    if (date.toDate && typeof date.toDate === 'function') {
      return new Date(date.toDate()).toLocaleDateString();
    }
    if (date.seconds) {
      return new Date(date.seconds * 1000).toLocaleDateString();
    }
    return new Date(date).toLocaleDateString();
  }
  
  getPriorityBadge(priority?: string): string {
    if (priority === 'High' || priority === 'Urgent') {
      return 'high-priority';
    }
    return '';
  }
}

