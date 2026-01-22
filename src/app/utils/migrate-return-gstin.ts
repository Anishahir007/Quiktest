/**
 * ONE-TIME MIGRATION SCRIPT
 * Adds vendorGstin to existing purchase returns that don't have it
 * 
 * This script should be run ONCE to fix existing data
 * All new purchase returns will automatically have vendorGstin
 */

import { 
  Firestore, 
  collection, 
  getDocs, 
  doc, 
  getDoc, 
  updateDoc
} from '@angular/fire/firestore';

export async function migratePurchaseReturnGstin(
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
    console.log(`🔄 ${dryRun ? 'DRY RUN - ' : ''}Starting purchase return GSTIN migration for store: ${storeId}`);
    results.details.push(`Starting purchase return migration for store: ${storeId}`);

    // Get all purchase returns
    const returnsRef = collection(firestore, `stores/${storeId}/purchase-returns`);
    const returnsSnapshot = await getDocs(returnsRef);
    
    console.log(`📦 Found ${returnsSnapshot.size} total purchase returns`);
    results.details.push(`Found ${returnsSnapshot.size} total purchase returns`);

    // Process each purchase return
    for (const returnDoc of returnsSnapshot.docs) {
      const returnData = returnDoc.data();
      const returnId = returnDoc.id;

      // Skip if already has vendorGstin
      if (returnData['vendorGstin']) {
        results.skipped++;
        continue;
      }

      // Get vendor ID
      const vendorId = returnData['vendorId'];
      if (!vendorId || vendorId === 'Unknown') {
        console.log(`⏭️ Skipping return ${returnId} - no valid vendor ID`);
        results.details.push(`Skipped ${returnId}: No valid vendor ID`);
        results.skipped++;
        continue;
      }

      try {
        // Fetch vendor data
        const vendorRef = doc(firestore, `stores/${storeId}/vendors/${vendorId}`);
        const vendorSnap = await getDoc(vendorRef);

        if (!vendorSnap.exists()) {
          console.log(`⚠️ Vendor ${vendorId} not found for return ${returnId}`);
          results.details.push(`Skipped ${returnId}: Vendor ${vendorId} not found`);
          results.skipped++;
          continue;
        }

        const vendorData = vendorSnap.data();
        const vendorGstin = vendorData['gstin'] || '';
        const vendorState = vendorData['state'] || '';
        const vendorStateCode = vendorData['stateCode'] || '';

        // Skip if vendor has no GSTIN
        if (!vendorGstin) {
          console.log(`⏭️ Skipping return ${returnId} - vendor has no GSTIN`);
          results.details.push(`Skipped ${returnId}: Vendor has no GSTIN`);
          results.skipped++;
          continue;
        }

        // Update return with vendor GSTIN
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

          await updateDoc(doc(firestore, `stores/${storeId}/purchase-returns/${returnId}`), updatePayload);
          console.log(`✅ Updated return ${returnId} with GSTIN: ${vendorGstin}`);
          results.details.push(`Updated ${returnId}: Added GSTIN ${vendorGstin}`);
        } else {
          console.log(`🔍 [DRY RUN] Would update return ${returnId} with GSTIN: ${vendorGstin}`);
          results.details.push(`[DRY RUN] Would update ${returnId}: Add GSTIN ${vendorGstin}`);
        }

        results.updated++;

      } catch (error) {
        console.error(`❌ Error processing return ${returnId}:`, error);
        results.details.push(`Error on ${returnId}: ${error}`);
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
 * import { migratePurchaseReturnGstin } from '../utils/migrate-return-gstin';
 * 
 * async runReturnMigration() {
 *   // First run in dry-run mode
 *   const dryRunResults = await migratePurchaseReturnGstin(this.firestore, this.storeId, true);
 *   console.log('Dry run results:', dryRunResults);
 *   
 *   // Confirm with user, then run for real
 *   if (confirm(`Update ${dryRunResults.updated} purchase returns?`)) {
 *     const results = await migratePurchaseReturnGstin(this.firestore, this.storeId, false);
 *     console.log('Migration results:', results);
 *   }
 * }
 * ```
 */
