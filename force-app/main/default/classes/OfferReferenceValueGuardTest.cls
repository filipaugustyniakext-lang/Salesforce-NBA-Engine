@IsTest
private class OfferReferenceValueGuardTest {

    private static Marketing_Dictionary__c family(String name) {
        Id productRt = Schema.SObjectType.Marketing_Dictionary__c.getRecordTypeInfosByDeveloperName().get('Product').getRecordTypeId();
        Marketing_Dictionary__c fam = new Marketing_Dictionary__c(Name = name, RecordTypeId = productRt, Dictionary_Sub_Type__c = 'Product Family');
        insert fam;
        return fam;
    }

    private static Offer_Reference_Value__c ref(String name, Id familyId, Decimal value) {
        return new Offer_Reference_Value__c(Name = name, Product_Family__c = familyId, Value_Type__c = 'Number',
            Reference_Value__c = value, Is_Active__c = true);
    }

    private static String refusal(List<Offer_Reference_Value__c> rows, Boolean isUpdate) {
        try {
            if (isUpdate) update rows; else insert rows;
        } catch (DmlException e) {
            return e.getDmlMessage(0);
        }
        return null;
    }

    @IsTest
    static void aSecondAttributeWithTheSameNameInTheSameFamilyIsRefused() {
        Marketing_Dictionary__c cash = family('Cash Fam');
        insert ref('TEST1', cash.Id, 12);

        String message = refusal(new List<Offer_Reference_Value__c>{ ref('  test1 ', cash.Id, 13) }, false);

        System.assertNotEquals(null, message, 'The same name in the same family is refused, whatever the case or spacing');
        System.assert(message.contains('Cash Fam'), message);
        System.assertEquals(1, [SELECT COUNT() FROM Offer_Reference_Value__c WHERE Product_Family__c = :cash.Id]);
    }

    @IsTest
    static void theSameNameInAnotherFamilyIsStillFine() {
        Marketing_Dictionary__c cash = family('Cash Fam');
        Marketing_Dictionary__c home = family('Home Fam');
        insert ref('Maximum Amount', cash.Id, 250000);
        insert ref('Maximum Amount', home.Id, 25000000);
        System.assertEquals(2, [SELECT COUNT() FROM Offer_Reference_Value__c WHERE Name = 'Maximum Amount']);
    }

    @IsTest
    static void twoNewRowsWithOneNameInOneSaveAreRefused() {
        Marketing_Dictionary__c cash = family('Cash Fam');
        String message = refusal(new List<Offer_Reference_Value__c>{ ref('Rate', cash.Id, 1), ref('rate', cash.Id, 2) }, false);
        System.assertNotEquals(null, message);
        System.assertEquals(0, [SELECT COUNT() FROM Offer_Reference_Value__c WHERE Product_Family__c = :cash.Id]);
    }

    @IsTest
    static void renamingOntoAnExistingNameIsRefusedButOtherEditsAreNot() {
        Marketing_Dictionary__c cash = family('Cash Fam');
        Offer_Reference_Value__c a = ref('Alpha', cash.Id, 1);
        Offer_Reference_Value__c b = ref('Beta', cash.Id, 2);
        insert new List<Offer_Reference_Value__c>{ a, b };

        b.Name = 'alpha';
        System.assertNotEquals(null, refusal(new List<Offer_Reference_Value__c>{ b }, true), 'Rename onto Alpha');

        Offer_Reference_Value__c fresh = [SELECT Id, Description__c FROM Offer_Reference_Value__c WHERE Id = :b.Id];
        fresh.Description__c = 'edited';
        update fresh;
        System.assertEquals('edited', [SELECT Description__c FROM Offer_Reference_Value__c WHERE Id = :b.Id].Description__c);
    }

    @IsTest
    static void theMinAndMaxRowsOfOneRangeCountAsOneAttribute() {
        Marketing_Dictionary__c cash = family('Cash Fam');
        Offer_Reference_Value__c lo = ref('Amount Range', cash.Id, 1);
        Offer_Reference_Value__c hi = ref('Amount Range', cash.Id, 9);
        lo.Value_Type__c = 'Range'; lo.Range_Key__c = 'k1'; lo.Range_Bound__c = 'Min';
        hi.Value_Type__c = 'Range'; hi.Range_Key__c = 'k1'; hi.Range_Bound__c = 'Max';
        insert new List<Offer_Reference_Value__c>{ lo, hi };
        System.assertEquals(2, [SELECT COUNT() FROM Offer_Reference_Value__c WHERE Name = 'Amount Range']);

        Offer_Reference_Value__c other = ref('Amount Range', cash.Id, 5);
        other.Value_Type__c = 'Range'; other.Range_Key__c = 'k2'; other.Range_Bound__c = 'Min';
        System.assertNotEquals(null, refusal(new List<Offer_Reference_Value__c>{ other }, false), 'A second range with that name is refused');
    }
}
