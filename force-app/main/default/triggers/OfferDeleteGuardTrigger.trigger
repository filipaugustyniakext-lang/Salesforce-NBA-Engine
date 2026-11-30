trigger OfferDeleteGuardTrigger on Offer__c (before delete) {
    OfferDeleteGuard.blockIfEverActive(Trigger.old);
}
