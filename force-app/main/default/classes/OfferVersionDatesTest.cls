@IsTest
private class OfferVersionDatesTest {

    private static Offer__c offer;

    private static Offer_Version__c version(String name, Integer num, String status, Integer fromOffset, Integer toOffset) {
        Offer_Version__c v = new Offer_Version__c(
            Offer_Lookup__c = offer.Id, Name = name, Version_Number__c = num, Version_Status__c = status,
            Valid_From__c = Date.today().addDays(fromOffset), Valid_To__c = Date.today().addDays(toOffset)
        );
        if (status == 'Scheduled') {
            v.Schedule_Status__c = 'Scheduled for Activation';
            v.Schedule_Date__c = v.Valid_From__c;
        }
        insert v;
        return v;
    }

    @TestSetup
    static void setup() {
        insert new Offer__c(Name = 'Dates Offer', Country_Code__c = 'PL', Offer_Status__c = 'Active', Is_Active__c = true);
    }

    private static void load() {
        offer = [SELECT Id FROM Offer__c WHERE Name = 'Dates Offer' LIMIT 1];
    }

    @IsTest
    static void checkReportsAnOverlapWithAnotherScheduledVersion() {
        load();
        Offer_Version__c first = version('s1', 1, 'Scheduled', 10, 20);

        Map<String, Object> clash = OfferController.checkVersionDates(offer.Id, null, Date.today().addDays(15), Date.today().addDays(25));
        System.assertEquals(true, clash.get('hasScheduledOverlap'));
        System.assertEquals('s1', clash.get('scheduledName'));

        Map<String, Object> self = OfferController.checkVersionDates(offer.Id, first.Id, Date.today().addDays(15), Date.today().addDays(25));
        System.assertEquals(false, self.get('hasScheduledOverlap'), 'a version never clashes with itself');

        Map<String, Object> sameDay = OfferController.checkVersionDates(offer.Id, null, Date.today().addDays(20), Date.today().addDays(30));
        System.assertEquals(true, sameDay.get('hasScheduledOverlap'), 'sharing the last day is an overlap');

        Map<String, Object> clear = OfferController.checkVersionDates(offer.Id, null, Date.today().addDays(21), Date.today().addDays(30));
        System.assertEquals(false, clear.get('hasScheduledOverlap'));
    }

    @IsTest
    static void checkReportsAnOverlapWithTheActiveVersion() {
        load();
        version('a1', 1, 'Active', -5, 5);
        Map<String, Object> res = OfferController.checkVersionDates(offer.Id, null, Date.today().addDays(5), Date.today().addDays(9));
        System.assertEquals(true, res.get('hasActiveOverlap'));
        System.assertEquals('a1', res.get('activeName'));
        System.assertEquals(false, res.get('hasScheduledOverlap'));

        Map<String, Object> clear = OfferController.checkVersionDates(offer.Id, null, Date.today().addDays(6), Date.today().addDays(9));
        System.assertEquals(false, clear.get('hasActiveOverlap'));
    }

    @IsTest
    static void movingAScheduledVersionOntoAnotherIsRefused() {
        load();
        version('s1', 1, 'Scheduled', 10, 20);
        Offer_Version__c second = version('s2', 2, 'Scheduled', 30, 40);

        try {
            OfferController.updateVersionDatesAndUrls(second.Id, String.valueOf(Date.today().addDays(15)),
                String.valueOf(Date.today().addDays(40)), null, null, null, null);
            System.assert(false, 'overlapping scheduled versions must be refused');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('s1'), 'the message names the version in the way');
        }

        OfferController.updateVersionDatesAndUrls(second.Id, String.valueOf(Date.today().addDays(21)),
            String.valueOf(Date.today().addDays(40)), null, null, null, null);
        System.assertEquals(Date.today().addDays(21), [SELECT Valid_From__c FROM Offer_Version__c WHERE Id = :second.Id].Valid_From__c);
    }

    @IsTest
    static void aScheduledVersionOverTheActiveOneShortensIt() {
        load();
        Offer_Version__c active = version('a1', 1, 'Active', -5, 10);
        Offer_Version__c next = version('s1', 2, 'Scheduled', 20, 30);

        OfferController.updateVersionDatesAndUrls(next.Id, String.valueOf(Date.today().addDays(6)),
            String.valueOf(Date.today().addDays(30)), null, null, null, null);

        Offer_Version__c shortened = [SELECT Valid_To__c, Schedule_Status__c FROM Offer_Version__c WHERE Id = :active.Id];
        System.assertEquals(Date.today().addDays(5), shortened.Valid_To__c, 'the active version ends the day before');
        System.assertEquals('Scheduled for Deactivation', shortened.Schedule_Status__c);
    }

    @IsTest
    static void aVersionScheduledAfterTheLastScheduledOneIsAccepted() {
        load();
        version('a1', 1, 'Active', -5, 10);
        version('s1', 2, 'Scheduled', 11, 20);
        Offer_Version__c third = version('s2', 3, 'Scheduled', 40, 50);

        try {
            OfferController.updateVersionDatesAndUrls(third.Id, String.valueOf(Date.today().addDays(15)),
                String.valueOf(Date.today().addDays(50)), null, null, null, null);
            System.assert(false, 'two scheduled versions cannot overlap');
        } catch (AuraHandledException e) {
            System.assert(e.getMessage().contains('s1'), e.getMessage());
        }
        OfferController.updateVersionDatesAndUrls(third.Id, String.valueOf(Date.today().addDays(21)),
            String.valueOf(Date.today().addDays(50)), null, null, null, null);
        System.assertEquals(Date.today().addDays(21), [SELECT Valid_From__c FROM Offer_Version__c WHERE Id = :third.Id].Valid_From__c);
    }


    @IsTest
    static void anActiveVersionMayEndToday() {
        load();
        Offer_Version__c active = version('a1', 1, 'Active', 0, 5);
        OfferController.updateVersionDatesAndUrls(active.Id, null, String.valueOf(Date.today()), null, null, null, null);
        Offer_Version__c reloaded = [SELECT Valid_From__c, Valid_To__c FROM Offer_Version__c WHERE Id = :active.Id];
        System.assertEquals(reloaded.Valid_From__c, reloaded.Valid_To__c, 'from and to can be the same day');
    }
}
