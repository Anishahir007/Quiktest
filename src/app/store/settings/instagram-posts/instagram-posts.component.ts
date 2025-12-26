import { Component, OnInit, inject } from '@angular/core';
import { Firestore, doc, getDoc, setDoc, Timestamp } from '@angular/fire/firestore';
import { ActivatedRoute } from '@angular/router';
import { ToastService } from '../../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../services/auth.service';

@Component({
  selector: 'app-instagram-posts',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './instagram-posts.component.html',
  styleUrl: './instagram-posts.component.css'
})
export class InstagramPostsComponent implements OnInit {
  firestore = inject(Firestore);
  route = inject(ActivatedRoute);
  toast = inject(ToastService);
  authService = inject(AuthService);

  storeId: string = '';
  loading: boolean = false;
  posts: string[] = [];
  newPostUrl: string = '';

  async ngOnInit() {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    await this.loadInstagramPosts();
  }

  async loadInstagramPosts() {
    this.loading = true;
    try {
      const instaRef = doc(this.firestore, `stores/${this.storeId}/settings/instagram-posts`);
      const instaSnap = await getDoc(instaRef);
      
      if (instaSnap.exists()) {
        const data = instaSnap.data() as any;
        this.posts = data['posts'] || [];
      } else {
        this.posts = [];
      }
    } catch (error) {
      console.error('Error loading Instagram posts:', error);
      this.toast.show('Failed to load Instagram posts', 'error');
    } finally {
      this.loading = false;
    }
  }

  isValidInstagramUrl(url: string): boolean {
    if (!url || !url.trim()) return false;
    const patterns = [
      /instagram\.com\/p\//,
      /instagram\.com\/reel\//,
      /instagram\.com\/reels\//
    ];
    return patterns.some(pattern => pattern.test(url));
  }

  addPost() {
    if (!this.newPostUrl || !this.newPostUrl.trim()) {
      this.toast.show('Please enter an Instagram URL', 'error');
      return;
    }

    if (!this.isValidInstagramUrl(this.newPostUrl)) {
      this.toast.show('Please enter a valid Instagram post or reel URL', 'error');
      return;
    }

    // Remove duplicates
    if (this.posts.includes(this.newPostUrl.trim())) {
      this.toast.show('This post is already added', 'info');
      return;
    }

    this.posts.push(this.newPostUrl.trim());
    this.newPostUrl = '';
    this.toast.show('Post added successfully', 'success');
  }

  removePost(index: number) {
    this.posts.splice(index, 1);
    this.toast.show('Post removed', 'success');
  }

  async savePosts() {
    this.loading = true;
    try {
      const currentUserId = await this.authService.getCurrentUserId();
      
      const instaRef = doc(this.firestore, `stores/${this.storeId}/settings/instagram-posts`);
      await setDoc(instaRef, {
        posts: this.posts,
        updatedAt: Timestamp.now(),
        updatedBy: currentUserId,
        updatedByRole: 'store-admin'
      }, { merge: true });

      this.toast.show('Instagram posts saved successfully! Changes will reflect on your storefront.', 'success');
    } catch (error) {
      console.error('Error saving Instagram posts:', error);
      this.toast.show('Failed to save Instagram posts', 'error');
    } finally {
      this.loading = false;
    }
  }

  getPostPreview(url: string): string {
    // Extract post ID for preview
    const patterns = [
      /instagram\.com\/p\/([A-Za-z0-9_-]+)/,
      /instagram\.com\/reel\/([A-Za-z0-9_-]+)/,
      /instagram\.com\/reels\/([A-Za-z0-9_-]+)/
    ];

    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match && match[1]) {
        return match[1];
      }
    }
    return 'Post';
  }
}

