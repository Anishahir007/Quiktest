import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';

@Component({
  selector: 'app-torani-preview',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './torani-preview.component.html',
  styleUrls: ['./torani-preview.component.css']
})
export class ToraniPreviewComponent implements OnInit, OnDestroy {
  private autoScrollHandle: ReturnType<typeof setInterval> | null = null;
  activeSlideIndex = 0;
  isVideoPlaying = false;

  readonly slides = [
    {
      title: 'TAAL',
      subtitle: 'The New Language of Shringaar',
      themeClass: 'slide-taal'
    },
    {
      title: 'MALKA',
      subtitle: 'Heirloom Craft, Modern Grace',
      themeClass: 'slide-malka'
    },
    {
      title: 'JOGIYA',
      subtitle: 'Festive Stories in Every Weave',
      themeClass: 'slide-jogiya'
    }
  ];

  readonly collections = [
    'Jogiya',
    'Malka',
    'Taal',
    'Mohini',
    'Saanjh',
    'Kaaya'
  ];

  readonly categories = [
    { title: 'Kurtas', tone: 'tone-1' },
    { title: 'Kaftans', tone: 'tone-2' },
    { title: 'Sarees', tone: 'tone-3' },
    { title: 'Lehengas', tone: 'tone-4' },
    { title: 'Anarkalis', tone: 'tone-5' },
    { title: 'Shararas', tone: 'tone-6' },
    { title: 'Dresses', tone: 'tone-7' },
    { title: 'Blouses', tone: 'tone-8' }
  ];

  readonly featuredProducts = [
    {
      name: 'Baghan Morni Lehenga Set',
      price: 'Rs. 449,500',
      description: 'Intricate handwork with heritage-inspired motifs.'
    },
    {
      name: 'Sindoori Nayantara Saree Set',
      price: 'Rs. 115,500',
      description: 'Richly embroidered saree with modern fall.'
    },
    {
      name: 'Raasleela Shyama Lehenga',
      price: 'Rs. 543,500',
      description: 'Regal occasionwear with layered craftsmanship.'
    }
  ];

  readonly bestsellers = [
    {
      name: 'Suhana Khan in our custom Kanak Meher Lehenga Set',
      price: 'Rs. 169,500.00'
    },
    {
      name: 'Ananya Panday in our Rangraaga Patola Sharara Set',
      price: 'Rs. 199,500.00'
    },
    {
      name: 'Janhvi Kapoor in our custom Rangili Dhruvi Drashti Lehenga Set',
      price: 'Rs. 214,500.00'
    },
    {
      name: 'Sanya Malhotra in our custom Varnaabha Ranjini Lehenga Set',
      price: 'Rs. 129,500.00'
    }
  ];

  readonly spotlightStory = {
    title: 'Isha Ambani Piramal in Custom Torani',
    description:
      "Ms. Isha's custom Dil-Rang Jharonka Lehenga is inspired from windows in Indian art architecture, carrying motifs of joy and union. The custom blouse draws from Sindhi and Rabari styling traditions with layered handcrafted details."
  };

  readonly artistSpotlight = {
    title: 'Rishab Rikhiram Sharma in Torani',
    description:
      'Renowned Sitarist Rishab Rikhiram Sharma looked ethereal as he chose our Dahre Anjum Sherwani Set for his performance, and we are in awe of this look as much as we are in awe of his music.'
  };

  readonly shopByCategory = [
    { title: 'Lehengas', tone: 'shop-tone-1' },
    { title: 'Blouses', tone: 'shop-tone-2' },
    { title: 'Sarees', tone: 'shop-tone-3' },
    { title: 'Jackets & Capes', tone: 'shop-tone-4' },
    { title: 'Kurtas', tone: 'shop-tone-5' },
    { title: 'Anarkalis', tone: 'shop-tone-6' }
  ];

  readonly mensCategoryStrip = [
    { title: 'Kurta Set', tone: 'men-tone-1' },
    { title: 'Dhoti Set', tone: 'men-tone-2' },
    { title: 'Bandi Set', tone: 'men-tone-3' },
    { title: 'Jacket Set', tone: 'men-tone-4' },
    { title: 'Sherwani Set', tone: 'men-tone-5' },
    { title: 'Men Upper', tone: 'men-tone-6' },
    { title: 'Shawls and Stoles', tone: 'men-tone-7' }
  ];

  readonly curateLook = {
    title: 'Curate a Look',
    featuredName: 'Dil Ruba Gul Lehenga Set',
    featuredPrice: 'Rs. 169,500.00',
    sideName: 'Dil Ruba Hair Clip',
    sidePrice: 'Rs. 4,500.00'
  };

  readonly bestOnBudget = [
    { title: 'Shop Under ₹30,000', tone: 'budget-tone-1' },
    { title: 'Shop Under ₹60,000', tone: 'budget-tone-2' },
    { title: 'Shop Under ₹90,000', tone: 'budget-tone-3' }
  ];

  readonly weddingEdit = [
    { title: 'Ivory Bridal Edit', tone: 'wedding-tone-1' },
    { title: 'Eternal Partners', tone: 'wedding-tone-2' },
    { title: 'Wedding Festivities', tone: 'wedding-tone-3' },
    { title: 'India Modern Looks', tone: 'wedding-tone-4' }
  ];

  readonly addOns = [
    { title: 'Scarves', tone: 'addon-tone-1' },
    { title: 'Belts', tone: 'addon-tone-2' },
    { title: 'Bags', tone: 'addon-tone-3' }
  ];

  ngOnInit(): void {
    this.startAutoScroll();
  }

  ngOnDestroy(): void {
    this.stopAutoScroll();
  }

  goToSlide(index: number): void {
    this.activeSlideIndex = index;
    this.restartAutoScroll();
  }

  nextSlide(): void {
    this.activeSlideIndex = (this.activeSlideIndex + 1) % this.slides.length;
    this.restartAutoScroll();
  }

  previousSlide(): void {
    this.activeSlideIndex =
      (this.activeSlideIndex - 1 + this.slides.length) % this.slides.length;
    this.restartAutoScroll();
  }

  private startAutoScroll(): void {
    this.autoScrollHandle = setInterval(() => {
      this.activeSlideIndex = (this.activeSlideIndex + 1) % this.slides.length;
    }, 4200);
  }

  private stopAutoScroll(): void {
    if (this.autoScrollHandle) {
      clearInterval(this.autoScrollHandle);
      this.autoScrollHandle = null;
    }
  }

  private restartAutoScroll(): void {
    this.stopAutoScroll();
    this.startAutoScroll();
  }

  toggleVideoPlayback(): void {
    this.isVideoPlaying = !this.isVideoPlaying;
  }
}
