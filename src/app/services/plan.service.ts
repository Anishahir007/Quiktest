import { Injectable, inject } from '@angular/core';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

export interface PlanRestrictions {
  maxProducts: number;
  maxUsers: number;
  maxLocations: number;
  /** Whether rack/row and advanced storage locations are enabled */
  rackRowEnabled: boolean;
  features: {
    posSystem: boolean;
    crm: boolean;
    whatsappCatalog: boolean;
    whatsappAutomation: boolean;
    aiTools: boolean;
  };
}

@Injectable({
  providedIn: 'root'
})
export class PlanService {
  private firestore = inject(Firestore);

  /**
   * Get plan restrictions based on module type and plan
   */
  getPlanRestrictions(moduleType: 'retailer' | 'wholesaler' | 'manufacturer', plan: 'free-trial' | 'starter' | 'classic' | 'pro'): PlanRestrictions {
    const restrictions: PlanRestrictions = {
      maxProducts: 50,
      maxUsers: 1,
      maxLocations: -1,
      rackRowEnabled: true,
      features: {
        posSystem: false,
        crm: false,
        whatsappCatalog: false,
        whatsappAutomation: false,
        aiTools: false
      }
    };

    if (plan === 'free-trial') {
      // Free trial has similar restrictions to starter plan
      restrictions.maxProducts = 50;
      restrictions.maxUsers = 1;
      // Locations completely disabled for retailer/wholesaler on free-trial
      restrictions.maxLocations = (moduleType === 'retailer' || moduleType === 'wholesaler') ? 0 : -1;
      restrictions.features.posSystem = true; // Basic POS
      restrictions.features.crm = false;
      restrictions.features.whatsappCatalog = false;
      restrictions.features.whatsappAutomation = false;
      restrictions.features.aiTools = false;
    } else if (plan === 'starter') {
      // Starter: retailers & wholesalers limited to 50 products,
      // manufacturers can upload unlimited from Day 1
      restrictions.maxProducts = (moduleType === 'retailer' || moduleType === 'wholesaler') ? 50 : -1;
      restrictions.maxUsers = 1;
      // Starter: no locations at all for retailer/wholesaler
      restrictions.maxLocations = (moduleType === 'retailer' || moduleType === 'wholesaler') ? 0 : -1;
      restrictions.features.posSystem = true; // Basic POS
      restrictions.features.crm = false;
      restrictions.features.whatsappCatalog = false;
      restrictions.features.whatsappAutomation = false;
      restrictions.features.aiTools = false;
    } else if (plan === 'classic') {
      restrictions.maxProducts = -1; // Unlimited
      restrictions.maxUsers = moduleType === 'retailer' ? 5 : 10;
       // Classic: up to 3 locations for retailer/wholesaler, unlimited for manufacturer
      restrictions.maxLocations = (moduleType === 'retailer' || moduleType === 'wholesaler') ? 3 : -1;
      restrictions.features.posSystem = true; // Advanced POS
      restrictions.features.crm = true;
      restrictions.features.whatsappCatalog = false;
      restrictions.features.whatsappAutomation = false;
      restrictions.features.aiTools = moduleType === 'wholesaler'; // AI descriptions for wholesalers
    } else if (plan === 'pro') {
      restrictions.maxProducts = -1; // Unlimited
      restrictions.maxUsers = 25;
      restrictions.maxLocations = -1; // Unlimited locations
      restrictions.features.posSystem = true; // Advanced POS + AI
      restrictions.features.crm = true;
      restrictions.features.whatsappCatalog = true;
      restrictions.features.whatsappAutomation = true;
      restrictions.features.aiTools = true;
    }

    return restrictions;
  }

  /**
   * Check if store can upload more products
   */
  async canUploadProduct(storeId: string, currentProductCount: number): Promise<{ allowed: boolean; reason?: string }> {
    try {
      const planRef = doc(this.firestore, `stores/${storeId}/settings/plan`);
      const planSnap = await getDoc(planRef);
      
      if (!planSnap.exists()) {
        return { allowed: false, reason: 'No plan assigned' };
      }

      const planData = planSnap.data();
      const maxProducts = planData['restrictions']?.['maxProducts'] || 50;

      if (maxProducts === -1) {
        return { allowed: true };
      }

      if (currentProductCount >= maxProducts) {
        return {
          allowed: false,
          reason: `Product limit reached. Maximum ${maxProducts} products allowed on ${planData['plan']} plan.`
        };
      }

      return { allowed: true };
    } catch (error) {
      console.error('Error checking product upload limit:', error);
      return { allowed: false, reason: 'Error checking plan restrictions' };
    }
  }

  /**
   * Check if store can add more users
   */
  async canAddUser(storeId: string, currentUserCount: number): Promise<{ allowed: boolean; reason?: string }> {
    try {
      const planRef = doc(this.firestore, `stores/${storeId}/settings/plan`);
      const planSnap = await getDoc(planRef);
      
      if (!planSnap.exists()) {
        return { allowed: false, reason: 'No plan assigned' };
      }

      const planData = planSnap.data();
      const maxUsers = planData['restrictions']?.['maxUsers'] || 1;

      if (maxUsers === -1) {
        return { allowed: true };
      }

      if (currentUserCount >= maxUsers) {
        return {
          allowed: false,
          reason: `User limit reached. Maximum ${maxUsers} users allowed on ${planData['plan']} plan.`
        };
      }

      return { allowed: true };
    } catch (error) {
      console.error('Error checking user limit:', error);
      return { allowed: false, reason: 'Error checking plan restrictions' };
    }
  }

  /**
   * Check if store can add more locations
   */
  async canAddLocation(storeId: string, currentLocationCount: number): Promise<{ allowed: boolean; reason?: string }> {
    try {
      const planRef = doc(this.firestore, `stores/${storeId}/settings/plan`);
      const planSnap = await getDoc(planRef);
      
      if (!planSnap.exists()) {
        return { allowed: false, reason: 'No plan assigned' };
      }

      const planData = planSnap.data();
      let maxLocations = planData['restrictions']?.['maxLocations'] as number | undefined;

      // Backward compatibility: if maxLocations not stored yet, derive from moduleType+plan
      if (maxLocations === undefined) {
        const moduleType = (planData['moduleType'] || '').toLowerCase() as 'retailer' | 'wholesaler' | 'manufacturer';
        const plan = (planData['plan'] || '').toLowerCase() as 'free-trial' | 'starter' | 'classic' | 'pro';
        const derived = this.getPlanRestrictions(
          moduleType === 'wholesaler' || moduleType === 'manufacturer' ? moduleType : 'retailer',
          plan
        );
        maxLocations = derived.maxLocations;
      }

      if (maxLocations === -1) {
        return { allowed: true };
      }

      if (currentLocationCount >= maxLocations) {
        return {
          allowed: false,
          reason: `Location limit reached. Maximum ${maxLocations} locations allowed on ${planData['plan']} plan.`
        };
      }

      return { allowed: true };
    } catch (error) {
      console.error('Error checking location limit:', error);
      return { allowed: false, reason: 'Error checking plan restrictions' };
    }
  }

  /**
   * Check if a feature is enabled for the store
   */
  async isFeatureEnabled(storeId: string, feature: keyof PlanRestrictions['features']): Promise<boolean> {
    try {
      const planRef = doc(this.firestore, `stores/${storeId}/settings/plan`);
      const planSnap = await getDoc(planRef);
      
      if (!planSnap.exists()) {
        return false;
      }

      const planData = planSnap.data();
      return planData['restrictions']?.['features']?.[feature] || false;
    } catch (error) {
      console.error('Error checking feature:', error);
      return false;
    }
  }

  /**
   * Get store's current plan details
   */
  async getStorePlan(storeId: string): Promise<{ moduleType?: string; plan?: string; period?: number; restrictions?: PlanRestrictions } | null> {
    try {
      const planRef = doc(this.firestore, `stores/${storeId}/settings/plan`);
      const planSnap = await getDoc(planRef);
      
      if (!planSnap.exists()) {
        return null;
      }

      const planData = planSnap.data();
      return {
        moduleType: planData['moduleType'],
        plan: planData['plan'],
        period: planData['period'],
        restrictions: planData['restrictions']
      };
    } catch (error) {
      console.error('Error getting store plan:', error);
      return null;
    }
  }
}
