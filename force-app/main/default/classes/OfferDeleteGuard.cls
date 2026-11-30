/**
 * An offer that is, or ever was, active stays in the system. Deleting it would remove its versions
 * and the history of what was live. Offers that never went live (Draft, or only Ready/Scheduled
 * versions) can still be deleted.
 */
public with sharing class OfferDeleteGuard {

    public static final String MESSAGE = 'This offer is or has been active, so it cannot be deleted. Deactivate or decommission it instead.';

    private static final Set<String> LIVE_OFFER_STATUSES = new Set<String>{ 'Active', 'Inactive', 'Decommissioned' };
    private static final Set<String> LIVE_VERSION_STATUSES = new Set<String>{
        'Active', 'Deactivated', 'Activated', 'In Use', 'Scheduled for Deactivation'
    };

    public static void blockIfEverActive(List<Offer__c> offers) {
        Set<Id> offerIds = new Set<Id>();
        for (Offer__c o : offers) offerIds.add(o.Id);

        Set<Id> withLiveVersion = new Set<Id>();
        for (Offer_Version__c v : [
            SELECT Offer_Lookup__c FROM Offer_Version__c
            WHERE Offer_Lookup__c IN :offerIds
              AND (Version_Status__c IN :LIVE_VERSION_STATUSES OR Is_Active__c = true)
        ]) {
            withLiveVersion.add(v.Offer_Lookup__c);
        }

        for (Offer__c o : offers) {
            Boolean wasLive = o.Is_Active__c == true
                || o.Offer_Version_Id__c != null
                || LIVE_OFFER_STATUSES.contains(o.Offer_Status__c)
                || withLiveVersion.contains(o.Id);
            if (wasLive) o.addError(MESSAGE);
        }
    }
}
