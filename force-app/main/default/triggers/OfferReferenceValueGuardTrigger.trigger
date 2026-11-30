trigger OfferReferenceValueGuardTrigger on Offer_Reference_Value__c (before insert, before update) {
    OfferReferenceValueGuard.blockDuplicates(Trigger.new, Trigger.oldMap);
}
