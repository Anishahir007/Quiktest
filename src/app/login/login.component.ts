import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { AuthService } from '../services/auth.service';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import { Auth } from '@angular/fire/auth';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, CommonModule],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
})
export class LoginComponent {
  email = '';
  password = '';
  loading = false;
  toastMsg = '';
  showPassword = false;

  constructor(
    private authService: AuthService,
    private router: Router,
    private firestore: Firestore,
    private auth: Auth
  ) {}

  login() {
    if (!this.email || !this.password) {
      this.showToast('Please fill all fields');
      return;
    }

    this.loading = true;
    this.authService.login(this.email, this.password).subscribe({
      next: async (credential) => {
        const uid = credential.user.uid;
        localStorage.setItem('token', 'true');
        localStorage.setItem('uid', uid);

        const userRef = doc(this.firestore, 'Users', uid);
        const snap = await getDoc(userRef);
        const role = snap.exists() ? snap.data()['userRole'] : null;
        const slug = snap.exists() ? snap.data()['slug'] : null;

        if (role === 'admin') {
          this.router.navigate(['/admin/dashboard']);
        } else if (role === 'store-owner' && slug) {
          this.router.navigate([`/stores/${slug}`]);
        } else {
          this.showToast('Invalid role configuration');
        }

        this.loading = false;
      },
      error: (err: any) => {
        this.loading = false;
        this.showToast(err.message || 'Login failed');
      }
    });
  }

  togglePassword() {
    this.showPassword = !this.showPassword;
  }

  private showToast(msg: string, duration = 3000) {
    this.toastMsg = msg;
    setTimeout(() => (this.toastMsg = ''), duration);
  }
}
