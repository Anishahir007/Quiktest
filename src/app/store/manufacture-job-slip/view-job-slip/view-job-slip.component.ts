import { Component, OnInit } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, collection, doc, getDoc, getDocs, addDoc, updateDoc, Timestamp, query, orderBy } from '@angular/fire/firestore';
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
        this.jobSlip = {
          id: snap.id,
          ...data,
          pendingQty: (data['issuedQty'] || 0) - (data['receivedQty'] || 0)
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
  
  openReceiveModal(): void {
    if (!this.jobSlip) return;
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
    
    const totalReceived = this.receiveForm.goodQty + this.receiveForm.rejectedQty;
    const pendingQty = (this.jobSlip.issuedQty || 0) - (this.jobSlip.receivedQty || 0);
    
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

