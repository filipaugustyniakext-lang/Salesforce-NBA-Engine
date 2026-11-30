@IsTest
private class OfferDeleteGuardTest {

    private static Offer__c makeOffer(String status, Boolean active) {
        Offer__c o = new Offer__c(Name = 'Guard ' + status + active, Country_Code__c = 'PL', Offer_Status__c = status, Is_Active__c = active);
        insert o;
        return o;
    }

    private static Offer_Version__c makeVersion(Offer__c o, String status) {
        Offer_Version__c v = new Offer_Version__c(Offer_Lookup__c = o.Id, Name = o.Name + '_v1', Version_Status__c = status, Version_Number__c = 1);
        insert v;
        return v;
    }

    @IsTest
    static void draftOfferCanBeDeleted() {
        Offer__c o = makeOffer('Draft', false);
        makeVersion(o, 'Draft');
        Database.DeleteResult res = Database.delete(o.Id, false);
        System.assert(res.isSuccess(), 'a draft offer can be deleted');
    }

    @IsTest
    static void offerWithOnlyAScheduledVersionCanBeDeleted() {
        Offer__c o = makeOffer('Draft', false);
        makeVersion(o, 'Scheduled');
        System.assert(Database.delete(o.Id, false).isSuccess(), 'it never went live');
    }

    @IsTest
    static void activeOfferCannotBeDeleted() {
        Offer__c o = makeOffer('Active', true);
        makeVersion(o, 'Active');
        Database.DeleteResult res = Database.delete(o.Id, false);
        System.assert(!res.isSuccess());
        System.assertEquals(OfferDeleteGuard.MESSAGE, res.getErrors()[0].getMessage());
    }

    @IsTest
    static void offerWithADeactivatedVersionCannotBeDeleted() {
        Offer__c o = makeOffer('Draft', false);
        makeVersion(o, 'Deactivated');
        System.assert(!Database.delete(o.Id, false).isSuccess(), 'a version was active once');
    }

    @IsTest
    static void inactiveOfferCannotBeDeleted() {
        Offer__c o = makeOffer('Inactive', false);
        System.assert(!Database.delete(o.Id, false).isSuccess(), 'it was active before it was switched off');
    }
}
