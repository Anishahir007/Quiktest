import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Firestore, collection, getDocs, addDoc, updateDoc, deleteDoc, doc, query, orderBy } from '@angular/fire/firestore';
import { ActivatedRoute } from '@angular/router';
import { ToastService } from '../../../services/toast.service';
import { PlanService } from '../../../services/plan.service';

export interface LocationRack {
  name: string;
  rows: string[];
}

export interface LocationRoom {
  name: string;
  racks: LocationRack[];
}

export interface LocationFloor {
  name: string;
  rooms: LocationRoom[];
}

export interface LocationStructure {
  floors: LocationFloor[];
}

interface StoreLocation {
  id?: string;
  name: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  gstin?: string;
  isDefault: boolean;
  createdAt: any;
  structure?: LocationStructure;
}

@Component({
  selector: 'app-locations',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './locations.component.html',
  styleUrl: './locations.component.css'
})
export class LocationsComponent implements OnInit {
  storeId: string = '';
  locations: StoreLocation[] = [];
  loading: boolean = false;
  showModal: boolean = false;
  editingLocation: StoreLocation | null = null;
  canAddMoreLocations: boolean = true;

  locationForm: StoreLocation = this.resetForm();

  constructor(
    private firestore: Firestore,
    private route: ActivatedRoute,
    private toast: ToastService,
    private planService: PlanService
  ) {}

  ngOnInit(): void {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (slug) {
      this.storeId = slug;
      this.loadLocations();
    }
  }

  resetForm(): StoreLocation {
    return {
      name: '',
      address: '',
      city: '',
      state: '',
      phone: '',
      email: '',
      gstin: '',
      isDefault: false,
      createdAt: new Date(),
      structure: { floors: [] }
    };
  }

  ensureStructure(): void {
    if (!this.locationForm.structure || !Array.isArray(this.locationForm.structure.floors)) {
      this.locationForm.structure = { floors: [] };
    }
  }

  addFloor(): void {
    this.ensureStructure();
    this.locationForm.structure!.floors.push({ name: '', rooms: [] });
  }

  removeFloor(index: number): void {
    this.locationForm.structure!.floors.splice(index, 1);
  }

  addRoom(floorIndex: number): void {
    this.locationForm.structure!.floors[floorIndex].rooms.push({ name: '', racks: [] });
  }

  removeRoom(floorIndex: number, roomIndex: number): void {
    this.locationForm.structure!.floors[floorIndex].rooms.splice(roomIndex, 1);
  }

  addRackToRoom(floorIndex: number, roomIndex: number, value: string): void {
    const v = (value || '').trim();
    if (!v) return;
    const room = this.locationForm.structure!.floors[floorIndex].rooms[roomIndex];
    const exists = room.racks.some((r) => r.name === v);
    if (!exists) {
      room.racks.push({ name: v, rows: [] });
      room.racks.sort((a, b) => a.name.localeCompare(b.name));
    }
  }

  addRowToRack(floorIndex: number, roomIndex: number, rackIndex: number, value: string): void {
    const v = (value || '').trim();
    if (!v) return;
    const rack = this.locationForm.structure!.floors[floorIndex].rooms[roomIndex].racks[rackIndex];
    if (!rack.rows.includes(v)) {
      rack.rows.push(v);
      rack.rows.sort();
    }
  }

  addRackFromEvent(floorIndex: number, roomIndex: number, event: Event): void {
    const el = (event.target as HTMLElement).nodeName === 'INPUT' ? (event.target as HTMLInputElement) : (event.target as HTMLElement).previousElementSibling as HTMLInputElement;
    const v = el?.value?.trim() || '';
    if (v) this.addRackToRoom(floorIndex, roomIndex, v);
    if (el) el.value = '';
  }

  addRowFromEvent(floorIndex: number, roomIndex: number, rackIndex: number, event: Event): void {
    const el = (event.target as HTMLElement).nodeName === 'INPUT' ? (event.target as HTMLInputElement) : (event.target as HTMLElement).previousElementSibling as HTMLInputElement;
    const v = el?.value?.trim() || '';
    if (v) this.addRowToRack(floorIndex, roomIndex, rackIndex, v);
    if (el) el.value = '';
  }

  removeRackFromRoom(floorIndex: number, roomIndex: number, rackIndex: number): void {
    this.locationForm.structure!.floors[floorIndex].rooms[roomIndex].racks.splice(rackIndex, 1);
  }

  removeRowFromRack(floorIndex: number, roomIndex: number, rackIndex: number, row: string): void {
    const rack = this.locationForm.structure!.floors[floorIndex].rooms[roomIndex].racks[rackIndex];
    rack.rows = rack.rows.filter((r) => r !== row);
  }

  async loadLocations() {
    this.loading = true;
    try {
      const colRef = collection(this.firestore, `stores/${this.storeId}/locations`);
      const q = query(colRef, orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      this.locations = snap.docs.map(d => ({ id: d.id, ...d.data() } as StoreLocation));
      // Update ability to add based on plan + current count
      const result = await this.planService.canAddLocation(this.storeId, this.locations.length);
      this.canAddMoreLocations = result.allowed;
    } catch (error) {
      console.error(error);
      this.toast.show('Error loading locations', 'error');
    } finally {
      this.loading = false;
    }
  }

  /** Normalize room from old format (racks: string[], rows: string[]) to new (racks: { name, rows[] }[]). */
  private normalizeRoomStructure(floors: LocationFloor[]): void {
    floors.forEach((floor) => {
      floor.rooms.forEach((room) => {
        const racks = room.racks as unknown;
        if (Array.isArray(racks) && racks.length > 0 && typeof racks[0] === 'string') {
          const oldRackNames = racks as string[];
          const oldRows = Array.isArray((room as any).rows) ? ((room as any).rows as string[]) : [];
          room.racks = oldRackNames.map((name) => ({ name, rows: [...oldRows] }));
          delete (room as any).rows;
        }
        if (!Array.isArray(room.racks)) room.racks = [];
        room.racks = room.racks.map((r) => (typeof r === 'string' ? { name: r, rows: [] } : r));
      });
    });
  }

  openModal(location?: StoreLocation) {
    // Prevent creating new locations when plan limit is reached
    if (!location) {
      if (!this.canAddMoreLocations) {
        this.toast.show('Location limit reached for your current plan.', 'error');
        return;
      }
      this.openModalInternal();
      return;
    }
    this.openModalInternal(location);
  }

  private openModalInternal(location?: StoreLocation) {
    if (location) {
      this.editingLocation = location;
      const structure = location.structure && Array.isArray(location.structure.floors)
        ? { floors: JSON.parse(JSON.stringify(location.structure.floors)) }
        : { floors: [] };
      this.normalizeRoomStructure(structure.floors);
      this.locationForm = { ...location, structure };
    } else {
      this.editingLocation = null;
      this.locationForm = this.resetForm();
    }
    this.ensureStructure();
    this.showModal = true;
  }

  closeModal() {
    this.showModal = false;
  }

  async saveLocation() {
    if (!this.locationForm.name || !this.locationForm.address) {
      this.toast.show('Name and Address are required', 'error');
      return;
    }

    this.loading = true;
    try {
      const colRef = collection(this.firestore, `stores/${this.storeId}/locations`);
      
      if (this.locationForm.isDefault) {
        // Reset other defaults
        for (const loc of this.locations) {
          if (loc.isDefault && loc.id !== this.editingLocation?.id) {
            await updateDoc(doc(this.firestore, `stores/${this.storeId}/locations/${loc.id}`), { isDefault: false });
          }
        }
      }

      const payload = { ...this.locationForm };
      if (this.editingLocation) {
        await updateDoc(doc(this.firestore, `stores/${this.storeId}/locations/${this.editingLocation.id}`), payload);
        this.toast.show('Location updated successfully', 'success');
      } else {
        await addDoc(colRef, { ...payload, createdAt: new Date() });
        this.toast.show('Location added successfully', 'success');
      }
      this.closeModal();
      this.loadLocations();
    } catch (error) {
      console.error(error);
      this.toast.show('Error saving location', 'error');
    } finally {
      this.loading = false;
    }
  }

  async deleteLocation(id: string) {
    if (!confirm('Are you sure you want to delete this location?')) return;

    try {
      await deleteDoc(doc(this.firestore, `stores/${this.storeId}/locations/${id}`));
      this.toast.show('Location deleted', 'success');
      this.loadLocations();
    } catch (error) {
      this.toast.show('Error deleting location', 'error');
    }
  }
}

