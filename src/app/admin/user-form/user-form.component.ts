import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore, doc, getDoc, setDoc, Timestamp } from '@angular/fire/firestore';
import { FirebaseApp } from '@angular/fire/app';
import { initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth';
import { ToastService } from '../../services/toast.service';

type Role = 'sales-manager' | 'sales-associate';

interface UserDoc {
  name: string;
  email: string;
  phone?: string;
  userRole: Role;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

@Component({
  selector: 'app-user-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './user-form.component.html',
  styleUrl: './user-form.component.css'
})
export class UserFormComponent implements OnInit {
  route = inject(ActivatedRoute);
  router = inject(Router);
  private firestore = inject(Firestore);
  private toast = inject(ToastService);
  private ngApp = inject(FirebaseApp);

  userId: string | null = null;
  loading = true;
  saving = false;
  isEdit = false;

  roles: { value: Role; label: string }[] = [
    { value: 'sales-manager', label: 'Sales Manager' },
    { value: 'sales-associate', label: 'Sales Associate' }
  ];

  model = {
    name: '',
    email: '',
    phone: '',
    role: 'sales-associate' as Role,
    active: true,
    password: ''
  };

  async ngOnInit() {
    this.userId = this.route.snapshot.paramMap.get('userId');
    if (this.userId) {
      this.isEdit = true;
      await this.loadForEdit(this.userId);
    } else {
      this.loading = false;
    }
  }

  async loadForEdit(id: string) {
    try {
      const userRef = doc(this.firestore, 'Users', id);
      const snap = await getDoc(userRef);
      
      if (snap.exists()) {
        const data = snap.data() as any;
        this.model = {
          name: data.name || '',
          email: data.email || '',
          phone: data.phone || '',
          role: data.userRole || 'sales-associate',
          active: data.active !== false,
          password: ''
        };
      } else {
        this.toast.show('User not found', 'error');
        this.router.navigate(['/admin/users']);
      }
    } catch (error) {
      console.error('Error loading user:', error);
      this.toast.show('Failed to load user', 'error');
    } finally {
      this.loading = false;
    }
  }

  async onSubmit(f: NgForm) {
    if (this.saving) return;
    if (f.invalid) {
      this.toast.show('Please fix the highlighted errors.', 'error');
      return;
    }

    this.saving = true;

    try {
      if (this.isEdit && this.userId) {
        await this.updateUser(this.userId);
        this.toast.show('User updated successfully', 'success');
      } else {
        const uid = await this.createAuthUser();
        await this.createUser(uid);
        this.toast.show('User created successfully', 'success');
      }
      this.router.navigate(['/admin/users']);
    } catch (e: any) {
      console.error(e);
      const msg = e?.message?.includes('email-already-in-use')
        ? 'Email is already in use.' 
        : (e?.message || 'Something went wrong.');
      this.toast.show(msg, 'error');
    } finally {
      this.saving = false;
    }
  }

  private async createAuthUser(): Promise<string> {
    if (!this.model.password || this.model.password.length < 6) {
      throw new Error('Password must be at least 6 characters');
    }

    const secondaryApp = initializeApp(this.ngApp.options, 'SecondaryApp');
    const secondaryAuth = getAuth(secondaryApp);

    try {
      const emailNorm = this.model.email.trim().toLowerCase();
      const cred = await createUserWithEmailAndPassword(
        secondaryAuth,
        emailNorm,
        this.model.password
      );

      await sendEmailVerification(cred.user);
      await signOut(secondaryAuth);

      return cred.user.uid;
    } finally {
      try {
        await (secondaryApp as any).delete?.();
      } catch (e) {
        console.warn('Failed to delete secondary app:', e);
      }
    }
  }

  private async createUser(uid: string): Promise<void> {
    const userRef = doc(this.firestore, 'Users', uid);
    const userData: UserDoc = {
      name: this.model.name.trim(),
      email: this.model.email.trim(),
      phone: this.model.phone?.trim() || '',
      userRole: this.model.role,
      active: this.model.active,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    };

    await setDoc(userRef, userData);
  }

  private async updateUser(uid: string): Promise<void> {
    const userRef = doc(this.firestore, 'Users', uid);
    const userData: Partial<UserDoc> = {
      name: this.model.name.trim(),
      email: this.model.email.trim().toLowerCase(),
      phone: this.model.phone?.trim() || '',
      userRole: this.model.role,
      active: this.model.active,
      updatedAt: Timestamp.now()
    };

    await setDoc(userRef, userData, { merge: true });
  }
}
