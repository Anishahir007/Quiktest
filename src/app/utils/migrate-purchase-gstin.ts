/**
 * ONE-TIME MIGRATION SCRIPT
 * Adds vendorGstin to existing purchases that don't have it
 * 
 * This script should be run ONCE to fix existing data
 * All new purchases will automatically have vendorGstin
 */

import { 
  Firestore, 
  collection, 
  getDocs, 
  doc, 
  getDoc, 
  updateDoc,
  query,
  where
} from '@angular/fire/firestore';

export async function migratePurchaseGstin(
  firestore: Firestore, 
  storeId: string,
  dryRun: boolean = true
): Promise<{ updated: number; errors: number; skipped: number; details: string[] }> {
  const results = {
    updated: 0,
    errors: 0,
    skipped: 0,
    details: [] as string[]
  };

  try {
    console.log(`🔄 ${dryRun ? 'DRY RUN - ' : ''}Starting purchase GSTIN migration for store: ${storeId}`);
    results.details.push(`Starting migration for store: ${storeId}`);

    // Get all purchases
    const purchasesRef = collection(firestore, `stores/${storeId}/purchases`);
    const purchasesSnapshot = await getDocs(purchasesRef);
    
    console.log(`📦 Found ${purchasesSnapshot.size} total purchases`);
    results.details.push(`Found ${purchasesSnapshot.size} total purchases`);

    // Process each purchase
    for (const purchaseDoc of purchasesSnapshot.docs) {
      const purchaseData = purchaseDoc.data();
      const purchaseId = purchaseDoc.id;

      // Skip if already has vendorGstin
      if (purchaseData['vendorGstin']) {
        results.skipped++;
        continue;
      }

      // Get vendor ID
      const vendorId = purchaseData['vendorId'];
      if (!vendorId || vendorId === 'Unknown') {
        console.log(`⏭️ Skipping purchase ${purchaseId} - no valid vendor ID`);
        results.details.push(`Skipped ${purchaseId}: No valid vendor ID`);
        results.skipped++;
        continue;
      }

      try {
        // Fetch vendor data
        const vendorRef = doc(firestore, `stores/${storeId}/vendors/${vendorId}`);
        const vendorSnap = await getDoc(vendorRef);

        if (!vendorSnap.exists()) {
          console.log(`⚠️ Vendor ${vendorId} not found for purchase ${purchaseId}`);
          results.details.push(`Skipped ${purchaseId}: Vendor ${vendorId} not found`);
          results.skipped++;
          continue;
        }

        const vendorData = vendorSnap.data();
        const vendorGstin = vendorData['gstin'] || '';
        const vendorState = vendorData['state'] || '';
        const vendorStateCode = vendorData['stateCode'] || '';

        // Skip if vendor has no GSTIN
        if (!vendorGstin) {
          console.log(`⏭️ Skipping purchase ${purchaseId} - vendor has no GSTIN`);
          results.details.push(`Skipped ${purchaseId}: Vendor has no GSTIN`);
          results.skipped++;
          continue;
        }

        // Update purchase with vendor GSTIN
        if (!dryRun) {
          const updatePayload: any = {
            vendorGstin: vendorGstin,
            updatedAt: new Date()
          };

          if (vendorState) {
            updatePayload.vendorState = vendorState;
          }
          if (vendorStateCode) {
            updatePayload.vendorStateCode = vendorStateCode;
          }

          await updateDoc(doc(firestore, `stores/${storeId}/purchases/${purchaseId}`), updatePayload);
          console.log(`✅ Updated purchase ${purchaseId} with GSTIN: ${vendorGstin}`);
          results.details.push(`Updated ${purchaseId}: Added GSTIN ${vendorGstin}`);
        } else {
          console.log(`🔍 [DRY RUN] Would update purchase ${purchaseId} with GSTIN: ${vendorGstin}`);
          results.details.push(`[DRY RUN] Would update ${purchaseId}: Add GSTIN ${vendorGstin}`);
        }

        results.updated++;

      } catch (error) {
        console.error(`❌ Error processing purchase ${purchaseId}:`, error);
        results.details.push(`Error on ${purchaseId}: ${error}`);
        results.errors++;
      }
    }

    console.log(`\n✅ Migration complete!`);
    console.log(`   Updated: ${results.updated}`);
    console.log(`   Skipped: ${results.skipped}`);
    console.log(`   Errors: ${results.errors}`);

    results.details.push(`Migration complete: ${results.updated} updated, ${results.skipped} skipped, ${results.errors} errors`);

  } catch (error) {
    console.error('❌ Migration failed:', error);
    results.details.push(`Migration failed: ${error}`);
    throw error;
  }

  return results;
}

/**
 * HOW TO USE:
 * 
 * 1. Import this function in your component
 * 2. Add a button in admin panel
 * 3. Call with dryRun=true first to see what will be updated
 * 4. Then call with dryRun=false to actually update
 * 
 * Example:
 * ```typescript
 * import { migratePurchaseGstin } from '../utils/migrate-purchase-gstin';
 * 
 * async runMigration() {
 *   // First run in dry-run mode
 *   const dryRunResults = await migratePurchaseGstin(this.firestore, this.storeId, true);
 *   console.log('Dry run results:', dryRunResults);
 *   
 *   // Confirm with user, then run for real
 *   if (confirm(`Update ${dryRunResults.updated} purchases?`)) {
 *     const results = await migratePurchaseGstin(this.firestore, this.storeId, false);
 *     console.log('Migration results:', results);
 *   }
 * }
 * ```
 */
