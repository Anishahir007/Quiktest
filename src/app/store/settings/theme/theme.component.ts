import { Component, OnInit, inject } from '@angular/core';
import { Firestore, doc, getDoc, setDoc, Timestamp } from '@angular/fire/firestore';
import { ActivatedRoute } from '@angular/router';
import { ToastService } from '../../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../services/auth.service';
import { PlanService } from '../../../services/plan.service';

interface ThemeConfig {
  id: 'classic' | 'modern' | 'minimal' | 'torani';
  name: string;
  description: string;
  features: string[];
}

@Component({
  selector: 'app-theme',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './theme.component.html',
  styleUrl: './theme.component.css'
})
export class ThemeComponent implements OnInit {
  firestore = inject(Firestore);
  route = inject(ActivatedRoute);
  toast = inject(ToastService);
  authService = inject(AuthService);
  planService = inject(PlanService);

  storeId: string = '';
  currentTheme: 'classic' | 'modern' | 'minimal' | 'torani' = 'classic';
  loading: boolean = false;
  previewTheme: 'classic' | 'modern' | 'minimal' | 'torani' | null = null;
  currentPlan: string | null = null;

  availableThemes: ThemeConfig[] = [
    {
      id: 'classic',
      name: 'Classic',
      description: 'Traditional e-commerce layout with standard header and footer',
      features: ['Standard navigation', 'Traditional header', 'Footer with links', 'Familiar layout']
    },
    {
      id: 'modern',
      name: 'Modern',
      description: 'Contemporary full-width design with top navigation and hero sections',
      features: ['Full-width layout', 'Top navigation bar', 'Hero sections', 'Card-based design', 'Modern aesthetics']
    },
    {
      id: 'minimal',
      name: 'Minimal',
      description: 'Clean, minimal design with centered content and focus on products',
      features: ['Minimal navigation', 'Centered content', 'Clean design', 'Content-focused', 'Elegant simplicity']
    },
    {
      id: 'torani',
      name: 'Torani',
      description: 'Luxury editorial theme with premium visual identity',
      features: ['Premium aesthetic', 'Editorial style', 'Elegant navigation', 'Story-first presentation']
    }
  ];

  async ngOnInit() {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    await this.loadStorePlan();
    await this.loadCurrentTheme();
  }

  async loadStorePlan() {
    try {
      const planData = await this.planService.getStorePlan(this.storeId);
      this.currentPlan = planData?.plan || null;
    } catch (error) {
      console.error('Error loading plan:', error);
      // Default to allowing all themes if plan can't be loaded
      this.currentPlan = null;
    }
  }

  isThemeLocked(themeId: 'classic' | 'modern' | 'minimal' | 'torani'): boolean {
    // Trial and Pro plans: All themes unlocked
    if (this.currentPlan === 'free-trial' || this.currentPlan === 'pro') {
      return false;
    }
    
    // Starter and Classic plans: Modern, Minimal, and Torani are locked
    if (this.currentPlan === 'starter' || this.currentPlan === 'classic') {
      return themeId === 'modern' || themeId === 'minimal' || themeId === 'torani';
    }
    
    // If no plan found, allow all (default behavior)
    return false;
  }

  getLockMessage(themeId: 'classic' | 'modern' | 'minimal' | 'torani'): string {
    if (this.currentPlan === 'starter' || this.currentPlan === 'classic') {
      return 'Upgrade to Pro plan to unlock this theme';
    }
    return 'This theme is locked';
  }

  async loadCurrentTheme() {
    try {
      const themeRef = doc(this.firestore, `stores/${this.storeId}/settings/theme`);
      const themeSnap = await getDoc(themeRef);
      
      if (themeSnap.exists()) {
        const data = themeSnap.data() as any;
        this.currentTheme = data['theme'] || 'classic';
      } else {
        // Fallback to store document
        const storeRef = doc(this.firestore, `stores/${this.storeId}`);
        const storeSnap = await getDoc(storeRef);
        if (storeSnap.exists()) {
          const data = storeSnap.data() as any;
          this.currentTheme = data['theme'] || 'classic';
        }
      }
      this.previewTheme = this.currentTheme;
    } catch (error) {
      console.error('Error loading theme:', error);
      this.toast.show('Failed to load theme', 'error');
    }
  }

  selectThemeForPreview(themeId: 'classic' | 'modern' | 'minimal' | 'torani') {
    if (this.isThemeLocked(themeId)) {
      this.toast.show(this.getLockMessage(themeId), 'info');
      return;
    }
    this.previewTheme = themeId;
  }

  async saveTheme() {
    if (!this.previewTheme) return;

    // Check if selected theme is locked
    if (this.isThemeLocked(this.previewTheme)) {
      this.toast.show(this.getLockMessage(this.previewTheme), 'info');
      return;
    }

    this.loading = true;
    try {
      const currentUserId = await this.authService.getCurrentUserId();
      
      // Update settings subcollection
      const themeRef = doc(this.firestore, `stores/${this.storeId}/settings/theme`);
      await setDoc(themeRef, {
        theme: this.previewTheme,
        updatedAt: Timestamp.now(),
        updatedBy: currentUserId,
        updatedByRole: 'store-admin'
      }, { merge: true });

      // Also update store document for backward compatibility
      const storeRef = doc(this.firestore, `stores/${this.storeId}`);
      await setDoc(storeRef, {
        theme: this.previewTheme,
        themeUpdatedAt: Timestamp.now(),
        themeUpdatedBy: currentUserId
      }, { merge: true });

      this.currentTheme = this.previewTheme;
      this.toast.show('Theme updated successfully! Changes will reflect on your storefront.', 'success');
    } catch (error) {
      console.error('Error saving theme:', error);
      this.toast.show('Failed to save theme', 'error');
    } finally {
      this.loading = false;
    }
  }

  cancelPreview() {
    this.previewTheme = this.currentTheme;
  }

  getCurrentThemeDescription(): string {
    const theme = this.availableThemes.find(t => t.id === this.currentTheme);
    return theme?.description || '';
  }
}

