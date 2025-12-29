import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { doc, getDoc, setDoc, collection, getDocs, deleteDoc, Firestore, DocumentData, Timestamp } from '@angular/fire/firestore';
import { Storage, ref, uploadBytes, getDownloadURL } from '@angular/fire/storage';
import { ActivatedRoute } from '@angular/router';
import { v4 as uuidv4 } from 'uuid';
import { ToastService } from '../../../services/toast.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

type BlogPost = {
  id?: string;
  title: string;
  content: string;
  featuredImage?: string;
  excerpt?: string;
  author?: string;
  publishedAt?: any;
  createdAt?: any;
  slug?: string;  
};

@Component({
  selector: 'app-blog',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './blog.component.html',
  styleUrl: './blog.component.css',
  encapsulation: ViewEncapsulation.None
})
export class BlogComponent implements OnInit {
  storeId: string = '';
  loading: boolean = false;
  blogs: BlogPost[] = [];
  currentBlog: BlogPost = {
    title: '',
    content: '',
    excerpt: '',
    author: '',
  };
  editingId: string | null = null;
  currentTheme: 'classic' | 'modern' | 'minimal' = 'classic';

  constructor(
    private firestore: Firestore,
    private storage: Storage,
    private route: ActivatedRoute,
    private toast: ToastService
  ) {}

  async ngOnInit(): Promise<void> {
    const slug = this.route.parent?.parent?.snapshot.paramMap.get('slug');
    if (!slug) {
      this.toast.show('Invalid store ID', 'error');
      return;
    }
    this.storeId = slug;
    await this.loadCurrentTheme();
    await this.loadBlogs();
    
    // Initialize editor after view is ready
    setTimeout(() => {
      this.initializeEditor();
    }, 200);
  }

  initializeEditor() {
    const editor = document.getElementById('blogContentEditor') as HTMLDivElement;
    if (editor && !this.editingId) {
      // Initialize with empty paragraph if no content
      if (!editor.innerHTML.trim()) {
        editor.innerHTML = '<p><br></p>';
      }
      editor.style.direction = 'ltr';
      editor.style.textAlign = 'left';
      
      // Set cursor to end
      setTimeout(() => {
        const lastP = editor.querySelector('p:last-child') || editor;
        const range = document.createRange();
        const selection = window.getSelection();
        if (selection && lastP) {
          range.selectNodeContents(lastP);
          range.collapse(false);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }, 50);
    }
  }

  async loadCurrentTheme() {
    const themeRef = doc(this.firestore, `stores/${this.storeId}/settings/theme`);
    const themeSnap = await getDoc(themeRef);
    
    if (themeSnap.exists()) {
      const themeData = themeSnap.data() as any;
      this.currentTheme = themeData.theme || 'classic';
    } else {
      const storeRef = doc(this.firestore, `stores/${this.storeId}`);
      const storeSnap = await getDoc(storeRef);
      if (storeSnap.exists()) {
        const storeData = storeSnap.data() as any;
        this.currentTheme = storeData.theme || 'classic';
      }
    }
  }

  async loadBlogs() {
    try {
      this.loading = true;
      const ref = collection(this.firestore, `stores/${this.storeId}/blogs`);
      const snap = await getDocs(ref);
      
      this.blogs = snap.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      })) as BlogPost[];
      
      this.blogs.sort((a, b) => {
        const aDate = a.createdAt?.toDate?.() || new Date(0);
        const bDate = b.createdAt?.toDate?.() || new Date(0);
        return bDate.getTime() - aDate.getTime();
      });
    } catch (error) {
      console.error('Error loading blogs:', error);
      this.toast.show('Failed to load blogs', 'error');
    } finally {
      this.loading = false;
    }
  }

  generateSlug(title: string): string {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }

  async uploadFeaturedImage(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;

    const blob = await this.compressImage(file, 1200, 0.75);
    const path = `stores/${this.storeId}/blogs/featured_${uuidv4()}.webp`;
    const storageRef = ref(this.storage, path);
    const snap = await uploadBytes(storageRef, blob);
    const url = await getDownloadURL(snap.ref);

    this.currentBlog.featuredImage = url;
    this.toast.show('Featured image uploaded', 'success');
  }

  async uploadContentImage(event: any): Promise<string> {
    const file = event.target.files?.[0];
    if (!file) return '';

    const blob = await this.compressImage(file, 800, 0.75);
    const path = `stores/${this.storeId}/blogs/content_${uuidv4()}.webp`;
    const storageRef = ref(this.storage, path);
    const snap = await uploadBytes(storageRef, blob);
    const url = await getDownloadURL(snap.ref);

    return url;
  }

  insertImageAtCursor() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async (e: any) => {
      const url = await this.uploadContentImage(e);
      if (url) {
        const editor = document.getElementById('blogContentEditor') as HTMLDivElement;
        if (editor) {
          const selection = window.getSelection();
          if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            const img = document.createElement('img');
            img.src = url;
            img.style.maxWidth = '100%';
            img.style.height = 'auto';
            img.style.borderRadius = '8px';
            img.style.margin = '20px 0';
            range.insertNode(img);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
          } else {
            const img = document.createElement('img');
            img.src = url;
            img.style.maxWidth = '100%';
            img.style.height = 'auto';
            img.style.borderRadius = '8px';
            img.style.margin = '20px 0';
            editor.appendChild(img);
          }
          this.updateContent();
        }
      }
    };
    input.click();
  }

  formatText(command: string, value?: string) {
    const editor = document.getElementById('blogContentEditor') as HTMLDivElement;
    if (!editor) return;

    // Ensure editor has content
    if (!editor.innerHTML.trim()) {
      editor.innerHTML = '<p><br></p>';
    }

    // Save current selection
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      // If no selection, select the last paragraph
      const lastP = editor.querySelector('p:last-child') || editor.querySelector('p');
      if (lastP) {
        const range = document.createRange();
        range.selectNodeContents(lastP);
        range.collapse(false);
        const newSelection = window.getSelection();
        if (newSelection) {
          newSelection.removeAllRanges();
          newSelection.addRange(range);
        }
      }
    }

    const currentSelection = window.getSelection();
    if (currentSelection && currentSelection.rangeCount > 0) {
      // Execute command
      document.execCommand(command, false, value);
      
      // Fix cursor position after formatting
      setTimeout(() => {
        this.fixCursorPosition(editor);
        this.updateContent();
      }, 10);
    }
  }

  updateContent() {
    const editor = document.getElementById('blogContentEditor') as HTMLDivElement;
    if (editor) {
      this.currentBlog.content = editor.innerHTML;
      
      // Ensure editor has at least one paragraph
      if (!editor.querySelector('p') && !editor.querySelector('h1, h2, h3, h4, h5, h6')) {
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        p.style.direction = 'ltr';
        p.style.textAlign = 'left';
        editor.appendChild(p);
      }
      
      // Fix cursor position after content update
      setTimeout(() => {
        this.fixCursorPosition(editor);
      }, 0);
    }
  }

  onEditorKeyDown(event: KeyboardEvent) {
    const editor = document.getElementById('blogContentEditor') as HTMLDivElement;
    if (!editor) return;

    // Ensure editor has content structure
    if (!editor.innerHTML.trim() || !editor.querySelector('p, h1, h2, h3, h4, h5, h6')) {
      editor.innerHTML = '<p><br></p>';
    }

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      // If no selection, create one at the end
      setTimeout(() => {
        this.fixCursorPosition(editor);
      }, 0);
      return;
    }

    const range = selection.getRangeAt(0);
    
    // Check if cursor is at top level (which causes issues)
    if (range.startContainer === editor || 
        (range.startContainer.nodeType === Node.TEXT_NODE && 
         range.startContainer.parentElement === editor)) {
      // Move cursor to last paragraph
      event.preventDefault();
      let lastP = editor.querySelector('p:last-child') as HTMLParagraphElement;
      if (!lastP) {
        lastP = document.createElement('p');
        lastP.innerHTML = '<br>';
        lastP.style.direction = 'ltr';
        lastP.style.textAlign = 'left';
        editor.appendChild(lastP);
      }
      
      const newRange = document.createRange();
      newRange.selectNodeContents(lastP);
      newRange.collapse(false);
      selection.removeAllRanges();
      selection.addRange(newRange);
      return;
    }

    // Handle Enter key
    if (event.key === 'Enter') {
      let node: Node | null = range.commonAncestorContainer;
      while (node && node.nodeType !== Node.ELEMENT_NODE) {
        node = node.parentNode;
      }
      const element = node as HTMLElement;
      const isInHeading = element && /^H[1-6]$/i.test(element.tagName);

      if (isInHeading) {
        event.preventDefault();
        
        // Create a new paragraph after the heading
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        p.style.direction = 'ltr';
        p.style.textAlign = 'left';
        
        if (element.nextSibling) {
          element.parentNode?.insertBefore(p, element.nextSibling);
        } else {
          element.parentNode?.appendChild(p);
        }
        
        // Move cursor to new paragraph
        setTimeout(() => {
          const newRange = document.createRange();
          newRange.selectNodeContents(p);
          newRange.collapse(true);
          const newSelection = window.getSelection();
          if (newSelection) {
            newSelection.removeAllRanges();
            newSelection.addRange(newRange);
          }
          editor.focus();
          this.updateContent();
        }, 0);
        return;
      }
      
      // For normal Enter, let browser handle it but fix cursor after
      setTimeout(() => {
        this.fixCursorPosition(editor);
        this.updateContent();
      }, 0);
    } else if (event.key === ' ') {
      // For space, let browser handle it but fix cursor after
      setTimeout(() => {
        this.fixCursorPosition(editor);
        this.updateContent();
      }, 0);
    } else {
      // For other keys, ensure cursor doesn't jump
      setTimeout(() => {
        const currentSelection = window.getSelection();
        if (currentSelection && currentSelection.rangeCount > 0) {
          const currentRange = currentSelection.getRangeAt(0);
          // If cursor jumped to top, fix it
          if (currentRange.startContainer === editor) {
            this.fixCursorPosition(editor);
          }
        }
      }, 0);
    }
  }

  fixCursorPosition(editor: HTMLDivElement | EventTarget | null) {
    let editorEl: HTMLDivElement;
    if (editor instanceof HTMLDivElement) {
      editorEl = editor;
    } else {
      const el = document.getElementById('blogContentEditor') as HTMLDivElement;
      if (!el) return;
      editorEl = el;
    }
    
    if (!editorEl) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) {
      // If no selection, create one at the end
      const range = document.createRange();
      const lastChild = editorEl.lastElementChild || editorEl;
      if (lastChild) {
        range.selectNodeContents(lastChild);
        range.collapse(false);
        const newSelection = window.getSelection();
        if (newSelection) {
          newSelection.removeAllRanges();
          newSelection.addRange(range);
        }
      }
      return;
    }

    const range = selection.getRangeAt(0);
    
    // Ensure we're not at the top
    if (range.startContainer === editorEl || 
        (range.startContainer.nodeType === Node.TEXT_NODE && 
         range.startContainer.parentElement === editorEl)) {
      // Cursor is at top level, move to last paragraph or create one
      let lastP = editorEl.querySelector('p:last-child') as HTMLParagraphElement;
      if (!lastP) {
        lastP = document.createElement('p');
        lastP.innerHTML = '<br>';
        lastP.style.direction = 'ltr';
        lastP.style.textAlign = 'left';
        editorEl.appendChild(lastP);
      }
      
      const newRange = document.createRange();
      newRange.selectNodeContents(lastP);
      newRange.collapse(false);
      const newSelection = window.getSelection();
      if (newSelection) {
        newSelection.removeAllRanges();
        newSelection.addRange(newRange);
      }
    } else {
      // Ensure cursor is at the end of current position
      if (range.collapsed) {
        // Check if cursor is at start, move to end
        const container = range.startContainer;
        if (container.nodeType === Node.TEXT_NODE) {
          const textLength = container.textContent?.length || 0;
          if (range.startOffset === 0 && textLength > 0) {
            range.setStart(container, textLength);
            range.collapse(true);
            const currentSelection = window.getSelection();
            if (currentSelection) {
              currentSelection.removeAllRanges();
              currentSelection.addRange(range);
            }
          }
        }
      }
    }
    
    editorEl.focus();
  }

  onEditorPaste(event: ClipboardEvent) {
    event.preventDefault();
    const text = event.clipboardData?.getData('text/plain') || '';
    const selection = window.getSelection();
    
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      
      // Insert as plain text to avoid formatting issues
      const textNode = document.createTextNode(text);
      range.insertNode(textNode);
      
      // Move cursor after inserted text
      range.setStartAfter(textNode);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      
      this.updateContent();
    }
  }

  async saveBlog() {
    if (!this.currentBlog.title.trim()) {
      this.toast.show('Please enter a title', 'error');
      return;
    }

    try {
      this.loading = true;
      const slug = this.generateSlug(this.currentBlog.title);
      const blogData: any = {
        title: this.currentBlog.title,
        content: this.currentBlog.content,
        excerpt: this.currentBlog.excerpt || '',
        author: this.currentBlog.author || '',
        slug: slug,
        featuredImage: this.currentBlog.featuredImage || '',
        publishedAt: Timestamp.now(),
      };

      if (this.editingId) {
        const docRef = doc(this.firestore, `stores/${this.storeId}/blogs/${this.editingId}`);
        await setDoc(docRef, blogData, { merge: true });
        this.toast.show('Blog updated successfully', 'success');
      } else {
        blogData.createdAt = Timestamp.now();
        const docRef = doc(this.firestore, `stores/${this.storeId}/blogs/${Date.now()}_${uuidv4()}`);
        await setDoc(docRef, blogData);
        this.toast.show('Blog created successfully', 'success');
      }

      this.resetForm();
      await this.loadBlogs();
    } catch (error) {
      console.error('Error saving blog:', error);
      this.toast.show('Failed to save blog', 'error');
    } finally {
      this.loading = false;
    }
  }

  editBlog(blog: BlogPost) {
    this.currentBlog = { ...blog };
    this.editingId = blog.id || null;
    
    setTimeout(() => {
      const editor = document.getElementById('blogContentEditor') as HTMLDivElement;
      if (editor) {
        // Ensure content has proper structure
        let content = this.currentBlog.content;
        if (!content.trim()) {
          content = '<p><br></p>';
        } else if (!content.includes('<p>') && !content.includes('<h')) {
          // Wrap in paragraph if no block elements
          content = `<p>${content}</p>`;
        }
        
        editor.innerHTML = content;
        // Ensure LTR direction on all elements
        editor.style.direction = 'ltr';
        editor.style.textAlign = 'left';
        
        // Set all child elements to LTR
        const allElements = editor.querySelectorAll('*');
        allElements.forEach((el: Element) => {
          (el as HTMLElement).style.direction = 'ltr';
          (el as HTMLElement).style.textAlign = 'left';
        });
        
        // Set cursor to end of last element
        setTimeout(() => {
          const lastElement = editor.lastElementChild || editor.lastChild;
          if (lastElement) {
            const range = document.createRange();
            const selection = window.getSelection();
            if (selection) {
              if (lastElement.nodeType === Node.ELEMENT_NODE) {
                range.selectNodeContents(lastElement as Node);
                range.collapse(false);
              } else {
                range.setStartAfter(lastElement);
                range.collapse(true);
              }
              selection.removeAllRanges();
              selection.addRange(range);
            }
          }
          editor.focus();
        }, 50);
      }
    }, 100);
  }

  async deleteBlog(blog: BlogPost) {
    if (!confirm('Are you sure you want to delete this blog post?')) return;

    try {
      if (blog.id) {
        await deleteDoc(doc(this.firestore, `stores/${this.storeId}/blogs/${blog.id}`));
        this.toast.show('Blog deleted successfully', 'success');
        await this.loadBlogs();
      }
    } catch (error) {
      console.error('Error deleting blog:', error);
      this.toast.show('Failed to delete blog', 'error');
    }
  }

  resetForm() {
    this.currentBlog = {
      title: '',
      content: '',
      excerpt: '',
      author: '',
    };
    this.editingId = null;
    const editor = document.getElementById('blogContentEditor') as HTMLDivElement;
    if (editor) {
        editor.innerHTML = '<p><br></p>';
        editor.style.direction = 'ltr';
        editor.style.textAlign = 'left';
        // Set cursor to the paragraph
        setTimeout(() => {
          const range = document.createRange();
          const selection = window.getSelection();
          const firstP = editor.querySelector('p');
          if (firstP && selection) {
            range.selectNodeContents(firstP);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
          }
          editor.focus();
        }, 0);
    }
  }

  compressImage(file: File, maxWidth: number, quality: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);

      reader.onload = () => {
        const img = new Image();
        img.src = reader.result as string;

        img.onload = () => {
          const canvas = document.createElement('canvas');
          const scale = maxWidth / img.width;
          canvas.width = maxWidth;
          canvas.height = img.height * scale;

          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);

          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Image compression failed'));
          }, 'image/webp', quality);
        };

        img.onerror = reject;
      };

      reader.onerror = reject;
    });
  }
}

