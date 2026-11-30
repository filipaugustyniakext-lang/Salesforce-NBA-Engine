/**
 * Keeps reference attributes unambiguous: within one product family a reference attribute name
 * exists once, so a lookup by family and name always finds exactly one value. The Min and Max
 * rows of one range share a Range_Key__c and count as a single attribute.
 */
public with sharing class OfferReferenceValueGuard {

    public static void blockDuplicates(List<Offer_Reference_Value__c> incoming, Map<Id, Offer_Reference_Value__c> oldById) {
        List<Offer_Reference_Value__c> checked = new List<Offer_Reference_Value__c>();
        Set<Id> incomingIds = new Set<Id>();
        Set<Id> familyIds = new Set<Id>();
        for (Offer_Reference_Value__c rec : incoming) {
            if (rec.Id != null) incomingIds.add(rec.Id);
            if (rec.Product_Family__c == null || String.isBlank(rec.Name)) continue;
            Offer_Reference_Value__c old = oldById == null || rec.Id == null ? null : oldById.get(rec.Id);
            if (old != null && keyOf(old) == keyOf(rec)) continue; // only a new name or family is checked
            checked.add(rec);
            familyIds.add(rec.Product_Family__c);
        }
        if (checked.isEmpty()) return;

        Map<String, List<Offer_Reference_Value__c>> existingByKey = new Map<String, List<Offer_Reference_Value__c>>();
        for (Offer_Reference_Value__c ex : [
            SELECT Id, Name, Product_Family__c, Range_Key__c
            FROM Offer_Reference_Value__c
            WHERE Product_Family__c IN :familyIds
        ]) {
            if (incomingIds.contains(ex.Id)) continue; // its new values are compared as part of this save
            String key = keyOf(ex);
            if (!existingByKey.containsKey(key)) existingByKey.put(key, new List<Offer_Reference_Value__c>());
            existingByKey.get(key).add(ex);
        }

        Map<Id, String> familyNames = new Map<Id, String>();
        for (Marketing_Dictionary__c fam : [SELECT Id, Name FROM Marketing_Dictionary__c WHERE Id IN :familyIds]) {
            familyNames.put(fam.Id, fam.Name);
        }

        Map<String, Offer_Reference_Value__c> inThisSave = new Map<String, Offer_Reference_Value__c>();
        for (Offer_Reference_Value__c rec : checked) {
            String key = keyOf(rec);
            Boolean clash = false;
            for (Offer_Reference_Value__c ex : existingByKey.containsKey(key) ? existingByKey.get(key) : new List<Offer_Reference_Value__c>()) {
                if (!sameRange(ex, rec)) clash = true;
            }
            Offer_Reference_Value__c earlier = inThisSave.get(key);
            if (earlier != null && !sameRange(earlier, rec)) clash = true;
            if (earlier == null) inThisSave.put(key, rec);
            if (clash) {
                rec.addError('A reference attribute named "' + rec.Name.trim() + '" already exists for '
                    + (familyNames.containsKey(rec.Product_Family__c) ? familyNames.get(rec.Product_Family__c) : 'this product family')
                    + '. Edit that one instead of creating another.');
            }
        }
    }

    private static String keyOf(Offer_Reference_Value__c rec) {
        return rec.Product_Family__c + '|' + (rec.Name == null ? '' : rec.Name.trim().toLowerCase());
    }

    private static Boolean sameRange(Offer_Reference_Value__c a, Offer_Reference_Value__c b) {
        return String.isNotBlank(a.Range_Key__c) && a.Range_Key__c == b.Range_Key__c;
    }
}
